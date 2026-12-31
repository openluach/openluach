package com.openluach.board

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray

/** Un écran de la rotation. [full] ne sert qu'au modèle « mixed » : il prend alors toute la place. */
data class LayoutScreen(val type: String, val on: Boolean = true, val seconds: Int = 12, val full: Boolean = false)

/**
 * La mise en page du tableau. « right » et « left » sont les vrais côtés de l'écran, quelle que soit la langue.
 * Un contenu posé dans une zone fixe n'est pas répété dans la rotation : c'est l'écran qui applique cette règle.
 */
data class Layout(
    val mode: String = "panels",
    val right: String = "weekday",
    val left: String = "shabbat",
    val bottom: String = "day_times",
    val countdown: Boolean = true,
    /** Le bandeau du prochain office, toujours visible. */
    val nextService: Boolean = true,
    val screens: List<LayoutScreen> = DEFAULT_SCREENS,
) {
    fun toJson(): JsonObject = buildJsonObject {
        put("mode", mode)
        put("right", right)
        put("left", left)
        put("bottom", bottom)
        put("countdown", countdown)
        put("next_service", nextService)
        putJsonArray("screens") {
            for (screen in screens) add(buildJsonObject {
                put("type", screen.type)
                put("on", screen.on)
                put("seconds", screen.seconds)
                put("full", screen.full)
            })
        }
    }

    /** Applique les champs reçus. Un champ absent garde sa valeur ; « screens » se remplace en entier. */
    internal fun patched(element: JsonElement): Layout {
        val input = element as? JsonObject ?: bad("objet attendu")
        input.keys.firstOrNull { it !in KEYS }?.let { bad("$it non pris en charge") }
        fun choice(key: String, values: List<String>) = input[key]?.takeIf { it != JsonNull }?.let {
            (it as? JsonPrimitive)?.takeIf { p -> p.isString && p.content in values }?.content ?: bad("$key, valeurs possibles : ${values.joinToString()}")
        }
        val next = Layout(
            mode = choice("mode", MODES) ?: mode,
            right = choice("right", SIDES) ?: right,
            left = choice("left", SIDES) ?: left,
            bottom = choice("bottom", BOTTOMS) ?: bottom,
            countdown = input["countdown"]?.takeIf { it != JsonNull }?.let { flag(it, "countdown") } ?: countdown,
            nextService = input["next_service"]?.takeIf { it != JsonNull }?.let { flag(it, "next_service") } ?: nextService,
            screens = input["screens"]?.takeIf { it != JsonNull }?.let(::screens) ?: screens,
        )
        val zones = listOf(next.right, next.left, next.bottom).filter { it != NONE }
        if (zones.distinct().size != zones.size) bad("un même contenu ne peut pas occuper deux zones")
        return next
    }

    private fun screens(element: JsonElement): List<LayoutScreen> {
        val list = (element as? JsonArray ?: bad("screens, liste attendue")).map { item ->
            val screen = item as? JsonObject ?: bad("screens, objets attendus")
            screen.keys.firstOrNull { it !in SCREEN_KEYS }?.let { bad("$it non pris en charge") }
            LayoutScreen(
                type = (screen["type"] as? JsonPrimitive)?.takeIf { it.isString && it.content in TYPES }?.content
                    ?: bad("type d'écran, valeurs possibles : ${TYPES.joinToString()}"),
                on = flag(screen["on"], "on"),
                seconds = (screen["seconds"] as? JsonPrimitive)?.takeIf { !it.isString }?.intOrNull?.takeIf { it in SECONDS }
                    ?: bad("seconds, entier de ${SECONDS.first} à ${SECONDS.last} attendu"),
                full = flag(screen["full"], "full"),
            )
        }
        if (list.size != TYPES.size || list.map { it.type }.toSet() != TYPES.toSet()) bad("screens doit contenir chaque écran une seule fois")
        if (list.none { it.on }) bad("au moins un écran doit rester actif")
        return list
    }

    companion object {
        const val NONE = "none"
        val MODES = listOf("panels", "full", "mixed")
        val SIDES = listOf(NONE, "weekday", "shabbat", "day_times", "memorials", "announcements", "classes")
        val BOTTOMS = listOf(NONE, "day_times", "holy_times")
        val SECONDS = 5..120

        /** Dans l'ordre d'affichage de départ. Les mêmes que web/display/src/core/layout.ts ; un test le vérifie. */
        val TYPES = listOf(
            "occasion", "weekday", "shabbat", "day_times", "memorials", "holy_times",
            "announcements", "events", "halakha", "sponsors", "classes",
        )
        private val DEFAULT_SCREENS = TYPES.map { LayoutScreen(it, full = it == "occasion" || it == "announcements") }
        private val KEYS = setOf("mode", "right", "left", "bottom", "countdown", "next_service", "screens")
        private val SCREEN_KEYS = setOf("type", "on", "seconds", "full")

        private fun bad(why: String): Nothing = throw InvalidInput("layout : $why")
        private fun flag(element: JsonElement?, key: String): Boolean =
            (element as? JsonPrimitive)?.takeIf { !it.isString }?.booleanOrNull ?: bad("$key, vrai ou faux attendu")

        /**
         * Relit le fichier de la box. Une mise en page absente ou abîmée ne doit pas faire perdre les autres
         * réglages : on revient à celle de départ. Un écran ajouté par une mise à jour vient à la fin.
         */
        internal fun fromFile(element: JsonElement?): Layout = try {
            val json = element as? JsonObject
            val saved = json?.get("screens") as? JsonArray
            if (json == null) Layout()
            else if (saved == null) Layout().patched(json)
            else {
                val known = saved.filter { ((it as? JsonObject)?.get("type") as? JsonPrimitive)?.content in TYPES }
                val present = known.map { ((it as JsonObject).getValue("type") as JsonPrimitive).content }
                val added = (Layout().toJson().getValue("screens") as JsonArray).filterIndexed { i, _ -> TYPES[i] !in present }
                Layout().patched(JsonObject(json + ("screens" to JsonArray(known + added))))
            }
        } catch (_: InvalidInput) {
            Layout()
        }
    }
}
