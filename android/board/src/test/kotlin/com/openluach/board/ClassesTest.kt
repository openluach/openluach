@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import com.jewcal.core.places.Cities
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

class ClassesTest {
    private fun entry(name: String, time: String = "20:00", code: Int = 1) =
        ScheduleEntry(code, name, 0, listOf(FixedTime(time, time)), isClass = true)

    private fun shown(at: String, vararg entries: ScheduleEntry, language: String = "fr"): List<String> {
        val board = Board(Site.of(Cities.byId("jerusalem")!!).copy(language = language), entries.toList())
        return board.data(Instant.parse(at)) { "" }.getValue("classes").jsonArray.map { it.jsonObject }.map { line ->
            fun str(key: String) = line.getValue(key).jsonPrimitive.content
            "${str("service")} | ${str("day_label").lowercase()} | ${line.getValue("times").jsonArray.joinToString { it.jsonPrimitive.content }} | ${str("is_today")}"
        }
    }

    /** Le 6 janvier 2027 est un mercredi, à 12:00 à Jérusalem. */
    private val wednesday = "2027-01-06T10:00:00Z"

    @Test fun theWeekWithItsDaysNextFirst() {
        assertEquals(
            listOf("Daf | dimanche – vendredi | 20:00 | true", "Nakh | chabbat | 14:46 | false", "Moussar | mardi | 21:00 | false"),
            shown(wednesday, entry("Moussar", "21:00").copy(weekdays = setOf(2)), entry("Nakh", "14:46", code = 2), entry("Daf")),
        )
        assertEquals(listOf("Halakha | lundi, mercredi | 19:00 | true"), shown(wednesday, entry("Halakha", "19:00").copy(weekdays = setOf(1, 3))))
    }

    @Test fun shortDaysInHebrew() {
        val days = { chosen: Set<Int> -> shown(wednesday, entry("x").copy(weekdays = chosen), language = "he").single().split(" | ")[1] }
        assertEquals("ימים א׳–ה׳", days(setOf(0, 1, 2, 3, 4)))
        assertEquals("ימים ב׳, ד׳", days(setOf(1, 3)))
        assertEquals("יום שלישי", days(setOf(2)))
    }

    @Test fun aFinishedClassShowsItsNextTime() {
        val class9 = entry("Matin", "09:00").copy(weekdays = setOf(3))
        assertEquals(listOf("Matin | mercredi | 09:00 | true"), shown("2027-01-06T07:30:00Z", class9))
        assertEquals(listOf("Matin | mercredi | 09:00 | false"), shown(wednesday, class9))
    }

    @Test fun noWeekdayClassOnShabbat() {
        assertEquals(listOf("Daf | dimanche – vendredi | 20:00 | false"), shown("2027-01-09T10:00:00Z", entry("Daf")))
    }

    @Test fun hiddenOnesAndPrayersStayOut() {
        assertEquals(emptyList(), shown(wednesday, entry("Caché").copy(hidden = true), entry("שחרית").copy(isClass = false)))
    }

    @Test fun classesOfASpecialDay() {
        // Ticoun de Chavouot : la fête est le vendredi 11 juin 2027, la nuit commence le jeudi.
        val code = DayTypes.special.first { DayTypes.eventOn(it, com.jewcal.core.calendar.HebrewDate(5787, 3, 6).toFixed(), true)?.id?.name == "SHAVUOT" }
        assertEquals(listOf("Ticoun | jeudi | 23:30 | false"), shown("2027-06-07T09:00:00Z", entry("Ticoun", "23:30", code).copy(eve = true)))
        assertEquals(emptyList(), shown("2027-05-03T09:00:00Z", entry("Ticoun", "23:30", code).copy(eve = true)))
    }
}
