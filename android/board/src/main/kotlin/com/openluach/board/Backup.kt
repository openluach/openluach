@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import java.io.ByteArrayOutputStream
import java.io.EOFException
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.security.SecureRandom
import java.util.zip.CRC32
import java.util.zip.Deflater
import java.util.zip.ZipEntry
import java.util.zip.ZipException
import java.util.zip.ZipFile
import java.util.zip.ZipOutputStream
import kotlin.time.Clock
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject

/** Une sauvegarde refusée. [code] est lu par la page d'administration, qui l'explique. */
class BackupRefused(val code: String) : Exception(code)

/**
 * Sauvegarde et restauration du tableau en un seul fichier ; format décrit dans docs/backup-format.md.
 * Ni les appareils associés ni leurs jetons n'y sont.
 *
 * Restaurer remplace tout. L'état d'avant est gardé dans [previous], et la restauration en cours dans
 * [pending] : après une coupure de courant, [resume] la termine au lieu de laisser un mélange.
 */
class Backup(
    private val dir: File,
    private val sites: SiteStore,
    private val contents: ContentStore,
    private val media: MediaStore,
    private val now: () -> Instant = { Clock.System.now() },
) {
    private val incoming = File(dir, "incoming.zip")
    private val previous = File(dir, "previous.zip")
    private val nextPrevious = File(dir, "previous.new")
    private val pending = File(dir, "pending.zip")
    private var incomingId: String? = null

    /** Une entrée laissée de côté, ou reprise sans son image. */
    class Warning(val collection: String, val label: String, val reason: String)

    /** Une sauvegarde lue et entièrement vérifiée. */
    internal class Checked(val createdAt: String, val site: Site, val content: Content, val images: Map<Long, String>, val warnings: List<Warning>) {
        fun toJson(): JsonObject = buildJsonObject {
            put("created_at", createdAt)
            put("name", site.name)
            putJsonObject("counts") { for (collection in Collection.all) put(collection.path, content.of(collection).size) }
            put("images", images.size)
            putJsonArray("warnings") {
                warnings.forEach { w -> addJsonObject { put("collection", w.collection); put("label", w.label); put("reason", w.reason) } }
            }
        }
    }

    // ---- sauvegarder ----

    /** Écrit l'état actuel dans un fichier temporaire, que l'appelant efface. */
    fun export(): File = temporary("export").also { file ->
        try {
            write(file, sites.site, contents.content)
        } catch (e: Exception) {
            file.delete()
            throw e
        }
    }

    private fun temporary(name: String): File {
        dir.mkdirs()
        return File.createTempFile(name, TEMP, dir)
    }

    private fun write(file: File, site: Site, content: Content) {
        val images = (listOfNotNull(site.logo) + content.of(Collection.ANNOUNCEMENTS).mapNotNull { it.image }).distinct().mapNotNull(media::find)
        val manifest = buildJsonObject {
            put("format", FORMAT)
            put("version", VERSION)
            put("created_at", now().toString())
            put("site", site.toJson())
            put("content", JsonObject(Collection.all.associate { it.path to JsonArray(content.of(it)) }))
        }
        FileOutputStream(file).use { out ->
            val zip = ZipOutputStream(out)
            zip.putNextEntry(ZipEntry(MANIFEST))
            zip.write(manifest.toString().toByteArray())
            zip.closeEntry()
            // Déjà compressées.
            zip.setLevel(Deflater.NO_COMPRESSION)
            for (image in images) {
                zip.putNextEntry(ZipEntry(MEDIA + image.name))
                image.inputStream().use { it.copyTo(zip) }
                zip.closeEntry()
            }
            zip.finish()
            out.fd.sync()
        }
    }

    // ---- lire et vérifier ----

    private fun read(file: File): Checked = try {
        ZipFile(file).use(::check)
    } catch (_: ZipException) {
        // Coupé en route, ou tout autre chose qu'une archive.
        throw BackupRefused(DAMAGED)
    } catch (_: EOFException) {
        throw BackupRefused(DAMAGED)
    } catch (_: IllegalArgumentException) {
        throw BackupRefused(DAMAGED)
    }

    private fun check(zip: ZipFile): Checked {
        val entry = zip.getEntry(MANIFEST) ?: throw BackupRefused(NOT_A_BACKUP)
        val text = zip.bytes(entry, MAX_MANIFEST).decodeToString()
        val manifest = runCatching { Json.parseToJsonElement(text) as JsonObject }.getOrElse { throw BackupRefused(DAMAGED) }
        if (manifest.string("format") != FORMAT) throw BackupRefused(NOT_A_BACKUP)
        val version = (manifest["version"] as? JsonPrimitive)?.intOrNull ?: throw BackupRefused(DAMAGED)
        if (version > VERSION) throw BackupRefused(TOO_NEW)
        if (version < 1) throw BackupRefused(DAMAGED)
        val created = manifest.string("created_at")?.takeIf { Instant.parseOrNull(it) != null } ?: throw BackupRefused(DAMAGED)
        var site = runCatching { site(manifest["site"] as JsonObject) }.getOrElse { throw BackupRefused(DAMAGED) }

        val images = mutableMapOf<Long, String>()
        val warnings = mutableListOf<Warning>()
        site.logo?.let { logo ->
            if (!image(zip, logo, images)) {
                site = site.copy(logo = null)
                warnings += Warning("site", site.name, "image_missing")
            }
        }
        val lists = manifest["content"] as? JsonObject ?: throw BackupRefused(DAMAGED)
        val ids = mutableSetOf<Long>()
        val items = Collection.all.associate { collection ->
            // Une version plus ancienne pouvait ne pas connaître cette liste.
            val list = lists[collection.path] ?: JsonArray(emptyList())
            if (list !is JsonArray || list.size > ContentStore.MAX_ITEMS) throw BackupRefused(DAMAGED)
            collection.path to list.mapIndexedNotNull { rank, element ->
                val item = element as? JsonObject ?: throw BackupRefused(DAMAGED)
                val id = (item["id"] as? JsonPrimitive)?.longOrNull?.takeIf { it in 1..MAX_ID && ids.add(it) } ?: throw BackupRefused(DAMAGED)
                item(zip, collection, item, id, rank, images, warnings)
            }
        }
        return Checked(created, site, Content(items, nextId = (ids.maxOrNull() ?: 0) + 1), images, warnings)
    }

    private fun site(json: JsonObject): Site {
        val site = Site.fromJson(json)
        require(site.name.length <= 200)
        // Les mêmes contrôles que pour une saisie ; seul le nom peut encore être vide.
        site.patched(JsonObject(site.toJson() - "name"))
        return site
    }

    /** Vérifie l'image [id] et la note dans [images]. Faux si elle n'est pas dans l'archive. */
    private fun image(zip: ZipFile, id: Long, images: MutableMap<Long, String>): Boolean {
        if (id in images) return true
        val name = listOf("jpg", "png").map { "$MEDIA$id.$it" }.firstOrNull { zip.getEntry(it) != null } ?: return false
        val bytes = zip.bytes(zip.getEntry(name), MediaStore.MAX_BYTES)
        if (runCatching { MediaStore.check(bytes) }.isFailure) throw BackupRefused(DAMAGED)
        images[id] = name
        return true
    }

    /** L'entrée vérifiée comme une saisie, ou null si cette box ne peut pas la reprendre. */
    private fun item(
        zip: ZipFile, collection: Collection, item: JsonObject, id: Long, rank: Int,
        images: MutableMap<Long, String>, warnings: MutableList<Warning>,
    ): JsonObject? {
        fun warn(reason: String) {
            val label = listOf("service", "name", "title", "message", "sponsor_label", "text_md").firstNotNullOfOrNull { item.string(it) }
            warnings += Warning(collection.path, label.orEmpty().take(80), reason)
        }
        var fields = JsonObject(item.filterKeys { it !in STAMPS })
        val image = fields.image
        if (image != null && !image(zip, image, images)) {
            fields = JsonObject(fields + mapOf("image_media_id" to JsonNull, "image_only" to JsonPrimitive(false)))
            warn("image_missing")
        }
        val valid = try {
            synchronized(Board.ENGINE_LOCK) { collection.normalize(fields) }
        } catch (_: InvalidInput) {
            warn("not_supported")
            return null
        }
        fun moment(key: String) = item.string(key)?.takeIf { Instant.parseOrNull(it) != null }?.let(::JsonPrimitive)
        val stamps = buildMap {
            if (collection === Collection.PRAYERS) put("sort_order", JsonPrimitive((item["sort_order"] as? JsonPrimitive)?.intOrNull ?: (rank + 1)))
            put("created_at", moment("created_at") ?: JsonPrimitive(now().toString()))
            // Une alerte arrêtée ne doit pas repartir.
            moment("dismissed_at")?.let { put("dismissed_at", it) }
        }
        return JsonObject(mapOf("id" to JsonPrimitive(id)) + valid + stamps)
    }

    /** Le contenu d'un fichier de l'archive, avec sa somme de contrôle : ZipFile ne la vérifie pas. */
    private fun ZipFile.bytes(entry: ZipEntry, limit: Int): ByteArray {
        val bytes = getInputStream(entry).use { input ->
            val out = ByteArrayOutputStream()
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                // La taille annoncée peut mentir : on compte ce qui sort vraiment.
                if (out.size() + count > limit) throw BackupRefused(DAMAGED)
                out.write(buffer, 0, count)
            }
            out.toByteArray()
        }
        if (CRC32().apply { update(bytes) }.value != entry.crc) throw BackupRefused(DAMAGED)
        return bytes
    }

    // ---- restaurer ----

    /** Où écrire un fichier reçu, avant [receive]. */
    fun upload(): File = temporary("upload")

    /** Vérifie un fichier reçu et le garde en attente d'accord. Rien ne change sur le tableau. */
    @Synchronized
    fun receive(file: File): JsonObject {
        val checked = read(file)
        incomingId = null
        move(file, incoming)
        val id = ByteArray(16).also(SecureRandom()::nextBytes).joinToString("") { "%02x".format(it) }
        incomingId = id
        return JsonObject(mapOf("id" to JsonPrimitive(id)) + checked.toJson())
    }

    /** Remplace tout par le fichier reçu sous ce numéro. Null s'il n'est plus là. */
    @Synchronized
    fun restore(id: String): JsonObject? {
        if (id != incomingId || !incoming.isFile) return null
        incomingId = null
        return replaceWith(incoming).toJson()
    }

    /** Revient à l'état d'avant la dernière restauration ; un second appel la refait. */
    @Synchronized
    fun undo(): JsonObject? = if (previous.isFile) replaceWith(previous).toJson() else null

    /** L'état auquel [undo] reviendrait, ou null. */
    @Synchronized
    fun undoable(): JsonObject? = if (previous.isFile) runCatching { read(previous).toJson() }.getOrNull() else null

    private fun replaceWith(source: File): Checked {
        val checked = read(source)
        val site = sites.site
        val content = contents.content
        try {
            write(nextPrevious, site, content)
            // Une saisie faite sur un autre téléphone pendant ce temps ne serait dans aucun des deux états.
            if (contents.content !== content || sites.site != site) throw BackupRefused(CHANGED)
            move(source, pending)
            move(nextPrevious, previous)
            apply(checked, pending)
        } catch (e: Exception) {
            // Un disque plein, par exemple : on remet ce qui était affiché.
            if (contents.content !== content) runCatching { contents.restore(content) }
            throw e
        } finally {
            nextPrevious.delete()
            pending.delete()
        }
        return checked
    }

    private fun apply(checked: Checked, file: File) {
        val moved = ZipFile(file).use { zip ->
            checked.images.mapValues { (id, name) -> media.restore(id, zip.bytes(zip.getEntry(name), MediaStore.MAX_BYTES)) }
        }
        val announcements = checked.content.of(Collection.ANNOUNCEMENTS).map { item ->
            item.image?.let { JsonObject(item + ("image_media_id" to JsonPrimitive(moved.getValue(it)))) } ?: item
        }
        contents.restore(checked.content.with(Collection.ANNOUNCEMENTS, announcements))
        sites.save(checked.site.copy(logo = checked.site.logo?.let(moved::getValue)))
    }

    /** Au démarrage : termine une restauration coupée par une panne de courant et efface les restes. */
    @Synchronized
    fun resume() {
        if (pending.isFile) {
            if (nextPrevious.isFile) runCatching { move(nextPrevious, previous) }
            runCatching { apply(read(pending), pending) }
            pending.delete()
        }
        nextPrevious.delete()
        incoming.delete()
        dir.listFiles().orEmpty().filter { it.name.endsWith(TEMP) }.forEach { it.delete() }
    }

    private fun move(from: File, to: File) {
        if (!from.renameTo(to)) throw IOException("Impossible d'enregistrer ${to.name}")
    }

    companion object {
        /** À augmenter dès qu'une box plus ancienne ne pourrait pas tout reprendre. Voir docs/backup-format.md. */
        const val VERSION = 3
        const val FORMAT = "openluach-backup"
        const val MANIFEST = "openluach.json"
        const val MEDIA = "media/"

        /** Les images (200 Mo au plus) et le reste. */
        const val MAX_BYTES = 220L * 1024 * 1024
        private const val MAX_MANIFEST = 16 * 1024 * 1024
        private const val MAX_ID = 1L shl 52
        private const val TEMP = ".part"

        const val DAMAGED = "backup_damaged"
        const val NOT_A_BACKUP = "not_a_backup"
        const val TOO_NEW = "backup_too_new"
        const val CHANGED = "changed_meanwhile"

        private val STAMPS = setOf("id", "sort_order", "created_at", "dismissed_at")
    }
}
