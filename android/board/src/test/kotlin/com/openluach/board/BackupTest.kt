@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import com.jewcal.core.places.Cities
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.file.Files
import java.util.zip.ZipEntry
import java.util.zip.ZipFile
import java.util.zip.ZipOutputStream
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

class BackupTest {
    private val root = Files.createTempDirectory("backup").toFile()
    private val now = Instant.parse("2026-12-30T09:00:00Z")

    @AfterTest fun clean() { root.deleteRecursively() }

    private inner class Box(name: String) {
        val dir = File(root, name).apply { mkdirs() }
        val sites = SiteStore(File(dir, "site.json")) { Site.of(Cities.byId("paris")!!) }
        val media = MediaStore(File(dir, "media")) { now.toEpochMilliseconds() }
        val contents = ContentStore(File(dir, "content.json"), null, sites::site, { now }, media)
        val backup = Backup(File(dir, "backup"), sites, contents, media) { now }.apply { resume() }

        fun add(collection: Collection, json: String) = contents.create(collection, Json.parseToJsonElement(json).jsonObject)
        fun image(width: Int) = contents.saveImage(png(width)).id
        fun state() = sites.site to contents.content.toJson().filterKeys { it != "next_id" && it != "import_warnings" }
        fun send(file: File): JsonObject = backup.receive(backup.upload().also { file.copyTo(it, overwrite = true) })
        fun restore(file: File) = assertNotNull(backup.restore(send(file).getValue("id").jsonPrimitive.content))
        fun code(file: File) = assertFailsWith<BackupRefused> { send(file) }.code
    }

    private fun png(width: Int) = ByteArrayOutputStream().also {
        javax.imageio.ImageIO.write(java.awt.image.BufferedImage(width, 3, java.awt.image.BufferedImage.TYPE_INT_RGB), "png", it)
    }.toByteArray()

    private fun announcement(title: String, image: Long) =
        """{"title":"$title","language":"he","start_at":"2026-12-01T00:00:00Z","priority":"normal","weight":3,"image_media_id":$image,"image_only":true}"""

    private fun full(name: String) = Box(name).apply {
        sites.save(Site.of(Cities.byId("jerusalem")!!).copy(name = "אור חדש", vertical = true, theme = "jerusalem", dayTimes = setOf(DayTimeKind.SUNSET), logo = image(9), countdowns = Countdowns(shmaGra = true), evenings = Evenings(chanukahAtNightfall = true), layout = Layout(mode = "full")))
        add(Collection.PRAYERS, """{"day_code":1,"service":"מנחה","is_class":false,"minyanim":[{"kind":"relative","anchor":"sunset","offset_min":-20}],"rounding":"down","rosh_chodesh_only":false}""")
        add(Collection.HAZKAROT, """{"name":"פלוני","male":true,"parents":"","death":{"year":5783,"month":12,"day":10},"adar_rule":"second","always_shown":false}""")
        add(Collection.ANNOUNCEMENTS, announcement("קידוש", image(4)))
        val alert = add(Collection.ALERTS, """{"message":"שריפה","language":"he","style":"info","start_at":"2026-12-01T00:00:00Z","expires_at":"2027-12-01T00:00:00Z"}""")
        contents.edit(Collection.ALERTS, alert.id) { JsonObject(it + ("dismissed_at" to kotlinx.serialization.json.JsonPrimitive(now.toString()))) }
        add(Collection.HALAKHA, """{"text_md":"דבר תורה","language":"he"}""")
        add(Collection.EVENTS, """{"title":"סדר","language":"he","at_hebrew_date":"Nisan-15"}""")
        add(Collection.SPONSORS, """{"sponsor_label":"אלמוני","dedication_md":""}""")
    }

    /** Réécrit une sauvegarde en changeant son texte ou ses fichiers. */
    private fun rewrite(file: File, manifest: (String) -> String = { it }, keep: (String) -> Boolean = { true }): File {
        val out = File.createTempFile("copie", ".zip", root)
        ZipFile(file).use { zip ->
            ZipOutputStream(out.outputStream()).use { target ->
                for (entry in zip.entries().toList().filter { keep(it.name) }) {
                    val bytes = zip.getInputStream(entry).readBytes()
                    target.putNextEntry(ZipEntry(entry.name))
                    target.write(if (entry.name == Backup.MANIFEST) manifest(bytes.decodeToString()).toByteArray() else bytes)
                    target.closeEntry()
                }
            }
        }
        return out
    }

    @Test fun everythingComesBackOnAnotherBox() {
        val a = full("a")
        val b = Box("b")
        val file = a.backup.export()
        val answer = b.restore(file)
        assertEquals(a.state(), b.state())
        assertEquals("[]", answer.getValue("warnings").toString())
        assertContentEquals(png(9), b.media.find(b.sites.site.logo!!)!!.readBytes())
        val image = b.contents.content.of(Collection.ANNOUNCEMENTS).single().image!!
        assertContentEquals(png(4), b.media.find(image)!!.readBytes())
        // Et après un redémarrage.
        assertEquals(a.state(), Box("b").state())
    }

    @Test fun aFirstVersionFileIsStillRead() {
        val file = rewrite(full("a").backup.export(), {
            val json = Json.parseToJsonElement(it).jsonObject
            val site = JsonObject(json.getValue("site").jsonObject - "logo_media_id" - "countdowns" - "shabbat_mode" - "evenings")
            JsonObject(json + mapOf("version" to kotlinx.serialization.json.JsonPrimitive(1), "site" to site)).toString()
        })
        val b = Box("b")
        assertEquals("[]", b.restore(file).getValue("warnings").toString())
        assertEquals(null to Countdowns(), b.sites.site.logo to b.sites.site.countdowns)
    }

    @Test fun undoAndRedo() {
        val file = full("a").backup.export()
        val b = Box("b").apply { add(Collection.ANNOUNCEMENTS, announcement("avant", image(7))) }
        val before = b.state()
        assertNull(b.backup.undo())
        b.restore(file)
        val after = b.state()
        b.backup.undo()
        assertEquals(before, b.state())
        b.backup.undo()
        assertEquals(after, b.state())
    }

    @Test fun anotherImageWithTheSameNumberIsNotLost() {
        val a = Box("a").apply { add(Collection.ANNOUNCEMENTS, announcement("a", image(4))) }
        val b = Box("b").apply { add(Collection.ANNOUNCEMENTS, announcement("b", image(7))) }
        fun shown(box: Box) = box.media.find(box.contents.content.of(Collection.ANNOUNCEMENTS).single().image!!)!!.readBytes()
        assertEquals(a.contents.content.of(Collection.ANNOUNCEMENTS).single().image, b.contents.content.of(Collection.ANNOUNCEMENTS).single().image)
        b.restore(a.backup.export())
        assertContentEquals(png(4), shown(b))
        b.backup.undo()
        assertContentEquals(png(7), shown(b))
    }

    @Test fun badFilesChangeNothing() {
        val file = full("a").backup.export()
        val b = full("b")
        val before = b.state()
        val bytes = file.readBytes()
        fun raw(content: ByteArray) = File.createTempFile("brut", ".zip", root).apply { writeBytes(content) }
        assertEquals(Backup.DAMAGED, b.code(raw(ByteArray(0))))
        assertEquals(Backup.DAMAGED, b.code(raw(bytes.copyOf(bytes.size / 2))))
        // Un seul octet changé dans l'image, qui n'est pas compressée.
        val at = bytes.indices.last { i -> i + 3 < bytes.size && bytes[i] == 'I'.code.toByte() && bytes[i + 1] == 'D'.code.toByte() && bytes[i + 2] == 'A'.code.toByte() }
        assertEquals(Backup.DAMAGED, b.code(raw(bytes.copyOf().also { it[at + 6] = (it[at + 6] + 1).toByte() })))
        assertEquals(Backup.NOT_A_BACKUP, b.code(rewrite(file, keep = { it != Backup.MANIFEST })))
        assertEquals(Backup.NOT_A_BACKUP, b.code(rewrite(file, { it.replace(Backup.FORMAT, "autre") })))
        assertEquals(Backup.TOO_NEW, b.code(rewrite(file, { it.replace("\"version\":${Backup.VERSION}", "\"version\":${Backup.VERSION + 1}") })))
        for ((from, to) in listOf("\"latitude\":31.7781" to "\"latitude\":310", "Asia/Jerusalem" to "Nulle/Part", "\"id\":1," to "\"id\":2,", "\"site\":{" to "\"site\":{{"))
            assertEquals(Backup.DAMAGED, b.code(rewrite(file, { text -> text.replace(from, to).also { assertNotEquals(text, it) } })), to)
        assertEquals(before, b.state())
        assertEquals(emptyList(), File(b.dir, "backup").list()!!.filter { it.endsWith(".zip") })
    }

    @Test fun whatCannotBeTakenIsAnnounced() {
        val file = full("a").backup.export()
        val b = Box("b")
        val answer = b.restore(rewrite(file, { it.replace("\"kind\":\"relative\"", "\"kind\":\"futur\"") }, { !it.startsWith(Backup.MEDIA) }))
        assertEquals(
            listOf("site אור חדש image_missing", "prayers מנחה not_supported", "announcements קידוש image_missing"),
            answer.getValue("warnings").jsonArray.map { w -> listOf("collection", "label", "reason").joinToString(" ") { w.jsonObject.getValue(it).jsonPrimitive.content } },
        )
        assertEquals(0, b.contents.content.schedule.size)
        assertNull(b.contents.content.of(Collection.ANNOUNCEMENTS).single().image)
    }

    @Test fun aPowerCutIsFinishedAtTheNextStart() {
        val a = full("a")
        val before = Box("b").apply { add(Collection.HALAKHA, """{"text_md":"avant","language":"fr"}""") }
        // Coupure juste après la mise en place des deux fichiers, avant d'avoir tout écrit.
        a.backup.export().copyTo(File(before.dir, "backup/pending.zip"))
        before.backup.export().copyTo(File(before.dir, "backup/previous.new"))
        val b = Box("b")
        assertEquals(a.state(), b.state())
        assertEquals(listOf("previous.zip"), File(b.dir, "backup").list()!!.toList())
        b.backup.undo()
        assertEquals(before.state(), b.state())
    }

    @Test fun onlyTheConfirmedFileIsRestored() {
        val file = full("a").backup.export()
        val b = Box("b")
        val first = b.send(file).getValue("id").jsonPrimitive.content
        val second = b.send(file).getValue("id").jsonPrimitive.content
        assertNull(b.backup.restore(first))
        assertNotNull(b.backup.restore(second))
        assertNull(b.backup.restore(second))
    }
}
