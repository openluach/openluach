package com.openluach.board

import com.jewcal.core.places.Cities
import io.ktor.client.plugins.websocket.WebSockets
import io.ktor.client.plugins.websocket.webSocket
import io.ktor.client.request.get
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpStatusCode
import io.ktor.server.testing.testApplication
import io.ktor.websocket.Frame
import io.ktor.websocket.readText
import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlinx.coroutines.withTimeout

class BoardServerTest {
    private var site = Site.of(Cities.byId("jerusalem")!!)
    private val files = mapOf("display/index.html" to "ACCUEIL", "display/assets/a.js" to "JS", "secret" to "SECRET")
    private val server = BoardServer({ site }, { files[it]?.byteInputStream() })

    @Test
    fun servesTheScreensAndTheData() = testApplication {
        application { with(server) { module() } }
        assertEquals("ACCUEIL", client.get("/display/h").bodyAsText())
        assertEquals("JS", client.get("/display/assets/a.js").bodyAsText())
        assertEquals(HttpStatusCode.NotFound, client.get("/display/assets/absent.js").status)
        assertFalse("SECRET" in client.get("/display/%2e%2e/secret").bodyAsText())
        assertTrue("Asia/Jerusalem" in client.get("/api/display/config").bodyAsText())
        assertTrue("holy_window" in client.get("/api/display/data").bodyAsText())
    }

    @Test
    fun simulatedTimeIsIgnoredByDefault() = testApplication {
        application { with(server) { module() } }
        assertFalse("\"now\":\"2030" in client.get("/api/display/data?now=2030-01-01T00:00:00Z").bodyAsText())
    }

    @Test
    fun announcesSettingsChanges() = testApplication {
        application { with(server) { module() } }
        val ws = createClient { install(WebSockets) }
        ws.webSocket("/api/display/stream") {
            suspend fun next() = (withTimeout(5_000) { incoming.receive() } as Frame.Text).readText()
            val refresh = """{"type":"site.changed"}"""
            assertEquals(refresh, next())
            site = site.copy(name = "Nouveau nom")
            assertEquals(refresh, next())
        }
    }

    @Test
    fun settingsSurviveARestartAndACorruptFile() {
        val file = Files.createTempDirectory("site").resolve("site.json").toFile()
        val fallback = Site.of(Cities.byId("paris")!!)
        assertFalse(SiteStore(file) { fallback }.configured)
        SiteStore(file) { fallback }.save(site.copy(name = "בית", havdalah = Havdalah.MIN_72))
        val again = SiteStore(file) { fallback }
        assertTrue(again.configured)
        assertEquals(site.copy(name = "בית", havdalah = Havdalah.MIN_72), again.site)
        file.writeText("{ abîmé")
        assertEquals(fallback, SiteStore(file) { fallback }.site)
    }
}
