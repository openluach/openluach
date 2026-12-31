@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import java.io.File
import kotlin.time.Clock
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import kotlinx.serialization.json.put

/** Le contenu du tableau à un moment donné. Jamais modifié sur place : chaque changement en crée un autre. */
class Content internal constructor(
    internal val items: Map<String, List<JsonObject>> = emptyMap(),
    internal val nextId: Long = 1,
    /** Ce que l'import de l'ancien tableau n'a pas su reprendre. */
    val importWarnings: List<String> = emptyList(),
) {
    // Une entrée abîmée est ignorée plutôt que de priver la salle de tout le tableau.
    val schedule: List<ScheduleEntry> = of(Collection.PRAYERS).mapNotNull { runCatching { it.toScheduleEntry() }.getOrNull() }
    val memorials: List<Memorial> =
        synchronized(Board.ENGINE_LOCK) { of(Collection.HAZKAROT).mapNotNull { runCatching { it.toMemorial() }.getOrNull() } }
    val bulletins = Bulletins(items)

    internal fun of(collection: Collection): List<JsonObject> = items[collection.path].orEmpty()

    internal fun with(collection: Collection, list: List<JsonObject>, nextId: Long = this.nextId) =
        Content(items + (collection.path to list), nextId, importWarnings)

    internal fun toJson(): JsonObject = buildJsonObject {
        put("version", 1)
        put("next_id", nextId)
        put("import_warnings", JsonArray(importWarnings.map(::JsonPrimitive)))
        for (collection in Collection.all) put(collection.path, JsonArray(of(collection)))
    }

    internal companion object {
        fun fromJson(json: JsonObject): Content {
            val items = Collection.all.associate { c -> c.path to json[c.path]?.jsonArray.orEmpty().map { it.jsonObject }.onEach { it.id } }
            val used = items.values.flatten().maxOfOrNull { it.id } ?: 0
            return Content(
                items,
                nextId = maxOf(json.getValue("next_id").jsonPrimitive.long, used + 1),
                importWarnings = json["import_warnings"]?.jsonArray.orEmpty().map { it.jsonPrimitive.content },
            )
        }
    }
}

/**
 * Garde le contenu saisi dans l'administration dans [file]. Au tout premier démarrage, reprend le
 * fichier de l'ancien service [legacy] s'il est là ; ensuite ce fichier n'est plus jamais relu.
 */
class ContentStore(
    file: File,
    private val legacy: File? = null,
    private val site: () -> Site,
    private val clock: () -> Instant = { Clock.System.now() },
    private val media: MediaStore? = null,
) {
    private val storage = SafeFile(file)

    @Volatile
    var content: Content = storage.read { Content.fromJson(Json.parseToJsonElement(it).jsonObject) } ?: importLegacy() ?: Content()
        private set

    private fun importLegacy(): Content? {
        if (storage.everWritten()) return Content(importWarnings = listOf("Le contenu enregistré est illisible : il faut le ressaisir."))
        val source = legacy?.takeIf { it.exists() } ?: return null
        val result = runCatching { synchronized(Board.ENGINE_LOCK) { LnImport.parse(source.readText(), site()) } }
            // Rien n'est enregistré : le fichier pourra être corrigé puis repris au prochain démarrage.
            .getOrElse { return Content(importWarnings = listOf("Ancien tableau illisible, rien n'a été repris.")) }
        val prayers = result.schedule.map { it.toJson() }
        val memorials = result.memorials.map { it.toJson() }
        val imported = Content(
            mapOf(
                Collection.PRAYERS.path to prayers.mapIndexed { i, json -> json.stamped(1L + i) },
                Collection.HAZKAROT.path to memorials.mapIndexed { i, json -> json.stamped(1L + prayers.size + i) },
            ),
            nextId = 1L + prayers.size + memorials.size,
            importWarnings = result.warnings,
        )
        runCatching { storage.write(imported.toJson().toString()) }
        return imported
    }

    private fun JsonObject.stamped(id: Long, created: JsonPrimitive = JsonPrimitive(clock().toString())) =
        JsonObject(mapOf("id" to JsonPrimitive(id)) + this + ("created_at" to created))

    /** Enregistre d'abord, puis montre : en cas d'échec d'écriture, rien ne change. */
    @Synchronized
    private fun <T> change(edit: (Content) -> Pair<Content, T>): T {
        val (next, result) = edit(content)
        if (next !== content) {
            storage.write(next.toJson().toString())
            content = next
        }
        return result
    }

    internal fun find(collection: Collection, id: Long): JsonObject? = content.of(collection).firstOrNull { it.id == id }

    internal fun create(collection: Collection, input: JsonObject): JsonObject = change { current ->
        val list = current.of(collection)
        if (list.size >= MAX_ITEMS) throw InvalidInput("Liste pleine ($MAX_ITEMS entrées)")
        var fields = normalize(collection, input)
        if (collection === Collection.PRAYERS) {
            val last = list.filter { it["day_code"] == fields["day_code"] }.maxOfOrNull { it.order } ?: 0
            fields = JsonObject(fields + ("sort_order" to JsonPrimitive(last + 1)))
        }
        val item = fields.stamped(current.nextId)
        current.with(collection, list + item, current.nextId + 1) to item
    }

    /** Remplace les champs modifiables ; garde l'identité, l'ordre et la date de création. Une alerte révoquée puis modifiée repart. Null si l'entrée n'existe plus. */
    internal fun replace(collection: Collection, id: Long, input: JsonObject): JsonObject? = edit(collection, id) { old ->
        val kept = old.filterKeys { it in KEPT }
        JsonObject(mapOf("id" to old.getValue("id")) + normalize(collection, input) + kept)
    }

    internal fun edit(collection: Collection, id: Long, transform: (JsonObject) -> JsonObject): JsonObject? = change { current ->
        val old = current.of(collection).firstOrNull { it.id == id } ?: return@change current to null
        val new = transform(old)
        current.with(collection, current.of(collection).map { if (it === old) new else it }) to new
    }

    internal fun delete(collection: Collection, id: Long): Boolean = change { current ->
        val left = current.of(collection).filter { it.id != id }
        if (left.size == current.of(collection).size) current to false else current.with(collection, left) to true
    }

    /** Numérote les offices [ids] dans cet ordre (un appel par type de jour). */
    internal fun reorderPrayers(ids: List<Long>) = change { current ->
        val prayers = current.of(Collection.PRAYERS)
        if (ids.toSet().size != ids.size || !prayers.map { it.id }.containsAll(ids)) throw InvalidInput("ids : liste d'offices périmée")
        val rank = ids.withIndex().associate { (i, id) -> id to i + 1 }
        current.with(
            Collection.PRAYERS,
            prayers.map { p -> rank[p.id]?.let { JsonObject(p + ("sort_order" to JsonPrimitive(it))) } ?: p },
        ) to Unit
    }

    /** Remplace tout, pour une restauration. Un numéro déjà donné ici ne resservira pas. */
    internal fun restore(next: Content) = change { current -> Content(next.items, maxOf(next.nextId, current.nextId), next.importWarnings) to Unit }

    internal fun clearImportWarnings() = change { Content(it.items, it.nextId) to Unit }

    private fun normalize(collection: Collection, input: JsonObject): JsonObject {
        val item = synchronized(Board.ENGINE_LOCK) { collection.normalize(input) }
        val image = item.image
        if (image != null && media?.find(image) == null) throw InvalidInput("image_media_id : image introuvable, renvoyez-la")
        return item
    }

    internal fun hasImage(id: Long): Boolean = media?.find(id) != null

    /** Vérifie et garde une image pour une annonce à venir ou le logo. */
    internal fun saveImage(bytes: ByteArray): Media {
        val store = media ?: throw InvalidInput("image : non prise en charge")
        return store.save(bytes, (content.of(Collection.ANNOUNCEMENTS).mapNotNull { it.image } + listOfNotNull(site().logo)).toSet())
    }

    internal companion object {
        const val MAX_ITEMS = 1000
        private val KEPT = setOf("sort_order", "created_at")
        val JsonObject.order: Int get() = string("sort_order")?.toIntOrNull() ?: 0
    }
}
