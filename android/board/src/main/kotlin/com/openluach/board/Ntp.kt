package com.openluach.board

import java.io.IOException
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.nio.ByteBuffer
import java.security.SecureRandom
import kotlin.math.abs

/** L'heure exacte [time] (ms depuis 1970) lue au moment [elapsed] de l'horloge de la box, qui ne saute jamais. */
data class TimeReading(val time: Long, val elapsed: Long)

/** L'heure d'Internet (SNTP). Rien n'est envoyé que la demande : ni nom, ni lieu, ni heure de la box. */
class Ntp(
    private val hosts: List<String> = listOf("0.pool.ntp.org", "1.pool.ntp.org", "2.pool.ntp.org", "3.pool.ntp.org"),
    private val port: Int = 123,
    private val timeoutMs: Int = 3_000,
    private val elapsed: () -> Long,
) {
    private val random = SecureRandom()

    /** L'heure sur laquelle deux serveurs au moins sont d'accord, ou null : un seul pourrait se tromper. */
    fun read(): TimeReading? {
        val readings = mutableListOf<TimeReading>()
        for (host in hosts) {
            val reading = try {
                ask(host)
            } catch (_: IOException) {
                continue
            }
            if (readings.any { abs((it.time - it.elapsed) - (reading.time - reading.elapsed)) <= AGREE_MS }) return reading
            readings += reading
        }
        return null
    }

    private fun ask(host: String): TimeReading = DatagramSocket().use { socket ->
        socket.soTimeout = timeoutMs
        // Seul le serveur interrogé peut répondre.
        socket.connect(InetAddress.getByName(host), port)
        val question = ByteArray(SIZE)
        question[0] = 0x23 // version 4, client
        // Un nombre au hasard à la place de notre heure : le serveur le renvoie, ce qui prouve qu'il a bien lu la demande.
        val nonce = random.nextLong()
        ByteBuffer.wrap(question).putLong(40, nonce)
        val sent = elapsed()
        socket.send(DatagramPacket(question, SIZE))
        val packet = DatagramPacket(ByteArray(SIZE), SIZE)
        socket.receive(packet)
        val received = elapsed()
        parse(packet.data, packet.length, nonce, sent, received) ?: throw IOException("réponse NTP inutilisable")
    }

    internal companion object {
        const val SIZE = 48
        private const val AGREE_MS = 2_000L
        /** De 1900 (NTP) à 1970. */
        private const val EPOCH_SECONDS = 2_208_988_800L

        fun parse(bytes: ByteArray, length: Int, nonce: Long, sent: Long, received: Long): TimeReading? {
            if (length < SIZE) return null
            val buffer = ByteBuffer.wrap(bytes)
            val first = bytes[0].toInt() and 0xff
            val stratum = bytes[1].toInt() and 0xff
            // Alarme 3 : serveur pas encore à l'heure. Mode 4 : réponse d'un serveur. Strate 0 : refus.
            if (first shr 6 == 3 || first and 7 != 4 || stratum !in 1..15 || buffer.getLong(24) != nonce) return null
            val arrived = millis(buffer.getLong(32))
            val answered = millis(buffer.getLong(40))
            val travel = (received - sent) - (answered - arrived)
            if (answered < arrived || travel < 0) return null
            return TimeReading(answered + travel / 2, received)
        }

        private fun millis(timestamp: Long): Long {
            val seconds = timestamp ushr 32
            // Le compteur repart de zéro en 2036.
            val era = if (seconds < 0x8000_0000L) 0x1_0000_0000L else 0L
            return (seconds + era - EPOCH_SECONDS) * 1000 + ((timestamp and 0xffff_ffffL) * 1000 ushr 32)
        }
    }
}
