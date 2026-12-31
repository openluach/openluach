@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import com.jewcal.core.calendar.Gregorian
import com.jewcal.core.calendar.HebrewCalendar
import com.jewcal.core.calendar.HebrewDate
import com.jewcal.core.calendar.Weekday
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.intOrNull

/** Un jour hébraïque « 5787-Nisan-15 », ou « Nisan-15 » tous les ans. */
data class HebrewDay(val year: Int?, val month: String, val day: Int) {
    fun matches(fixed: Int): Boolean {
        val date = HebrewDate.fromFixed(fixed)
        if (isIn(date)) return day == date.day
        // Chaque année, le 30 d'un mois qui n'a que 29 jours se reporte au lendemain, le 1er du mois suivant.
        if (year != null || day != 30 || date.day != 1) return false
        val eve = HebrewDate.fromFixed(fixed - 1)
        return eve.day == 29 && isIn(eve)
    }

    private fun isIn(date: HebrewDate): Boolean = (year == null || year == date.year) && date.month == number(date.year)

    /** Ce jour dans l'année [target], quelle que soit [year]. */
    internal fun inYear(target: Int): Int {
        val month = number(target)
        return if (day <= HebrewCalendar.daysInMonth(month, target)) HebrewDate(target, month, day).toFixed() else HebrewDate(target, month, day - 1).toFixed() + 1
    }

    /** Les années de 12 mois n'ont qu'un Adar. « Adar » sans précision tombe en Adar II les autres années, comme Pourim. */
    private fun number(year: Int): Int = when (month) {
        "Adar", "Adar II" -> if (HebrewCalendar.isLeapYear(year)) 13 else 12
        "Adar I" -> 12
        else -> MONTHS.indexOf(month) + 1
    }

    /** Faux pour un jour qui ne viendra jamais, comme le 30 Iyyar ou Adar II une année de 12 mois. */
    private fun exists(): Boolean {
        if (day !in 1..30) return false
        val wanted: Int = year ?: return day < 30 || month in LONG_MONTHS
        if (wanted !in 5000..6999 || (month in setOf("Adar I", "Adar II") && !HebrewCalendar.isLeapYear(wanted))) return false
        return runCatching { HebrewDate(wanted, number(wanted), day) }.isSuccess
    }

    override fun toString() = listOfNotNull(year?.toString(), month, day.toString()).joinToString("-")

    companion object {
        private val MONTHS = listOf("Nisan", "Iyyar", "Sivan", "Tamuz", "Av", "Elul", "Tishrei", "Cheshvan", "Kislev", "Tevet", "Sh'vat")
        private val LONG_MONTHS = setOf("Nisan", "Sivan", "Av", "Tishrei", "Cheshvan", "Kislev", "Sh'vat", "Adar I")
        private val FORMAT = Regex("(?:(\\d{4})-)?([A-Za-z' ]+)-(\\d{1,2})")

        fun parse(text: String): HebrewDay? {
            val (year, month, day) = FORMAT.matchEntire(text)?.destructured ?: return null
            if (month !in MONTHS && month !in setOf("Adar", "Adar I", "Adar II")) return null
            return HebrewDay(year.toIntOrNull(), month, day.toInt()).takeIf { it.exists() }
        }
    }
}

/** Du jour [from] au jour [to] compris : une fois si les deux ont une année, sinon tous les ans. */
data class HebrewPeriod(val from: HebrewDay, val to: HebrewDay) {
    fun covers(fixed: Int): Boolean {
        if (from.year != null && to.year != null) return fixed in from.inYear(from.year)..to.inYear(to.year)
        val year = HebrewDate.fromFixed(fixed).year
        return (year - 1..year).any { first ->
            val start = from.inYear(first)
            // « Eloul 1 – Tichri 10 » finit l'année suivante.
            val end = to.inYear(first).takeIf { it >= start } ?: to.inYear(first + 1)
            fixed in start..end
        }
    }

    companion object {
        /** Null si l'une des dates manque ou n'a pas de sens. */
        fun of(from: String?, to: String?): HebrewPeriod? {
            val first = from?.let(HebrewDay::parse) ?: return null
            val last = to?.let(HebrewDay::parse) ?: return null
            if ((first.year == null) != (last.year == null)) return null
            if (first.year != null && last.year != null && last.inYear(last.year) < first.inYear(first.year)) return null
            return HebrewPeriod(first, last)
        }
    }
}

/** Les deux récurrences prises en charge, écrites comme dans un calendrier (RRULE). */
internal object Recurrence {
    const val DAILY = "FREQ=DAILY"
    private const val WEEKLY = "FREQ=WEEKLY;BYDAY="
    private val DAYS = listOf("SU", "MO", "TU", "WE", "TH", "FR", "SA")

    /** 0 = dimanche … 6 = Chabbat, ou null si ce n'est pas une règle hebdomadaire. */
    fun weekday(rule: String): Int? =
        if (rule.startsWith(WEEKLY)) DAYS.indexOf(rule.removePrefix(WEEKLY)).takeIf { it >= 0 } else null

    fun matches(rule: String, fixed: Int): Boolean = rule == DAILY || weekday(rule) == Weekday.of(fixed)
}

/** Annonces, alertes, halakha, événements et sponsors : ce qu'il faut montrer à un instant donné. */
class Bulletins internal constructor(private val items: Map<String, List<JsonObject>>) {

    /** Par nom de liste de l'API d'affichage. [civil] : jour civil ; [jewish] : jour juif, qui commence au coucher du soleil. */
    internal fun active(now: Instant, civil: Int, jewish: Int, timing: AnnouncementTiming): Map<String, JsonArray> {
        fun of(collection: Collection) = items[collection.path].orEmpty()
        fun JsonObject.isOn(civilKey: String, hebrewKey: String): Boolean {
            val date = string(civilKey)
            val hebrew = string(hebrewKey)
            return date == Gregorian.fromFixed(civil).toString() || hebrew?.let(HebrewDay::parse)?.matches(jewish) == true
        }
        return mapOf(
            "announcements" to of(Collection.ANNOUNCEMENTS)
                .filter { timing.isOn(it, now, civil, jewish) }
                .sortedWith(rank("priority", "urgent", "important").thenByDescending { it.number("weight") }.thenByDescending { it.string("start_at") }),
            "alerts" to of(Collection.ALERTS)
                .filter { it.string("dismissed_at") == null && it.covers(now, "expires_at") }
                .sortedWith(rank("style", "critical", "warning").thenByDescending { it.string("start_at") }),
            "halakha" to of(Collection.HALAKHA)
                .filter { h ->
                    val rule = h.string("recurrence_rule")
                    val always = rule == null && h.string("for_date_civil") == null && h.string("for_date_hebrew") == null
                    always || h.isOn("for_date_civil", "for_date_hebrew") || rule?.let { Recurrence.matches(it, jewish) } == true
                }
                .sortedBy { it.number("priority") },
            "events" to of(Collection.EVENTS).mapNotNull { event -> event.day(civil, timing)?.let { it to event } }
                .sortedWith(compareBy({ it.first }, { it.second.string("at_time").orEmpty() }))
                // L'écran montre la date civile, aussi pour un événement fixé par sa date hébraïque.
                .map { (day, event) -> JsonObject(event + ("at_civil_date" to JsonPrimitive(Gregorian.fromFixed(day).toString()))) },
            "sponsors" to of(Collection.SPONSORS).filter {
                (it.string("valid_date_civil") == null && it.string("valid_date_hebrew") == null) || it.isOn("valid_date_civil", "valid_date_hebrew")
            },
        ).mapValues { JsonArray(it.value) }
    }

    private fun JsonObject.covers(now: Instant, endKey: String): Boolean {
        val start = string("start_at")?.let(Instant::parseOrNull) ?: return false
        val end = string(endKey)?.let(Instant::parseOrNull)
        return start <= now && (end == null || now < end)
    }

    /** Le jour de l'événement s'il tombe dans les sept jours qui viennent. */
    private fun JsonObject.day(civil: Int, timing: AnnouncementTiming): Int? {
        val date = string("at_civil_date")
        val hebrew = string("at_hebrew_date")?.let(HebrewDay::parse)
        return (civil..civil + 7).firstOrNull { Gregorian.fromFixed(it).toString() == date || hebrew?.matches(timing.jewishDay(it, string("at_time"))) == true }
    }

    private fun rank(key: String, vararg first: String): Comparator<JsonObject> =
        compareBy { item -> first.indexOf(item.string(key)).let { if (it < 0) first.size else it } }

    private fun JsonObject.number(key: String): Int = (this[key] as? JsonPrimitive)?.intOrNull ?: 0

    companion object {
        val EMPTY = Bulletins(emptyMap())
    }
}
