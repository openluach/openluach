package com.openluach.board

import com.jewcal.core.places.Cities
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

@OptIn(ExperimentalTime::class)
class EveningsTest {
    private val jerusalem = Site.of(Cities.byId("jerusalem")!!)

    private fun data(day: String, evenings: Evenings = Evenings(), time: String = "10:00:00") =
        Board(jerusalem.copy(evenings = evenings)).data(Instant.parse("${day}T${time}Z")) { "" }
    private fun JsonObject.text(key: String) = getValue(key).jsonPrimitive.content
    private fun evening(day: String, evenings: Evenings = Evenings()) = data(day, evenings).getValue("evenings").jsonArray.map { it.jsonObject }.singleOrNull()
    private fun JsonObject.hours() = listOf("starts_at", "holds_until", "ends_at").joinToString(" ") { text(it).substring(11, 16) }

    /** Pessa'h 5787 : le 22 avril 2027. On compte le premier jour le soir du 22. */
    @Test fun omerLastsFortyNineEvenings() {
        assertEquals(null, evening("2027-04-21"))
        val first = evening("2027-04-22")!!
        assertEquals("omer 1", "${first.text("key")} ${first.text("count")}")
        assertEquals("היום יום אחד, לעומר", first.text("text"))
        assertEquals(1, first.getValue("blessings").jsonArray.size)
        assertEquals("49", evening("2027-06-09")!!.text("count"))
        assertEquals(null, evening("2027-06-10"))
    }

    @Test fun omerStartsAtNightAndStaysUntilMidnight() {
        val night = Board(jerusalem).data(Instant.parse("2027-04-27T10:00:00Z")) { "" }.getValue("day_times").jsonArray.map { it.jsonObject }.first { it.text("key") == "tset_3_stars" }.text("at").substring(11, 16)
        val usual = evening("2027-04-27")!!.hours().split(" ")
        assertTrue(usual[0] >= night, "${usual[0]} avant $night")
        assertEquals("00:00", usual[2])
        val later = evening("2027-04-27", Evenings(omer = Evening(offsetMin = 20, holdMin = 0, blessing = false, variant = true)))!!
        assertEquals(later.text("starts_at"), later.text("holds_until"))
        assertEquals(0, later.getValue("blessings").jsonArray.size)
        assertTrue(later.text("text").endsWith("בעומר"))
        assertEquals(null, evening("2027-04-27", Evenings(omer = Evening(on = false))))
    }

    /** L'en-tête garde le compte de la veille entre le coucher du soleil et la nuit. */
    @Test fun headerCountChangesAtNight() {
        fun day(time: String) = data("2027-04-27", time = time).getValue("calendar").jsonObject.getValue("omer").jsonObject.text("day")
        assertEquals(listOf("5", "5", "6"), listOf("10:00:00", "16:25:00", "17:30:00").map(::day))
    }

    @Test fun omerIsWrittenAsItIsSaid() {
        assertEquals("היום שני ימים, לעומר", EveningTexts.omer(2, false))
        assertEquals("היום שנים ועשרים יום, שהם שלשה שבועות ויום אחד, לעומר", EveningTexts.omer(22, false))
        assertEquals("היום שנים ושלשים יום, שהם ארבעה שבועות וארבעה ימים, לעומר", EveningTexts.omer(32, false))
        assertEquals("היום ששה עשר יום, שהם שני שבועות ושני ימים, לעומר", EveningTexts.omer(16, false))
        (1..49).forEach { assertTrue("שני ו" !in EveningTexts.omer(it, false), "$it") }
    }

    /** Hanouka 5787 : du vendredi 4 décembre 2026 au soir au vendredi 11. */
    @Test fun chanukahEvenings() {
        assertEquals(null, evening("2026-12-03"))
        val all = (4..11).map { evening("2026-12-%02d".format(it))!! }
        assertEquals((1..8).map { "$it" }, all.map { it.text("count") })
        assertEquals(listOf(3, 2, 2, 2, 2, 2, 2, 2), all.map { it.getValue("blessings").jsonArray.size })
        assertEquals("נר ראשון של חנוכה", all[0].text("title"))
        assertEquals(null, evening("2026-12-12"))
    }

    @Test fun chanukahRespectsShabbat() {
        val friday = data("2026-12-04")
        val candles = friday.getValue("zmanim").jsonObject.text("candle_lighting")
        val before = friday.getValue("evenings").jsonArray.single().jsonObject
        assertEquals(listOf(candles, candles), listOf("holds_until", "ends_at").map { before.text(it) })
        assertTrue(before.text("starts_at") < candles)
        // Un réglage « à la nuit, plus tard » ne fait pas allumer pendant Chabbat.
        assertEquals(candles, evening("2026-12-04", Evenings(chanukah = Evening(offsetMin = 60, holdMin = 0), chanukahAtNightfall = true))!!.text("ends_at"))
        // Samedi soir : à la sortie, même si la synagogue allume d'habitude au coucher du soleil.
        val saturday = data("2026-12-05")
        assertEquals(saturday.getValue("holy_window").jsonObject.text("ends_at"), saturday.getValue("evenings").jsonArray.single().jsonObject.text("starts_at"))
        // Un soir ordinaire : au coucher du soleil, ou à la nuit.
        assertTrue(evening("2026-12-07")!!.text("starts_at") < evening("2026-12-07", Evenings(chanukahAtNightfall = true))!!.text("starts_at"))
    }

    @Test fun settingsAreCheckedAndKept() {
        fun patch(json: String) = Evenings().patched(Json.parseToJsonElement(json))
        val changed = patch("""{"omer":{"hold_min":45,"baomer":true},"chanukah":{"from":"nightfall","shel":true}}""")
        assertEquals(Evenings(Evening(holdMin = 45, variant = true), Evening(variant = true), true), changed)
        assertEquals(changed, Evenings().patched(changed.toJson()))
        for (bad in listOf("[]", """{"purim":{}}""", """{"omer":{"hold_min":181}}""", """{"omer":{"offset_min":-1}}""", """{"omer":{"on":"true"}}""", """{"omer":{"from":"sunset"}}""", """{"chanukah":{"from":"noon"}}""", """{"omer":3}"""))
            assertFailsWith<InvalidInput>(bad) { patch(bad) }
        val file = JsonObject(jerusalem.copy(name = "x").toJson() + ("evenings" to Json.parseToJsonElement("""{"omer":{"hold_min":999}}""")))
        assertEquals("x" to Evenings(), Site.fromJson(file).let { it.name to it.evenings })
    }
}
