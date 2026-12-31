@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import com.jewcal.core.calendar.toFixed
import com.jewcal.core.i18n.Lang
import com.jewcal.core.places.Cities
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** Ce qu'un tableau de l'ancien service contient, converti pour la box. */
data class ImportResult(
    val site: Site,
    val schedule: List<ScheduleEntry>,
    val memorials: List<Memorial>,
    val warnings: List<String>,
)

/**
 * Lit la configuration d'un tableau au format de l'ancien service (l-n.co.il, `/api/board/{id}`)
 * et la convertit vers le modèle de la box. Toute entrée illisible est ignorée et signalée.
 * Ne touche à aucune donnée personnelle au-delà des noms déjà affichés publiquement.
 */
object LnImport {
    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    fun parse(text: String, fallback: Site): ImportResult {
        val root = json.parseToJsonElement(text)
        val screens = (root as? JsonArray).orEmpty().mapNotNull { it as? JsonObject }
        val warnings = mutableListOf<String>()

        val site = importSite(screens, fallback, warnings)
        val schedule = screens.firstOrNull { it.str("type") in setOf("mixed", "prayer") }
            ?.let { importSchedule(it, TimeZone.of(site.timeZone), warnings) } ?: emptyList()
        val memorials = screens.firstOrNull { it.str("type") == "rip" }
            ?.let { importMemorials(it, warnings) } ?: emptyList()
        return ImportResult(site, schedule, memorials, warnings)
    }

    private fun importSite(screens: List<JsonObject>, fallback: Site, warnings: MutableList<String>): Site {
        val general = screens.firstOrNull { "general_setting" in it }?.get("general_setting")
        val settings = when (general) {
            is JsonObject -> general
            is JsonPrimitive -> runCatching { json.parseToJsonElement(general.content).jsonObject }.getOrNull()
            else -> null
        } ?: return fallback.also { warnings += "Réglages généraux absents : valeurs par défaut." }

        val cityName = settings.str("city") ?: settings.str("name")
        val city = cityName?.let { name -> Cities.all.firstOrNull { it.names[Lang.HE] == name } }
        var site = city?.let { fallback.inCity(it) } ?: fallback
        settings.str("name")?.let { site = site.copy(name = it) }
        settings.str("constTextTopTitle")?.takeIf { it.isNotBlank() }?.let { site = site.copy(name = it) }
        settings.int("shabat_min_befor_sunset")?.let { site = site.copy(candleMinutes = it) }
        settings.str("language")?.let { site = site.copy(language = if (it == "hebrew") "he" else it.take(2)) }
        if (city == null) warnings += "Ville « $cityName » inconnue : réglez-la à la main."
        return site
    }

    private fun importSchedule(screen: JsonObject, zone: TimeZone, warnings: MutableList<String>): List<ScheduleEntry> {
        val data = screen["data"]?.jsonArray.orEmpty().mapNotNull { it as? JsonObject }
        val entries = mutableListOf<ScheduleEntry>()
        for ((i, e) in data.withIndex()) {
            val pray = e["pray"] as? JsonObject
            val service = (pray?.str("label") ?: e.str("nameShior"))?.trim()?.takeIf { it.isNotEmpty() } ?: continue
            val dayCode = ((e["type"] ?: e["selectedType"]) as? JsonObject)?.int("code") ?: DayTypes.WEEKDAY
            if (dayCode > DayTypes.SHABBAT && dayCode !in DayTypes.special) warnings += "Office « $service » : type de jour $dayCode inconnu, gardé mais pas affiché."
            val minyanim = if (e.flag("isTfilaWithoutTime") || e.flag("isShiorWithoutTime")) listOf(NoTime) else timesOf(e).mapNotNull { spec(it, service, warnings) }
            if (minyanim.isEmpty()) continue
            val ranged = (e["moreSetting"] as? JsonObject)?.int("byRange") == 1
            val validDays = if (ranged) validDays(e, zone) else null
            if (ranged && validDays == null) {
                warnings += "Office « $service » : période illisible, ignoré."
                continue
            }
            // L'ancien formulaire enregistre toujours un jour de référence, mais ne le montre que pour ces types de jour.
            val spansWeek = dayCode in DayTypes.spansWeek
            val prayCode = pray?.str("code")
            entries += ScheduleEntry(
                dayCode = dayCode,
                service = service.take(200),
                order = e.int("order") ?: i,
                minyanim = minyanim,
                referenceDay = if (spansWeek) referenceDay(e) else null,
                referenceWeek = if (spansWeek) referenceWeek(e) else null,
                rounding = rounding(e),
                isClass = e.str("screen_type") == "lessons" || pray == null || "שיעור" in service,
                validDays = validDays,
                roshChodeshOnly = prayCode == "1_6",
                eve = when {
                    dayCode == DayTypes.WEEKDAY -> null
                    e.flag("is_erev_hag") || (dayCode == DayTypes.SHABBAT && referenceDay(e) == 5) -> true
                    prayCode == null || prayCode.endsWith("_100") -> null // nom libre : deviné
                    else -> if ("is_erev_hag" in e) false else null
                },
                weekdays = when (prayCode) {
                    "1_4" -> setOf(1, 4)
                    "1_5" -> setOf(5)
                    "1_7" -> setOf(0)
                    else -> weekdays(e)
                },
                period = if (prayCode == "1_9") Period.TEN_DAYS else null,
                description = e.str("tfila_description").orEmpty().trim().take(200),
                teacher = e.str("nameRav").orEmpty().trim().take(200),
                lengthMinutes = (e["Plength"] ?: e["Llength"])?.let { intOrText(it) }?.takeIf { it in 1..600 },
                daysBefore = if (dayCode in DayTypes.special) (e["beforHag"] as? JsonObject)?.int("day")?.coerceIn(1, 10) else null,
                hidden = e.str("show_on_luach") == "false" || e.str("show_on_board") == "false",
            )
        }
        return entries
    }

    private fun JsonObject.flag(key: String) = str(key) == "true"

    /** Les jours cochés d'un cours, 1 = dimanche. */
    private fun weekdays(entry: JsonObject): Set<Int> =
        (entry["days"] as? JsonArray).orEmpty().mapNotNull { it as? JsonObject }
            .filter { it.flag("checked") }.mapNotNull { it.int("day") }.filter { it in 1..7 }.map { it - 1 }.toSet()

    private fun referenceWeek(entry: JsonObject): ReferenceWeek? = when ((entry["orderTimeBy"] as? JsonObject)?.str("day")) {
        "early" -> ReferenceWeek.EARLIEST
        "late" -> ReferenceWeek.LATEST
        else -> null
    }

    private fun validDays(entry: JsonObject, zone: TimeZone): IntRange? {
        val range = entry["moreSetting"] as? JsonObject ?: return null
        fun day(key: String) = range.str(key)?.let { text ->
            runCatching { Instant.parse(text).toLocalDateTime(zone).date.toFixed() }.getOrNull()
        }
        return (day("beginDate") ?: return null)..(day("endDate") ?: return null)
    }

    private fun timesOf(entry: JsonObject): List<JsonObject> = when (val t = entry["times"]) {
        is JsonArray -> t.mapNotNull { it as? JsonObject }
        is JsonObject -> listOf(t)
        else -> emptyList()
    }

    private fun spec(time: JsonObject, service: String, warnings: MutableList<String>): TimeSpec? {
        val summer = time.str("summer")
        val winter = time.str("winter")
        if (summer != null || winter != null) {
            val s = summer ?: winter ?: return null
            return FixedTime(summer = hhmm(s), winter = hhmm(winter ?: s))
        }
        val code = time.str("code") ?: return null
        val anchor = when (code) {
            "amudHshachar" -> Anchor.ALOT
            "talit_tfilin" -> Anchor.MISHEYAKIR
            "sunrise" -> Anchor.SUNRISE
            "ks_mga" -> Anchor.SHMA_MGA
            "ks_gra", "shma_gra" -> Anchor.SHMA_GRA
            "tfila_mga" -> Anchor.TFILA_MGA
            "tfila_gra" -> Anchor.TFILA_GRA
            "halfDay" -> Anchor.CHATZOT
            "bigMincha" -> Anchor.MINCHA_GEDOLA
            "smallMincha" -> Anchor.MINCHA_KETANA
            "plagMinha" -> Anchor.PLAG
            "sunset" -> Anchor.SUNSET
            "showStar", "exitShabat", "exitHag" -> Anchor.NIGHTFALL
            "rabbeinuTam", "rabbeinuTamHag" -> Anchor.TZEIT_72
            "halfNight" -> Anchor.CHATZOT_NIGHT
            "enterShabat", "enterHag" -> Anchor.CANDLE_LIGHTING
            "lastShabat" -> Anchor.LAST_CANDLE_LIGHTING
            "tfilaWithoutTime" -> return NoTime
            else -> {
                warnings += "Office « $service » : zman inconnu « $code », ignoré."
                return null
            }
        }
        val offset = time["cal"]?.let { intOrText(it) } ?: 0
        return RelativeTime(anchor, offset)
    }

    private fun referenceDay(entry: JsonObject): Int? {
        val day = (entry["orderTimeBy"] as? JsonObject)?.get("day") ?: return null
        val n = intOrText(day) ?: return null // "no" → null
        return (n - 1).coerceIn(0, 6) // 1=dimanche … 7=chabbat  →  0..6
    }

    private fun rounding(entry: JsonObject): Rounding5 = when ((entry["roundingTime"] as? JsonObject)?.str("code")) {
        "5-up" -> Rounding5.UP
        "5-down" -> Rounding5.DOWN
        "closer" -> Rounding5.CLOSEST
        else -> Rounding5.NONE
    }

    private fun importMemorials(screen: JsonObject, warnings: MutableList<String>): List<Memorial> {
        val data = screen["data"]?.jsonArray.orEmpty().mapNotNull { it as? JsonObject }
        val adar = (screen["dataForMixed"] as? JsonObject)?.str("selectAdar")?.trim('\'')
        if (adar != null && adar != "adar1" && adar != "adar2") {
            warnings += "Hazkarot : choix d'Adar « $adar » inconnu, Adar I utilisé."
        }
        return data.mapNotNull { e ->
            val name = e.str("name") ?: return@mapNotNull null
            val hebText = e.str("hebrew_deathDate")
            val death = hebText?.let { HebrewDateParser.parse(it) }
            if (death == null) {
                warnings += "Hazkara « $name » : date « $hebText » illisible, ignorée."
                return@mapNotNull null
            }
            Memorial(
                name = name,
                male = (e["gender"] as? JsonObject)?.str("gender") != "female",
                death = death,
                alwaysShown = e["mix_always"]?.jsonPrimitive?.contentOrNull == "true",
                parents = e.str("mam_name").orEmpty().trim(),
                adar = if (adar == "adar2") AdarRule.SECOND else AdarRule.FIRST,
            )
        }
    }

    // ---- aides de lecture JSON ----
    private fun JsonObject.str(key: String): String? = (this[key] as? JsonPrimitive)?.contentOrNull?.takeIf { it != "null" }
    private fun JsonObject.int(key: String): Int? = this[key]?.let { intOrText(it) }
    private fun intOrText(e: JsonElement): Int? {
        val p = e as? JsonPrimitive ?: return null
        p.intOrNull?.let { return it }
        val t = p.contentOrNull?.trim()?.removePrefix("+") ?: return null
        return t.toIntOrNull()
    }
    private fun hhmm(t: String): String {
        val (h, m) = (t.split(":") + "0").let { it[0] to it[1] }
        return "${h.trim().padStart(2, '0')}:${m.trim().padStart(2, '0')}"
    }
}
