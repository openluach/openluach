@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import com.jewcal.core.calendar.Gregorian
import com.jewcal.core.calendar.Weekday
import kotlin.time.Duration.Companion.minutes
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.TimeZone
import kotlinx.datetime.plus
import kotlinx.datetime.toInstant
import kotlinx.datetime.toLocalDateTime
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.intOrNull

/** Quand une annonce passe : sa période, ses jours, ses heures. */
internal class AnnouncementTiming(private val site: Site, private val resolver: ScheduleResolver) {
    private val zone = TimeZone.of(site.timeZone)

    /** [civil] : jour civil ; [jewish] : jour juif, qui commence au coucher du soleil. */
    fun isOn(item: JsonObject, now: Instant, civil: Int, jewish: Int): Boolean =
        !item.flag("hidden") && inPeriod(item, now, jewish) && inHours(item, now, civil)

    /** Le jour juif du jour civil [day] à l'heure « 20:00 » ; sans heure, celui de la journée. */
    fun jewishDay(day: Int, time: String?): Int = if (time == null) day else resolver.jewishDay(resolver.instant(day, time))

    private fun inPeriod(item: JsonObject, now: Instant, jewish: Int): Boolean {
        HebrewPeriod.of(item.string("hebrew_from"), item.string("hebrew_to"))?.let { return it.covers(jewish) }
        val start = item.string("start_at")?.let(Instant::parseOrNull) ?: return false
        val end = item.string("end_at")?.let(Instant::parseOrNull)
        if (!item.flag("yearly") || end == null) return start <= now && (end == null || now < end)
        val from = start.toLocalDateTime(zone)
        val to = end.toLocalDateTime(zone)
        val years = now.toLocalDateTime(zone).year - from.year
        return (years - 1..years).any { it >= 0 && now >= from.plusYears(it) && now < to.plusYears(it) }
    }

    private fun LocalDateTime.plusYears(years: Int) = LocalDateTime(date.plus(years, DateTimeUnit.YEAR), time).toInstant(zone)

    private fun inHours(item: JsonObject, now: Instant, civil: Int): Boolean {
        val weekdays = (item["weekdays"] as? JsonArray).orEmpty().mapNotNull { (it as? JsonPrimitive)?.intOrNull }
        fun chosen(day: Int) = weekdays.isEmpty() || Weekday.of(day) in weekdays
        val hours = item["hours"] as? JsonObject ?: return chosen(civil)
        val from = hours["from"] as? JsonObject ?: return false
        val to = hours["to"] as? JsonObject ?: return false
        val firstDay = hours.number("from_day")
        val lastDay = hours.number("to_day")
        if (firstDay == null || lastDay == null) {
            // Depuis hier : une plage du soir peut finir après minuit.
            return (civil - 1..civil).any { day -> chosen(day) && covers(now, from, day, to, day, wrap = 1) }
        }
        return (civil - 7..civil).any { day ->
            Weekday.of(day) == firstDay && covers(now, from, day, to, Weekday.onOrAfter(lastDay, day), wrap = 7)
        }
    }

    /** Si la fin ne vient pas après le début, elle est [wrap] jours plus tard. */
    private fun covers(now: Instant, from: JsonObject, first: Int, to: JsonObject, last: Int, wrap: Int): Boolean {
        val start = moment(from, first) ?: return false
        if (now < start) return false
        val end = moment(to, last)?.takeIf { it > start } ?: moment(to, last + wrap) ?: return false
        return now < end
    }

    private fun moment(spec: JsonObject, day: Int): Instant? {
        if (spec.string("kind") == "fixed") return resolver.instant(day, spec.string("time") ?: return null)
        val anchor = spec.string("anchor")?.let { name -> Anchor.entries.firstOrNull { it.name.equals(name, ignoreCase = true) } } ?: return null
        return resolver.anchorInstant(anchor, day)?.plus((spec.number("offset_min") ?: 0).minutes)
    }

    private fun JsonObject.flag(key: String) = (this[key] as? JsonPrimitive)?.booleanOrNull == true
    private fun JsonObject.number(key: String) = (this[key] as? JsonPrimitive)?.intOrNull
}
