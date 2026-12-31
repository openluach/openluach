@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import com.jewcal.core.calendar.Gregorian
import com.jewcal.core.calendar.HebrewDate
import com.jewcal.core.calendar.toFixed
import kotlin.time.Duration.Companion.days
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.datetime.LocalDate
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

/** Une saisie refusée ; le message nomme le champ en cause. */
class InvalidInput(message: String) : Exception(message)

/** Vérifie une valeur reçue et rend celle à enregistrer. Null = champ absent ou JSON null. */
internal typealias Field = (name: String, value: JsonElement?) -> JsonElement

/**
 * Un type de contenu modifiable : ses champs, dans la forme du contrat OpenAPI. C'est aussi la
 * forme enregistrée sur l'appareil.
 */
internal class Collection(val path: String, private val fields: Map<String, Field>, private val check: (JsonObject) -> Unit = {}) {
    /** La saisie vérifiée et complétée. Un champ inconnu est refusé : rien ne se perd en silence. */
    fun normalize(input: JsonObject): JsonObject {
        input.entries.firstOrNull { it.key !in fields && it.value != JsonNull }?.let { throw InvalidInput("${it.key} : champ non pris en charge") }
        return JsonObject(fields.mapValues { (name, field) -> field(name, input[name]?.takeIf { it != JsonNull }) }).also(check)
    }

    companion object {
        val PRAYERS = Collection(
            "prayers",
            mapOf(
                "day_code" to whole(0..9999),
                "service" to text(1..200),
                "is_class" to flag(),
                "minyanim" to list(1..20, ::minyan),
                "rounding" to choice(*names<Rounding5>()),
                "reference_day" to optional(whole(0..6)),
                "valid_from" to optional(::civilDate),
                "valid_to" to optional(::civilDate),
                "rosh_chodesh_only" to flag(),
                "eve" to optional(flag()),
                "weekdays" to optional(list(0..7, whole(0..6))),
                "period" to optional(choice(*names<Period>())),
                "reference_week" to optional(choice(*names<ReferenceWeek>())),
                "description" to text(0..200),
                "teacher" to text(0..200),
                "length_min" to optional(whole(1..600)),
                "days_before" to optional(whole(1..10)),
                "hidden" to switch(),
                "hebrew_from" to optional(::hebrewDate),
                "hebrew_to" to optional(::hebrewDate),
            ),
        ) {
            checkHebrewPeriod(it)
            if (it.string("hebrew_from") != null && (it.string("valid_from") ?: it.string("valid_to")) != null) {
                throw InvalidInput("hebrew_from : pas en même temps que valid_from ou valid_to")
            }
            val times = it.getValue("minyanim").jsonArray.map { time -> time.jsonObject.string("kind") }
            if ("none" in times && times.size > 1) throw InvalidInput("minyanim : un office sans heure n'a qu'un seul horaire")
            if (it.string("reference_week") != null && it.string("reference_day") != null) {
                throw InvalidInput("reference_week : pas en même temps que reference_day")
            }
            val from = it.string("valid_from")
            val to = it.string("valid_to")
            if (from != null && to != null && from > to) throw InvalidInput("valid_to : avant le début")
        }

        val HAZKAROT = Collection(
            "hazkarot",
            mapOf(
                "name" to text(1..200),
                "male" to flag(),
                "parents" to text(0..200),
                "death" to ::deathDate,
                "adar_rule" to choice(*names<AdarRule>()),
                "always_shown" to flag(),
            ),
        )

        val ANNOUNCEMENTS = Collection(
            "announcements",
            mapOf(
                "title" to text(1..200),
                "body_md" to text(0..4000),
                "language" to ::language,
                "start_at" to optional(::instant),
                "end_at" to optional(::instant),
                "priority" to choice("normal", "important", "urgent"),
                "weight" to whole(1..5),
                "image_media_id" to optional(::mediaId),
                "hebrew_from" to optional(::hebrewDate),
                "hebrew_to" to optional(::hebrewDate),
                "yearly" to switch(),
                "weekdays" to optional(list(0..7, whole(0..6))),
                "hours" to optional(::hours),
                "seconds" to optional(whole(5..120)),
                "image_only" to switch(),
                "full" to switch(),
                "exclusive" to switch(),
                "hidden" to switch(),
            ),
            ::checkAnnouncement,
        )

        val ALERTS = Collection(
            "urgent-alerts",
            mapOf(
                "message" to text(1..500),
                "language" to ::language,
                "style" to choice("info", "warning", "critical"),
                "start_at" to ::instant,
                "expires_at" to ::instant,
            ),
        ) { requireAfter("expires_at", it.string("start_at")!!, it.string("expires_at")!!) }

        val HALAKHA = Collection(
            "halakha",
            mapOf(
                "text_md" to text(1..4000),
                "language" to ::language,
                "source_label" to text(0..200),
                "for_date_civil" to optional(::civilDate),
                "for_date_hebrew" to optional(::hebrewDate),
                "recurrence_rule" to optional(::recurrence),
                "priority" to { name, value -> if (value == null) JsonPrimitive(1) else whole(1..99)(name, value) },
            ),
        )

        val EVENTS = Collection(
            "events",
            mapOf(
                "title" to text(1..200),
                "description_md" to text(0..4000),
                "language" to ::language,
                "at_civil_date" to optional(::civilDate),
                "at_hebrew_date" to optional(::hebrewDate),
                "at_time" to optional(::hour),
                "location_label" to text(0..200),
            ),
        ) {
            if ((it.string("at_civil_date") == null) == (it.string("at_hebrew_date") == null)) {
                throw InvalidInput("at_civil_date : une date civile ou une date hébraïque, une seule")
            }
        }

        val SPONSORS = Collection(
            "sponsors",
            mapOf(
                "sponsor_label" to text(1..200),
                "dedication_md" to text(0..4000),
                "valid_date_civil" to optional(::civilDate),
                "valid_date_hebrew" to optional(::hebrewDate),
            ),
        )

        val BULLETINS = listOf(ANNOUNCEMENTS, ALERTS, HALAKHA, EVENTS, SPONSORS)
        val all = listOf(PRAYERS, HAZKAROT) + BULLETINS
    }
}

private fun checkHebrewPeriod(item: JsonObject) {
    val from = item.string("hebrew_from")
    val to = item.string("hebrew_to")
    if ((from != null || to != null) && HebrewPeriod.of(from, to) == null) {
        throw InvalidInput("hebrew_to : début et fin dans l'ordre, tous deux avec ou sans année")
    }
}

private fun checkAnnouncement(item: JsonObject) {
    checkHebrewPeriod(item)
    val yearly = item.getValue("yearly").jsonPrimitive.booleanOrNull == true
    if (item.string("hebrew_from") != null) {
        if (yearly) throw InvalidInput("yearly : une date hébraïque sans année revient déjà tous les ans")
    } else {
        val start = item.string("start_at") ?: throw InvalidInput("start_at : obligatoire")
        val end = item.string("end_at")
        if (end != null) requireAfter("end_at", start, end)
        if (yearly && (end == null || Instant.parse(end) - Instant.parse(start) >= 365.days)) {
            throw InvalidInput("end_at : obligatoire, moins d'un an après le début, pour une annonce de chaque année")
        }
    }
    val weekly = (item["hours"] as? JsonObject)?.string("from_day") != null
    if (weekly && (item["weekdays"] as? JsonArray).orEmpty().isNotEmpty()) throw InvalidInput("weekdays : pas avec hours.from_day")
    if (item.getValue("image_only").jsonPrimitive.booleanOrNull == true && item.string("image_media_id") == null) throw InvalidInput("image_only : sans image")
}

// ---- champs ----

/** Un réglage que les anciennes versions n'envoient pas : absent = faux. */
private fun switch(): Field = { name, value -> if (value == null) JsonPrimitive(false) else flag()(name, value) }

private fun mediaId(name: String, value: JsonElement?): JsonElement =
    JsonPrimitive((value as? JsonPrimitive)?.takeIf { !it.isString }?.longOrNull?.takeIf { it > 0 } ?: bad(name, "numéro d'image attendu"))

private fun hours(name: String, value: JsonElement?): JsonElement {
    val hours = value as? JsonObject ?: bad(name, "objet attendu")
    fun moment(key: String): JsonElement {
        val time = hours[key] as? JsonObject ?: bad("$name.$key", "heure attendue")
        return when (time.string("kind")) {
            "fixed" -> buildJsonObject { put("kind", "fixed"); put("time", hour("$name.$key.time", time["time"])) }
            "relative" -> buildJsonObject {
                put("kind", "relative")
                put("anchor", choice(*(names<Anchor>().filter { it != "last_candle_lighting" }).toTypedArray())("$name.$key.anchor", time["anchor"]))
                put("offset_min", whole(-720..720)("$name.$key.offset_min", time["offset_min"]))
            }
            else -> bad("$name.$key.kind", "fixed ou relative")
        }
    }
    fun day(key: String) = optional(whole(0..6))("$name.$key", hours[key]?.takeIf { it != JsonNull })
    val result = buildJsonObject { put("from", moment("from")); put("to", moment("to")); put("from_day", day("from_day")); put("to_day", day("to_day")) }
    if ((result["from_day"] == JsonNull) != (result["to_day"] == JsonNull)) bad("$name.to_day", "les deux jours vont ensemble")
    if (result["from_day"] == JsonNull && result["from"] == result["to"]) bad("$name.to", "doit différer du début")
    return result
}

private fun bad(name: String, why: String): Nothing = throw InvalidInput("$name : $why")

private fun string(name: String, value: JsonElement?): String =
    (value as? JsonPrimitive)?.takeIf { it.isString }?.content ?: bad(name, "texte attendu")

private inline fun <reified E : Enum<E>> names() = enumValues<E>().map { it.name.lowercase() }.toTypedArray()

/** Texte libre ; absent = vide si la longueur le permet. Les caractères de contrôle sont retirés, sauf le retour à la ligne. */
private fun text(length: IntRange): Field = { name, value ->
    val clean = if (value == null && length.first == 0) "" else string(name, value).filter { it == '\n' || !it.isISOControl() }.trim()
    if (clean.length < length.first) bad(name, "obligatoire")
    if (clean.length > length.last) bad(name, "trop long (${length.last} caractères au plus)")
    JsonPrimitive(clean)
}

private fun whole(range: IntRange): Field = { name, value ->
    val n = (value as? JsonPrimitive)?.takeIf { !it.isString }?.intOrNull ?: bad(name, "nombre entier attendu")
    if (n !in range) bad(name, "entre ${range.first} et ${range.last}")
    JsonPrimitive(n)
}

private fun flag(): Field = { name, value ->
    JsonPrimitive((value as? JsonPrimitive)?.takeIf { !it.isString }?.booleanOrNull ?: bad(name, "vrai ou faux attendu"))
}

private fun choice(vararg values: String): Field = { name, value ->
    val s = string(name, value)
    if (s !in values) bad(name, "valeurs possibles : ${values.joinToString()}")
    JsonPrimitive(s)
}

/** Absent, null ou texte vide = null. */
private fun optional(field: Field): Field = { name, value ->
    if (value == null || (value as? JsonPrimitive)?.contentOrNull?.isEmpty() == true) JsonNull else field(name, value)
}

private fun list(size: IntRange, item: Field): Field = { name, value ->
    val items = value as? JsonArray ?: bad(name, "liste attendue")
    if (items.size !in size) bad(name, "de ${size.first} à ${size.last} éléments")
    JsonArray(items.map { item(name, it) })
}

private fun language(name: String, value: JsonElement?) = choice("he", "fr", "en")(name, value)

private val HOUR = Regex("([01]\\d|2[0-3]):[0-5]\\d")

private fun hour(name: String, value: JsonElement?): JsonElement =
    JsonPrimitive(string(name, value).takeIf { it.matches(HOUR) } ?: bad(name, "heure attendue (HH:MM)"))

private fun civilDate(name: String, value: JsonElement?): JsonElement {
    val s = string(name, value)
    val date = s.takeIf { it.matches(Regex("\\d{4}-\\d{2}-\\d{2}")) }?.let { runCatching { LocalDate.parse(it) }.getOrNull() }
    if (date == null || date.year !in 1900..2200) bad(name, "date attendue (AAAA-MM-JJ)")
    return JsonPrimitive(s)
}

private fun instant(name: String, value: JsonElement?): JsonElement =
    JsonPrimitive((Instant.parseOrNull(string(name, value)) ?: bad(name, "date et heure attendues")).toString())

private fun requireAfter(name: String, start: String, end: String) {
    if (Instant.parse(end) <= Instant.parse(start)) bad(name, "doit venir après le début")
}

private fun hebrewDate(name: String, value: JsonElement?): JsonElement {
    val s = string(name, value)
    if (HebrewDay.parse(s) == null) bad(name, "date hébraïque attendue, comme 5787-Nisan-15 ou Nisan-15")
    return JsonPrimitive(s)
}

private fun recurrence(name: String, value: JsonElement?): JsonElement {
    val s = string(name, value)
    if (Recurrence.weekday(s) == null && s != Recurrence.DAILY) bad(name, "récurrence non prise en charge")
    return JsonPrimitive(s)
}

private fun minyan(name: String, value: JsonElement?): JsonElement {
    val time = value as? JsonObject ?: bad(name, "horaire attendu")
    return when (time.string("kind")) {
        "fixed" -> buildJsonObject {
            put("kind", "fixed")
            put("summer", hour("$name.summer", time["summer"]))
            put("winter", hour("$name.winter", time["winter"]))
        }
        "relative" -> buildJsonObject {
            put("kind", "relative")
            put("anchor", choice(*names<Anchor>())("$name.anchor", time["anchor"]))
            put("offset_min", whole(-720..720)("$name.offset_min", time["offset_min"]))
        }
        "none" -> buildJsonObject { put("kind", "none") }
        else -> bad("$name.kind", "fixed, relative ou none")
    }
}

private fun deathDate(name: String, value: JsonElement?): JsonElement {
    val date = value as? JsonObject ?: bad(name, "date attendue")
    val year = whole(5000..6999)("$name.year", date["year"])
    val month = whole(1..13)("$name.month", date["month"])
    val day = whole(1..30)("$name.day", date["day"])
    return buildJsonObject { put("year", year); put("month", month); put("day", day) }
        .also { json -> if (runCatching { json.toHebrewDate() }.isFailure) bad(name, "ce jour n'existe pas cette année-là") }
}

// ---- lecture et conversion vers les modèles du tableau ----

internal fun JsonObject.string(key: String): String? = (this[key] as? JsonPrimitive)?.contentOrNull
private fun JsonObject.int(key: String): Int? = (this[key] as? JsonPrimitive)?.intOrNull
private fun JsonObject.bool(key: String): Boolean = (this[key] as? JsonPrimitive)?.booleanOrNull == true
private inline fun <reified E : Enum<E>> JsonObject.enum(key: String): E = enumValueOf(string(key)!!.uppercase())

private fun JsonObject.toHebrewDate() = HebrewDate(int("year")!!, int("month")!!, int("day")!!)

internal fun JsonObject.toScheduleEntry(): ScheduleEntry {
    fun day(key: String) = string(key)?.let { LocalDate.parse(it).toFixed() }
    val from = day("valid_from")
    val to = day("valid_to")
    return ScheduleEntry(
        dayCode = int("day_code")!!,
        service = string("service")!!,
        order = int("sort_order") ?: 0,
        minyanim = getValue("minyanim").jsonArray.map { it.jsonObject }.map {
            when (it.string("kind")) {
                "fixed" -> FixedTime(it.string("summer")!!, it.string("winter")!!)
                "none" -> NoTime
                else -> RelativeTime(it.enum("anchor"), it.int("offset_min")!!)
            }
        },
        referenceDay = int("reference_day"),
        rounding = enum("rounding"),
        isClass = bool("is_class"),
        validDays = if (from == null && to == null) null else (from ?: Int.MIN_VALUE)..(to ?: Int.MAX_VALUE),
        roshChodeshOnly = bool("rosh_chodesh_only"),
        eve = (this["eve"] as? JsonPrimitive)?.booleanOrNull,
        weekdays = (this["weekdays"] as? JsonArray).orEmpty().map { it.jsonPrimitive.content.toInt() }.toSet(),
        period = string("period")?.let { enum<Period>("period") },
        referenceWeek = string("reference_week")?.let { enum<ReferenceWeek>("reference_week") },
        description = string("description").orEmpty(),
        lengthMinutes = int("length_min"),
        daysBefore = int("days_before"),
        hidden = bool("hidden"),
        hebrewPeriod = HebrewPeriod.of(string("hebrew_from"), string("hebrew_to")),
        teacher = string("teacher").orEmpty(),
    )
}

internal fun ScheduleEntry.toJson(): JsonObject = buildJsonObject {
    fun date(fixed: Int?) = fixed?.takeIf { it != Int.MIN_VALUE && it != Int.MAX_VALUE }?.let { Gregorian.fromFixed(it).toString() }
    put("day_code", dayCode)
    put("service", service)
    put("sort_order", order)
    put("is_class", isClass)
    put(
        "minyanim",
        JsonArray(
            minyanim.map { time ->
                buildJsonObject {
                    when (time) {
                        is FixedTime -> { put("kind", "fixed"); put("summer", time.summer); put("winter", time.winter) }
                        NoTime -> put("kind", "none")
                        is RelativeTime -> { put("kind", "relative"); put("anchor", time.anchor.name.lowercase()); put("offset_min", time.offsetMinutes) }
                    }
                }
            },
        ),
    )
    put("rounding", rounding.name.lowercase())
    put("reference_day", referenceDay)
    put("valid_from", date(validDays?.first))
    put("valid_to", date(validDays?.last))
    put("rosh_chodesh_only", roshChodeshOnly)
    put("eve", eve)
    put("weekdays", if (weekdays.isEmpty()) JsonNull else JsonArray(weekdays.sorted().map(::JsonPrimitive)))
    put("period", period?.name?.lowercase())
    put("reference_week", referenceWeek?.name?.lowercase())
    put("description", description)
    put("teacher", teacher)
    put("length_min", lengthMinutes)
    put("days_before", daysBefore)
    put("hidden", hidden)
    put("hebrew_from", hebrewPeriod?.from?.toString())
    put("hebrew_to", hebrewPeriod?.to?.toString())
}

internal fun JsonObject.toMemorial() = Memorial(
    name = string("name")!!,
    male = bool("male"),
    death = getValue("death").jsonObject.toHebrewDate(),
    alwaysShown = bool("always_shown"),
    parents = string("parents").orEmpty(),
    adar = enum("adar_rule"),
)

internal fun Memorial.toJson(): JsonObject = buildJsonObject {
    put("name", name)
    put("male", male)
    put("parents", parents)
    put("death", buildJsonObject { put("year", death.year); put("month", death.month); put("day", death.day) })
    put("adar_rule", adar.name.lowercase())
    put("always_shown", alwaysShown)
}

internal val JsonObject.id: Long get() = getValue("id").jsonPrimitive.content.toLong()
internal val JsonObject.image: Long? get() = string("image_media_id")?.toLongOrNull()
