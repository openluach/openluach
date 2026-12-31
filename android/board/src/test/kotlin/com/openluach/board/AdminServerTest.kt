@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import com.jewcal.core.calendar.HebrewCalendar
import com.jewcal.core.places.Cities
import io.ktor.client.HttpClient
import io.ktor.client.plugins.websocket.WebSockets
import io.ktor.client.plugins.websocket.webSocket
import io.ktor.client.request.header
import io.ktor.client.request.request
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsBytes
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpMethod
import io.ktor.http.setCookie
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import io.ktor.websocket.Frame
import io.ktor.websocket.readText
import java.io.File
import java.io.IOException
import java.net.Socket
import java.net.URI
import java.nio.file.Files
import java.util.zip.GZIPInputStream
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

private const val HOST = "192.168.1.20:8080"
private const val PRAYER = """{"day_code":1,"service":"מנחה","is_class":false,"minyanim":[{"kind":"relative","anchor":"sunset","offset_min":-20},
 {"kind":"fixed","summer":"19:30","winter":"16:30"}],"rounding":"down","reference_day":5,"valid_from":"2026-01-01","valid_to":null,"rosh_chodesh_only":false}"""
private const val HAZKARA = """{"name":"פלוני","male":true,"parents":"בן אלמוני","death":{"year":5783,"month":12,"day":10},"adar_rule":"second","always_shown":false}"""

class AdminServerTest {
    private val dir: File = Files.createTempDirectory("box").toFile()
    private var now = Instant.parse("2026-12-30T09:00:00Z")
    private var peerIsLocal = true
    private val files = mapOf("admin/index.html" to "ADMIN", "admin/assets/a.js" to "JS", "display/index.html" to "ECRAN", "secret" to "SECRET")

    private inner class Box {
        val sites = SiteStore(File(dir, "site.json")) { Site.of(Cities.byId("jerusalem")!!) }
        val media = MediaStore(File(dir, "media")) { now.toEpochMilliseconds() }
        val contents = ContentStore(File(dir, "content.json"), File(dir, "board.ln.json"), sites::site, { now }, media)
        val sessions = SessionStore(File(dir, "sessions.json")) { now }
        val backup = Backup(File(dir, "backup"), sites, contents, media) { now }.apply { resume() }
        val pairing = Pairing()
        val clock = BoxClock(File(dir, "clock.json"), { now.toEpochMilliseconds() }, { 0 })
        val assets = Assets { files[it]?.byteInputStream() }
        val board = BoardServer(sites::site, assets, contents::content, { now }, media = media)
        val server = AdminServer(board, sites, contents, sessions, pairing, assets, { peerIsLocal }, clock, backup)
        fun code(): String { pairing.show(); return (pairing.status() as Pairing.Status.Waiting).code }
    }

    private var box = Box()
    private var cookie: String? = null

    private fun admin(block: suspend ApplicationTestBuilder.() -> Unit) = testApplication {
        application { with(box.server) { module() } }
        block()
    }

    private suspend fun HttpClient.send(
        method: String, path: String, body: String? = null, host: String = HOST,
        origin: String? = if (method == "GET") null else "http://$host", type: String = "application/json",
    ): HttpResponse = request(path) {
        this.method = HttpMethod.parse(method)
        header("Host", host)
        origin?.let { header("Origin", it) }
        cookie?.let { header("Cookie", "openluach_session=$it") }
        body?.let { header("Content-Type", type); setBody(it.toByteArray()) }
    }

    private suspend fun HttpResponse.json() = Json.parseToJsonElement(bodyAsText()).jsonObject
    private fun JsonObject.str(key: String) = getValue(key).jsonPrimitive.content

    private suspend fun ApplicationTestBuilder.pair() {
        val answer = client.send("POST", "/api/admin/pair", """{"code":"${box.code()}"}""")
        assertEquals(200, answer.status.value)
        cookie = answer.setCookie().single().value
    }

    // ---- accès ----

    @Test fun nothingIsReadableWithoutASession() = admin {
        for (path in listOf(
            "/api/admin/me", "/api/admin/site", "/api/admin/hazkarot", "/api/admin/prayers", "/api/admin/devices", "/api/admin/cities", "/api/admin/day-times",
            "/api/admin/import-report", "/api/admin/unknown", "/api/display/data", "/api/display/config", "/display/h", "/autre",
            "/api/admin/info/", "/api/admin/%69nfo", "/api/admin//pair", "/admin%2f..%2fapi/admin/site",
        )) assertEquals(401, client.send("GET", path).status.value, path)
        assertEquals(401, client.send("POST", "/api/admin/prayers", PRAYER).status.value)
        cookie = "0".repeat(64)
        assertEquals(401, client.send("GET", "/api/admin/me").status.value)
    }

    @Test fun thePageItselfIsPublicButContainsOnlyTheApplication() = admin {
        assertEquals("ADMIN", client.send("GET", "/admin/").bodyAsText())
        assertEquals("ADMIN", client.send("GET", "/admin").bodyAsText())
        assertEquals("ADMIN", client.send("GET", "/admin/site").bodyAsText())
        val script = client.send("GET", "/admin/assets/a.js")
        assertEquals("gzip", script.headers["Content-Encoding"])
        assertEquals("JS", GZIPInputStream(script.bodyAsBytes().inputStream()).reader().readText())
        val missing = client.send("GET", "/admin/assets/b.js")
        assertEquals(404, missing.status.value)
        assertNull(missing.headers["Content-Encoding"])
        assertFalse("SECRET" in client.send("GET", "/admin/%2e%2e/secret").bodyAsText())
        assertEquals("code", client.send("GET", "/api/admin/info").json().str("auth"))
    }

    @Test fun theCodeWorksOnceAndTheSessionSurvivesARestart() = admin {
        assertEquals("no_code", client.send("POST", "/api/admin/pair", """{"code":"123456"}""").json().str("error"))
        val code = box.code()
        val answer = client.send("POST", "/api/admin/pair", """{"code":" ${code.take(3)}-${code.drop(3)}"}""")
        val set = answer.headers["Set-Cookie"]!!
        assertTrue("HttpOnly" in set && "SameSite=Strict" in set, set)
        assertEquals("no_code", client.send("POST", "/api/admin/pair", """{"code":"$code"}""").json().str("error"))
        cookie = answer.setCookie().single().value
        assertEquals(200, client.send("GET", "/api/admin/me").status.value)
        // Le jeton n'est écrit nulle part, seulement son empreinte.
        assertTrue(dir.listFiles()!!.none { cookie!! in it.readText() })
        assertNotNull(Box().sessions.find(cookie!!))
    }

    @Test fun wrongCodesAreLimited() = admin {
        val code = box.code()
        val wrong = if (code == "000000") "000001" else "000000"
        repeat(4) { assertEquals(401, client.send("POST", "/api/admin/pair", """{"code":"$wrong"}""").status.value) }
        assertEquals(429, client.send("POST", "/api/admin/pair", """{"code":"$wrong"}""").status.value)
        // Même le bon code ne passe plus pour cet appareil.
        assertEquals(429, client.send("POST", "/api/admin/pair", """{"code":"$code"}""").status.value)
    }

    @Test fun otherSitesCannotUseTheSession() = admin {
        pair()
        assertEquals(403, client.send("GET", "/api/admin/site", host = "evil.example:8080").status.value)
        assertEquals(403, client.send("GET", "/api/admin/site", host = "192.168.1.20.evil.example").status.value)
        assertEquals(403, client.send("PATCH", "/api/admin/site", """{"theme":"legacy"}""", origin = "http://evil.example").status.value)
        assertEquals(403, client.send("PATCH", "/api/admin/site", """{"theme":"legacy"}""", origin = null).status.value)
        assertEquals(403, client.send("PATCH", "/api/admin/site", """{"theme":"legacy"}""", origin = "null").status.value)
        assertEquals(403, client.send("PATCH", "/api/admin/site", """{"theme":"legacy"}""", origin = "http://192.168.1.20:9999").status.value)
        assertEquals(415, client.send("PATCH", "/api/admin/site", """{"theme":"legacy"}""", type = "text/plain").status.value)
        assertEquals("modern_dark", box.sites.site.theme)
        peerIsLocal = false
        assertEquals(403, client.send("GET", "/admin/").status.value)
    }

    @Test fun hugeOrBrokenBodiesAreRefused() = admin {
        assertEquals(413, client.send("POST", "/api/admin/pair", """{"code":"${"1".repeat(300)}"}""").status.value)
        pair()
        assertEquals(413, client.send("POST", "/api/admin/prayers", " ".repeat(70_000)).status.value)
        for (broken in listOf("", "[]", "{", "null", "[".repeat(60_000))) {
            assertEquals(400, client.send("POST", "/api/admin/prayers", broken).status.value, broken.take(5))
        }
    }

    @Test fun aRevokedDeviceLosesAccess() = admin {
        pair()
        val first = cookie
        pair()
        val devices = client.send("GET", "/api/admin/devices").json().getValue("items").jsonArray.map { it.jsonObject }
        assertEquals(2, devices.size)
        val other = devices.single { it.str("current") == "false" }
        assertEquals(204, client.send("DELETE", "/api/admin/devices/${other.str("id")}").status.value)
        assertEquals(200, client.send("GET", "/api/admin/me").status.value)
        assertEquals(204, client.send("POST", "/api/admin/logout").status.value)
        assertEquals(401, client.send("GET", "/api/admin/me").status.value)
        cookie = first
        assertEquals(401, client.send("GET", "/api/admin/me").status.value)
        // Ni la copie de secours ni le redémarrage ne rendent l'accès.
        File(dir, "sessions.json").writeText("{")
        assertNull(Box().sessions.find(first!!))
    }

    // ---- réglages ----

    @Test fun settingsAreCheckedSavedAndShown() = admin {
        pair()
        val site = client.send("PATCH", "/api/admin/site", """{"theme":"jerusalem","name":"בית","city_id":"haifa","vertical":true}""").json()
        assertEquals("jerusalem", site.str("theme"))
        assertEquals("30", site.str("candle_lighting_offset_min"))
        assertEquals("jerusalem", client.send("GET", "/api/display/config").json().str("theme"))
        assertEquals("haifa", Box().sites.site.cityId)
        val before = box.sites.site
        for (bad in listOf(
            """{"theme":"rose"}""", """{"timezone":"Mars/Base"}""", """{"timezone":"+02:00"}""", """{"latitude":91}""", """{"latitude":"1"}""", """{"latitude":1e999}""",
            """{"primary_language":"de"}""", """{"city_id":"nulle-part"}""", """{"name":" "}""", """{"havdalah_opinion":"3stars"}""", """{"show_seconds":true}""",
            """{"candle_lighting_offset_min":18.5}""", """{"theme":["legacy"]}""",
        )) assertEquals(400, client.send("PATCH", "/api/admin/site", bad).status.value, bad)
        assertEquals(before, box.sites.site)
    }

    @Test fun anImageIsSentThenUsedByAnAnnouncement() = admin {
        val png = java.io.ByteArrayOutputStream().also {
            javax.imageio.ImageIO.write(java.awt.image.BufferedImage(4, 3, java.awt.image.BufferedImage.TYPE_INT_RGB), "png", it)
        }.toByteArray()
        suspend fun upload(bytes: ByteArray, type: String = "image/png", origin: String = "http://$HOST") = client.request("/api/admin/media") {
            method = HttpMethod.Post
            header("Host", HOST); header("Origin", origin); header("Content-Type", type)
            cookie?.let { header("Cookie", "openluach_session=$it") }
            setBody(bytes)
        }
        assertEquals(401, upload(png).status.value)
        pair()
        assertEquals(403, upload(png, origin = "http://ailleurs.example").status.value)
        assertEquals(415, upload(png, type = "text/plain").status.value)
        assertEquals(400, upload("<html>".toByteArray()).status.value)
        assertEquals(413, upload(ByteArray(MediaStore.MAX_BYTES + 1)).status.value)
        val sent = upload(png)
        assertEquals(201, sent.status.value)
        val image = sent.json()
        val back = client.send("GET", image.str("url"))
        assertEquals("image/png", back.headers["Content-Type"])
        assertTrue(png.contentEquals(back.bodyAsBytes()))
        fun announcement(id: String) = """{"title":"קידוש","body_md":"","language":"he","start_at":"2026-12-01T00:00:00Z","priority":"normal","weight":3,"image_only":true,"image_media_id":$id}"""
        assertEquals(400, client.send("POST", "/api/admin/announcements", announcement("12")).status.value)
        assertEquals(201, client.send("POST", "/api/admin/announcements", announcement(image.str("id"))).status.value)
        assertEquals(image.str("id"), client.send("GET", "/api/display/data").json().getValue("announcements").jsonArray.single().jsonObject.str("image_media_id"))
        assertEquals(404, client.send("GET", "/api/media/../site.json").status.value)
        // La même image sert de logo.
        assertEquals("null", client.send("GET", "/api/display/config").json().getValue("logo_url").toString())
        for (bad in listOf("12", "\"x\"", "-1")) assertEquals(400, client.send("PATCH", "/api/admin/site", """{"logo_media_id":$bad}""").status.value, bad)
        assertEquals(image.str("id"), client.send("PATCH", "/api/admin/site", """{"logo_media_id":${image.str("id")}}""").json().str("logo_media_id"))
        client.send("PATCH", "/api/admin/site", """{"theme":"jerusalem"}""")
        assertEquals(image.str("url"), client.send("GET", "/api/display/config").json().str("logo_url"))
        // Pendant Chabbat : le tableau, sauf si la synagogue préfère un écran fixe.
        assertEquals("board", client.send("GET", "/api/admin/site").json().str("shabbat_mode"))
        assertEquals(400, client.send("PATCH", "/api/admin/site", """{"shabbat_mode":"off"}""").status.value)
        assertEquals("static_frozen", client.send("PATCH", "/api/admin/site", """{"shabbat_mode":"static_frozen"}""").json().str("shabbat_mode"))
        assertEquals("static_frozen", client.send("GET", "/api/admin/site").json().str("shabbat_mode"))
        assertEquals("null", client.send("PATCH", "/api/admin/site", """{"logo_media_id":null}""").json().getValue("logo_media_id").toString())
        cookie = null
        assertEquals(401, client.send("GET", image.str("url")).status.value)
    }

    @Test fun aBackupIsDownloadedCheckedRestoredAndUndone() = admin {
        suspend fun upload(bytes: ByteArray, type: String = "application/zip", origin: String = "http://$HOST") = client.request("/api/admin/backup/upload") {
            method = HttpMethod.Post
            header("Host", HOST); header("Origin", origin); header("Content-Type", type)
            cookie?.let { header("Cookie", "openluach_session=$it") }
            setBody(bytes)
        }
        for ((method, path) in listOf("GET" to "backup", "POST" to "backup/upload", "POST" to "backup/restore", "GET" to "backup/previous", "POST" to "backup/undo"))
            assertEquals(401, client.send(method, "/api/admin/$path", if (method == "POST") "{}" else null).status.value, path)
        pair()
        client.send("POST", "/api/admin/prayers", PRAYER)
        val saved = client.send("GET", "/api/admin/backup")
        assertEquals("attachment; filename=\"openluach-2026-12-30.zip\"", saved.headers["Content-Disposition"])
        val file = saved.bodyAsBytes()
        assertFalse(file.decodeToString().contains(cookie!!))
        assertEquals(0, File(dir, "backup").list()!!.size)

        client.send("POST", "/api/admin/hazkarot", HAZKARA)
        assertEquals(403, upload(file, origin = "http://ailleurs.example").status.value)
        assertEquals(415, upload(file, type = "text/plain").status.value)
        upload("<html>".toByteArray()).let { assertEquals(400 to "backup_damaged", it.status.value to it.json().str("error")) }
        val received = upload(file)
        assertEquals(200, received.status.value)
        val counts = received.json().getValue("counts").jsonObject
        assertEquals("1" to "0", counts.str("prayers") to counts.str("hazkarot"))
        assertEquals(1, box.contents.content.memorials.size) // recevoir ne change rien
        assertEquals("null", client.send("GET", "/api/admin/backup/previous").json().getValue("previous").toString())
        assertEquals(404, client.send("POST", "/api/admin/backup/undo", "{}").status.value)
        assertEquals(404, client.send("POST", "/api/admin/backup/restore", """{"id":"autre"}""").status.value)

        val order = """{"id":"${received.json().str("id")}"}"""
        assertEquals(200, client.send("POST", "/api/admin/backup/restore", order).status.value)
        assertEquals(0, box.contents.content.memorials.size)
        assertEquals(404, client.send("POST", "/api/admin/backup/restore", order).status.value)
        assertEquals(200, client.send("GET", "/api/admin/me").status.value) // le téléphone reste associé
        assertEquals("1", client.send("GET", "/api/admin/backup/previous").json().getValue("previous").jsonObject.getValue("counts").jsonObject.str("hazkarot"))
        assertEquals(200, client.send("POST", "/api/admin/backup/undo", "{}").status.value)
        assertEquals(1, box.contents.content.memorials.size)
    }

    @Test fun movingTheSiteByHandForgetsTheCity() = admin {
        pair()
        assertEquals("custom", client.send("PATCH", "/api/admin/site", """{"latitude":32.1}""").json().str("city_id"))
        assertEquals("Asia/Jerusalem", box.sites.site.timeZone)
        assertEquals("paris", client.send("PATCH", "/api/admin/site", """{"city_id":"paris","candle_lighting_offset_min":22}""").json().str("city_id"))
        assertEquals(22, box.sites.site.candleMinutes)
    }

    @Test fun theLayoutIsCheckedSavedAndShown() = admin {
        pair()
        val site = client.send("PATCH", "/api/admin/site", """{"layout":{"mode":"mixed","left":"memorials","countdown":false}}""").json()
        val layout = site.getValue("layout").jsonObject
        assertEquals(listOf("mixed", "weekday", "memorials", "day_times", "false"), listOf("mode", "right", "left", "bottom", "countdown").map { layout.str(it) })
        assertEquals(layout, client.send("GET", "/api/display/config").json()["layout"])
        assertEquals(box.sites.site, Box().sites.site)
        val before = box.sites.site

        // L'ordre et la durée des écrans se remplacent d'un bloc.
        fun screens(types: List<String>, on: Boolean = true, seconds: String = "20") =
            """{"layout":{"screens":[${types.joinToString { """{"type":"$it","on":$on,"seconds":$seconds,"full":false}""" }}]}}"""
        for (bad in listOf(
            """{"layout":"full"}""", """{"layout":{"mode":"free"}}""", """{"layout":{"right":"memorials"}}""", """{"layout":{"left":"day_times"}}""",
            """{"layout":{"bottom":"memorials"}}""", """{"layout":{"countdown":"true"}}""", """{"layout":{"color":"red"}}""", """{"layout":{"screens":[]}}""",
            screens(Layout.TYPES.drop(1)), screens(Layout.TYPES.drop(1) + Layout.TYPES[1]), screens(Layout.TYPES, on = false),
            screens(Layout.TYPES, seconds = "4"), screens(Layout.TYPES, seconds = "12.5"), screens(Layout.TYPES, seconds = "\"12\""),
        )) assertEquals(400, client.send("PATCH", "/api/admin/site", bad).status.value, bad)
        assertEquals(before, box.sites.site)
        assertEquals(200, client.send("PATCH", "/api/admin/site", screens(Layout.TYPES.reversed())).status.value)
        assertEquals(Layout.TYPES.reversed(), Box().sites.site.layout.screens.map { it.type })
        assertEquals("mixed", box.sites.site.layout.mode)
    }

    @Test fun aMissingOrBrokenLayoutKeepsTheOtherSettings() {
        val site = Site.of(Cities.byId("haifa")!!).copy(name = "בית", layout = Layout(mode = "full"))
        val json = site.toJson()
        assertEquals(site.copy(layout = Layout()), Site.fromJson(JsonObject(json - "layout")))
        assertEquals(site.copy(layout = Layout()), Site.fromJson(JsonObject(json + ("layout" to Json.parseToJsonElement("""{"mode":"?"}""")))))
        // Un écran apparu avec une mise à jour s'ajoute à la fin, sans toucher aux choix.
        val old = Layout(mode = "full", screens = Layout().screens.drop(1).reversed())
        val read = Layout.fromFile(old.toJson())
        assertEquals("full", read.mode)
        assertEquals(Layout.TYPES.drop(1).reversed() + Layout.TYPES[0], read.screens.map { it.type })
    }

    @Test fun layoutScreensMatchTheDisplay() {
        val source = File("../../web/display/src/core/layout.ts").readText()
        val list = source.substringAfter("SCREEN_TYPES = [").substringBefore("]")
        assertEquals(Layout.TYPES, Regex(""""(\w+)"""").findAll(list).map { it.groupValues[1] }.toList())
    }

    @Test fun thePhoneSetsTheTimeOnlyWithoutInternet() = admin {
        assertEquals(401, client.send("GET", "/api/admin/clock").status.value)
        assertEquals(401, client.send("POST", "/api/admin/clock", """{"now":"2027-01-06T10:00:00Z"}""").status.value)
        pair()
        assertEquals("device", client.send("GET", "/api/admin/clock").json().str("source"))
        for (bad in listOf("{}", """{"now":"demain"}""", """{"now":"1999-01-01T00:00:00Z"}""", """{"now":"2300-01-01T00:00:00Z"}"""))
            assertEquals(400, client.send("POST", "/api/admin/clock", bad).status.value, bad)
        val set = client.send("POST", "/api/admin/clock", """{"now":"2027-01-06T10:00:00Z"}""").json()
        assertEquals(listOf("phone", "2027-01-06T10:00:00Z", "2027-01-06T10:00:00Z"), listOf("source", "now", "synced_at").map { set.str(it) })
        box.clock.setFromInternet(TimeReading(set.str("now").let { kotlin.time.Instant.parse(it).toEpochMilliseconds() }, 0))
        val refused = client.send("POST", "/api/admin/clock", """{"now":"2027-01-06T11:00:00Z"}""")
        assertEquals(409, refused.status.value)
        assertEquals("internet_time", refused.json().str("error"))
    }

    @Test fun countdownsAreSet() = admin {
        pair()
        for (bad in listOf("[]", """{"autre":{}}""", """{"netz":{"mga":true}}""", """{"netz":{"start_min":0}}""", """{"netz":{"start_min":4}}""", """{"shma":{"mga":false}}""", """{"shma":{"on":1}}"""))
            assertEquals(400, client.send("PATCH", "/api/admin/site", """{"countdowns":$bad}""").status.value, bad)
        val shown = client.send("PATCH", "/api/admin/site", """{"countdowns":{"shma":{"gra":true,"start_min":20},"netz":{"on":false}}}""").json().getValue("countdowns").jsonObject
        assertEquals("""{"on":true,"start_min":20,"hold_min":5,"after_min":4,"full":true,"mga":true,"gra":true}""", shown.getValue("shma").toString())
        assertEquals(listOf("shma_mga", "shma_gra"), client.send("GET", "/api/display/data").json().getValue("countdowns").jsonArray.map { it.jsonObject.str("key") })
    }

    @Test fun dayTimesAreChosen() = admin {
        pair()
        for (bad in listOf("""[]""", """["inconnu"]""", """"sunset"""", """[1]"""))
            assertEquals(400, client.send("PATCH", "/api/admin/site", """{"day_times":$bad}""").status.value, bad)
        assertEquals(200, client.send("PATCH", "/api/admin/site", """{"day_times":["sunset","chatzot"]}""").status.value)
        val choices = client.send("GET", "/api/admin/day-times").json().getValue("items").jsonArray.map { it.jsonObject }
        assertEquals(listOf("chatzot", "sunset"), choices.filter { it.str("on") == "true" }.map { it.str("key") })
        assertEquals("שקיעה", choices.first { it.str("key") == "sunset" }.getValue("labels").jsonObject.str("he"))
        val shown = client.send("GET", "/api/display/data").json().getValue("day_times").jsonArray.map { it.jsonObject.str("key") }
        assertEquals(listOf("chatzot", "sunset"), shown)
    }

    @Test fun themesMatchTheScreens() {
        val source = File("../../web/display/src/core/themes.ts").readText()
        val ids = Regex("""^ {4}id: "(\w+)"""", RegexOption.MULTILINE).findAll(source).map { it.groupValues[1] }.toList()
        assertEquals(ids, Site.THEMES)
    }

    // ---- contenu ----

    @Test fun aRichPrayerIsKeptWhole() = admin {
        pair()
        val created = client.send("POST", "/api/admin/prayers", PRAYER)
        assertEquals(201, created.status.value)
        val sent = Json.parseToJsonElement(PRAYER).jsonObject
        assertEquals(sent, JsonObject(created.json().filterKeys { it in sent }))
        val again = Box().contents.content
        assertEquals(listOf(RelativeTime(Anchor.SUNSET, -20), FixedTime("19:30", "16:30")), again.schedule.single().minyanim)
        assertEquals(5, again.schedule.single().referenceDay)
        assertEquals("shul_h", client.send("GET", "/api/display/config").json().str("active_template_h"))
        val shown = client.send("GET", "/api/display/data").json().getValue("prayers").jsonObject.getValue("weekday").jsonArray
        assertEquals("מנחה", shown.single().jsonObject.str("service"))

        val id = created.json().str("id")
        val edited = client.send("PATCH", "/api/admin/prayers/$id", PRAYER.replace("מנחה", "ערבית")).json()
        assertEquals(id to created.json().str("created_at"), edited.str("id") to edited.str("created_at"))
        assertEquals(204, client.send("DELETE", "/api/admin/prayers/$id").status.value)
        assertEquals(404, client.send("DELETE", "/api/admin/prayers/$id").status.value)
        assertEquals(404, client.send("PATCH", "/api/admin/prayers/$id", PRAYER).status.value)
        // Un numéro ne resert jamais, même après un redémarrage.
        assertTrue(client.send("POST", "/api/admin/prayers", PRAYER).json().str("id") > id)
    }

    @Test fun wrongPrayersAreRefused() = admin {
        pair()
        for ((from, to) in listOf(
            "\"day_code\":1" to "\"day_code\":-1", "\"מנחה\"" to "\"  \"", "19:30" to "24:00", "\"sunset\"" to "\"noon\"", "-20" to "-9999", "-20" to "1.5",
            "\"down\"" to "\"DOWN\"", "2026-01-01" to "2026-02-30", "\"valid_to\":null" to "\"valid_to\":\"2025-01-01\"", "\"reference_day\":5" to "\"reference_day\":7",
            "\"rounding\"" to "\"arrondi\":1,\"rounding\"",
        )) assertEquals(400, client.send("POST", "/api/admin/prayers", PRAYER.replace(from, to)).status.value, to)
        assertTrue(box.contents.content.schedule.isEmpty())
    }

    @Test fun prayersCanBeReordered() = admin {
        pair()
        val ids = List(3) { client.send("POST", "/api/admin/prayers", PRAYER.replace("מנחה", "office $it")).json().str("id") }
        assertEquals(204, client.send("POST", "/api/admin/prayers/reorder", """{"ids":[${ids.reversed().joinToString()}]}""").status.value)
        val list = client.send("GET", "/api/admin/prayers").json().getValue("items").jsonArray.map { it.jsonObject.str("id") }
        assertEquals(ids.reversed(), list)
        assertEquals(400, client.send("POST", "/api/admin/prayers/reorder", """{"ids":[999]}""").status.value)
        assertEquals(400, client.send("POST", "/api/admin/prayers/reorder", """{"ids":[${ids[0]},${ids[0]}]}""").status.value)
    }

    @Test fun hazkarotKeepParentsAndTheAdarRule() = admin {
        pair()
        val h = client.send("POST", "/api/admin/hazkarot", HAZKARA).json()
        assertEquals("second", h.str("adar_rule"))
        assertEquals("בן אלמוני", h.str("parents"))
        // 5787 est embolismique : 10 Adar II = 19 mars 2027, et non le 17 février (Adar I).
        assertEquals("2027-03-19", h.str("next_date"))
        assertEquals("2027-02-17", client.send("PATCH", "/api/admin/hazkarot/${h.str("id")}", HAZKARA.replace("second", "both")).json().str("next_date"))
        assertEquals(400, client.send("POST", "/api/admin/hazkarot", HAZKARA.replace("\"month\":12", "\"month\":13")).status.value)
        assertEquals(400, client.send("POST", "/api/admin/hazkarot", HAZKARA.replace("\"day\":10", "\"day\":30")).status.value)
    }

    @Test fun announcementsAlertsAndTheRestReachTheScreen() = admin {
        pair()
        suspend fun add(path: String, body: String) = client.send("POST", "/api/admin/$path", body).also { assertEquals(201, it.status.value, it.bodyAsText()) }.json()
        suspend fun shown(key: String) = client.send("GET", "/api/display/data").json().getValue(key).jsonArray.map { it.jsonObject }
        fun ann(title: String, start: String, end: String, priority: String = "normal") =
            """{"title":"$title","body_md":"a\nb","language":"fr","start_at":"$start","end_at":$end,"priority":"$priority","weight":3}"""
        add("announcements", ann("en cours", "2026-12-01T00:00:00Z", "null"))
        add("announcements", ann("finie", "2026-12-01T00:00:00Z", "\"2026-12-02T00:00:00Z\""))
        add("announcements", ann("à venir", "2027-01-01T00:00:00Z", "null"))
        add("announcements", ann("urgente", "2026-12-01T00:00:00Z", "null", "urgent"))
        assertEquals(listOf("urgente", "en cours"), shown("announcements").map { it.str("title") })
        assertEquals(400, client.send("POST", "/api/admin/announcements", ann("x", "2026-12-02T00:00:00Z", "\"2026-12-01T00:00:00Z\"")).status.value)

        val alert = add("urgent-alerts", """{"message":"Fuite","language":"fr","style":"critical","start_at":"2026-12-30T08:00:00Z","expires_at":"2026-12-30T10:00:00Z"}""")
        assertEquals("Fuite", shown("alerts").single().str("message"))
        assertEquals(204, client.send("POST", "/api/admin/urgent-alerts/${alert.str("id")}/dismiss").status.value)
        assertEquals(0, shown("alerts").size)

        val again = """{"message":"Fuite","language":"fr","style":"info","start_at":"2026-12-30T08:00:00Z","expires_at":"2026-12-30T12:00:00Z"}"""
        client.send("PATCH", "/api/admin/urgent-alerts/${alert.str("id")}", again)
        assertEquals("info", shown("alerts").single().str("style"))

        add("halakha", """{"text_md":"toujours","language":"he"}""")
        add("halakha", """{"text_md":"mercredi","language":"he","recurrence_rule":"FREQ=WEEKLY;BYDAY=WE"}""")
        add("halakha", """{"text_md":"jeudi","language":"he","recurrence_rule":"FREQ=WEEKLY;BYDAY=TH"}""")
        add("halakha", """{"text_md":"date","language":"he","for_date_hebrew":"Tevet-20"}""")
        assertEquals(setOf("toujours", "mercredi", "date"), shown("halakha").map { it.str("text_md") }.toSet())

        add("events", """{"title":"hébreu","language":"fr","at_hebrew_date":"5787-Tevet-22","at_time":"20:00"}""")
        add("events", """{"title":"loin","language":"fr","at_civil_date":"2027-01-20"}""")
        // Le 22 Tévet 5787 est le 1er janvier : à 20:00, c'est la veille au soir.
        assertEquals("2026-12-31", shown("events").single().str("at_civil_date"))
        assertEquals(400, client.send("POST", "/api/admin/events", """{"title":"sans date","language":"fr"}""").status.value)

        add("sponsors", """{"sponsor_label":"Famille Exemple","valid_date_civil":"2026-12-30"}""")
        add("sponsors", """{"sponsor_label":"Demain","valid_date_civil":"2026-12-31"}""")
        assertEquals("Famille Exemple", shown("sponsors").single().str("sponsor_label"))
    }

    @Test fun contentChangesRefreshTheScreenAtOnce() = admin {
        pair()
        val ws = createClient { install(WebSockets) }
        ws.webSocket("/api/display/stream", {
            header("Host", HOST); header("Origin", "http://$HOST"); header("Cookie", "openluach_session=$cookie")
        }) {
            suspend fun next() = (withTimeout(5_000) { incoming.receive() } as Frame.Text).readText()
            next()
            client.send("POST", "/api/admin/prayers", PRAYER)
            assertTrue("site.changed" in next())
            client.send("POST", "/api/admin/urgent-alerts", """{"message":"x","language":"fr","style":"info","start_at":"2026-12-30T08:00:00Z","expires_at":"2026-12-30T10:00:00Z"}""")
            next()
            // L'alerte expire toute seule : l'écran doit l'apprendre aussi.
            now = Instant.parse("2026-12-30T10:00:00Z")
            assertTrue("calendar.changed" in next())
        }
    }
}

class ContentStoreTest {
    private val dir: File = Files.createTempDirectory("contenu").toFile()
    private val file = File(dir, "content.json")
    private val legacy = File(dir, "board.ln.json")
    private fun store() = ContentStore(file, legacy, { Site.of(Cities.byId("jerusalem")!!) })

    @Test fun theOldBoardIsImportedOnceWithoutLoss() {
        legacy.writeText(FIXTURE)
        val expected = LnImport.parse(FIXTURE, Site.of(Cities.byId("jerusalem")!!))
        val first = store()
        assertEquals(expected.schedule, first.content.schedule)
        assertEquals(expected.memorials, first.content.memorials)
        assertEquals(expected.warnings, first.content.importWarnings)
        first.delete(Collection.PRAYERS, first.content.of(Collection.PRAYERS).first().id)
        first.clearImportWarnings()
        // L'ancien fichier est toujours là, mais il ne revient pas écraser les modifications.
        assertEquals(expected.schedule.size - 1, store().content.schedule.size)
        assertEquals(expected.memorials, store().content.memorials)
        assertTrue(store().content.importWarnings.isEmpty())
    }

    @Test fun importedEntriesCanBeSavedAgainUnchanged() {
        legacy.writeText(FIXTURE)
        val store = store()
        val computed = setOf("id", "created_at", "sort_order")
        for (collection in listOf(Collection.PRAYERS, Collection.HAZKAROT)) for (item in store.content.of(collection)) {
            assertEquals(item, store.replace(collection, item.id, JsonObject(item.filterKeys { it !in computed })))
        }
    }

    @Test fun aDamagedFileFallsBackToThePreviousVersion() {
        val store = store()
        val sponsor = JsonObject(mapOf("sponsor_label" to JsonPrimitive("Un"), "valid_date_civil" to JsonNull))
        store.create(Collection.SPONSORS, sponsor)
        store.create(Collection.SPONSORS, sponsor)
        file.writeText("{ abîmé")
        val again = store()
        assertEquals(1, again.content.of(Collection.SPONSORS).size)
        // Réenregistrer ne doit pas remplacer la bonne copie par la mauvaise.
        again.create(Collection.SPONSORS, sponsor)
        file.writeText("{ abîmé")
        assertEquals(1, store().content.of(Collection.SPONSORS).size)
    }

    @Test fun aLostContentDoesNotBringTheOldBoardBack() {
        legacy.writeText(FIXTURE)
        store()
        file.writeText("{ abîmé")
        File(dir, "content.json.bak").writeText("{ abîmé")
        repeat(2) {
            val again = store().content
            assertTrue(again.schedule.isEmpty())
            assertEquals(1, again.importWarnings.size)
        }
    }

    @Test fun anUnreadableOldBoardDoesNotStopTheBox() {
        legacy.writeText("pas du json {")
        assertEquals(1, store().content.importWarnings.size)
        assertFalse(file.exists())
    }
}

class PairingTest {
    private var nano = 0L
    private val pairing = Pairing { nano }
    private fun code() = (pairing.status() as Pairing.Status.Waiting).code
    private fun wrong() = if (code() == "000000") "111111" else "000000"

    @Test fun aForgottenDialogEndsByItself() {
        pairing.show()
        repeat(3) {
            nano += 301_000_000_000
            assertTrue(pairing.status() is Pairing.Status.Waiting)
        }
        nano += 301_000_000_000
        assertEquals(Pairing.Status.Hidden, pairing.status())
    }

    @Test fun theCodeStaysGoodWhenTheDeviceCannotBeSaved() {
        pairing.show()
        val code = code()
        assertFailsWith<IOException> { pairing.attempt(code, "a", "iPhone") { throw IOException("disque plein") } }
        assertEquals(Pairing.Result.PAIRED, pairing.attempt(code, "a", "iPhone"))
    }

    @Test fun aWrongClockDoesNotDisconnectAnyone() {
        var now = Instant.parse("2026-12-30T09:00:00Z")
        val sessions = SessionStore(File(Files.createTempDirectory("sessions").toFile(), "sessions.json")) { now }
        val before = sessions.create("iPhone")
        now = Instant.parse("1970-01-01T00:01:00Z")
        val during = sessions.create("iPad")
        assertNotNull(sessions.find(before))
        now = Instant.parse("2026-12-30T10:00:00Z")
        assertNotNull(sessions.find(before))
        assertNotNull(sessions.find(during))
    }

    @Test fun oneNoisyDeviceDoesNotBlockTheOthers() {
        pairing.show()
        repeat(10) { pairing.attempt(wrong(), "192.168.1.66", "") }
        assertEquals(Pairing.Result.PAIRED, pairing.attempt(code(), "192.168.1.7", "iPhone"))
        assertEquals(Pairing.Status.Paired("iPhone"), pairing.status())
    }

    @Test fun manyDevicesTogetherBurnTheCode() {
        pairing.show()
        val code = code()
        val bad = wrong()
        repeat(20) { pairing.attempt(bad, "192.168.1.${it / 5}", "") }
        assertEquals(Pairing.Status.Exhausted, pairing.status())
        assertEquals(Pairing.Result.NO_CODE, pairing.attempt(code, "192.168.1.99", ""))
    }

    @Test fun theCodeExpiresAndDisappearsWithTheDialog() {
        pairing.show()
        val old = code()
        nano += 301_000_000_000
        assertEquals(Pairing.Result.NO_CODE, pairing.attempt(old, "a", ""))
        assertTrue(pairing.status() is Pairing.Status.Waiting)
        val fresh = code()
        pairing.hide()
        assertEquals(Pairing.Result.NO_CODE, pairing.attempt(fresh, "a", ""))
    }
}

class HebrewDayTest {
    private fun day(year: Int, month: Int, day: Int) = HebrewCalendar.toFixed(year, month, day)

    @Test fun impossibleDaysAreRefused() {
        for (text in listOf("5786-Adar II-5", "5786-Adar I-5", "5787-Iyyar-30", "Iyyar-30", "Adar-30", "2026-Nisan-15", "Nisan-31", "Nisan-0")) {
            assertNull(HebrewDay.parse(text), text)
        }
    }

    @Test fun yearlyDaysComeBackEveryYear() {
        // 5786 a 12 mois, 5787 en a 13.
        assertTrue(HebrewDay.parse("Adar I-10")!!.matches(day(5786, 12, 10)))
        assertTrue(HebrewDay.parse("Adar II-14")!!.matches(day(5786, 12, 14)))
        assertTrue(HebrewDay.parse("Adar II-14")!!.matches(day(5787, 13, 14)))
        assertFalse(HebrewDay.parse("Adar II-14")!!.matches(day(5787, 12, 14)))
        val cheshvan = HebrewDay.parse("Cheshvan-30")!!
        for (year in 5780..5800) assertEquals(1, (day(year, 7, 1)..day(year, 6, 29)).count(cheshvan::matches), "$year")
    }
}

/** La vraie porte d'entrée, avec de vraies connexions. */
class GateTest {
    @Test fun oneDeviceCannotTakeEveryConnection(): Unit = runBlocking {
        val dir = Files.createTempDirectory("porte").toFile()
        val sites = SiteStore(File(dir, "site.json")) { Site.of(Cities.byId("jerusalem")!!) }
        val contents = ContentStore(File(dir, "content.json"), null, sites::site)
        val assets = Assets { if (it == "admin/index.html") "ADMIN".byteInputStream() else null }
        val server = AdminServer(BoardServer(sites::site, assets), sites, contents, SessionStore(File(dir, "sessions.json")), Pairing(), assets)
        val port = server.start(listOf(0))
        try {
            assertEquals("ADMIN", URI("http://127.0.0.1:$port/admin/").toURL().readText())
            // Des visiteurs qui ne finissent jamais leur demande.
            val stuck = List(60) { Socket("127.0.0.1", port).apply { soTimeout = 1_000 } }
            val refused = stuck.count { runCatching { it.getInputStream().read() }.getOrElse { e -> if (e is java.net.SocketTimeoutException) 0 else -1 } == -1 }
            assertTrue(refused >= 48, "$refused")
            stuck.forEach { it.close() }
            Thread.sleep(300)
            assertEquals("ADMIN", URI("http://127.0.0.1:$port/admin/").toURL().readText())
        } finally {
            server.stop()
        }
    }
}

class LanAddressTest {
    @Test fun onlyPrivateAddressesAreLocal() {
        for (ip in listOf("127.0.0.1", "10.0.0.5", "172.16.3.4", "192.168.1.9", "::1", "::ffff:192.168.1.9")) assertTrue(LanAddress.isLocal(ip), ip)
        for (ip in listOf("8.8.8.8", "172.32.0.1", "2a01::1", "localhost", "evil.example", "", "999.1.1.1", "1921681")) assertFalse(LanAddress.isLocal(ip), ip)
    }
}
