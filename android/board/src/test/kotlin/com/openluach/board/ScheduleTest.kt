@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import com.jewcal.core.calendar.Gregorian
import com.jewcal.core.calendar.HebrewDate
import com.jewcal.core.places.Cities
import com.jewcal.core.zmanim.ZmanimCalculator
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.ExperimentalTime
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

internal val FIXTURE = """
[
 {"general_setting":{"name":"בית כנסת","city":"ירושלים","shabat_min_befor_sunset":40,"language":"hebrew","constTextTopTitle":"אור חדש"}},
 {"type":"mixed","data":[
   {"type":{"code":1,"label":"חול"},"pray":{"code":"1_1","label":"שחרית"},"order":1,"roundingTime":{"code":"no-round"},"orderTimeBy":{"day":"no"},"times":[{"winter":"8:00","summer":"8:00"}]},
   {"type":{"code":1},"pray":{"label":"מנחה"},"order":2,"roundingTime":{"code":"5-down"},"times":[{"cal":"-20","code":"sunset"}]},
   {"type":{"code":1},"pray":{"label":"ערבית"},"order":3,"times":[{"cal":0,"code":"sunset"},{"winter":"20:20","summer":"20:20"}]},
   {"type":{"code":2},"pray":{"label":"ערבית מוצש"},"order":4,"times":[{"cal":0,"code":"exitShabat"}]},
   {"type":{"code":2},"pray":{"label":"שיעור נך"},"screen_type":"lessons","order":5,"times":[{"cal":"-90","code":"sunset"}]},
   {"type":{"code":1},"pray":{"code":"1_100","label":"מנחה גדולה"},"order":7,"moreSetting":{"byRange":"1","beginDate":"2024-06-20T19:21:35.698Z","endDate":"2024-06-27T19:21:35.698Z"},"times":[{"winter":"13:15","summer":"13:15"}]},
   {"type":{"code":1},"pray":{"code":"1_6","label":"שחרית ראש חודש"},"order":8,"times":[{"winter":"8:00","summer":"8:00"}]},
   {"type":{"code":1},"pray":{"label":"ללא שעה"},"order":6,"isTfilaWithoutTime":true,"times":[]}
 ]},
 {"type":"rip","dataForMixed":{"selectAdar":"'adar1'"},"data":[
   {"name":"פלוני","gender":{"gender":"male"},"mam_name":"אלמוני","hebrew_deathDate":"כה סיון תשפד","byJewish":true},
   {"name":"אלמונית","gender":{"gender":"female"},"hebrew_deathDate":"לא ברור","byJewish":true}
 ]}
]
""".trimIndent()

class HebrewDateParserTest {
    @Test fun readsLettersIncludingSpellingVariants() {
        assertEquals(HebrewDate(5784, 3, 25), HebrewDateParser.parse("כה סיון תשפד"))
        assertEquals(HebrewDate(5754, 8, 13), HebrewDateParser.parse("יג חשוון תשנד"))
        assertEquals(HebrewDate(5782, 9, 21), HebrewDateParser.parse("כא כסלו תשפב"))
        assertEquals(15, HebrewDateParser.parse("טו אב תשמו")!!.day) // טו ≠ י+ה
    }
    @Test fun tellsTheTwoAdarsApart() {
        assertEquals(HebrewDate(5784, 13, 7), HebrewDateParser.parse("ז אדר ב תשפד"))
        assertEquals(HebrewDate(5784, 13, 7), HebrewDateParser.parse("ז' אדר ב' תשפ\"ד"))
        assertEquals(HebrewDate(5784, 12, 7), HebrewDateParser.parse("ז אדר א תשפד"))
        assertEquals(HebrewDate(5785, 12, 7), HebrewDateParser.parse("ז אדר תשפה"))
    }
    @Test fun rejectsGarbage() {
        assertNull(HebrewDateParser.parse("לא ברור"))
        assertNull(HebrewDateParser.parse(""))
    }
}

class LnImportTest {
    private val fallback = Site.of(Cities.byId("paris")!!)
    private val result = LnImport.parse(FIXTURE, fallback)

    @Test fun readsTheSite() {
        assertEquals("אור חדש", result.site.name)
        assertEquals("jerusalem", result.site.cityId)
        assertEquals(40, result.site.candleMinutes)
        assertTrue(result.site.israel)
        assertEquals("he", result.site.language)
    }

    @Test fun readsPrayersCoursesAndMinyanim() {
        val shacharit = result.schedule.first { it.service == "שחרית" }
        assertEquals(FixedTime("08:00", "08:00"), shacharit.minyanim.single())
        assertEquals(Rounding5.DOWN, result.schedule.first { it.service == "מנחה" }.rounding)
        assertEquals(2, result.schedule.first { it.service == "ערבית" }.minyanim.size)
        assertTrue(result.schedule.first { it.service == "שיעור נך" }.isClass)
        assertEquals(listOf<TimeSpec>(NoTime), result.schedule.first { it.service == "ללא שעה" }.minyanim)
    }

    @Test fun keepsReadableMemorialsOnly() {
        assertEquals(listOf("פלוני" to "אלמוני"), result.memorials.map { it.name to it.parents })
        assertTrue(result.warnings.any { "אלמונית" in it })
    }
}

class OccasionalServicesTest {
    private val r = LnImport.parse(FIXTURE, Site.of(Cities.byId("jerusalem")!!))
    private val resolver = ScheduleResolver(r.site, ZmanimCalculator(r.site.location))
    private fun names(fixed: Int) = resolver.resolve(r.schedule, 1, fixed).map { it.service }

    @Test fun hidesServicesOutsideTheirPeriod() {
        assertTrue("מנחה גדולה" in names(Gregorian.toFixed(2024, 6, 23)))
        assertTrue("מנחה גדולה" !in names(Gregorian.toFixed(2026, 12, 30)))
    }

    @Test fun showsRoshChodeshServiceOnlyOnRoshChodesh() {
        assertTrue("שחרית ראש חודש" !in names(Gregorian.toFixed(2026, 12, 30)))
        assertTrue("שחרית ראש חודש" in names(HebrewDate(5787, 11, 1).toFixed()))
        assertTrue("שחרית ראש חודש" in names(HebrewDate(5787, 11, 30).toFixed()))
        assertTrue("שחרית ראש חודש" !in names(HebrewDate(5787, 7, 1).toFixed()))
    }
}

class ScheduleResolverTest {
    @Test fun roshChodeshBeginsInTheEvening() {
        fun days(service: String, time: TimeSpec, month: Int): List<Int> {
            val entry = ScheduleEntry(1, service, 1, listOf(time), roshChodeshOnly = true)
            val first = HebrewDate(5787, month, 1).toFixed()
            return (first - 3..first + 1).filter { resolver.resolve(listOf(entry), 1, it).isNotEmpty() }.map { it - first }
        }
        // Chevat 5787 : un seul jour. L'Arvit est la veille au soir, même au coucher du soleil pile ou un peu avant.
        for (time in listOf(FixedTime("20:20", "20:20"), RelativeTime(Anchor.SUNSET, 0), RelativeTime(Anchor.SUNSET, -15)))
            assertEquals(listOf(-1), days("ערבית", time, 11))
        assertEquals(listOf(0), days("שחרית", FixedTime("08:00", "08:00"), 11))
        assertEquals(listOf(0), days("מנחה", RelativeTime(Anchor.SUNSET, -20), 11))
        assertEquals(listOf(0), days("מוסף", NoTime, 11))
        // Adar 5787 : deux jours, le 30 Chevat et le 1er. Tichri : jamais.
        assertEquals(listOf(-2, -1), days("ערבית", FixedTime("20:20", "20:20"), 12))
        assertEquals(emptyList(), days("ערבית", FixedTime("20:20", "20:20"), 7))
    }

    private val site = Site.of(Cities.byId("jerusalem")!!)
    private val resolver = ScheduleResolver(site, ZmanimCalculator(site.location))
    private val jan = Gregorian.toFixed(2027, 1, 20)
    private val jul = Gregorian.toFixed(2027, 7, 20)

    @Test fun picksSummerOrWinterByDaylightSaving() {
        val entry = ScheduleEntry(1, "ערבית", 1, listOf(FixedTime(summer = "20:00", winter = "18:00")))
        assertEquals("18:00", resolver.resolve(listOf(entry), 1, jan).single().times.single())
        assertEquals("20:00", resolver.resolve(listOf(entry), 1, jul).single().times.single())
    }

    @Test fun roundsRelativeTimesToFiveMinutes() {
        val entry = ScheduleEntry(1, "מנחה", 1, listOf(RelativeTime(Anchor.SUNSET, -20)), rounding = Rounding5.DOWN)
        val t = resolver.resolve(listOf(entry), 1, jan).single().times.single()
        assertTrue(t.endsWith("0") || t.endsWith("5"), t)
    }

    @Test fun referenceDayFixesTheZmanAcrossTheWeek() {
        val friday = ScheduleEntry(1, "מנחה ערב שבת", 1, listOf(RelativeTime(Anchor.SUNSET, -20)), referenceDay = 5)
        // Même résultat quel que soit le jour de la semaine passé en contexte.
        val a = resolver.resolve(listOf(friday), 1, jan).single().times.single()
        val b = resolver.resolve(listOf(friday), 1, jan + 2).single().times.single()
        assertEquals(a, b)
    }
}

class BoardPrayersTest {
    @Test fun dataExposesResolvedPrayersAndTodaysMemorial() {
        val r = LnImport.parse(FIXTURE, Site.of(Cities.byId("paris")!!))
        // Le jour de la hazkara de פלוני dans l'année 5787, vers 9 h du matin (avant le coucher).
        val fixed = r.memorials.first().yahrzeit(5787)
        val now = kotlin.time.Instant.fromEpochSeconds((fixed - Gregorian.UNIX_EPOCH_FIXED).toLong() * 86_400L + 6 * 3600)
        val data = Board(r.site, r.schedule, r.memorials).data(now) { "" }.jsonObject
        val weekday = data.getValue("prayers").jsonObject.getValue("weekday").jsonArray
        assertTrue(weekday.any { it.jsonObject.getValue("service").jsonPrimitive.content == "שחרית" })
        val memorials = data.getValue("memorials").jsonArray
        val mine = memorials.map { it.jsonObject }.first { it.getValue("name").jsonPrimitive.content == "פלוני" }
        assertEquals("true", mine.getValue("is_today").jsonPrimitive.content)
    }
}
