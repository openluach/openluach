@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import com.jewcal.core.places.Cities
import com.sun.net.httpserver.HttpServer
import java.io.File
import java.io.IOException
import java.net.InetSocketAddress
import java.nio.file.Files
import java.security.MessageDigest
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.days
import kotlin.time.Duration.Companion.hours
import kotlin.time.ExperimentalTime
import kotlin.time.Instant

class UpdateTest {
    private val source = "https://openluach.com/mise-a-jour.json"
    private val sha = "a".repeat(64)
    private fun text(url: String = "/telechargements/x.apk", code: String = "2", size: String = "10", sha: String = this.sha) =
        """{"code":$code,"version":"0.2.0","min_sdk":24,"url":"$url","size":$size,"sha256":"$sha","plus_tard":1}"""

    @Test fun readsAnAnnouncement() =
        assertEquals(Release(2, "0.2.0", 24, "https://openluach.com/telechargements/x.apk", 10, sha), Release.parse(text(), source))

    @Test fun refusesAnotherSiteOrABrokenAnnouncement() {
        for (bad in listOf(
            text("https://example.com/x.apk"), text("http://openluach.com/x.apk"), text("//example.com/x.apk"), text("https://openluach.com:8443/x.apk"),
            text("https://a@openluach.com/x.apk"), text("file:///x.apk"), text(code = "0"), text(code = "\"x\""), text(size = "0"), text(size = "999999999999"), text(sha = "abc"), "[]", "", "{}",
        )) assertNull(Release.parse(bad, source), bad)
    }

    @Test fun downloadsAndChecksTheFile() {
        val file = ByteArray(200_000) { it.toByte() }
        val good = MessageDigest.getInstance("SHA-256").digest(file).joinToString("") { "%02x".format(it) }
        var announced = ""
        val agents = mutableSetOf<String?>()
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        fun serve(path: String, status: Int, body: () -> ByteArray) = server.createContext(path) { call ->
            agents += call.requestHeaders.getFirst("User-Agent")
            val bytes = body()
            if (status == 302) call.responseHeaders.add("Location", "/app.apk")
            call.sendResponseHeaders(status, bytes.size.toLong())
            call.responseBody.use { it.write(bytes) }
        }
        serve("/m.json", 200) { announced.toByteArray() }
        serve("/app.apk", 200) { file }
        serve("/moved.apk", 302) { ByteArray(1) }
        serve("/long.json", 200) { ByteArray(20_000) { ' '.code.toByte() } }
        server.start()
        try {
            val base = "http://127.0.0.1:${server.address.port}"
            val releases = ReleaseSource("$base/m.json")
            val target = File(Files.createTempDirectory("maj").toFile(), "app.apk")
            announced = text("/app.apk", size = "200000", sha = good)
            val release = releases.latest()!!
            releases.download(release, target)
            assertContentEquals(file, target.readBytes())
            for (bad in listOf(release.copy(sha256 = sha), release.copy(size = 199_999), release.copy(size = 200_001), release.copy(url = "$base/moved.apk"), release.copy(url = "$base/none"))) {
                assertFailsWith<IOException> { releases.download(bad, target) }
                assertFalse(target.exists())
            }
            assertFailsWith<IOException> { ReleaseSource("$base/long.json").latest() }
            assertEquals(setOf<String?>("OpenLuach"), agents.toSet())
        } finally {
            server.stop(0)
        }
    }

    // ---- quand ----

    private val site = Site.of(Cities.byId("jerusalem")!!)
    private fun service(time: String) = ScheduleEntry(DayTypes.WEEKDAY, "שחרית", 1, listOf(FixedTime(time, time)))
    private val schedule = listOf(service("08:15"), service("13:15"), service("20:20"))
    private fun open(at: String, knownFor: kotlin.time.Duration = 1.hours, schedule: List<ScheduleEntry> = this.schedule) =
        Instant.parse(at).let { UpdateWindow.isOpen(site, schedule, it, it - knownFor) }

    @Test fun nightsOfTheWeek() {
        assertTrue(open("2027-01-05T02:30:00+02:00")) // mardi
        assertTrue(open("2027-01-03T02:30:00+02:00")) // dimanche, après Chabbat
        assertFalse(open("2027-01-05T04:00:00+02:00"))
        assertFalse(open("2027-01-05T10:30:00+02:00"))
    }

    @Test fun neverAroundShabbatOrHolidays() {
        val late = 30.days
        assertFalse(open("2027-01-01T02:30:00+02:00", late)) // vendredi
        assertFalse(open("2026-12-31T17:00:00+02:00", late)) // jeudi soir
        assertFalse(open("2027-01-02T02:30:00+02:00", late)) // Chabbat
        assertFalse(open("2027-01-02T17:15:00+02:00", late)) // juste avant la sortie
        assertFalse(open("2027-04-21T02:30:00+03:00", late)) // veille de Pessa'h, un mercredi
        assertFalse(open("2027-04-22T02:30:00+03:00", late)) // Pessa'h
        assertFalse(open("2027-10-02T12:00:00+03:00", late)) // Roch Hachana
        assertFalse(open("2027-10-11T02:30:00+03:00", late)) // Kippour
    }

    @Test fun byDayOnlyAfterTwoDaysAndFarFromServices() {
        assertTrue(open("2027-01-05T10:30:00+02:00", 2.days))
        assertFalse(open("2027-01-05T12:30:00+02:00", 2.days)) // 45 minutes avant Min'ha
        assertFalse(open("2027-01-05T13:16:00+02:00", 2.days)) // pendant
        assertFalse(open("2027-01-05T13:50:00+02:00", 2.days)) // peut-être pas fini
        assertFalse(open("2027-01-05T02:30:00+02:00", 2.days, schedule + service("03:00"))) // un office de nuit
    }
}
