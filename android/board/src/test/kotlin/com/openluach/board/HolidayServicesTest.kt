@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import com.jewcal.core.calendar.Gregorian
import com.jewcal.core.calendar.HebrewDate
import com.jewcal.core.calendar.Weekday
import com.jewcal.core.places.Cities
import com.jewcal.core.zmanim.ZmanimCalculator
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

private val JERUSALEM = Site.of(Cities.byId("jerusalem")!!).copy(candleMinutes = 40)

private fun at(code: Int, name: String, time: String, eve: Boolean? = null, order: Int = 1) =
    ScheduleEntry(code, name, order, listOf(FixedTime(time, time)), eve = eve)

private fun noon(fixed: Int) = Instant.fromEpochSeconds((fixed - Gregorian.UNIX_EPOCH_FIXED) * 86_400L + 9 * 3600)

class DayTypesTest {
    @Test fun everyCodeFallsOnItsDay() {
        val israel = mapOf(
            11 to (7 to 1), 24 to (7 to 2), 18 to (7 to 3), 12 to (7 to 10), 13 to (7 to 15), 14 to (7 to 16), 35 to (7 to 21), 15 to (7 to 22),
            9 to (9 to 25), 19 to (10 to 10), 16 to (1 to 15), 17 to (1 to 16), 21 to (1 to 21), 22 to (3 to 6), 32 to (2 to 28),
        )
        for ((code, date) in israel) {
            // Le jeûne de Guedalia peut être repoussé d'un jour.
            val day = HebrewDate(5787, date.first, date.second).toFixed()
            assertTrue((day..day + 1).any { DayTypes.eventOn(code, it, true) != null }, "code $code")
        }
        for (code in listOf(27, 28, 36, 29, 30, 31)) {
            val year = HebrewDate(5787, 7, 1).toFixed()..HebrewDate(5787, 6, 29).toFixed()
            assertTrue(year.none { DayTypes.eventOn(code, it, true) != null }, "$code en Israël")
            assertEquals(1, year.count { DayTypes.eventOn(code, it, false) != null }, "$code en diaspora")
        }
        val year = HebrewDate(5787, 7, 1).toFixed()..HebrewDate(5787, 6, 29).toFixed()
        for (code in DayTypes.special - setOf(27, 28, 36, 29, 30, 31)) assertTrue(year.any { DayTypes.eventOn(code, it, true) != null }, "$code jamais")
    }

    @Test fun walledCitiesReadOnFridayWhenPurimIsTriple() {
        // 5785 : 15 Adar = Chabbat 15 mars 2025.
        assertNotNull(DayTypes.eventOn(10, Gregorian.toFixed(2025, 3, 14), true))
        assertNull(DayTypes.eventOn(10, Gregorian.toFixed(2025, 3, 15), true))
        // 5786 : 15 Adar = mercredi 4 mars 2026.
        assertNotNull(DayTypes.eventOn(10, Gregorian.toFixed(2026, 3, 4), true))
    }
}

class AnchorTest {
    private val resolver = ScheduleResolver(JERUSALEM, ZmanimCalculator(JERUSALEM.location))
    private val wednesday = Gregorian.toFixed(2027, 1, 20)
    private fun one(entry: ScheduleEntry, day: Int = wednesday) = resolver.resolve(entry, day)!!

    @Test fun anchorsFollowTheOrderOfTheDay() {
        val order = Anchor.entries.takeWhile { it != Anchor.CANDLE_LIGHTING }
        val times = order.map { one(ScheduleEntry(1, "x", 1, listOf(RelativeTime(it, 0)))).at.single() }
        assertEquals(times.sorted(), times)
        assertEquals(order.size, times.toSet().size)
        // Le milieu de la nuit de mercredi tombe jeudi, à 23 h ou minuit passé selon la saison : jamais mercredi matin.
        assertTrue(times.last() > times[order.indexOf(Anchor.SUNSET)])
    }

    @Test fun candleLightingOfThisAndLastShabbat() {
        fun friday(day: Int) = one(ScheduleEntry(1, "x", 1, listOf(RelativeTime(Anchor.SUNSET, -40))), day).times.single()
        assertEquals(friday(wednesday + 2), one(ScheduleEntry(1, "מנחה", 1, listOf(RelativeTime(Anchor.CANDLE_LIGHTING, 0)))).times.single())
        assertEquals(friday(wednesday - 5), one(ScheduleEntry(1, "מנחה", 1, listOf(RelativeTime(Anchor.LAST_CANDLE_LIGHTING, 0)))).times.single())
        val eve = one(ScheduleEntry(2, "מנחה", 1, listOf(RelativeTime(Anchor.CANDLE_LIGHTING, 0)), eve = true), wednesday + 3)
        assertEquals(friday(wednesday + 2), eve.times.single())
        assertEquals(wednesday + 2, Gregorian.toFixed(2027, 1, 22))
        assertTrue(eve.at.single().toString().startsWith("2027-01-22"))
    }

    @Test fun earliestAndLatestOfTheWeek() {
        // En janvier le soleil se couche chaque jour plus tard : dimanche le plus tôt, vendredi le plus tard.
        val base = ScheduleEntry(1, "מנחה", 1, listOf(RelativeTime(Anchor.SUNSET, 0)))
        assertEquals(one(base.copy(referenceDay = 0)).times, one(base.copy(referenceWeek = ReferenceWeek.EARLIEST)).times)
        assertEquals(one(base.copy(referenceDay = 5)).times, one(base.copy(referenceWeek = ReferenceWeek.LATEST)).times)
        assertEquals(one(base.copy(referenceDay = 4)).times, one(base.copy(referenceWeek = ReferenceWeek.LATEST, weekdays = setOf(1, 4)), wednesday + 1).times)
    }

    @Test fun afterMidnightOnTheEveIsTheNightOfTheHoliday() {
        val shavuot = HebrewDate(5787, 3, 6).toFixed()
        val tikkun = one(at(22, "תיקון", "00:30", eve = true), shavuot)
        val meal = one(at(22, "ערבית", "20:00", eve = true), shavuot)
        assertEquals(4.5, (tikkun.at.single() - meal.at.single()).inWholeMinutes / 60.0)
    }

    @Test fun conditions() {
        val monday = at(1, "שחרית", "06:30").copy(weekdays = setOf(1, 4))
        assertNull(resolver.resolve(monday, wednesday))
        assertNotNull(resolver.resolve(monday, wednesday + 1))
        fun days(period: Period) = (HebrewDate(5787, 6, 1).toFixed()..HebrewDate(5788, 7, 12).toFixed())
            .filter { resolver.resolve(at(1, "x", "06:00").copy(period = period), it) != null }
        assertEquals(HebrewDate(5788, 7, 1).toFixed()..HebrewDate(5788, 7, 9).toFixed(), days(Period.TEN_DAYS).let { it.first()..it.last() })
        assertEquals(HebrewDate(5787, 6, 2).toFixed(), days(Period.SELICHOT_SEPHARDI).first())
        for (year in 5787..5800) {
            val first = (HebrewDate(year, 6, 1).toFixed()..HebrewDate(year, 6, 29).toFixed())
                .first { resolver.resolve(at(1, "x", "06:00").copy(period = Period.SELICHOT_ASHKENAZI), it) != null }
            val before = HebrewDate(year + 1, 7, 1).toFixed() - first
            assertEquals(Weekday.SUNDAY, Weekday.of(first))
            assertTrue(before in 4..9, "$year : $before jours")
        }
    }
}

class HolidayPlanTest {
    private val usual = listOf(
        at(1, "שחרית", "08:15"), at(1, "מנחה גדולה", "13:15"), at(1, "מנחה", "16:30"), at(1, "ערבית", "20:20"),
        at(2, "מנחה ערב שבת", "16:10"), at(2, "שחרית שבת", "08:30"), at(2, "ערבית מוצ״ש", "19:40"),
    )
    private fun on(day: Int, vararg more: ScheduleEntry): List<String> {
        val entries = usual + more
        val calculator = ZmanimCalculator(JERUSALEM.location)
        return DayPlan(JERUSALEM, entries, calculator, ScheduleResolver(JERUSALEM, calculator)).on(day)
            .flatMap { s -> s.times.map { "${s.service} $it" } }
    }
    private val pesach = HebrewDate(5787, 1, 15).toFixed() // jeudi 22 avril 2027

    @Test fun yomTovUsesItsOwnServices() {
        val own = arrayOf(at(16, "מנחה ערב חג", "18:30"), at(16, "שחרית חג", "08:45"), at(16, "ערבית צאת החג", "19:50"))
        assertEquals(listOf("שחרית 08:15", "מנחה ערב חג 18:30"), on(pesach - 1, *own))
        assertEquals(listOf("שחרית חג 08:45", "ערבית צאת החג 19:50"), on(pesach, *own))
        assertEquals(emptyList(), on(pesach))
        assertTrue("שחרית 08:15" in on(pesach + 1, *own))
    }

    @Test fun noConclusionBetweenTwoHolyDays() {
        // Roch Hachana 5788 : samedi 2 et dimanche 3 octobre 2027.
        val first = HebrewDate(5788, 7, 1).toFixed()
        val own = arrayOf(
            at(11, "מנחה ערב חג", "17:40", true), at(11, "שחרית חג", "07:00", false),
            at(24, "ערבית חג", "19:00", true), at(24, "שחרית חג", "07:15", false), at(24, "ערבית מוצאי חג", "19:10", false),
        )
        assertEquals(Weekday.SATURDAY, Weekday.of(first))
        assertEquals(listOf("שחרית 08:15", "מנחה ערב חג 17:40"), on(first - 1, *own))
        assertEquals(listOf("שחרית חג 07:00", "ערבית חג 19:00"), on(first, *own))
        assertEquals(listOf("שחרית חג 07:15", "ערבית מוצאי חג 19:10"), on(first + 1, *own))
        assertTrue(on(first).none { "מוצ" in it }) // sans horaires de fête : ceux de Chabbat, mais pas la sortie
        assertTrue("שחרית שבת 08:30" in on(first))
    }

    @Test fun aFastReplacesOnlyWhatItRedefines() {
        val tammuz = (HebrewDate(5787, 4, 17).toFixed()..HebrewDate(5787, 4, 18).toFixed()).first { DayTypes.eventOn(20, it, true) != null }
        assertEquals(listOf("שחרית 08:15", "ערבית 20:20", "מנחה 18:50"), on(tammuz, at(20, "מנחה", "18:50")))
        val chanukah = HebrewDate(5787, 9, 25).toFixed().let { d -> (d..d + 7).first { Weekday.of(it) == 1 } }
        assertEquals(5, on(chanukah, at(9, "הדלקת נרות", "17:00")).size)
    }

    @Test fun theEveOfTishaBavChangesTheEvening() {
        val av9 = (HebrewDate(5787, 5, 9).toFixed()..HebrewDate(5787, 5, 10).toFixed()).first { DayTypes.eventOn(7, it, true) != null }
        val eve = on(av9 - 1, at(7, "מנחה ערב תשעה באב", "18:00"), at(7, "ערבית ליל תשעה באב", "20:10"))
        assertTrue("מנחה ערב תשעה באב 18:00" in eve && "ערבית ליל תשעה באב 20:10" in eve)
        assertTrue(eve.none { it == "מנחה 16:30" || it == "ערבית 20:20" }, "$eve")
    }

    private fun data(day: Int, vararg more: ScheduleEntry) = Board(JERUSALEM, usual + more).data(noon(day)) { "" }
    private fun JsonObject.holidays() = getValue("prayers").jsonObject.getValue("holidays").jsonArray.map { it.jsonObject }

    @Test fun theBoardAnnouncesTheHolidayFiveDaysBefore() {
        val own = arrayOf(at(16, "שחרית חג", "08:45", order = 1), at(16, "מנחה ערב חג", "18:30", order = 9).copy(daysBefore = 2, description = "אולם", lengthMinutes = 45))
        assertEquals(0, data(pesach - 6, *own).holidays().size)
        assertEquals(1, data(pesach - 5, *own).holidays().single().getValue("lines").jsonArray.size)
        val lines = data(pesach - 1, *own).holidays().single().getValue("lines").jsonArray.map { it.jsonObject }
        assertEquals(listOf("מנחה ערב חג", "שחרית חג"), lines.map { it.getValue("service").jsonPrimitive.content })
        assertEquals("אולם · 45 דק׳", lines.first().getValue("note").jsonPrimitive.content)
        assertEquals(0, data(pesach + 1, *own).holidays().size)
    }

    @Test fun noShofarOnShabbat() {
        val first = HebrewDate(5788, 7, 1).toFixed()
        val own = arrayOf(at(11, "תקיעת שופר", "10:00"), at(11, "שחרית חג", "07:00"), at(24, "תקיעת שופר", "10:00"))
        assertEquals(listOf("שחרית חג 07:00"), on(first, *own))
        assertEquals(listOf("תקיעת שופר 10:00"), on(first + 1, *own))
        assertEquals(1, data(first - 1, *own).holidays().first().getValue("lines").jsonArray.size)
    }

    @Test fun theEveningServiceDisappearsOnTheEve() {
        val weekday = data(pesach - 1, at(16, "מנחה ערב חג", "18:30")).getValue("prayers").jsonObject.getValue("weekday").jsonArray
        assertEquals(listOf("שחרית", "מנחה ערב חג"), weekday.map { it.jsonObject.getValue("service").jsonPrimitive.content })
    }

    @Test fun hiddenServicesAreNeverShown() {
        val secret = at(1, "סוד", "10:00").copy(hidden = true)
        assertTrue("סוד" !in data(pesach - 10, secret).toString())
    }

    @Test fun nextServicesCoverTheHoliday() {
        val own = listOf(at(16, "מנחה ערב חג", "18:30"), at(16, "שחרית חג", "08:45"))
        val next = Board(JERUSALEM, usual + own).nextServices(noon(pesach - 1))
        assertEquals(listOf("מנחה ערב חג" to "weekday", "שחרית חג" to "holiday"), next.take(2).map { it.service to it.list })
        assertEquals("08:45", next[1].time)
    }
}

class PrayerContractTest {
    @Test fun olderImportsAreRecognizedByName() {
        for ((code, name) in listOf(2 to "ערבית של שבת", 2 to "קבלת שבת", 35 to "ערבית הושענא רבא", 16 to "ערבית חג")) assertTrue(at(code, name, "19:00").onEve, name)
        for ((code, name) in listOf(2 to "ערבית מוצ\"ש", 2 to "מנחה שבת", 16 to "ערבית צאת החג", 24 to "ערבית מוצאי חג")) assertTrue(!at(code, name, "19:00").onEve, name)
    }

    private fun normalize(json: String) = Collection.PRAYERS.normalize(Json.parseToJsonElement(json).jsonObject)
    private val old = """{"day_code":2,"service":"קבלת שבת","is_class":false,"rounding":"none","rosh_chodesh_only":false,"minyanim":[{"kind":"fixed","summer":"19:00","winter":"16:30"}]"""

    @Test fun olderClientsStillWork() {
        val entry = normalize("$old}").toScheduleEntry()
        assertTrue(entry.onEve && !entry.hidden && entry.weekdays.isEmpty())
        // Une entrée enregistrée avant ces champs se lit telle quelle.
        assertTrue((Json.parseToJsonElement("$old}") as JsonObject).toScheduleEntry().onEve)
    }

    @Test fun newFieldsSurviveARoundTrip() {
        val entry = ScheduleEntry(
            9, "הדלקת נרות", 0, listOf(RelativeTime(Anchor.PLAG, 5)), eve = false, weekdays = setOf(1, 4), period = Period.TEN_DAYS,
            referenceWeek = ReferenceWeek.LATEST, description = "אולם", lengthMinutes = 30, daysBefore = 3, hidden = true,
        )
        val json = JsonObject(entry.toJson() - "sort_order")
        assertEquals(entry, normalize(json.toString()).toScheduleEntry())
        val untimed = entry.copy(minyanim = listOf(NoTime))
        assertEquals(untimed, normalize(JsonObject(untimed.toJson() - "sort_order").toString()).toScheduleEntry())
    }

    @Test fun refusesContradictions() {
        assertFailsWith<InvalidInput> { normalize("""$old,"reference_day":1,"reference_week":"latest"}""") }
        assertFailsWith<InvalidInput> { normalize("""$old,"weekdays":[7]}""") }
        val twice = old.replace("\"minyanim\":[", "\"minyanim\":[{\"kind\":\"none\"},")
        assertFailsWith<InvalidInput> { normalize("$twice}") }
    }
}

class OldBoardImportTest {
    private fun import(vararg entries: String) = LnImport.parse(
        """[{"type":"mixed","data":[${entries.joinToString()}]}]""", JERUSALEM,
    ).schedule

    @Test fun readsHolidaysEvesAndClasses() {
        val (eve, day, monday, late, shiur) = import(
            """{"type":{"code":16},"pray":{"code":"16_1","label":"מנחה ערב חג"},"is_erev_hag":true,"beforHag":{"day":7},"orderTimeBy":{"day":3},"times":[{"cal":"-20","code":"sunset"}]}""",
            """{"type":{"code":16},"pray":{"code":"16_5","label":"ערבית צאת החג"},"is_erev_hag":false,"orderTimeBy":{"day":3},"times":[{"cal":0,"code":"exitHag"}]}""",
            """{"type":{"code":1},"pray":{"code":"1_4","label":"שחרית שני וחמישי"},"show_on_luach":false,"times":[{"summer":"6:30","winter":"6:40"}]}""",
            """{"type":{"code":1},"pray":{"code":"1_2","label":"מנחה"},"orderTimeBy":{"day":"late"},"times":[{"cal":"5","code":"lastShabat"}]}""",
            """{"selectedType":{"code":1},"nameShior":"דף יומי","nameRav":"הרב פלוני","Llength":"45","days":[{"day":6,"checked":true},{"day":2,"checked":false}],"times":{"summer":"9:10","winter":"9:10"}}""",
        )
        assertTrue(eve.onEve && !day.onEve)
        assertNull(eve.referenceDay) // l'ancien formulaire l'enregistrait sans le montrer
        assertEquals(7, eve.daysBefore)
        assertEquals(setOf(1, 4), monday.weekdays)
        assertTrue(monday.hidden)
        assertEquals(ReferenceWeek.LATEST to RelativeTime(Anchor.LAST_CANDLE_LIGHTING, 5), late.referenceWeek to late.minyanim.single())
        assertTrue(shiur.isClass)
        assertEquals(listOf("דף יומי", "הרב פלוני", setOf(5), 45), listOf(shiur.service, shiur.teacher, shiur.weekdays, shiur.lengthMinutes))
        assertEquals("", shiur.description)
    }

    @Test fun keepsBothTheTeacherAndThePlace() {
        val entry = import("""{"selectedType":{"code":1},"nameShior":"דף יומי","nameRav":" הרב פלוני ","tfila_description":"אולם","times":{"summer":"9:10","winter":"9:10"}}""").single()
        assertEquals("הרב פלוני" to "אולם", entry.teacher to entry.description)
        assertEquals(entry, entry.toJson().toScheduleEntry())
    }
}
