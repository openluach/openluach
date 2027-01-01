@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import kotlin.time.Duration.Companion.days
import kotlin.time.Duration.Companion.hours
import kotlin.time.Duration.Companion.minutes
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.longOrNull

/** Une version publiée sur le site. Android vérifie en plus, lui-même, qu'elle porte notre signature. */
data class Release(val code: Int, val version: String, val minSdk: Int, val url: String, val size: Long, val sha256: String) {
    companion object {
        const val MAX_SIZE = 100L * 1024 * 1024

        /** Lit l'annonce trouvée à l'adresse [source]. Null si elle est incomplète ou renvoie vers un autre site. */
        fun parse(text: String, source: String): Release? = runCatching {
            val json = Json.parseToJsonElement(text) as JsonObject
            fun field(key: String) = json.getValue(key) as JsonPrimitive
            val url = URL(URL(source), field("url").contentOrNull!!)
            val from = URL(source)
            require(url.protocol == from.protocol && url.host == from.host && url.port == from.port && url.userInfo == null)
            Release(
                code = field("code").intOrNull!!.also { require(it > 0) },
                version = field("version").contentOrNull!!.also { require(it.matches(Regex("[0-9][0-9A-Za-z.-]{0,30}"))) },
                minSdk = field("min_sdk").intOrNull!!,
                url = url.toString(),
                size = field("size").longOrNull!!.also { require(it in 1..MAX_SIZE) },
                sha256 = field("sha256").contentOrNull!!.also { require(it.matches(Regex("[0-9a-f]{64}"))) },
            )
        }.getOrNull()
    }
}

/** Demande au site s'il y a une nouvelle version. Rien n'est envoyé : ni nom, ni lieu, ni modèle de la box. */
class ReleaseSource(private val address: String) {
    /** Null si l'annonce est illisible. */
    fun latest(): Release? = open(address) { connection ->
        val bytes = connection.inputStream.use { it.readNBytesCompat(MAX_ANNOUNCEMENT) }
        Release.parse(bytes.decodeToString(), address)
    }

    /** Télécharge [release] dans [target]. Un fichier incomplet ou modifié est effacé et refusé. */
    fun download(release: Release, target: File) {
        try {
            val digest = MessageDigest.getInstance("SHA-256")
            var total = 0L
            open(release.url) { connection ->
                connection.inputStream.use { input ->
                    target.outputStream().use { output ->
                        val buffer = ByteArray(64 * 1024)
                        while (true) {
                            val count = input.read(buffer)
                            if (count < 0) break
                            total += count
                            if (total > release.size) throw IOException("fichier trop grand")
                            digest.update(buffer, 0, count)
                            output.write(buffer, 0, count)
                        }
                    }
                }
            }
            if (total != release.size) throw IOException("fichier incomplet")
            if (digest.digest().joinToString("") { "%02x".format(it) } != release.sha256) throw IOException("fichier modifié")
        } catch (e: IOException) {
            target.delete()
            throw e
        }
    }

    private fun <T> open(url: String, read: (HttpURLConnection) -> T): T {
        val connection = URL(url).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = TIMEOUT_MS
            connection.readTimeout = TIMEOUT_MS
            connection.instanceFollowRedirects = false
            connection.useCaches = false
            // Sans cela, Android enverrait le modèle de la box.
            connection.setRequestProperty("User-Agent", "OpenLuach")
            if (connection.responseCode != HttpURLConnection.HTTP_OK) throw IOException("réponse ${connection.responseCode}")
            return read(connection)
        } finally {
            connection.disconnect()
        }
    }

    private fun java.io.InputStream.readNBytesCompat(limit: Int): ByteArray {
        val buffer = ByteArray(limit + 1)
        var size = 0
        while (size <= limit) {
            val count = read(buffer, size, limit + 1 - size)
            if (count < 0) break
            size += count
        }
        if (size > limit) throw IOException("annonce trop longue")
        return buffer.copyOf(size)
    }

    private companion object {
        const val TIMEOUT_MS = 20_000
        const val MAX_ANNOUNCEMENT = 8 * 1024
    }
}

/**
 * Quand la box peut se relancer toute seule. Jamais pendant Chabbat ou une fête, ni la veille : si quelque chose
 * tournait mal, personne ne pourrait y toucher. Jamais près d'un office. La nuit d'abord ; une box éteinte la nuit
 * se met à jour de jour, après [PATIENCE].
 */
object UpdateWindow {
    private val NIGHT = 2..3
    private val CALM = 60.minutes
    private val BEFORE_HOLY = 24.hours
    private val PATIENCE = 2.days

    /** [known] : depuis quand la box connaît cette nouvelle version. */
    fun isOpen(site: Site, schedule: List<ScheduleEntry>, now: Instant, known: Instant): Boolean = synchronized(Board.ENGINE_LOCK) {
        val board = Board(site, schedule)
        // Sans calcul possible (pôles), on ne sait pas quand est Chabbat : on ne touche à rien.
        val holy = board.holyWindow(now) ?: return false
        if (now >= holy.start - BEFORE_HOLY) return false
        // Un office commencé il y a moins d'une heure n'est peut-être pas fini.
        if (board.nextServices(now - CALM).any { it.at > now - CALM && it.at < now + CALM }) return false
        val hour = now.toLocalDateTime(TimeZone.of(site.timeZone)).hour
        return hour in NIGHT || now - known >= PATIENCE
    }
}
