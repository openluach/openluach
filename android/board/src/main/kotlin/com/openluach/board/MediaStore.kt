package com.openluach.board

import java.io.ByteArrayInputStream
import java.io.DataInputStream
import java.io.EOFException
import java.io.File
import java.io.IOException

/** Une image envoyée par l'administration. */
class Media(val id: Long, val file: File, val png: Boolean, val width: Int, val height: Int) {
    val mime: String get() = if (png) "image/png" else "image/jpeg"
}

/** Les images des annonces et le logo, gardés sur l'appareil : aucune n'est jamais relue sur Internet. */
class MediaStore(private val dir: File, private val clock: () -> Long = System::currentTimeMillis) {
    /** Vérifie et enregistre. [used] : les images qui servent ; les autres sont effacées après un jour. */
    @Synchronized
    fun save(bytes: ByteArray, used: Set<Long>): Media {
        val size = check(bytes)
        dir.mkdirs()
        sweep(used)
        val files = files()
        if (files.sumOf { it.length() } + bytes.size > MAX_TOTAL) throw InvalidInput("image : plus de place, supprimez d'anciennes annonces avec image")
        // Un numéro n'est jamais réutilisé : l'écran peut garder une image en mémoire sans risque.
        val id = maxOf(clock(), (files.maxOfOrNull { it.nameWithoutExtension.toLong() } ?: 0) + 1)
        return write(id, bytes, size)
    }

    /** Remet une image d'une sauvegarde et rend son numéro : le même, sauf si une autre image le porte déjà ici. */
    @Synchronized
    internal fun restore(id: Long, bytes: ByteArray): Long {
        val size = check(bytes)
        dir.mkdirs()
        val here = find(id)
        if (here == null) return write(id, bytes, size).id
        if (here.length() == bytes.size.toLong() && here.readBytes().contentEquals(bytes)) return id
        return write(maxOf(clock(), files().maxOf { it.nameWithoutExtension.toLong() } + 1), bytes, size).id
    }

    private fun write(id: Long, bytes: ByteArray, size: ImageSize): Media {
        val file = File(dir, "$id.${if (size.png) "png" else "jpg"}")
        val temp = File(dir, "$id.tmp")
        try {
            temp.outputStream().use {
                it.write(bytes)
                it.fd.sync()
            }
            if (!temp.renameTo(file)) throw IOException("Impossible d'enregistrer l'image")
        } finally {
            temp.delete()
        }
        return Media(id, file, size.png, size.width, size.height)
    }

    fun find(id: Long): File? = listOf("jpg", "png").map { File(dir, "$id.$it") }.firstOrNull { it.isFile }

    private fun files(): List<File> = dir.listFiles().orEmpty().filter { it.name.matches(NAME) }

    private fun sweep(used: Set<Long>) {
        val old = clock() - UNUSED_MS
        files().filter { it.nameWithoutExtension.toLong() !in used && it.lastModified() < old }.forEach { it.delete() }
    }

    companion object {
        /** Refuse ce qui n'est pas une image affichable. */
        internal fun check(bytes: ByteArray): ImageSize {
            val size = ImageSize.of(bytes) ?: throw InvalidInput("image : JPEG ou PNG attendu")
            // Une image immense tient dans un petit fichier, mais viderait la mémoire de la box à l'affichage.
            if (size.width !in 1..MAX_SIDE || size.height !in 1..MAX_SIDE) throw InvalidInput("image : $MAX_SIDE pixels de côté au plus")
            return size
        }

        const val MAX_BYTES = 3 * 1024 * 1024
        const val MAX_SIDE = 4096
        private const val MAX_TOTAL = 200L * 1024 * 1024
        private const val UNUSED_MS = 24 * 3_600_000L
        private val NAME = Regex("\\d{1,18}\\.(jpg|png)")
    }
}

/** Le vrai format et les dimensions d'une image, lus dans ses premiers octets sans la décoder. */
internal class ImageSize private constructor(val png: Boolean, val width: Int, val height: Int) {
    companion object {
        private val PNG = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)

        fun of(bytes: ByteArray): ImageSize? = try {
            val input = DataInputStream(ByteArrayInputStream(bytes))
            if (bytes.size > 24 && bytes.copyOf(8).contentEquals(PNG)) {
                input.skipFully(16)
                ImageSize(true, input.readInt(), input.readInt())
            } else {
                jpeg(input)
            }
        } catch (_: EOFException) {
            null
        }

        private fun jpeg(input: DataInputStream): ImageSize? {
            if (input.readUnsignedShort() != 0xFFD8) return null
            while (true) {
                if (input.readUnsignedByte() != 0xFF) return null
                var marker = input.readUnsignedByte()
                while (marker == 0xFF) marker = input.readUnsignedByte()
                if (marker == 0xDA || marker == 0xD9) return null // les dimensions viennent toujours avant l'image
                if (marker == 0x01 || marker in 0xD0..0xD7) continue
                val length = input.readUnsignedShort()
                if (length < 2) return null
                if (marker in 0xC0..0xCF && marker != 0xC4 && marker != 0xC8 && marker != 0xCC) {
                    input.skipFully(1)
                    val height = input.readUnsignedShort()
                    return ImageSize(false, input.readUnsignedShort(), height)
                }
                input.skipFully(length - 2)
            }
        }

        private fun DataInputStream.skipFully(count: Int) {
            if (skipBytes(count) < count) throw EOFException()
        }
    }
}
