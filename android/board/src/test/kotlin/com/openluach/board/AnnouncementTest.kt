@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import com.jewcal.core.calendar.HebrewDate
import com.jewcal.core.places.Cities
import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.file.Files
import javax.imageio.ImageIO
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject

private fun announcement(more: String) = Collection.ANNOUNCEMENTS.normalize(
    JsonObject(
        Json.parseToJsonElement("""{"title":"x","body_md":"","language":"he","start_at":"2027-01-01T00:00:00Z","priority":"normal","weight":3}""").jsonObject +
            Json.parseToJsonElement("{$more}").jsonObject,
    ),
)

class AnnouncementTimingTest {
    private val site = Site.of(Cities.byId("jerusalem")!!).copy(candleMinutes = 40)

    /** Janvier 2027 : Jérusalem = UTC+2 ; le 6 est un mercredi, le soleil se couche vers 16:50. */
    private fun on(more: String, at: String): Boolean {
        val board = Board(site, bulletins = Bulletins(mapOf("announcements" to listOf(announcement(more)))))
        return board.data(Instant.parse(at)) { "" }.getValue("announcements").jsonArray.size == 1
    }

    @Test fun periodAndDraft() {
        assertTrue(on("", "2027-01-06T10:00:00Z"))
        assertTrue(!on("", "2026-12-31T10:00:00Z"))
        assertTrue(!on(""""hidden":true""", "2027-01-06T10:00:00Z"))
        // Une annonce enregistrée avant ces réglages.
        val old = JsonObject(announcement("").filterKeys { it in setOf("title", "start_at", "end_at") })
        val board = Board(site, bulletins = Bulletins(mapOf("announcements" to listOf(old))))
        assertEquals(1, board.data(Instant.parse("2027-01-06T10:00:00Z")) { "" }.getValue("announcements").jsonArray.size)
    }

    @Test fun everyCivilYear() {
        val newYear = """"start_at":"2026-12-30T22:00:00Z","end_at":"2027-01-02T22:00:00Z","yearly":true"""
        for (year in 2026..2029) {
            assertTrue(on(newYear, "$year-12-31T10:00:00Z"), "$year")
            assertTrue(on(newYear, "${year + 1}-01-01T10:00:00Z"), "$year")
            assertTrue(!on(newYear, "${year + 1}-01-03T10:00:00Z"), "$year")
        }
        assertTrue(!on(newYear, "2025-12-31T10:00:00Z"))
        assertFailsWith<InvalidInput> { announcement(""""yearly":true""") }
    }

    @Test fun hebrewPeriodFollowsTheSunset() {
        // 27 Tévet 5787 = mercredi 6 janvier 2027.
        val day = """"hebrew_from":"Tevet-27","hebrew_to":"Tevet-27""""
        assertTrue(!on(day, "2027-01-05T10:00:00Z"))
        assertTrue(on(day, "2027-01-05T16:00:00Z"))
        assertTrue(on(day, "2027-01-06T10:00:00Z"))
        assertTrue(!on(day, "2027-01-06T16:00:00Z"))
        assertTrue(!on(""""hebrew_from":"5786-Tevet-27","hebrew_to":"5786-Tevet-28"""", "2027-01-06T10:00:00Z"))
    }

    @Test fun hoursOfTheDay() {
        val evening = """"hours":{"from":{"kind":"fixed","time":"22:00"},"to":{"kind":"fixed","time":"01:00"}},"weekdays":[3]"""
        assertTrue(on(evening, "2027-01-06T20:30:00Z"))
        assertTrue(on(evening, "2027-01-06T22:30:00Z")) // jeudi 00:30, suite de mercredi soir
        assertTrue(!on(evening, "2027-01-06T23:30:00Z"))
        assertTrue(!on(evening, "2027-01-05T20:30:00Z"))
        assertTrue(!on(evening, "2027-01-05T22:30:00Z"))
        val sunset = """"hours":{"from":{"kind":"relative","anchor":"sunset","offset_min":-30},"to":{"kind":"relative","anchor":"nightfall","offset_min":0}}"""
        assertTrue(!on(sunset, "2027-01-06T14:00:00Z"))
        assertTrue(on(sunset, "2027-01-06T14:40:00Z"))
        assertTrue(!on(sunset, "2027-01-06T15:40:00Z"))
    }

    @Test fun wholeShabbat() {
        val shabbat = """"hours":{"from":{"kind":"relative","anchor":"candle_lighting","offset_min":0},"to":{"kind":"relative","anchor":"nightfall","offset_min":0},"from_day":5,"to_day":6}"""
        assertTrue(!on(shabbat, "2027-01-08T13:00:00Z"))
        assertTrue(on(shabbat, "2027-01-08T14:30:00Z"))
        assertTrue(on(shabbat, "2027-01-09T10:00:00Z"))
        assertTrue(!on(shabbat, "2027-01-09T16:30:00Z"))
        // Presque toute la semaine, du même jour au même jour.
        val week = """"hours":{"from":{"kind":"fixed","time":"10:00"},"to":{"kind":"fixed","time":"09:00"},"from_day":0,"to_day":0}"""
        assertTrue(on(week, "2027-01-09T10:00:00Z") && on(week, "2027-01-10T06:30:00Z") && !on(week, "2027-01-10T07:30:00Z"))
        assertFailsWith<InvalidInput> { announcement(week + ""","weekdays":[1]""") }
    }
}

class HebrewPeriodTest {
    private fun day(year: Int, month: Int, day: Int) = HebrewDate(year, month, day).toFixed()

    @Test fun acrossTheNewYearEveryYear() {
        val period = assertNotNull(HebrewPeriod.of("Elul-1", "Tishrei-10"))
        for (year in 5787..5795) {
            assertTrue(!period.covers(day(year, 6, 1) - 1) && period.covers(day(year, 6, 1)))
            assertTrue(period.covers(day(year + 1, 7, 10)) && !period.covers(day(year + 1, 7, 11)), "$year")
        }
    }

    @Test fun shortMonthsAndTwoAdars() {
        val end = assertNotNull(HebrewPeriod.of("Cheshvan-30", "Kislev-2"))
        for (year in 5787..5800) assertTrue(end.covers(day(year, 9, 2)) && !end.covers(day(year, 9, 3)) && !end.covers(day(year, 8, 29)), "$year")
        val adar = assertNotNull(HebrewPeriod.of("Adar-13", "Adar-15"))
        assertTrue(adar.covers(day(5787, 13, 14)) && !adar.covers(day(5787, 12, 14))) // 5787 a deux Adar
        assertTrue(adar.covers(day(5788, 12, 14)))
    }

    @Test fun refusesNonsense() {
        assertNull(HebrewPeriod.of("Elul-1", null))
        assertNull(HebrewPeriod.of("5787-Elul-1", "Tishrei-1"))
        assertNull(HebrewPeriod.of("5787-Elul-1", "5787-Tishrei-1"))
        assertFailsWith<InvalidInput> { announcement(""""hebrew_from":"Elul-1"""") }
    }

    @Test fun prayersTooAndNotWithCivilDates() {
        val prayer = """{"day_code":1,"service":"סליחות","is_class":false,"rounding":"none","rosh_chodesh_only":false,"minyanim":[{"kind":"fixed","summer":"05:30","winter":"05:30"}],"hebrew_from":"Elul-2","hebrew_to":"Tishrei-9""""
        val entry = Collection.PRAYERS.normalize(Json.parseToJsonElement("$prayer}").jsonObject).toScheduleEntry()
        assertEquals(listOf(day(5787, 6, 2), day(5788, 7, 9)), serviceDays(entry))
        assertEquals(entry, entry.toJson().let { Collection.PRAYERS.normalize(JsonObject(it - "sort_order")) }.toScheduleEntry())
        assertFailsWith<InvalidInput> { Collection.PRAYERS.normalize(Json.parseToJsonElement("""$prayer,"valid_from":"2027-01-01"}""").jsonObject) }
    }
}

class HebrewEveningTest {
    private fun event(more: String) = Collection.EVENTS.normalize(
        Json.parseToJsonElement("""{"title":"סדר","description_md":"","language":"he","location_label":"",$more}""").jsonObject,
    )

    /** Le 15 Nissan 5787 est le jeudi 22 avril 2027 ; le Séder est le mercredi 21 au soir. */
    private fun dayOf(more: String): String {
        val board = Board(Site.of(Cities.byId("jerusalem")!!), bulletins = Bulletins(mapOf("events" to listOf(event(more)))))
        return board.data(Instant.parse("2027-04-19T09:00:00Z")) { "" }.getValue("events").jsonArray.single().jsonObject.string("at_civil_date")!!
    }

    @Test fun theSederIsOnTheEveningBefore() {
        for (date in listOf("Nisan-15", "5787-Nisan-15")) {
            assertEquals("2027-04-21", dayOf(""""at_hebrew_date":"$date","at_time":"20:00""""))
            assertEquals("2027-04-22", dayOf(""""at_hebrew_date":"$date","at_time":"00:30""""))
            assertEquals("2027-04-22", dayOf(""""at_hebrew_date":"$date","at_time":"10:00""""))
            assertEquals("2027-04-22", dayOf(""""at_hebrew_date":"$date""""))
        }
        assertEquals("2027-04-22", dayOf(""""at_civil_date":"2027-04-22","at_time":"20:00""""))
    }

    @Test fun eveningServicesFollowToo() {
        fun service(time: String) = ScheduleEntry(1, "ספירה", 0, listOf(FixedTime(time, time)), hebrewPeriod = HebrewPeriod.of("Nisan-16", "Sivan-5"))
        fun day(year: Int, month: Int, day: Int) = HebrewDate(year, month, day).toFixed()
        assertEquals(listOf(day(5787, 1, 15), day(5787, 3, 4)), serviceDays(service("20:30")))
        assertEquals(listOf(day(5787, 1, 16), day(5787, 3, 5)), serviceDays(service("08:00")))
        val noTime = service("08:00").copy(minyanim = listOf(NoTime))
        assertEquals(listOf(day(5787, 1, 16), day(5787, 3, 5)), serviceDays(noTime))
    }
}

/** Le premier et le dernier jour civil où l'office a lieu, dans l'année qui suit le 1er Tévet 5787. */
private fun serviceDays(entry: ScheduleEntry): List<Int> {
    val site = Site.of(Cities.byId("jerusalem")!!)
    val resolver = ScheduleResolver(site, com.jewcal.core.zmanim.ZmanimCalculator(site.location))
    val start = HebrewDate(5787, 10, 1).toFixed()
    val days = (start..start + 340).filter { resolver.resolve(entry, it) != null }
    return listOf(days.first(), days.last())
}

class MediaStoreTest {
    private val dir = Files.createTempDirectory("media").toFile()
    private var now = System.currentTimeMillis()
    private val store = MediaStore(File(dir, "media")) { now }
    private fun image(format: String, width: Int = 40, height: Int = 30) = ByteArrayOutputStream().also {
        ImageIO.write(BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), format, it)
    }.toByteArray()

    @Test fun keepsRealImagesOnly() {
        val jpeg = image("jpg")
        val saved = store.save(jpeg, emptySet())
        assertEquals(listOf(40, 30, "image/jpeg"), listOf(saved.width, saved.height, saved.mime))
        assertContentEquals(jpeg, assertNotNull(store.find(saved.id)).readBytes())
        val png = store.save(image("png", 7, 9), emptySet())
        assertEquals(listOf(7, 9, "image/png"), listOf(png.width, png.height, png.mime))
        assertTrue(png.id > saved.id)
        for (bad in listOf("<svg/>".toByteArray(), ByteArray(0), jpeg.copyOf(20), byteArrayOf(-1, -40, -1), image("png", 5000, 2))) {
            assertFailsWith<InvalidInput> { store.save(bad, emptySet()) }
        }
        assertEquals(2, File(dir, "media").list()!!.size)
    }

    @Test fun forgetsUnusedImagesAfterADay() {
        val used = store.save(image("jpg"), emptySet())
        val unused = store.save(image("jpg"), emptySet())
        store.save(image("jpg"), setOf(used.id))
        assertNotNull(store.find(unused.id))
        now += 25 * 3_600_000L
        store.save(image("jpg"), setOf(used.id))
        assertNull(store.find(unused.id))
        assertNotNull(store.find(used.id))
    }

    @Test fun anImageSharedByTwoAnnouncementsSurvivesTheFirst() {
        val contents = ContentStore(File(dir, "content.json"), site = { Site.of(Cities.byId("jerusalem")!!) }, media = store)
        val image = contents.saveImage(image("jpg")).id
        val input = JsonObject(announcement(""""image_media_id":$image"""))
        val first = contents.create(Collection.ANNOUNCEMENTS, input)
        contents.create(Collection.ANNOUNCEMENTS, input)
        contents.delete(Collection.ANNOUNCEMENTS, first.id)
        now += 25 * 3_600_000L
        contents.saveImage(image("jpg"))
        assertNotNull(store.find(image))
    }
}
