package com.openluach.board

import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread
import kotlin.random.Random
import kotlin.time.Duration.Companion.minutes
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

/** Une demande venue d'un téléphone par Internet, et sa réponse. */
class RemoteCall(val device: String, val method: String, val path: String, val type: String?, val body: ByteArray)
class RemoteReply(val status: Int, val type: String?, val body: ByteArray)

/**
 * L'administration par Internet, seulement si on l'a activée sur la télé. La box appelle elle-même le
 * relais : rien à ouvrir sur la connexion de la synagogue. Un téléphone s'associe une fois, devant la
 * télé, avec le QR code ; il apparaît ensuite dans la liste des appareils, comme ceux du Wi-Fi.
 */
class RemoteAccess(
    file: File,
    private val site: String,
    private val sessions: SessionStore,
    private val nanoTime: () -> Long = System::nanoTime,
) {
    enum class State { OFF, CONNECTING, CONNECTED }

    /** Ce que la télé montre pendant une association. */
    sealed interface Link {
        data object Hidden : Link
        data class Waiting(val url: String, val secondsLeft: Int) : Link
        data class Paired(val device: String) : Link
    }

    private class Shown(val secret: ByteArray, val until: Long)
    private class Identity(val token: String, val on: Boolean) { val box = RemoteSeal.boxId(token) }

    private val storage = SafeFile(file)
    @Volatile private var identity: Identity? = storage.read(::parse)

    /** Qui exécute les demandes : l'administration en marche, s'il y en a une. */
    @Volatile var target: ((RemoteCall) -> RemoteReply)? = null

    @Volatile var state = State.OFF
        private set

    private var shown: Shown? = null
    /** Le lien donné à un appareil du Wi-Fi. À part, pour ne pas changer le QR code que montre la télé. */
    private var given: Shown? = null
    private var ending: Link = Link.Hidden
    private var renewals = 0

    /** Change à chaque arrêt ou démarrage : les fils d'avant s'arrêtent d'eux-mêmes. */
    @Volatile private var generation = 0

    // Une demande copiée par le relais ne doit pas pouvoir être rejouée : chacune porte un numéro qui ne sert
    // qu'une fois, et l'époque en cours, qui change quand la box redémarre ou que la liste devient longue.
    private var epoch = RemoteSeal.hex(RemoteSeal.bytes(8))
    private val seen = HashSet<String>()

    val on: Boolean get() = identity?.on == true

    /** À appeler au lancement : reprend si l'accès était activé. */
    @Synchronized
    fun start() {
        if (on && state == State.OFF) listen()
    }

    @Synchronized
    fun turnOn() {
        if (on) return
        save(Identity(identity?.token ?: RemoteSeal.hex(RemoteSeal.bytes(32)), true))
        listen()
    }

    /** Les téléphones restent associés, mais plus rien ne passe. */
    @Synchronized
    fun turnOff() {
        hideLink()
        given = null
        generation++
        state = State.OFF
        identity?.let { save(Identity(it.token, false)) }
    }

    // ---- association ----

    @Synchronized
    fun showLink() {
        renewals = 0
        renew()
    }

    private fun renew() {
        shown = Shown(RemoteSeal.bytes(16), nanoTime() + LIFETIME.inWholeNanoseconds)
    }

    @Synchronized
    fun hideLink() {
        shown = null
        ending = Link.Hidden
    }

    @Synchronized
    fun link(): Link {
        val current = shown ?: return ending
        val box = identity?.box ?: return Link.Hidden
        val left = current.until - nanoTime()
        if (left <= 0) {
            if (++renewals > MAX_RENEWALS) hideLink() else renew()
            return link()
        }
        return Link.Waiting(url(box, current), (left / 1_000_000_000).toInt() + 1)
    }

    // Après « # » : le navigateur ne l'envoie à aucun serveur.
    private fun url(box: String, link: Shown) = "$site/tele/#$box.${RemoteSeal.hex(link.secret)}"

    /** Un lien pour un appareil déjà associé sur le Wi-Fi, qui peut ainsi passer par Internet. Null si l'accès est arrêté. */
    @Synchronized
    fun giveLink(): String? {
        val box = identity?.takeIf { it.on }?.box ?: return null
        return url(box, Shown(RemoteSeal.bytes(16), nanoTime() + LIFETIME.inWholeNanoseconds).also { given = it })
    }

    // ---- demandes ----

    /** Ouvre une demande du relais, l'exécute et renvoie la réponse chiffrée. Null si elle n'a aucun sens. */
    internal fun handle(envelope: ByteArray): ByteArray? {
        val box = identity?.takeIf { it.on }?.box ?: return null
        if (envelope.size < RemoteSeal.HEAD || envelope[0] != RemoteSeal.VERSION) return null
        val device = RemoteSeal.hex(envelope.copyOfRange(2, RemoteSeal.HEAD))
        val sealed = envelope.copyOfRange(RemoteSeal.HEAD, envelope.size)
        return when (envelope[1]) {
            RemoteSeal.PAIR -> pair(box, device, sealed)
            RemoteSeal.CALL -> call(box, device, sealed)
            else -> null
        }
    }

    @Synchronized
    private fun pair(box: String, device: String, sealed: ByteArray): ByteArray {
        val unknown = byteArrayOf(RemoteSeal.VERSION, RemoteSeal.UNKNOWN)
        val (current, key, message) = listOfNotNull(shown, given).filter { it.until > nanoTime() }.firstNotNullOfOrNull { link ->
            val key = RemoteSeal.pairingKey(link.secret, box)
            RemoteSeal.open(key, "pair $box $device", sealed)?.let { Triple(link, key, it) }
        } ?: return unknown
        val id = message.head.string("id") ?: return unknown
        if (message.body.size != 32 || sessions.findRemote(device) != null) return unknown
        val label = AdminServer.deviceLabel(message.head.string("agent")?.take(400))
        val saved = runCatching { sessions.pairRemote(device, message.body, label) }.isSuccess
        if (saved && current === given) given = null
        else if (saved) {
            shown = null
            ending = Link.Paired(label)
        }
        val head = buildJsonObject { put("id", id); put("status", if (saved) 200 else 500); put("epoch", epoch()) }
        return byteArrayOf(RemoteSeal.VERSION, RemoteSeal.PAIR) + RemoteSeal.seal(key, "paired $box $device $id", head, ByteArray(0))
    }

    private fun call(box: String, device: String, sealed: ByteArray): ByteArray {
        val unknown = byteArrayOf(RemoteSeal.VERSION, RemoteSeal.UNKNOWN)
        val key = sessions.findRemote(device)?.remoteKey ?: return unknown
        val message = RemoteSeal.open(key, "call $box $device", sealed) ?: return unknown
        val head = message.head
        val id = head.string("id")?.takeIf { it.length == 32 } ?: return unknown
        fun reply(status: Int, type: String?, body: ByteArray) = byteArrayOf(RemoteSeal.VERSION, RemoteSeal.CALL) +
            RemoteSeal.seal(key, "reply $box $device $id", buildJsonObject { put("id", id); put("status", status); put("type", type); put("epoch", epoch()) }, body)

        // Rien n'a été exécuté : le téléphone recommence avec la bonne époque.
        if (!fresh(head.string("epoch"), id)) return reply(STALE, null, ByteArray(0))
        val method = head.string("method").orEmpty()
        val path = head.string("path").orEmpty()
        val type = head.string("type")
        if (!allowed(method, path) || type?.matches(TYPE) == false) return reply(403, JSON, """{"error":"not_remote"}""".toByteArray())
        val answer = try {
            target?.invoke(RemoteCall(device, method, path, type, message.body))
        } catch (_: IOException) {
            null
        } ?: return reply(503, JSON, """{"error":"starting"}""".toByteArray())
        if (answer.body.size > MAX_BODY) return reply(413, JSON, """{"error":"too_large"}""".toByteArray())
        return reply(answer.status, answer.type, answer.body)
    }

    @Synchronized
    private fun epoch() = epoch

    @Synchronized
    private fun fresh(claimed: String?, id: String): Boolean {
        if (claimed != epoch || !seen.add(id)) return false
        if (seen.size >= MAX_SEEN) {
            seen.clear()
            epoch = RemoteSeal.hex(RemoteSeal.bytes(8))
        }
        return true
    }

    // ---- relais ----

    private fun listen() {
        val mine = ++generation
        state = State.CONNECTING
        val token = identity!!.token
        // Plusieurs attentes à la fois : une page en demande plusieurs d'un coup.
        repeat(LISTENERS) { thread(isDaemon = true, name = "accès par internet") { loop(mine, token) } }
    }

    private fun loop(mine: Int, token: String) {
        var failures = 0
        // Le premier appel répond tout de suite, pour savoir si le relais est joignable ; les suivants attendent une demande.
        var known = false
        while (generation == mine) {
            try {
                val request = post("$site/relay/poll" + if (known) "" else "?now", token, null)
                known = true
                if (generation == mine) state = State.CONNECTED
                failures = 0
                // Arrêté entre-temps, ce fil répond encore à ce qu'il vient de recevoir : sinon le téléphone attendrait pour rien.
                val id = request?.first ?: continue
                val reply = runCatching { handle(request.second) }.getOrNull() ?: byteArrayOf(RemoteSeal.VERSION, RemoteSeal.UNKNOWN)
                // Le téléphone a pu renoncer : ce n'est pas une panne.
                runCatching { post("$site/relay/answer/$id", token, reply) }
            } catch (_: Exception) {
                if (generation != mine) return
                state = State.CONNECTING
                known = false
                failures++
                // De plus en plus rarement, et pas toutes les box au même instant après une panne du site.
                val pause = minOf(FIRST_PAUSE_MS shl minOf(failures - 1, 10), MAX_PAUSE_MS)
                Thread.sleep(pause / 2 + Random.nextLong(pause / 2 + 1))
            }
        }
    }

    /** Le numéro et le contenu de la demande reçue, ou null s'il n'y en a pas. */
    private fun post(url: String, token: String, body: ByteArray?): Pair<String, ByteArray>? {
        val connection = URL(url).openConnection() as HttpURLConnection
        try {
            connection.requestMethod = "POST"
            connection.connectTimeout = 20_000
            connection.readTimeout = 75_000
            connection.instanceFollowRedirects = false
            connection.useCaches = false
            connection.doOutput = true
            connection.setRequestProperty("User-Agent", "OpenLuach")
            connection.setRequestProperty("Authorization", "Bearer $token")
            connection.setRequestProperty("Content-Type", "application/octet-stream")
            connection.setFixedLengthStreamingMode(body?.size ?: 0)
            connection.outputStream.use { if (body != null) it.write(body) }
            return when (val status = connection.responseCode) {
                204 -> null
                200 -> {
                    val id = connection.getHeaderField("X-Openluach-Request")?.takeIf { it.matches(ID) } ?: throw IOException("relais inattendu")
                    id to connection.inputStream.use { it.readUpTo(MAX_BODY + 64 * 1024) }
                }
                else -> throw IOException("relais : $status")
            }
        } finally {
            // Après une réponse lue en entier, Android garde la connexion pour la suivante ; sinon il la ferme.
            runCatching { connection.errorStream?.close() }
        }
    }

    private fun save(value: Identity) {
        storage.write(buildJsonObject { put("token", value.token); put("on", value.on) }.toString())
        identity = value
    }

    private fun parse(text: String): Identity = Json.parseToJsonElement(text).jsonObject.let {
        val token = it.getValue("token").jsonPrimitive.content
        require(token.matches(Regex("[0-9a-f]{64}")))
        Identity(token, it.getValue("on").jsonPrimitive.boolean)
    }

    internal companion object {
        /** La demande vient d'une autre époque, ou a déjà servi. */
        const val STALE = 425
        /** Autant que le relais, moins l'enveloppe. */
        const val MAX_BODY = 4 * 1024 * 1024 - 64 * 1024
        private const val MAX_SEEN = 20_000
        private const val MAX_RENEWALS = 3
        private const val LISTENERS = 3
        private const val FIRST_PAUSE_MS = 4_000L
        private const val MAX_PAUSE_MS = 5 * 60_000L
        private const val JSON = "application/json"
        private val LIFETIME = 5.minutes
        private val ID = Regex("[0-9a-f]{32}")
        private val TYPE = Regex("[a-z]+/[a-z0-9.+-]+(; ?charset=[A-Za-z0-9-]+)?")
        private val METHODS = setOf("GET", "POST", "PATCH", "DELETE")
        private val PATH = Regex("/api/(admin|media|display)(/[A-Za-z0-9_-]+)+(\\?[A-Za-z0-9_=&.,:%+-]*)?")

        /**
         * Ce qu'on peut faire de loin : tout, sauf associer un appareil et manier les sauvegardes, trop
         * lourdes et pleines de noms ; cela se fait sur le Wi-Fi de la synagogue.
         */
        fun allowed(method: String, path: String): Boolean {
            if (method !in METHODS || !path.matches(PATH)) return false
            val plain = path.substringBefore('?')
            return when {
                plain.startsWith("/api/media/") || plain == "/api/display/data" -> method == "GET"
                plain.startsWith("/api/display/") -> false
                plain == "/api/admin/pair" || plain == "/api/admin/info" -> false
                // Un appareil venu d'Internet ne peut pas en faire entrer d'autres.
                plain == "/api/admin/internet" || plain.startsWith("/api/admin/internet/") -> false
                else -> plain != "/api/admin/backup" && !plain.startsWith("/api/admin/backup/")
            }
        }
    }
}

internal fun java.io.InputStream.readUpTo(limit: Int): ByteArray {
    val out = java.io.ByteArrayOutputStream()
    val buffer = ByteArray(16 * 1024)
    while (true) {
        val count = read(buffer)
        if (count < 0) return out.toByteArray()
        if (out.size() + count > limit) throw IOException("trop long")
        out.write(buffer, 0, count)
    }
}
