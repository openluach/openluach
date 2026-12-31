package com.openluach.board

import com.jewcal.core.app.omerCountHebrew
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.put

/**
 * Un écran du soir : [offsetMin] minutes après son heure, il reste seul pendant [holdMin] minutes (0 = jamais seul),
 * puis passe avec les autres jusqu'à minuit. [full] : sur tout l'écran. [blessing] : avec la bénédiction.
 * [variant] : l'autre usage du texte, « בעומר » pour le Omer, « נר של חנוכה » pour Hanouka.
 */
data class Evening(
    val on: Boolean = true,
    val offsetMin: Int = 0,
    val holdMin: Int = 30,
    val full: Boolean = true,
    val blessing: Boolean = true,
    val variant: Boolean = false,
)

/** Les écrans du Omer et de Hanouka. On compte le Omer à la nuit ; Hanouka se règle sur le coucher du soleil ou la nuit. */
data class Evenings(val omer: Evening = Evening(), val chanukah: Evening = Evening(), val chanukahAtNightfall: Boolean = false) {
    fun toJson(): JsonObject = buildJsonObject {
        put("omer", omer.toJson("baomer"))
        put("chanukah", JsonObject(chanukah.toJson("shel") + ("from" to JsonPrimitive(if (chanukahAtNightfall) NIGHTFALL else SUNSET))))
    }

    private fun Evening.toJson(variantKey: String) = buildJsonObject {
        put("on", on)
        put("offset_min", offsetMin)
        put("hold_min", holdMin)
        put("full", full)
        put("blessing", blessing)
        put(variantKey, variant)
    }

    /** Applique les champs reçus ; tout champ absent garde sa valeur. */
    internal fun patched(element: JsonElement): Evenings {
        val input = element as? JsonObject ?: bad("objet attendu")
        input.keys.firstOrNull { it != "omer" && it != "chanukah" }?.let { bad("$it non pris en charge") }
        val lights = part(input, "chanukah", setOf("shel", "from"))
        val from = lights["from"]?.takeIf { it != JsonNull }?.let { (it as? JsonPrimitive)?.contentOrNull }
        if (from != null && from != SUNSET && from != NIGHTFALL) bad("chanukah.from, $SUNSET ou $NIGHTFALL")
        return Evenings(
            omer = omer.patched(part(input, "omer", setOf("baomer")), "omer", "baomer"),
            chanukah = chanukah.patched(lights, "chanukah", "shel"),
            chanukahAtNightfall = from?.let { it == NIGHTFALL } ?: chanukahAtNightfall,
        )
    }

    private fun part(input: JsonObject, name: String, more: Set<String>): JsonObject {
        val part = input[name]?.takeIf { it != JsonNull } ?: return JsonObject(emptyMap())
        if (part !is JsonObject) bad("$name, objet attendu")
        part.keys.firstOrNull { it !in COMMON && it !in more }?.let { bad("$name.$it non pris en charge") }
        return part
    }

    private fun Evening.patched(input: JsonObject, name: String, variantKey: String): Evening {
        fun value(key: String) = input[key]?.takeIf { it != JsonNull }?.let { it as? JsonPrimitive ?: bad("$name.$key, valeur simple attendue") }
        fun minutes(key: String, max: Int) = value(key)?.let { it.takeIf { n -> !n.isString }?.intOrNull?.takeIf { n -> n in 0..max } ?: bad("$name.$key, de 0 à $max") }
        fun flag(key: String) = value(key)?.let { it.takeIf { b -> !b.isString }?.booleanOrNull ?: bad("$name.$key, vrai ou faux attendu") }
        return Evening(
            on = flag("on") ?: on,
            offsetMin = minutes("offset_min", 120) ?: offsetMin,
            holdMin = minutes("hold_min", 180) ?: holdMin,
            full = flag("full") ?: full,
            blessing = flag("blessing") ?: blessing,
            variant = flag(variantKey) ?: variant,
        )
    }

    companion object {
        private const val SUNSET = "sunset"
        private const val NIGHTFALL = "nightfall"
        private val COMMON = setOf("on", "offset_min", "hold_min", "full", "blessing")
        private fun bad(why: String): Nothing = throw InvalidInput("evenings : $why")

        /** Absents ou abîmés dans le fichier de la box : ceux de départ, sans perdre les autres réglages. */
        internal fun fromFile(element: JsonElement?): Evenings = try {
            element?.let(Evenings()::patched) ?: Evenings()
        } catch (_: InvalidInput) {
            Evenings()
        }
    }
}

/** Les textes dits le soir, toujours en hébreu. */
internal object EveningTexts {
    private const val BLESSED = "ברוך אתה ה׳ אלוקינו מלך העולם"
    const val OMER_BLESSING = "$BLESSED, אשר קדשנו במצוותיו וציוונו על ספירת העומר"

    /** Le compte du jour [day]. */
    fun omer(day: Int, baomer: Boolean): String =
        omerCountHebrew(day).let { if (baomer) it.replace("לעומר", "בעומר") else it }

    /** Trois bénédictions le premier soir, deux ensuite. */
    fun chanukah(candles: Int, shel: Boolean): List<String> = listOfNotNull(
        "$BLESSED, אשר קדשנו במצוותיו וציוונו להדליק נר ${if (shel) "של " else ""}חנוכה",
        "$BLESSED, שעשה ניסים לאבותינו בימים ההם בזמן הזה",
        "$BLESSED, שהחיינו וקיימנו והגיענו לזמן הזה".takeIf { candles == 1 },
    )

    val ORDINALS = listOf("ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שביעי", "שמיני")
}
