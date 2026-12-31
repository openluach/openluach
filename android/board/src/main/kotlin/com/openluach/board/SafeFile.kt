package com.openluach.board

import java.io.File
import java.io.IOException

/**
 * Un petit fichier qui survit aux coupures de courant : la nouvelle version est écrite à côté puis
 * mise en place d'un coup, et la précédente reste en « .bak ».
 */
internal class SafeFile(private val file: File) {
    private val backup = File(file.path + ".bak")
    private val corrupt = File(file.path + ".corrupt")

    /** Vrai si quelque chose a déjà été enregistré, même devenu illisible. */
    fun everWritten(): Boolean = listOf(file, backup, corrupt).any { it.exists() }

    /** La dernière version lisible, ou null. Un fichier abîmé est mis de côté en « .corrupt ». */
    fun <T> read(parse: (String) -> T): T? {
        if (file.exists()) {
            runCatching { parse(file.readText()) }.onSuccess { return it }
            file.renameTo(corrupt)
        }
        return if (backup.exists()) runCatching { parse(backup.readText()) }.getOrNull() else null
    }

    fun write(text: String) {
        val temp = File(file.path + ".tmp")
        temp.outputStream().use {
            it.write(text.toByteArray())
            it.fd.sync()
        }
        if (file.exists()) file.renameTo(backup)
        if (!temp.renameTo(file)) throw IOException("Impossible d'enregistrer ${file.name}")
    }
}
