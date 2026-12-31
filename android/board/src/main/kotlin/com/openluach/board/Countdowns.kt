package com.openluach.board

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.put

/**
 * Un compte à rebours : il entre dans la rotation [startMin] minutes avant l'heure, reste seul à l'écran
 * à partir de [holdMin] minutes avant, et s'en va [afterMin] minutes après. [full] : sur tout l'écran.
 */
data class Countdown(val on: Boolean, val startMin: Int = 10, val holdMin: Int = 5, val afterMin: Int, val full: Boolean = true) {
    internal fun toJson(vararg more: Pair<String, Boolean>): JsonObject = buildJsonObject {
        put("on", on)
        put("start_min", startMin)
        put("hold_min", holdMin)
        put("after_min", afterMin)
        put("full", full)
        more.forEach { (key, value) -> put(key, value) }
    }
}

/** Les écrans « netz » et « fin du temps du Chema ». Réglages de départ : ceux de l'ancien tableau. */
data class Countdowns(
    val netz: Countdown = Countdown(on = true, afterMin = 2),
    /** Le lever calculé avec l'altitude, au lieu du niveau de la mer. */
    val netzVisible: Boolean = false,
    val shma: Countdown = Countdown(on = true, afterMin = 4),
    val shmaMga: Boolean = true,
    val shmaGra: Boolean = false,
) {
    fun toJson(): JsonObject = buildJsonObject {
        put("netz", netz.toJson("visible" to netzVisible))
        put("shma", shma.toJson("mga" to shmaMga, "gra" to shmaGra))
    }

    /** Applique les champs reçus ; tout champ absent garde sa valeur. */
    internal fun patched(element: JsonElement): Countdowns {
        val input = element as? JsonObject ?: bad("objet attendu")
        input.keys.firstOrNull { it != "netz" && it != "shma" }?.let { bad("$it non pris en charge") }
        val sun = part(input, "netz", setOf("visible"))
        val prayer = part(input, "shma", setOf("mga", "gra"))
        val next = Countdowns(
            netz = netz.patched(sun, "netz"),
            netzVisible = sun.flag("visible") ?: netzVisible,
            shma = shma.patched(prayer, "shma"),
            shmaMga = prayer.flag("mga") ?: shmaMga,
            shmaGra = prayer.flag("gra") ?: shmaGra,
        )
        if (next.shma.on && !next.shmaMga && !next.shmaGra) bad("shma, choisir au moins un avis")
        return next
    }

    private fun part(input: JsonObject, name: String, more: Set<String>): JsonObject {
        val part = input[name]?.takeIf { it != JsonNull } ?: return JsonObject(emptyMap())
        if (part !is JsonObject) bad("$name, objet attendu")
        part.keys.firstOrNull { it !in COMMON && it !in more }?.let { bad("$name.$it non pris en charge") }
        return part
    }

    private fun Countdown.patched(input: JsonObject, name: String): Countdown {
        fun minutes(key: String, range: IntRange) = input[key]?.takeIf { it != JsonNull }?.let {
            (it as? JsonPrimitive)?.takeIf { n -> !n.isString }?.intOrNull?.takeIf { n -> n in range } ?: bad("$name.$key, de ${range.first} à ${range.last}")
        }
        val next = Countdown(
            on = input.flag("on") ?: on,
            startMin = minutes("start_min", 1..60) ?: startMin,
            holdMin = minutes("hold_min", 0..60) ?: holdMin,
            afterMin = minutes("after_min", 0..30) ?: afterMin,
            full = input.flag("full") ?: full,
        )
        if (next.holdMin > next.startMin) bad("$name.hold_min, pas plus que start_min")
        return next
    }

    private fun JsonObject.flag(key: String): Boolean? = this[key]?.takeIf { it != JsonNull }?.let {
        (it as? JsonPrimitive)?.takeIf { b -> !b.isString }?.booleanOrNull ?: bad("$key, vrai ou faux attendu")
    }

    companion object {
        private val COMMON = setOf("on", "start_min", "hold_min", "after_min", "full")
        private fun bad(why: String): Nothing = throw InvalidInput("countdowns : $why")

        /** Absents ou abîmés dans le fichier de la box : ceux de départ, sans perdre les autres réglages. */
        internal fun fromFile(element: JsonElement?): Countdowns = try {
            element?.let(Countdowns()::patched) ?: Countdowns()
        } catch (_: InvalidInput) {
            Countdowns()
        }
    }
}
