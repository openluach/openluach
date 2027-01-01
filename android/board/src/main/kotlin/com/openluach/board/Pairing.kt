@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import java.io.File
import java.security.MessageDigest
import java.security.SecureRandom
import kotlin.time.Clock
import kotlin.time.Duration.Companion.days
import kotlin.time.Duration.Companion.minutes
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

/**
 * Le code affiché sur la télé pour appairer un téléphone. Il n'existe que pendant que quelqu'un le
 * demande à l'écran, ne sert qu'une fois et meurt après trop d'essais.
 * [nanoTime] ne dépend pas de l'heure de la box, qui peut être fausse.
 */
class Pairing(private val nanoTime: () -> Long = System::nanoTime) {
    enum class Result { PAIRED, BAD_CODE, NO_CODE, TOO_MANY_ATTEMPTS }

    /** Ce que la télé doit montrer. */
    sealed interface Status {
        data object Hidden : Status
        data class Waiting(val code: String, val secondsLeft: Int) : Status
        data object Exhausted : Status
        data class Paired(val device: String) : Status
    }

    private class Shown(val code: String, val until: Long) {
        val failures = HashMap<String, Int>()
    }

    private val random = SecureRandom()
    private var shown: Shown? = null
    private var ending: Status = Status.Hidden
    private var renewals = 0

    @Synchronized
    fun show() {
        renewals = 0
        renew()
    }

    private fun renew() {
        shown = Shown(random.nextInt(1_000_000).toString().padStart(6, '0'), nanoTime() + LIFETIME.inWholeNanoseconds)
    }

    @Synchronized
    fun hide() {
        shown = null
        ending = Status.Hidden
    }

    @Synchronized
    fun status(): Status {
        val current = shown ?: return ending
        val left = current.until - nanoTime()
        if (left <= 0) {
            // Encore à l'écran : un code neuf remplace l'ancien. Pas sans fin : une fenêtre oubliée se ferme.
            if (++renewals > MAX_RENEWALS) hide() else renew()
            return status()
        }
        return Status.Waiting(current.code, (left / 1_000_000_000).toInt() + 1)
    }

    /** Un essai depuis l'adresse [peer]. En cas de succès, [accept] enregistre l'appareil et le code est consommé ; s'il échoue, le code reste bon. */
    @Synchronized
    fun attempt(code: String, peer: String, device: String, accept: () -> Unit = {}): Result {
        val current = shown?.takeIf { it.until > nanoTime() } ?: return Result.NO_CODE
        // Compté par adresse : un appareil malveillant ne grille pas tout de suite le code des autres.
        if ((current.failures[peer] ?: 0) >= MAX_PER_PEER) return Result.TOO_MANY_ATTEMPTS
        if (MessageDigest.isEqual(code.toByteArray(), current.code.toByteArray())) {
            accept()
            shown = null
            ending = Status.Paired(device)
            return Result.PAIRED
        }
        current.failures[peer] = (current.failures[peer] ?: 0) + 1
        if (current.failures.values.sum() >= MAX_TOTAL) {
            shown = null
            ending = Status.Exhausted
        }
        return if (shown == null || current.failures[peer] == MAX_PER_PEER) Result.TOO_MANY_ATTEMPTS else Result.BAD_CODE
    }

    private companion object {
        val LIFETIME = 5.minutes
        const val MAX_PER_PEER = 5
        const val MAX_TOTAL = 20
        const val MAX_RENEWALS = 3
    }
}

/** Un téléphone ou un ordinateur appairé, sur le Wi-Fi ([tokenHash]) ou par Internet ([remoteKey]). */
class Session(val id: String, val tokenHash: String, val label: String, val createdAt: Instant, val lastSeenAt: Instant, val remoteKey: ByteArray? = null) {
    fun seen(now: Instant) = Session(id, tokenHash, label, createdAt, now, remoteKey)
}

/**
 * Les appareils appairés, jusqu'à ce qu'on les retire : pas d'expiration par date, car l'horloge d'une box
 * peut repartir de 1970 après une coupure et déconnecter tout le monde. Pour le Wi-Fi, seule l'empreinte du
 * jeton est gardée. Par Internet, il faut la clé elle-même, pour déchiffrer : elle reste dans le dossier
 * privé de l'application et n'est jamais dans une sauvegarde.
 */
class SessionStore(file: File, private val clock: () -> Instant = { Clock.System.now() }) {
    private val storage = SafeFile(file)
    private val random = SecureRandom()

    @Volatile
    var sessions: List<Session> = storage.read(::parse).orEmpty()
        private set

    /** Enregistre l'appareil et renvoie son jeton, qu'on ne pourra plus relire ensuite. */
    @Synchronized
    fun create(label: String): String {
        val token = hex(ByteArray(32).also(random::nextBytes))
        val now = clock()
        add(Session(hex(ByteArray(8).also(random::nextBytes)), hash(token), label, now, now))
        return token
    }

    /** Enregistre un appareil venu par Internet, avec la clé qu'il a choisie. */
    @Synchronized
    internal fun pairRemote(id: String, key: ByteArray, label: String) {
        val now = clock()
        add(Session(id, "", label, now, now, key))
    }

    // Au-delà de la limite, l'appareil resté le plus longtemps sans venir perd son accès.
    private fun add(session: Session) = save(sessions.sortedByDescending { it.lastSeenAt }.take(MAX_SESSIONS - 1) + session)

    @Synchronized
    fun find(token: String): Session? {
        val hash = hash(token)
        return touch(sessions.firstOrNull { it.tokenHash == hash } ?: return null)
    }

    /** Un appareil venu par Internet. Sa clé reste à vérifier. */
    @Synchronized
    internal fun findRemote(device: String, touch: Boolean = false): Session? {
        val session = sessions.firstOrNull { it.id == device && it.remoteKey != null } ?: return null
        return if (touch) touch(session) else session
    }

    private fun touch(session: Session): Session {
        val now = clock()
        // Une écriture par jour suffit ; une horloge revenue en arrière est aussi corrigée.
        if (now - session.lastSeenAt > 1.days || now < session.lastSeenAt - 1.days) {
            val seen = session.seen(now)
            runCatching { save(sessions.map { if (it === session) seen else it }) }
            return seen
        }
        return session
    }

    fun isAlive(id: String): Boolean = sessions.any { it.id == id }

    @Synchronized
    fun revoke(id: String): Boolean = sessions.any { it.id == id }.also { if (it) save(sessions.filter { s -> s.id != id }, forget = true) }

    @Synchronized
    fun revokeAll() = save(emptyList(), forget = true)

    private fun save(value: List<Session>, forget: Boolean = false) {
        val text = buildJsonObject { put("sessions", JsonArray(value.map(::toJson))) }.toString()
        storage.write(text)
        // Une révocation doit aussi disparaître de la copie de secours, sinon elle pourrait revenir.
        if (forget) storage.write(text)
        sessions = value
    }

    private fun toJson(s: Session): JsonObject = buildJsonObject {
        put("id", s.id)
        put("token_sha256", s.tokenHash)
        put("label", s.label)
        put("created_at", s.createdAt.toString())
        put("last_seen_at", s.lastSeenAt.toString())
        s.remoteKey?.let { put("remote_key", hex(it)) }
    }

    private fun parse(text: String): List<Session> =
        Json.parseToJsonElement(text).jsonObject.getValue("sessions").jsonArray.map { it.jsonObject }.map {
            fun field(key: String) = it.getValue(key).jsonPrimitive.content
            Session(field("id"), field("token_sha256"), field("label"), Instant.parse(field("created_at")), Instant.parse(field("last_seen_at")),
                it["remote_key"]?.jsonPrimitive?.content?.let(RemoteSeal::unhex))
        }

    private fun hash(token: String) = hex(MessageDigest.getInstance("SHA-256").digest(token.toByteArray()))
    private fun hex(bytes: ByteArray) = bytes.joinToString("") { (it.toInt() and 0xff).toString(16).padStart(2, '0') }

    private companion object {
        const val MAX_SESSIONS = 20
    }
}
