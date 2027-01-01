@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import com.jewcal.core.places.Cities
import com.sun.net.httpserver.HttpServer
import java.io.File
import java.net.HttpURLConnection
import java.net.InetSocketAddress
import java.net.URI
import java.nio.file.Files
import java.util.concurrent.Executors
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

class RemoteAccessTest {
    private val dir: File = Files.createTempDirectory("remote").toFile()
    private var nano = 0L
    private val sessions = SessionStore(File(dir, "sessions.json")) { Instant.parse("2026-12-30T09:00:00Z") }
    private val pairing = Pairing()
    private val calls = mutableListOf<RemoteCall>()
    private var access = access()
    private val stops = mutableListOf<() -> Unit>()

    private fun access(site: String = "http://127.0.0.1:1") = RemoteAccess(File(dir, "remote.json"), site, sessions) { nano }.apply {
        target = { calls += it; RemoteReply(200, "application/json", """{"ok":true}""".toByteArray()) }
    }

    @AfterTest
    fun clean() {
        access.turnOff()
        stops.forEach { it() }
        dir.deleteRecursively()
    }

    /** Ce que fait la page du téléphone. */
    private inner class Phone(url: String) {
        val box = url.substringAfter('#').substringBefore('.')
        val secret = RemoteSeal.unhex(url.substringAfterLast('.'))
        val device = RemoteSeal.hex(RemoteSeal.bytes(8))
        val key = RemoteSeal.bytes(32)
        var epoch = ""

        private fun envelope(kind: Byte, sealed: ByteArray) = byteArrayOf(1, kind) + RemoteSeal.unhex(device) + sealed
        private fun id() = RemoteSeal.hex(RemoteSeal.bytes(16))

        fun pairing(id: String = id()): Pair<String, ByteArray> {
            val head = buildJsonObject { put("id", id); put("agent", "Mozilla/5.0 (iPhone; CPU) Safari/604") }
            return id to envelope(RemoteSeal.PAIR, RemoteSeal.seal(RemoteSeal.pairingKey(secret, box), "pair $box $device", head, key))
        }

        fun pair(): Int? {
            val (id, request) = pairing()
            val reply = access.handle(request) ?: return null
            if (reply[1] != RemoteSeal.PAIR) return null
            val head = RemoteSeal.open(RemoteSeal.pairingKey(secret, box), "paired $box $device $id", reply.copyOfRange(2, reply.size))!!.head
            epoch = head.getValue("epoch").jsonPrimitive.content
            return head.getValue("status").jsonPrimitive.int
        }

        fun request(method: String, path: String, body: String = "", id: String = id()): Pair<String, ByteArray> {
            val head = buildJsonObject { put("id", id); put("epoch", epoch); put("method", method); put("path", path); if (body.isNotEmpty()) put("type", "application/json") }
            return id to envelope(RemoteSeal.CALL, RemoteSeal.seal(key, "call $box $device", head, body.toByteArray()))
        }

        fun read(id: String, reply: ByteArray?): Pair<Int, String>? {
            if (reply == null || reply[1] != RemoteSeal.CALL) return null
            val message = RemoteSeal.open(key, "reply $box $device $id", reply.copyOfRange(2, reply.size)) ?: return null
            epoch = message.head.getValue("epoch").jsonPrimitive.content
            return message.head.getValue("status").jsonPrimitive.int to message.body.decodeToString()
        }

        fun call(method: String, path: String, body: String = ""): Pair<Int, String>? {
            val (id, request) = request(method, path, body)
            return read(id, access.handle(request))
        }
    }

    private fun phone(): Phone {
        access.turnOn()
        access.showLink()
        return Phone(assertIs<RemoteAccess.Link.Waiting>(access.link()).url)
    }

    @Test
    fun pairsOnceThenAnswers() {
        val phone = phone()
        assertTrue(phone.box.length == 32 && phone.secret.size == 16)
        assertEquals(200, phone.pair())
        assertEquals(RemoteAccess.Link.Paired("iPhone · Safari"), access.link())
        assertEquals(200 to """{"ok":true}""", phone.call("PATCH", "/api/admin/site", """{"name":"x"}"""))
        assertEquals("PATCH /api/admin/site {\"name\":\"x\"}", calls.single().run { "$method $path ${body.decodeToString()}" })
        // Le même QR code ne sert pas deux fois.
        assertNull(Phone("#${phone.box}.${RemoteSeal.hex(phone.secret)}").pair())
        // Après un redémarrage de la box, le téléphone est toujours reconnu, avec une nouvelle époque.
        val old = phone.epoch
        access = access()
        assertTrue(access.on)
        assertEquals(RemoteAccess.STALE, phone.call("GET", "/api/admin/me")?.first)
        assertNotEquals(old, phone.epoch)
        assertEquals(200, phone.call("GET", "/api/admin/me")?.first)
        val stored = SessionStore(File(dir, "sessions.json")).sessions.single()
        assertTrue(stored.remoteKey.contentEquals(phone.key))
    }

    @Test
    fun linkExpiresAndHides() {
        val phone = phone()
        nano += 6 * 60_000_000_000
        assertNull(phone.pair())
        val renewed = Phone(assertIs<RemoteAccess.Link.Waiting>(access.link()).url)
        assertFalse(renewed.secret.contentEquals(phone.secret))
        access.hideLink()
        assertNull(renewed.pair())
        // Une fenêtre oubliée finit par se fermer.
        access.showLink()
        repeat(5) { access.link(); nano += 6 * 60_000_000_000 }
        assertEquals(RemoteAccess.Link.Hidden, access.link())
        assertTrue(sessions.sessions.isEmpty())
    }

    @Test
    fun refusesForgeryReplayAndRevoked() {
        val phone = phone().apply { pair() }
        val (id, request) = phone.request("DELETE", "/api/admin/prayers/3")
        // Chaque octet compte.
        for (i in listOf(0, 1, 2, 9, 10, 25, request.size - 1)) {
            val changed = request.copyOf().also { it[i] = (it[i] + 1).toByte() }
            assertNull(phone.read(id, access.handle(changed)), "octet $i")
        }
        for (size in listOf(0, 1, 9, 10, 20, request.size - 1)) assertNull(phone.read(id, access.handle(request.copyOf(size))))
        assertTrue(calls.isEmpty())
        assertEquals(200, phone.read(id, access.handle(request))?.first)
        // Renvoyée par un relais malveillant : refusée, et rien n'est exécuté une seconde fois.
        assertEquals(RemoteAccess.STALE, phone.read(id, access.handle(request))?.first)
        assertEquals(1, calls.size)
        // Une réponse ne peut pas servir à une autre demande.
        val (other, second) = phone.request("GET", "/api/admin/me")
        assertNull(phone.read(id, access.handle(second)).takeIf { other != id })
        // Un autre appareil avec une autre clé.
        access.showLink()
        val stranger = Phone((access.link() as RemoteAccess.Link.Waiting).url)
        assertNull(stranger.call("GET", "/api/admin/me"))
        // Retiré depuis la liste des appareils.
        assertTrue(sessions.revoke(phone.device))
        assertNull(phone.call("GET", "/api/admin/me"))
        // Arrêté sur la télé.
        access.turnOff()
        assertNull(access.handle(request))
        assertEquals(2, calls.size)
    }

    @Test
    fun onlyTheAdministrationIsReachable() {
        for (path in listOf("/api/admin/me", "/api/admin/prayers/12", "/api/admin/halakha?limit=200&offset=0")) assertTrue(RemoteAccess.allowed("GET", path), path)
        assertTrue(RemoteAccess.allowed("GET", "/api/media/3") && RemoteAccess.allowed("GET", "/api/display/data"))
        for (path in listOf("/admin/", "/api/admin/pair", "/api/admin/backup", "/api/admin/backup/restore", "/api/admin/%62ackup", "/api/admin/../admin/backup",
            "/api/admin//backup", "/api/admin/me HTTP/1.1\r\nX: y", "/api/display/stream", "http://x/api/admin/me", "/api/health")) assertFalse(RemoteAccess.allowed("GET", path), path)
        assertFalse(RemoteAccess.allowed("POST", "/api/media/3") || RemoteAccess.allowed("CONNECT", "/api/admin/me"))
        val phone = phone().apply { pair() }
        assertEquals(403, phone.call("GET", "/api/admin/backup")?.first)
        access.target = null
        assertEquals(503, phone.call("GET", "/api/admin/me")?.first)
        assertTrue(calls.isEmpty())
    }

    private fun server(): Pair<AdminServer, Int> {
        val sites = SiteStore(File(dir, "site.json")) { Site.of(Cities.byId("jerusalem")!!) }
        val contents = ContentStore(File(dir, "content.json"), File(dir, "board.ln.json"), sites::site)
        val assets = Assets { null }
        val admin = AdminServer(BoardServer(sites::site, assets, contents::content), sites, contents, sessions, pairing, assets, internet = access)
        val port = runBlocking { admin.start(listOf(0)) }
        stops += admin::stop
        return admin to port
    }

    @Test
    fun reachesTheRealAdministration() {
        val (admin, port) = server()
        access.target = admin::remote
        val phone = phone().apply { pair() }
        assertEquals(200, phone.call("PATCH", "/api/admin/site", """{"name":"בית כנסת"}""")?.first)
        assertTrue("בית כנסת" in phone.call("GET", "/api/admin/site")!!.second)
        val cities = phone.call("GET", "/api/admin/cities")!!
        assertTrue(cities.first == 200 && Json.parseToJsonElement(cities.second).jsonObject.getValue("items").jsonArray.size > 10)
        assertEquals(404, phone.call("DELETE", "/api/admin/prayers/99")?.first)
        val device = Json.parseToJsonElement(phone.call("GET", "/api/admin/devices")!!.second).jsonObject.getValue("items").jsonArray.single().jsonObject
        assertEquals("true true", "${device["current"]} ${device["remote"]}")
        assertEquals(204, phone.call("POST", "/api/admin/logout", "{}")?.first)
        assertNull(phone.call("GET", "/api/admin/me"))

        // Quelqu'un du Wi-Fi qui imite l'en-tête interne n'obtient rien.
        for (proof in listOf("x ${phone.device}", phone.device, "")) {
            val connection = URI("http://127.0.0.1:$port/api/admin/site").toURL().openConnection() as HttpURLConnection
            connection.setRequestProperty("X-Openluach-Remote", proof)
            assertEquals(403, connection.responseCode)
        }
    }

    /** Un appareil déjà associé sur le Wi-Fi demande lui-même son lien, sans toucher au QR code de la télé. */
    @Test
    fun givesALinkToTheWifi() {
        val port = server().second
        val cookie = "openluach_session=" + sessions.create("Wi-Fi")
        fun wifi(method: String, path: String, body: String = "{}", cookies: String = cookie) =
            LocalHttp.send(port, method, path, mapOf("Cookie" to cookies, "Origin" to "http://127.0.0.1:$port", "Content-Type" to "application/json"), body.toByteArray())
                .let { it.status to it.body.decodeToString() }
        assertEquals(401, wifi("POST", "/api/admin/internet/link", cookies = "").first)
        assertEquals(409, wifi("POST", "/api/admin/internet/link").first)
        assertEquals(400, wifi("POST", "/api/admin/internet", "{}").first)
        assertTrue("\"on\":true" in wifi("POST", "/api/admin/internet", "{\"on\":true}").second)
        access.showLink()
        val onScreen = Phone((access.link() as RemoteAccess.Link.Waiting).url)
        val url = Json.parseToJsonElement(wifi("POST", "/api/admin/internet/link").second).jsonObject.getValue("url").jsonPrimitive.content
        val computer = Phone(url)
        assertEquals(200, computer.pair())
        assertNull(Phone(url).pair())
        // Le QR code de la télé est resté le même, et marche encore.
        assertIs<RemoteAccess.Link.Waiting>(access.link())
        assertEquals(200, onScreen.pair())
        for (path in listOf("/api/admin/internet", "/api/admin/internet/link")) assertEquals(403, computer.call("POST", path, "{}")?.first)
        val late = Phone(access.giveLink()!!)
        nano += 6 * 60_000_000_000
        assertNull(late.pair())
        assertTrue("\"on\":false" in wifi("POST", "/api/admin/internet", "{\"on\":false}").second)
    }

    /** Avec un faux relais : la box vient chercher la demande, puis rapporte la réponse. */
    @Test
    fun talksToTheRelay() {
        val asked = LinkedBlockingQueue<ByteArray>()
        val answers = LinkedBlockingQueue<Pair<String, ByteArray>>()
        val tokens = LinkedBlockingQueue<String>()
        val number = "ab".repeat(16)
        val relay = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).apply {
            executor = Executors.newCachedThreadPool()
            createContext("/relay/poll") { x ->
                tokens += x.requestHeaders.getFirst("Authorization")
                val next = asked.poll(300, TimeUnit.MILLISECONDS)
                if (next == null) x.sendResponseHeaders(204, -1) else {
                    x.responseHeaders.set("X-Openluach-Request", number)
                    x.sendResponseHeaders(200, next.size.toLong())
                    x.responseBody.write(next)
                }
                x.close()
            }
            createContext("/relay/answer/") { x ->
                answers += x.requestURI.path.substringAfterLast('/') to x.requestBody.readBytes()
                x.sendResponseHeaders(204, -1)
                x.close()
            }
            start()
        }
        stops += { relay.stop(0) }
        access = access("http://127.0.0.1:${relay.address.port}")
        val phone = phone()
        assertEquals(phone.box, RemoteSeal.boxId(tokens.poll(5, TimeUnit.SECONDS)!!.removePrefix("Bearer ")))
        phone.pair()
        val (id, request) = phone.request("GET", "/api/admin/me")
        asked += request
        val (to, reply) = assertNotNull(answers.poll(5, TimeUnit.SECONDS))
        assertEquals(number, to)
        assertEquals(200, phone.read(id, reply)?.first)
        assertEquals(RemoteAccess.State.CONNECTED, access.state)
        // Éteint puis rallumé : une attente d'avant ne doit pas avaler la demande.
        repeat(3) { access.turnOff(); access.turnOn(); access.start() }
        repeat(6) {
            val (again, next) = phone.request("GET", "/api/admin/me")
            asked += next
            assertEquals(200, phone.read(again, assertNotNull(answers.poll(5, TimeUnit.SECONDS)).second)?.first)
        }
        access.turnOff()
        assertEquals(RemoteAccess.State.OFF, access.state)
    }
}
