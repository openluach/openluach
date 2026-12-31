@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.http.defaultForFilePath
import io.ktor.http.withCharset
import io.ktor.server.application.Application
import io.ktor.server.application.ApplicationCall
import io.ktor.server.application.install
import io.ktor.server.cio.CIO
import io.ktor.server.engine.EmbeddedServer
import io.ktor.server.engine.embeddedServer
import io.ktor.server.response.respondBytes
import io.ktor.server.response.respondText
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import io.ktor.server.routing.routing
import io.ktor.server.websocket.WebSockets
import io.ktor.server.websocket.pingPeriod
import io.ktor.server.websocket.webSocket
import io.ktor.websocket.send
import java.io.InputStream
import java.util.Base64
import java.util.concurrent.ConcurrentHashMap
import kotlin.time.Clock
import kotlin.time.Duration.Companion.seconds
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Donne un fichier embarqué (écrans web, fonds), ou null s'il n'existe pas. */
fun interface Assets {
    fun open(path: String): InputStream?
}

/**
 * Le serveur local du tableau. Son API est décrite dans api/openapi.yaml,
 * pour que les écrans React fonctionnent sans changement.
 */
class BoardServer(
    private val site: () -> Site,
    private val assets: Assets,
    private val content: () -> Content = { Content() },
    private val clock: () -> Instant = { Clock.System.now() },
    /** Permet « ?now=… » pour simuler une date. Réservé au développement. */
    private val allowSimulatedTime: Boolean = false,
    private val media: MediaStore? = null,
) {
    private var server: EmbeddedServer<*, *>? = null
    private val backgrounds = ConcurrentHashMap<String, String>()

    /** Démarre sur l'appareil seulement (127.0.0.1) et renvoie le port. */
    suspend fun start(port: Int = 0): Int {
        val engine = embeddedServer(CIO, host = "127.0.0.1", port = port) { module() }
        engine.startSuspend(wait = false)
        server = engine
        return engine.engine.resolvedConnectors().first().port
    }

    fun stop() {
        server?.stop(gracePeriodMillis = 0, timeoutMillis = 500)
        server = null
    }

    fun Application.module() {
        install(WebSockets) { screenSockets() }
        routing {
            get("/api/health") { call.json(buildJsonObject { put("status", "ok") }) }
            screenRoutes()
        }
    }

    /** L'écran et ses données. [alive] : ferme le flux quand il devient faux (appareil révoqué). */
    internal fun Route.screenRoutes(alive: (ApplicationCall) -> Boolean = { true }) {
        get("/api/display/config") { call.json(board().config()) }
        get("/api/display/data") {
            val simulated = call.request.queryParameters["now"]?.takeIf { allowSimulatedTime }
            val now = simulated?.let { Instant.parseOrNull(it) } ?: clock()
            call.json(board().data(now, ::background))
        }
        webSocket("/api/display/stream") {
            var last = moment()
            // L'écran a pu charger ses données juste avant un changement : on le fait tout relire.
            send(buildJsonObject { put("type", "site.changed") }.toString())
            while (alive(call)) {
                delay(1.seconds)
                val current = moment()
                if (current == last) continue
                // Le contenu compte aussi : le gabarit de l'écran dépend de la présence d'offices.
                val type = if (current.site != last.site || current.content !== last.content) "site.changed" else "calendar.changed"
                last = current
                send(buildJsonObject { put("type", type) }.toString())
            }
        }
        get("/api/media/{id}") {
            val file = call.parameters["id"]?.toLongOrNull()?.let { media?.find(it) }
                ?: return@get call.respondText("introuvable", status = HttpStatusCode.NotFound)
            call.respondBytes(withContext(Dispatchers.IO) { file.readBytes() }, ContentType.defaultForFilePath(file.name))
        }
        get("/display/{path...}") { call.app(assets, "display", call.parameters.getAll("path").orEmpty().joinToString("/")) }
    }

    private fun board(): Board {
        val current = content()
        return Board(site(), current.schedule, current.memorials, current.bulletins)
    }

    /** Ce qui doit rafraîchir l'écran sans attendre. */
    private data class Moment(
        val site: Site,
        val content: Content,
        val civilDay: Int,
        val jewishDay: Int,
        val state: HolyState,
        /** Change aussi quand une annonce commence ou qu'une alerte expire. */
        val bulletins: Map<String, JsonArray>,
    )

    private fun moment(): Moment = synchronized(Board.ENGINE_LOCK) {
        val current = site()
        val content = content()
        val board = Board(current)
        val now = clock()
        val civil = board.civilDay(now)
        val jewish = board.jewishDay(now)
        Moment(current, content, civil, jewish, board.state(now), board.active(content, now))
    }

    /** Où l'on en est de Chabbat ou de la fête, pour l'administration. */
    internal fun holyState(): JsonObject = synchronized(Board.ENGINE_LOCK) {
        val board = Board(site())
        val now = clock()
        val window = board.holyWindow(now)
        buildJsonObject {
            put("state", board.state(now).code)
            put("candle_lighting", window?.start?.toString())
            put("havdalah", window?.end?.toString())
        }
    }

    internal fun dayTimeChoices(): JsonObject = Board(site()).dayTimeChoices(clock())

    internal fun now(): Instant = clock()

    /** La date civile à la synagogue, « 2026-12-31 ». */
    internal fun today(): String = clock().toLocalDateTime(TimeZone.of(site().timeZone)).date.toString()

    internal fun jewishDay(): Int = synchronized(Board.ENGINE_LOCK) { Board(site()).jewishDay(clock()) }

    private fun background(mood: String): String = backgrounds.getOrPut(mood) {
        val bytes = assets.open("themes/$mood.png")?.use { it.readBytes() } ?: return ""
        "data:image/png;base64," + Base64.getEncoder().encodeToString(bytes)
    }
}

internal fun WebSockets.WebSocketOptions.screenSockets() {
    pingPeriod = 20.seconds
    // L'écran n'envoie rien : un gros message est forcément une erreur ou une attaque.
    maxFrameSize = 4096
}

internal suspend fun ApplicationCall.json(body: JsonObject, status: HttpStatusCode = HttpStatusCode.OK) =
    respondText(body.toString(), ContentType.Application.Json, status)

/** Sert l'application React du dossier [app] des fichiers embarqués. */
internal suspend fun ApplicationCall.app(assets: Assets, app: String, path: String) = app(app, path) { file -> assets.open(file)?.use { it.readBytes() } }

internal suspend fun ApplicationCall.app(app: String, path: String, read: (String) -> ByteArray?) {
    val safe = path.isNotEmpty() && path.split('/').none { it == ".." || it.isEmpty() }
    val file = if (safe) read("$app/$path") else null
    if (file != null) {
        val type = ContentType.defaultForFilePath(path)
        return respondBytes(file, if (type.match(ContentType.Text.Plain)) type.withCharset(Charsets.UTF_8) else type)
    }
    // Un fichier absent est une erreur ; toute autre adresse est un écran de l'application React.
    if (path.startsWith("assets/")) return respondText("introuvable", status = HttpStatusCode.NotFound)
    val index = read("$app/index.html")
        ?: return respondText("Écrans absents de l'application", status = HttpStatusCode.NotFound)
    respondBytes(index, ContentType.Text.Html)
}
