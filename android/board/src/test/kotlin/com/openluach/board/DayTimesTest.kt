@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import com.jewcal.core.calendar.HebrewDate
import com.jewcal.core.places.Cities
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

class DayTimesTest {
    private val jerusalem = Site.of(Cities.byId("jerusalem")!!).copy(language = "fr")

    /** Les horaires affichés ce jour civil : code → HH:mm. */
    private fun shown(date: String, site: Site = jerusalem.copy(dayTimes = DayTimeKind.entries.toSet())): Map<String, String> =
        Board(site).data(Instant.parse("${date}T09:00:00Z")) { "" }.getValue("day_times").jsonArray.map { it.jsonObject }
            .associate { it.getValue("key").jsonPrimitive.content to it.getValue("at").jsonPrimitive.content.substring(11, 16) }

    private val someDays = DayTimeKind.entries.filter { it.onlySomeDays }.map { it.code }.toSet()
    private fun special(date: String) = shown(date).keys.filter { it in someDays }.toSet()

    @Test fun anOrdinaryDayHasNoSpecialTime() {
        // Mercredi 6 janvier 2027.
        assertEquals(emptySet(), special("2027-01-06"))
        assertEquals(DayTimeKind.entries.size - someDays.size, shown("2027-01-06").size)
    }

    @Test fun onlyTheChosenOnesInTheOrderOfTheDay() {
        val site = jerusalem.copy(dayTimes = setOf(DayTimeKind.SUNSET, DayTimeKind.CHATZOT, DayTimeKind.ALOT_90, DayTimeKind.HOLY_END))
        assertEquals(listOf("alot_90", "chatzot", "sunset"), shown("2027-01-06", site).keys.toList())
        assertEquals(DayTimeKind.DEFAULT.filter { !it.onlySomeDays }.map { it.code }.toSet(), shown("2027-01-06", jerusalem).keys)
    }

    @Test fun fridayAndShabbat() {
        assertEquals(setOf("candle_lighting"), special("2027-01-08"))
        assertEquals(setOf("holy_end", "holy_end_rt", "holy_end_rt_zmaniyot"), special("2027-01-09"))
        val times = shown("2027-01-09")
        assertEquals(times["tset_8_5"], times["holy_end"])
        // En hiver, 72 minutes proportionnelles sont plus courtes que 72 minutes fixes.
        assertTrue(times.getValue("holy_end_rt_zmaniyot") < times.getValue("holy_end_rt"))
        assertTrue(times.getValue("sunset") < times.getValue("sunset_visible"))
        assertTrue(times.getValue("sunrise_visible") < times.getValue("sunrise"))
    }

    @Test fun fasts() {
        // 10 Tévet 5787 : dimanche 20 décembre 2026. 9 Av 5787 : jeudi 12 août 2027.
        assertEquals(setOf("fast_begins", "fast_ends"), special("2026-12-20"))
        assertEquals(setOf("fast_begins"), special("2027-08-11"))
        assertEquals(setOf("fast_ends"), special("2027-08-12"))
    }

    @Test fun chametzOnTheEveOfPesach() {
        // 14 Nissan 5787 : mercredi 21 avril 2027. Pas d'heures de jeûne malgré celui des premiers-nés.
        assertEquals(setOf("candle_lighting", "chametz_eat_mga", "chametz_eat_gra", "chametz_burn_mga", "chametz_burn_gra"), special("2027-04-21"))
        val times = shown("2027-04-21")
        assertEquals(times["sof_zman_tfila_gra"], times["chametz_eat_gra"])
        assertTrue(times.getValue("chametz_eat_gra") < times.getValue("chametz_burn_gra") && times.getValue("chametz_burn_gra") < times.getValue("chatzot"))
        assertEquals(emptySet(), special("2027-04-20"))
    }

    @Test fun whenTheEveOfPesachIsShabbat() {
        val year = (5788..5830).first { com.jewcal.core.calendar.Weekday.of(HebrewDate(it, 1, 14).toFixed()) == 6 }
        val shabbat = java.time.LocalDate.ofEpochDay(HebrewDate(year, 1, 14).toFixed().toLong() - 719_163)
        assertEquals(java.time.DayOfWeek.SATURDAY, shabbat.dayOfWeek)
        assertEquals(setOf("candle_lighting", "chametz_burn_mga", "chametz_burn_gra"), special(shabbat.minusDays(1).toString()))
        assertEquals(setOf("candle_lighting", "chametz_eat_mga", "chametz_eat_gra"), special(shabbat.toString()))
    }

    @Test fun savedChoice() {
        val chosen = jerusalem.patched(Json.parseToJsonElement("""{"day_times":["sunset","alot_90","sunset"]}""").jsonObject)
        assertEquals(setOf(DayTimeKind.SUNSET, DayTimeKind.ALOT_90), chosen.dayTimes)
        assertEquals(chosen, Site.fromJson(chosen.toJson()))
        // Un fichier d'avant ce réglage, ou écrit par une version plus récente.
        assertEquals(DayTimeKind.DEFAULT.toSet(), Site.fromJson(JsonObject(chosen.toJson() - "day_times")).dayTimes)
        assertEquals(setOf(DayTimeKind.SUNSET), Site.fromJson(JsonObject(chosen.toJson() + ("day_times" to Json.parseToJsonElement("""["sunset","futur"]""")))).dayTimes)
    }

    @Test fun countdownsFollowTheDisplayedTimes() {
        fun list(countdowns: Countdowns) = Board(jerusalem.copy(countdowns = countdowns, dayTimes = DayTimeKind.entries.toSet()))
            .data(Instant.parse("2027-01-06T04:00:00Z")) { "" }.getValue("countdowns").jsonArray.map { line ->
                listOf("key", "starts_at", "holds_at", "at", "ends_at").joinToString(" ") { line.jsonObject.getValue(it).jsonPrimitive.content.let { v -> if ('T' in v) v.substring(11, 19) else v } }
            }
        val times = shown("2027-01-06")
        assertEquals("06:40" to "08:36", times["sunrise"] to times["sof_zman_shma_mga"])
        assertEquals(listOf("netz 06:30:00 06:35:00 06:40:00 06:42:00", "shma_mga 08:26:00 08:31:00 08:36:00 08:40:00"), list(Countdowns()))
        assertEquals(listOf("netz", "shma_gra"), list(Countdowns(netzVisible = true, shmaMga = false, shmaGra = true)).map { it.substringBefore(' ') })
        assertEquals(times["sunrise_visible"], list(Countdowns(netzVisible = true)).first().split(" ")[3].take(5))
    }

    @Test fun damagedCountdownsKeepTheOtherSettings() {
        val file = JsonObject(jerusalem.copy(name = "x").toJson() + ("countdowns" to Json.parseToJsonElement("""{"netz":{"start_min":999}}""")))
        assertEquals("x" to Countdowns(), Site.fromJson(file).let { it.name to it.countdowns })
    }
}
