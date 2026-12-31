@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import com.jewcal.core.calendar.Gregorian
import com.jewcal.core.places.Cities
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.hours
import kotlin.time.Duration.Companion.minutes
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

class BoardTest {
    private val jerusalem = Site.of(Cities.byId("jerusalem")!!)
    private val paris = Site.of(Cities.byId("paris")!!, "fr")

    private fun at(text: String) = Instant.parse(text)
    private fun data(site: Site, now: String) = Board(site).data(at(now)) { "" }
    private fun JsonObject.text(vararg path: String): String {
        var node: JsonObject = this
        for (key in path.dropLast(1)) node = node.getValue(key).jsonObject
        return node.getValue(path.last()).jsonPrimitive.content
    }
    private fun JsonObject.tags() = getValue("calendar").jsonObject.getValue("tags").jsonArray.map { it.jsonPrimitive.content }

    @Test
    fun shabbatTimesInJerusalem() {
        val data = data(jerusalem, "2026-12-30T20:31:00+02:00")
        assertEquals("2027-01-01T16:06:00+02:00", data.text("holy_window", "starts_at"))
        assertEquals("2027-01-02T17:27:00+02:00", data.text("holy_window", "ends_at"))
        assertEquals("פרשת שמות", data.text("holy_window", "title"))
        assertEquals("normal", data.text("shabbat_state"))
    }

    @Test
    fun havdalahFollowsTheChosenOpinion() {
        fun end(opinion: Havdalah) = Board(jerusalem.copy(havdalah = opinion)).holyWindow(at("2026-12-30T12:00:00+02:00"))!!.end
        assertTrue(end(Havdalah.THREE_STARS) < end(Havdalah.DEG_8_5))
        assertTrue(end(Havdalah.DEG_8_5) < end(Havdalah.MIN_72))
        assertEquals(Havdalah.DEG_8_5, Havdalah.fromCode("inconnu"))
    }

    @Test
    fun bothDafYomiAreShown() {
        val data = data(jerusalem, "2026-12-30T12:00:00+02:00")
        assertEquals("תמורה י׳", data.text("calendar", "daf_label"))
        // Valeur de Hebcal et de Sefaria ; l'ancien tableau avait une page de retard.
        assertEquals("עבודה זרה ט״ו", data.text("calendar", "yerushalmi_label"))
        assertEquals("", data(jerusalem, "2027-10-11T12:00:00+03:00").text("calendar", "yerushalmi_label"))
    }

    @Test
    fun greetingFollowsTheOccasion() {
        fun check(now: String, vararg expected: String) {
            val data = data(jerusalem, now)
            assertEquals(expected.toList(), listOf("occasion", "greeting", "end_label").map { data.text("holy_window", it) }, now)
        }
        check("2027-01-01T12:00:00+02:00", "shabbat", "שבת שלום", "צאת השבת")
        check("2027-04-21T12:00:00+03:00", "pesach", "חג שמח", "צאת החג")
        check("2027-04-24T12:00:00+03:00", "shabbat", "שבת שלום", "צאת השבת")
        check("2027-06-11T12:00:00+03:00", "shavuot", "שבת שלום וחג שמח", "צאת השבת")
        check("2027-10-02T21:00:00+03:00", "rosh_hashana", "שנה טובה", "צאת החג")
        check("2027-10-11T12:00:00+03:00", "yom_kippur", "גמר חתימה טובה", "צאת הצום")
        check("2027-10-16T12:00:00+03:00", "sukkot", "שבת שלום וחג שמח", "צאת השבת")
        check("2027-10-23T12:00:00+03:00", "simchat_torah", "שבת שלום וחג שמח", "צאת השבת")
    }

    @Test
    fun markedDaysHaveAnOccasion() {
        val expected = mutableListOf<List<String>>()
        val actual = mutableListOf<List<String>>()
        fun check(now: String, id: String, title: String, greeting: String) {
            val data = data(jerusalem, now)
            expected += listOf(now, id, title, greeting)
            actual += listOf(now) + listOf("id", "title", "greeting").map { data.text("day_occasion", it) }
        }
        check("2027-12-27T12:00:00+02:00", "chanukah", "חנוכה – יום ג׳", "חנוכה שמח")
        check("2027-12-30T12:00:00+02:00", "chanukah", "חנוכה – יום ו׳ · ראש חודש טבת", "חנוכה שמח")
        check("2027-03-23T12:00:00+02:00", "purim", "פורים", "פורים שמח")
        check("2027-03-24T12:00:00+02:00", "purim", "שושן פורים", "פורים שמח")
        check("2027-04-25T12:00:00+03:00", "pesach", "חול המועד פסח – יום ג׳", "מועדים לשמחה")
        check("2027-08-12T12:00:00+03:00", "tisha_bav", "תשעה באב", "")
        check("2027-01-09T12:00:00+02:00", "rosh_chodesh", "ראש חודש שבט", "חודש טוב")
        assertEquals(expected.joinToString("\n"), actual.joinToString("\n"))
        assertEquals(JsonNull, data(jerusalem, "2026-12-30T12:00:00+02:00")["day_occasion"])
        // Un jour chômé a son propre écran.
        assertEquals(JsonNull, data(jerusalem, "2027-04-22T12:00:00+03:00")["day_occasion"])
    }

    @Test
    fun hebrewDateChangesAtSunset() {
        assertEquals("כ׳ טבת תשפ״ז", data(jerusalem, "2026-12-30T16:00:00+02:00").text("calendar", "hebrew_label"))
        assertEquals("כ״א טבת תשפ״ז", data(jerusalem, "2026-12-30T17:00:00+02:00").text("calendar", "hebrew_label"))
    }

    @Test
    fun pesachEndsOneDayEarlierInIsrael() {
        val now = at("2027-04-28T12:00:00Z")
        val israel = Board(jerusalem).holyWindow(now)!!
        val diaspora = Board(jerusalem.copy(israel = false)).holyWindow(now)!!
        assertEquals(israel.firstDay, israel.lastDay)
        assertEquals(diaspora.firstDay + 1, diaspora.lastDay)
        assertEquals(israel.lastDay + 1, diaspora.lastDay)
    }

    @Test
    fun secondDayCandlesComeAfterNightfall() {
        // Roch Hachana 5788 : samedi 2 et dimanche 3 octobre 2027.
        val window = Board(paris).holyWindow(at("2027-10-01T10:00:00Z"))!!
        assertEquals(
            listOf("CANDLE_LIGHTING", "CANDLE_LIGHTING_AFTER_NIGHTFALL", "HAVDALAH"),
            window.times.map { it.kind.name },
        )
        assertEquals(window.times.map { it.time }.sorted(), window.times.map { it.time })
    }

    @Test
    fun shabbatCholHamoedHasATitle() {
        val title = data(jerusalem, "2026-04-03T10:00:00+03:00").text("holy_window", "title")
        assertTrue("שבת" in title && "פסח" in title, title)
    }

    @Test
    fun statesFollowTheWindow() {
        for (site in listOf(jerusalem, paris)) {
            val board = Board(site)
            val window = board.holyWindow(at("2026-12-30T12:00:00Z"))!!
            assertEquals(HolyState.NORMAL, board.state(window.start - 4.minutes))
            assertEquals(HolyState.PRE, board.state(window.start - 1.minutes))
            assertEquals(HolyState.ACTIVE, board.state(window.start))
            assertEquals(HolyState.ACTIVE, board.state(window.end - 1.minutes))
            assertEquals(HolyState.MOTZAEI, board.state(window.end))
            // Dès la fin, le tableau annonce le Chabbat suivant.
            assertEquals(HolyState.NORMAL, board.state(window.end + 5.minutes))
            assertTrue(board.holyWindow(window.end + 5.minutes)!!.start > window.end)
        }
    }

    @Test
    fun fridayAndFastTags() {
        assertTrue("erev_shabbat" in data(jerusalem, "2027-01-01T10:00:00+02:00").tags())
        assertTrue("fast" in data(jerusalem, "2027-08-12T10:00:00+03:00").tags())
        assertEquals("tisha_bav", data(jerusalem, "2027-08-12T10:00:00+03:00").text("theme", "mood"))
    }

    @Test
    fun everyDayOfTwentyYearsCanBeDisplayed() {
        val sites = listOf(jerusalem, paris, Site.of(Cities.byId("melbourne")!!, "en"), Site.of(Cities.byId("new-york")!!, "en"))
        val first = Gregorian.toFixed(2026, 1, 1)
        for (site in sites) {
            val board = Board(site)
            for (day in 0 until 20 * 365) {
                val now = Instant.fromEpochSeconds((first + day - Gregorian.UNIX_EPOCH_FIXED) * 86_400L) + (day % 24).hours
                val window = assertNotNull(board.holyWindow(now), "${site.cityId} $now")
                assertTrue(window.start < window.end && now < window.end + 5.minutes, "${site.cityId} $now")
                assertTrue(window.start - now < (8 * 24).hours, "${site.cityId} $now")
                assertTrue(window.lastDay - window.firstDay <= 2, "${site.cityId} $now")
                assertTrue(board.data(now) { "" }.text("calendar", "parasha").isNotEmpty(), "${site.cityId} $now")
            }
        }
    }
}
