@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import com.jewcal.core.calendar.Gregorian
import com.jewcal.core.i18n.Lang
import com.jewcal.core.places.Cities
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.Application
import io.ktor.server.application.ApplicationCall
import io.ktor.server.application.ApplicationCallPipeline
import io.ktor.server.application.call
import io.ktor.server.application.install
import io.ktor.server.cio.CIO
import io.ktor.server.engine.EmbeddedServer
import io.ktor.server.engine.embeddedServer
import io.ktor.server.http.content.LocalFileContent
import io.ktor.server.request.contentType
import io.ktor.server.request.httpMethod
import io.ktor.server.request.path
import io.ktor.server.request.queryString
import io.ktor.server.request.receiveChannel
import io.ktor.server.request.userAgent
import io.ktor.server.response.header
import io.ktor.server.response.respond
import io.ktor.server.response.respondRedirect
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import io.ktor.server.routing.route
import io.ktor.server.routing.routing
import io.ktor.server.websocket.WebSockets
import io.ktor.util.AttributeKey
import io.ktor.utils.io.readAvailable
import io.ktor.utils.io.readBuffer
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import java.util.zip.GZIPOutputStream
import kotlin.time.Duration.Companion.days
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.io.readByteArray
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject

/**
 * L'administration web, ouverte au réseau local. Serveur à part de celui de l'écran : s'il ne peut
 * pas démarrer, le tableau s'affiche quand même.
 *
 * Tout est refusé par défaut ; seuls la page elle-même, [PUBLIC] et rien d'autre se passent d'un
 * appareil appairé.
 */
class AdminServer(
    private val board: BoardServer,
    private val sites: SiteStore,
    private val contents: ContentStore,
    private val sessions: SessionStore,
    private val pairing: Pairing,
    private val assets: Assets,
    private val isLocal: (String) -> Boolean = LanAddress::isLocal,
    private val clock: BoxClock? = null,
    private val backup: Backup? = null,
    private val internet: RemoteAccess? = null,
) {
    /** Un seul envoi à la fois : deux gros fichiers pourraient remplir la box. */
    private val uploading = AtomicBoolean()

    private var server: EmbeddedServer<*, *>? = null
    private var gate: Gate? = null

    /** Les quelques fichiers de la page, publics : lus une seule fois, pour que mille demandes ne coûtent pas mille copies. */
    private val files = ConcurrentHashMap<String, ByteArray>()

    /** Prouve qu'une demande vient de [remote], donc de l'application elle-même. Change à chaque lancement. */
    private val inside = RemoteSeal.hex(RemoteSeal.bytes(32))

    /** Exécute la demande d'un appareil associé par Internet, comme s'il était sur le Wi-Fi. */
    fun remote(call: RemoteCall): RemoteReply {
        val port = inner ?: throw IOException("administration arrêtée")
        val headers = mutableMapOf(REMOTE to "$inside ${call.device}")
        call.type?.let { headers["Content-Type"] = it }
        return LocalHttp.send(port, call.method, call.path, headers, call.body)
    }

    @Volatile private var inner: Int? = null

    /** Démarre sur le premier port libre et le renvoie. L'ordre est fixe pour que l'adresse change le moins possible. */
    suspend fun start(ports: List<Int> = PORTS): Int {
        // Le serveur web reste sur l'appareil ; seule la porte d'entrée est ouverte au réseau.
        val engine = embeddedServer(CIO, host = "127.0.0.1", port = 0) { module() }
        var failure: Exception? = null
        try {
            engine.startSuspend(wait = false)
            val port = engine.engine.resolvedConnectors().first().port
            inner = port
            val entry = Gate(port)
            gate = entry
            server = engine
            for (port in ports) {
                try {
                    return entry.open(port)
                } catch (e: IOException) {
                    failure = e
                }
            }
        } catch (e: Exception) {
            stop()
            throw e
        }
        stop()
        throw failure ?: IllegalArgumentException("aucun port")
    }

    fun stop() {
        inner = null
        gate?.close()
        gate = null
        server?.stop(gracePeriodMillis = 0, timeoutMillis = 500)
        server = null
    }

    fun Application.module() {
        install(WebSockets) { screenSockets() }
        intercept(ApplicationCallPipeline.Plugins) {
            call.protect()
            val refusal = call.refusal() ?: return@intercept
            call.error(refusal)
            finish()
        }
        routing {
            get("/") { call.respondRedirect("/admin/") }
            get("/admin/{path...}") {
                val path = call.parameters.getAll("path").orEmpty().joinToString("/")
                call.response.header(HttpHeaders.CacheControl, if (path.startsWith("assets/")) "public, max-age=31536000, immutable" else "no-cache")
                // Compressés pour tous : tout navigateur sait les lire, et la box garde trois fois moins en mémoire.
                val zipped = path.startsWith("assets/") && path.substringAfterLast('.') in setOf("js", "css")
                call.app("admin", path) { file ->
                    val bytes = files[file] ?: assets.open(file)?.use { it.readBytes() }?.let { if (zipped) gzip(it) else it }?.also { files[file] = it }
                    if (bytes != null && zipped) call.response.header(HttpHeaders.ContentEncoding, "gzip")
                    bytes
                }
            }
            with(board) { screenRoutes(alive = { call -> call.session()?.let { sessions.isAlive(it.id) } == true }) }
            route("/api/admin") { api() }
        }
    }

    private fun gzip(bytes: ByteArray): ByteArray = ByteArrayOutputStream().also { out -> GZIPOutputStream(out).use { it.write(bytes) } }.toByteArray()

    // ---- protections ----

    private class Refusal(val status: HttpStatusCode, val code: String, details: String? = null) : Exception(details)

    private fun ApplicationCall.protect() {
        response.header("X-Content-Type-Options", "nosniff")
        response.header("Referrer-Policy", "no-referrer")
        response.header("X-Frame-Options", "SAMEORIGIN")
        response.header("Content-Security-Policy", CSP)
        if (request.path().startsWith("/api/")) response.header(HttpHeaders.CacheControl, "no-store")
    }

    /** Pourquoi refuser cette demande, ou null si elle peut continuer. */
    private fun ApplicationCall.refusal(): Refusal? {
        request.headers[REMOTE]?.let { return remoteRefusal(it) }
        if (!isLocal(peer())) return Refusal(HttpStatusCode.Forbidden, "not_local")
        // Un site piégé peut faire pointer son nom vers la box (DNS rebinding) : seule une adresse en chiffres est acceptée.
        val host = request.headers.getAll(HttpHeaders.Host)?.singleOrNull()
        if (host == null || !host.matches(HOST)) return Refusal(HttpStatusCode.Forbidden, "bad_host")
        // Une autre page ne doit pas pouvoir agir avec le cookie de l'utilisateur (CSRF).
        val origin = request.headers.getAll(HttpHeaders.Origin)
        val reads = request.httpMethod in setOf(HttpMethod.Get, HttpMethod.Head) && request.headers[HttpHeaders.Upgrade] == null
        if (if (origin == null) !reads else origin.singleOrNull() != "http://$host") return Refusal(HttpStatusCode.Forbidden, "bad_origin")

        val path = request.path()
        if (path == "/" || path == "/admin" || path.startsWith("/admin/") || path in PUBLIC) return null
        val session = request.cookies[COOKIE]?.let(sessions::find) ?: return Refusal(HttpStatusCode.Unauthorized, "unauthorized")
        attributes.put(SESSION, session)
        return null
    }

    /** Une demande passée par [remote]. Les protections du Wi-Fi n'ont pas de sens ici : le chiffrement a déjà prouvé qui parle. */
    private fun ApplicationCall.remoteRefusal(proof: String): Refusal? {
        val (key, device) = proof.split(' ').takeIf { it.size == 2 } ?: return Refusal(HttpStatusCode.Forbidden, "not_local")
        // Un visiteur du Wi-Fi passe par la porte d'entrée, qui connaît son adresse.
        if (peer().isNotEmpty() && gate != null || !MessageDigest.isEqual(key.toByteArray(), inside.toByteArray())) return Refusal(HttpStatusCode.Forbidden, "not_local")
        val query = request.queryString().let { if (it.isEmpty()) "" else "?$it" }
        if (!RemoteAccess.allowed(request.httpMethod.value, request.path() + query)) return Refusal(HttpStatusCode.Forbidden, "not_remote")
        attributes.put(SESSION, sessions.findRemote(device, touch = true) ?: return Refusal(HttpStatusCode.Unauthorized, "unauthorized"))
        return null
    }

    /** L'adresse du visiteur. Vide, donc refusée, pour une connexion qui n'est pas passée par la porte d'entrée. */
    private fun ApplicationCall.peer(): String = gate.let { if (it == null) request.local.remoteAddress else it.peer(request.local.remotePort).orEmpty() }

    private fun ApplicationCall.session(): Session? = attributes.getOrNull(SESSION)

    private suspend fun ApplicationCall.error(refusal: Refusal) = json(
        buildJsonObject {
            put("error", refusal.code)
            refusal.message?.let { put("details", it) }
        },
        refusal.status,
    )

    private suspend fun ApplicationCall.bytes(limit: Int, seconds: Int): ByteArray {
        val bytes = try {
            withTimeout(seconds.seconds) { receiveChannel().readBuffer(limit + 1L).readByteArray() }
        } catch (_: TimeoutCancellationException) {
            throw Refusal(HttpStatusCode.RequestTimeout, "too_slow")
        }
        if (bytes.size > limit) throw Refusal(HttpStatusCode.PayloadTooLarge, "too_large")
        return bytes
    }

    private suspend fun ApplicationCall.body(limit: Int = MAX_BODY): JsonObject {
        // Un formulaire d'une autre page ne peut pas envoyer ce type sans l'accord du serveur.
        if (runCatching { request.contentType().withoutParameters() }.getOrNull() != ContentType.Application.Json) {
            throw Refusal(HttpStatusCode.UnsupportedMediaType, "json_expected")
        }
        val bytes = bytes(limit, seconds = 15)
        return runCatching { Json.parseToJsonElement(bytes.decodeToString()) as JsonObject }
            .getOrElse { throw Refusal(HttpStatusCode.BadRequest, "invalid_body") }
    }

    /** Une route de l'API. Les erreurs prévues deviennent des réponses ; les autres ne disent rien de l'intérieur. */
    private fun Route.on(method: HttpMethod, path: String, block: suspend ApplicationCall.() -> Unit) = route(path, method) {
        handle {
            try {
                call.block()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Refusal) {
                call.error(e)
            } catch (e: InvalidInput) {
                call.error(Refusal(HttpStatusCode.BadRequest, "invalid_input", e.message))
            } catch (e: BackupRefused) {
                call.error(Refusal(if (e.code == Backup.CHANGED) HttpStatusCode.Conflict else HttpStatusCode.BadRequest, e.code))
            } catch (_: IOException) {
                call.error(Refusal(HttpStatusCode.InternalServerError, "storage_error"))
            } catch (_: Exception) {
                call.error(Refusal(HttpStatusCode.InternalServerError, "internal_error"))
            }
        }
    }

    private fun notFound(): Nothing = throw Refusal(HttpStatusCode.NotFound, "not_found")
    private suspend fun ApplicationCall.done() = respond(HttpStatusCode.NoContent)
    private suspend fun <T> disk(block: () -> T): T = withContext(Dispatchers.IO) { block() }

    // ---- API ----

    private fun Route.api() {
        access()
        settings()
        backup?.let { backups(it) }
        internet?.let { internet(it) }
        on(HttpMethod.Post, "/prayers/reorder") {
            val ids = (body()["ids"] as? JsonArray)?.map { (it as? JsonPrimitive)?.longOrNull ?: throw InvalidInput("ids : nombres attendus") }
                ?: throw InvalidInput("ids : liste attendue")
            disk { contents.reorderPrayers(ids) }
            done()
        }
        on(HttpMethod.Post, "/urgent-alerts/{id}/dismiss") {
            val now = JsonPrimitive(board.now().toString())
            val id = id()
            disk { contents.edit(Collection.ALERTS, id) { JsonObject(it + ("dismissed_at" to now)) } } ?: notFound()
            done()
        }
        on(HttpMethod.Post, "/media") {
            // Comme pour le JSON : un formulaire d'une autre page ne peut pas envoyer ces types.
            val type = runCatching { request.contentType().withoutParameters() }.getOrNull()
            if (type != ContentType.Image.JPEG && type != ContentType.Image.PNG) throw Refusal(HttpStatusCode.UnsupportedMediaType, "image_expected")
            val bytes = bytes(MediaStore.MAX_BYTES, seconds = 60)
            val image = disk { contents.saveImage(bytes) }
            json(
                buildJsonObject {
                    put("id", image.id)
                    put("filename", image.file.name)
                    put("mime", image.mime)
                    put("width", image.width)
                    put("height", image.height)
                    put("bytes", bytes.size)
                    put("url", "/api/media/${image.id}")
                    put("created_at", board.now().toString())
                },
                HttpStatusCode.Created,
            )
        }
        for (collection in Collection.all) crud(collection)
    }

    /** L'accès par Internet, réglé depuis le Wi-Fi seulement : [RemoteAccess.allowed] le refuse à un appareil lointain. */
    private fun Route.internet(access: RemoteAccess) {
        fun state() = buildJsonObject { put("on", access.on); put("connected", access.state == RemoteAccess.State.CONNECTED) }
        on(HttpMethod.Get, "/internet") { json(state()) }
        on(HttpMethod.Post, "/internet") {
            val on = (body(limit = 256)["on"] as? JsonPrimitive)?.booleanOrNull ?: throw InvalidInput("on : vrai ou faux attendu")
            disk { if (on) access.turnOn() else access.turnOff() }
            json(state())
        }
        on(HttpMethod.Post, "/internet/link") {
            val url = access.giveLink() ?: throw Refusal(HttpStatusCode.Conflict, "internet_off")
            json(buildJsonObject { put("url", url) })
        }
    }

    /** Tout le tableau en un fichier, et retour. Recevoir ne change rien : on montre d'abord ce que contient le fichier. */
    private fun Route.backups(backup: Backup) {
        on(HttpMethod.Get, "/backup") {
            val file = disk { backup.export() }
            try {
                val day = board.today()
                response.header(HttpHeaders.ContentDisposition, "attachment; filename=\"openluach-$day.zip\"")
                respond(LocalFileContent(file, ContentType.Application.Zip))
            } finally {
                file.delete()
            }
        }
        on(HttpMethod.Post, "/backup/upload") {
            if (runCatching { request.contentType().withoutParameters() }.getOrNull() != ContentType.Application.Zip) {
                throw Refusal(HttpStatusCode.UnsupportedMediaType, "zip_expected")
            }
            if (!uploading.compareAndSet(false, true)) throw Refusal(HttpStatusCode.Conflict, "busy")
            try {
                val file = disk { backup.upload() }
                try {
                    save(file)
                    json(disk { backup.receive(file) })
                } finally {
                    file.delete()
                }
            } finally {
                uploading.set(false)
            }
        }
        on(HttpMethod.Post, "/backup/restore") {
            val id = body(limit = 256).string("id") ?: throw InvalidInput("id : texte attendu")
            json(disk { backup.restore(id) } ?: notFound())
        }
        on(HttpMethod.Get, "/backup/previous") { json(buildJsonObject { put("previous", disk { backup.undoable() } ?: JsonNull) }) }
        on(HttpMethod.Post, "/backup/undo") { json(disk { backup.undo() } ?: notFound()) }
    }

    /** Écrit le corps de la demande au fur et à mesure : il ne tiendrait pas en mémoire. */
    private suspend fun ApplicationCall.save(file: File) = try {
        withTimeout(10.minutes) {
            withContext(Dispatchers.IO) {
                val input = receiveChannel()
                val buffer = ByteArray(64 * 1024)
                var total = 0L
                file.outputStream().use { out ->
                    while (true) {
                        val count = input.readAvailable(buffer, 0, buffer.size)
                        if (count < 0) break
                        total += count
                        if (total > Backup.MAX_BYTES) throw Refusal(HttpStatusCode.PayloadTooLarge, "too_large")
                        out.write(buffer, 0, count)
                    }
                    out.fd.sync()
                }
            }
        }
    } catch (_: TimeoutCancellationException) {
        throw Refusal(HttpStatusCode.RequestTimeout, "too_slow")
    }

    private fun Route.access() {
        on(HttpMethod.Get, "/info") { json(buildJsonObject { put("auth", "code") }) }
        on(HttpMethod.Post, "/pair") {
            val code = body(limit = 256).string("code")?.filter { it.isDigit() }.orEmpty()
            val device = deviceLabel(request.userAgent())
            val peer = peer()
            var token = ""
            when (disk { pairing.attempt(code, peer, device) { token = sessions.create(device) } }) {
                Pairing.Result.PAIRED -> {
                    response.header(HttpHeaders.SetCookie, "$COOKIE=$token; Max-Age=${400.days.inWholeSeconds}; Path=/; HttpOnly; SameSite=Strict")
                    json(ME)
                }
                Pairing.Result.BAD_CODE -> throw Refusal(HttpStatusCode.Unauthorized, "bad_code")
                Pairing.Result.NO_CODE -> throw Refusal(HttpStatusCode.Unauthorized, "no_code")
                Pairing.Result.TOO_MANY_ATTEMPTS -> throw Refusal(HttpStatusCode.TooManyRequests, "too_many_attempts")
            }
        }
        on(HttpMethod.Get, "/me") { json(ME) }
        on(HttpMethod.Post, "/logout") {
            disk { sessions.revoke(session()!!.id) }
            response.header(HttpHeaders.SetCookie, "$COOKIE=; Max-Age=0; Path=/; HttpOnly; SameSite=Strict")
            done()
        }
        on(HttpMethod.Get, "/devices") {
            val mine = session()!!.id
            json(items(sessions.sessions.sortedByDescending { it.lastSeenAt }.map { s ->
                buildJsonObject {
                    put("id", s.id)
                    put("label", s.label)
                    put("created_at", s.createdAt.toString())
                    put("last_seen_at", s.lastSeenAt.toString())
                    put("current", s.id == mine)
                    put("remote", s.remoteKey != null)
                }
            }))
        }
        on(HttpMethod.Delete, "/devices/{id}") {
            val id = parameters["id"].orEmpty()
            if (disk { sessions.revoke(id) }) done() else notFound()
        }
    }

    private fun Route.settings() {
        on(HttpMethod.Get, "/site") { json(sites.site.toAdminJson()) }
        on(HttpMethod.Patch, "/site") {
            val input = body()
            json(disk {
                sites.update { old ->
                    old.patched(input).also { new ->
                        if (new.logo != old.logo && new.logo?.let(contents::hasImage) == false) throw InvalidInput("logo_media_id : image introuvable, renvoyez-la")
                    }
                }
            }.toAdminJson())
        }
        on(HttpMethod.Get, "/cities") {
            json(items(Cities.all.map { city ->
                buildJsonObject {
                    put("id", city.id)
                    putJsonObject("names") { for (lang in listOf(Lang.FR, Lang.HE, Lang.EN)) put(lang.name.lowercase(), city.names[lang]) }
                    put("latitude", city.latitude)
                    put("longitude", city.longitude)
                    put("elevation_m", city.elevation)
                    put("timezone", city.timeZoneId)
                    put("israel", city.israel)
                    put("candle_lighting_offset_min", city.candleLightingMinutes)
                }
            }))
        }
        on(HttpMethod.Get, "/themes") { json(items(Site.THEMES.map(::JsonPrimitive))) }
        on(HttpMethod.Get, "/day-times") { json(board.dayTimeChoices()) }
        on(HttpMethod.Get, "/clock") { json(clockJson()) }
        // Sans Internet, c'est le téléphone du responsable qui remet le tableau à l'heure.
        on(HttpMethod.Post, "/clock") {
            val text = body(limit = 256).string("now") ?: throw InvalidInput("now : date attendue")
            val time = Instant.parseOrNull(text)?.takeIf { it in OLDEST..NEWEST } ?: throw InvalidInput("now : date invalide")
            val target = clock ?: notFound()
            if (!disk { target.setFromPhone(time) }) throw Refusal(HttpStatusCode.Conflict, "internet_time")
            json(clockJson())
        }
        on(HttpMethod.Get, "/shabbat-state") { json(board.holyState()) }
        on(HttpMethod.Get, "/import-report") {
            json(buildJsonObject { put("warnings", JsonArray(contents.content.importWarnings.map(::JsonPrimitive))) })
        }
        on(HttpMethod.Delete, "/import-report") {
            disk { contents.clearImportWarnings() }
            done()
        }
    }

    private fun clockJson() = buildJsonObject {
        val status = clock?.status()
        put("now", (status?.now ?: board.now()).toString())
        put("source", (status?.source ?: BoxClock.Source.DEVICE).code)
        put("synced_at", status?.syncedAt?.toString())
        put("phone_allowed", status?.phoneAllowed ?: false)
    }

    private fun Route.crud(collection: Collection) {
        val path = "/${collection.path}"
        on(HttpMethod.Get, path) {
            val list = contents.content.of(collection)
            val sorted = when (collection) {
                Collection.PRAYERS -> list.sortedWith(compareBy({ it["day_code"].toString().toInt() }, { it.string("sort_order")?.toInt() }))
                Collection.HAZKAROT -> list.sortedBy { it.string("name") }
                else -> list.sortedByDescending { it.id }
            }
            val query = request.queryParameters
            val offset = query["offset"]?.toIntOrNull()?.coerceAtLeast(0) ?: 0
            val limit = query["limit"]?.toIntOrNull()?.takeIf { it in 1..ContentStore.MAX_ITEMS } ?: ContentStore.MAX_ITEMS
            json(buildJsonObject {
                put("items", JsonArray(present(collection, sorted.drop(offset).take(limit))))
                put("total", list.size)
            })
        }
        on(HttpMethod.Post, path) {
            val input = body()
            val item = disk { contents.create(collection, input) }
            json(present(collection, listOf(item)).single(), HttpStatusCode.Created)
        }
        on(HttpMethod.Get, "$path/{id}") {
            json(present(collection, listOf(contents.find(collection, id()) ?: notFound())).single())
        }
        on(HttpMethod.Patch, "$path/{id}") {
            val id = id()
            val input = body()
            val item = disk { contents.replace(collection, id, input) } ?: notFound()
            json(present(collection, listOf(item)).single())
        }
        on(HttpMethod.Delete, "$path/{id}") {
            val id = id()
            if (disk { contents.delete(collection, id) }) done() else notFound()
        }
    }

    private fun ApplicationCall.id(): Long = parameters["id"]?.toLongOrNull() ?: throw Refusal(HttpStatusCode.BadRequest, "invalid_id")

    private fun items(list: List<kotlinx.serialization.json.JsonElement>) = buildJsonObject { put("items", JsonArray(list)) }

    /** Ajoute les champs calculés du contrat, qui ne sont pas enregistrés. */
    private fun present(collection: Collection, items: List<JsonObject>): List<JsonObject> = when (collection) {
        Collection.ANNOUNCEMENTS -> items.map { JsonObject(it + ("created_by" to JsonPrimitive("admin"))) }
        Collection.HAZKAROT -> {
            val today = board.jewishDay()
            val lang = sites.site.lang
            synchronized(Board.ENGINE_LOCK) {
                items.map { item ->
                    val memorial = runCatching { item.toMemorial() }.getOrNull()
                    JsonObject(
                        item + mapOf(
                            "hebrew_label" to JsonPrimitive(memorial?.hebrewLabel(lang).orEmpty()),
                            "next_date" to JsonPrimitive(memorial?.let { Gregorian.fromFixed(it.next(today)).toString() }.orEmpty()),
                        ),
                    )
                }
            }
        }
        else -> items
    }

    companion object {
        val PORTS = listOf(8080, 8081, 8082)
        private val OLDEST = Instant.parse("2026-01-01T00:00:00Z")
        private val NEWEST = Instant.parse("2100-01-01T00:00:00Z")
        private const val REMOTE = "X-Openluach-Remote"
        internal const val COOKIE = "openluach_session"
        private const val MAX_BODY = 64 * 1024
        private val PUBLIC = setOf("/api/admin/info", "/api/admin/pair")
        private val HOST = Regex("(\\d{1,3}(\\.\\d{1,3}){3}|localhost)(:\\d{1,5})?")
        private val SESSION = AttributeKey<Session>("session")
        private val ME = buildJsonObject { put("authenticated", true) }
        private const val CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
            "font-src 'self' data:; connect-src 'self' ws:; frame-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'self'"

        /** « iPhone · Safari » : assez pour reconnaître son appareil dans la liste. */
        internal fun deviceLabel(userAgent: String?): String {
            val ua = userAgent.orEmpty()
            fun first(vararg names: Pair<String, String>) = names.firstOrNull { it.first in ua }?.second
            val system = first("iPhone" to "iPhone", "iPad" to "iPad", "Android" to "Android", "Windows" to "Windows", "Mac OS" to "Mac", "Linux" to "Linux")
            val browser = first("Edg" to "Edge", "SamsungBrowser" to "Samsung", "Firefox" to "Firefox", "FxiOS" to "Firefox", "CriOS" to "Chrome", "Chrome" to "Chrome", "Safari" to "Safari")
            return listOfNotNull(system, browser).joinToString(" · ").ifEmpty { "?" }
        }
    }
}
