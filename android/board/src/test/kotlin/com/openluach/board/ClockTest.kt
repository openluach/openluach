@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import com.jewcal.core.places.Cities
import java.io.File
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.nio.ByteBuffer
import java.nio.file.Files
import kotlin.concurrent.thread
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.ExperimentalTime
import kotlin.time.Instant

class BoxClockTest {
    private val file = File(Files.createTempDirectory("heure").toFile(), "clock.json")
    private val real = Instant.parse("2027-01-06T10:00:00Z").toEpochMilliseconds()
    private var device = real - 240_000 // la box retarde de 4 minutes
    private var elapsed = 5_000L
    private fun clock() = BoxClock(file, { device }, { elapsed })
    private fun pass(ms: Long) { device += ms; elapsed += ms }

    @Test fun internetFixesTheTimeEvenAfterAPowerCut() {
        val clock = clock()
        assertEquals(device, clock.millis())
        clock.setFromInternet(TimeReading(real, elapsed))
        pass(60_000)
        assertEquals(real + 60_000, clock.millis())
        elapsed = 0 // redémarrage
        assertEquals(real + 60_000, clock().millis())
        assertEquals(BoxClock.Source.INTERNET, clock().status().source)
    }

    @Test fun changingTheDeviceTimeDoesNotShiftTheBoard() {
        val clock = clock()
        clock.setFromInternet(TimeReading(real, elapsed))
        device = real // Android s'est remis à l'heure
        clock.deviceChanged()
        assertEquals(real, clock.millis())
        assertEquals(real, clock().millis())
        // Réglé à la main après le téléphone : la dernière intention l'emporte.
        File(file.path).delete(); File(file.path + ".bak").delete()
        val other = clock()
        assertTrue(other.setFromPhone(Instant.fromEpochMilliseconds(real + 90_000)))
        assertEquals(real + 90_000, other.millis())
        device = real + 10_000
        other.deviceChanged()
        assertEquals(real + 10_000, other.millis())
        assertEquals(BoxClock.Source.DEVICE, clock().status().source)
    }

    @Test fun thePhoneNeverOverridesARecentInternetTime() {
        val clock = clock()
        clock.setFromInternet(TimeReading(real, elapsed))
        assertFalse(clock.setFromPhone(Instant.fromEpochMilliseconds(real + 600_000)))
        assertEquals(real, clock.millis())
        pass(8L * 86_400_000)
        assertTrue(clock.setFromPhone(Instant.fromEpochMilliseconds(real)))
        clock.setFromInternet(TimeReading(real + 5, elapsed))
        assertEquals(BoxClock.Source.INTERNET, clock.status().source)
    }

    @Test fun thePhoneCanFixAClockLostDuringAPowerCut() {
        clock().setFromInternet(TimeReading(real, elapsed))
        elapsed = 0
        device += 3_600_000 // sans Internet, l'horloge de l'appareil est repartie fausse
        val clock = clock()
        assertTrue(clock.status().phoneAllowed)
        assertTrue(clock.setFromPhone(Instant.fromEpochMilliseconds(real)))
        assertEquals(real, clock.millis())
        clock.setFromInternet(TimeReading(real, elapsed))
        assertFalse(clock.status().phoneAllowed)
    }

    @Test fun aDamagedFileFallsBackToTheDevice() {
        file.writeText("{")
        assertEquals(device, clock().millis())
    }
}

class NtpTest {
    private val time = Instant.parse("2027-01-06T10:00:00.500Z").toEpochMilliseconds()

    /** Un petit serveur local par écart demandé ; null : il renvoie un mauvais nombre. */
    private fun ask(skews: List<Long?>): TimeReading? {
        val sockets = DatagramSocket(0)
        val queue = skews.toMutableList()
        val server = thread(isDaemon = true) {
            runCatching {
                while (true) {
                    val packet = DatagramPacket(ByteArray(48), 48)
                    sockets.receive(packet)
                    val skew = queue.removeAt(0)
                    val asked = ByteBuffer.wrap(packet.data).getLong(40)
                    val answer = ByteBuffer.allocate(48).put(0, 0x24).put(1, 2)
                    answer.putLong(24, if (skew == null) asked + 1 else asked)
                    val ms = time + (skew ?: 0)
                    val stamp = ((ms / 1000 + 2_208_988_800L) shl 32) or ((ms % 1000 shl 32) / 1000)
                    answer.putLong(32, stamp).putLong(40, stamp)
                    sockets.send(DatagramPacket(answer.array(), 48, packet.socketAddress))
                }
            }
        }
        return try {
            Ntp(List(skews.size) { "127.0.0.1" }, sockets.localPort, 500) { 1_000 }.read()
        } finally {
            sockets.close()
            server.join(1_000)
        }
    }

    @Test fun twoServersMustAgree() {
        val reading = assertNotNull(ask(listOf(0, 40)))
        assertTrue(reading.time - time in 0..50, "${reading.time - time}")
        assertTrue(assertNotNull(ask(listOf(3_600_000, 0, 10))).time - time < 100)
        assertNull(ask(listOf(0)))
        assertNull(ask(listOf(0, 60_000)))
        assertNull(ask(listOf(0, null, null)))
    }
}

class NextServiceTest {
    private val site = Site.of(Cities.byId("jerusalem")!!).copy(candleMinutes = 40)
    private fun fixed(day: Int, name: String, vararg times: String, isClass: Boolean = false) =
        ScheduleEntry(day, name, 1, times.map { FixedTime(it, it) }, isClass = isClass)
    private val schedule = listOf(
        fixed(1, "שחרית", "06:00", "08:15"), fixed(1, "מנחה גדולה", "13:15"), fixed(1, "ערבית", "20:20"),
        fixed(1, "שיעור", "07:00", isClass = true),
        fixed(2, "מנחה ערב שבת", "16:10"), fixed(2, "שחרית שבת", "08:30"), fixed(2, "ערבית מוצ״ש", "17:40"),
    )
    private fun next(at: String, entries: List<ScheduleEntry> = schedule) =
        Board(site, entries).nextServices(Instant.parse(at)).map { it.service to it.at.toString() }

    @Test fun weekdaysInOrderThenTomorrow() {
        // Mercredi 6 janvier 2027, 08:20 : l'office de 08:15 vient de commencer.
        assertEquals(
            listOf("שחרית" to "2027-01-06T06:15:00Z", "מנחה גדולה" to "2027-01-06T11:15:00Z", "ערבית" to "2027-01-06T18:20:00Z", "שחרית" to "2027-01-07T04:00:00Z"),
            next("2027-01-06T06:20:00Z").take(4),
        )
        assertEquals("מנחה גדולה", next("2027-01-06T06:26:00Z").first().first)
    }

    @Test fun fridayAfternoonBelongsToShabbat() {
        val friday = next("2027-01-08T08:00:00Z")
        assertEquals(listOf("מנחה ערב שבת", "שחרית שבת", "ערבית מוצ״ש", "שחרית"), friday.take(4).map { it.first })
        assertEquals("2027-01-08T14:10:00Z", friday[0].second)
        assertEquals("2027-01-09T06:30:00Z", friday[1].second)
        // Sans office propre au vendredi : ceux de semaine jusqu'à l'allumage.
        val plain = next("2027-01-08T08:00:00Z", schedule.filter { it.dayCode == 1 })
        assertEquals(listOf("מנחה גדולה" to "2027-01-08T11:15:00Z", "שחרית" to "2027-01-10T04:00:00Z"), plain.take(2))
    }

    @Test fun nothingIsGuessedOnYomTov() {
        // Pessa'h 5787 : jeudi 22 avril 2027, veille mercredi 21.
        val eve = next("2027-04-21T08:00:00Z")
        assertEquals("מנחה גדולה", eve.first().first)
        assertTrue(eve.none { it.second.startsWith("2027-04-22") }, "$eve")
        assertTrue(eve.none { it.second > "2027-04-21T12:00" && it.second < "2027-04-23" }, "$eve")
    }
}
