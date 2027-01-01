package com.openluach.board

import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.InetAddress
import java.net.Socket

/**
 * Juste assez de HTTP pour que l'application s'adresse à son propre serveur : celui de Java ne connaît pas
 * PATCH. Une connexion par demande, sur l'appareil lui-même.
 */
internal object LocalHttp {
    private const val MAX = 8 * 1024 * 1024

    fun send(port: Int, method: String, path: String, headers: Map<String, String>, body: ByteArray): RemoteReply =
        Socket(InetAddress.getByAddress(byteArrayOf(127, 0, 0, 1)), port).use { socket ->
            socket.soTimeout = 65_000
            val head = buildString {
                append("$method $path HTTP/1.1\r\nHost: 127.0.0.1:$port\r\nConnection: close\r\nContent-Length: ${body.size}\r\n")
                headers.forEach { (name, value) ->
                    require('\r' !in value && '\n' !in value)
                    append("$name: $value\r\n")
                }
                append("\r\n")
            }
            val out = socket.getOutputStream()
            out.write(head.toByteArray() + body)
            out.flush()
            read(socket.getInputStream().buffered())
        }

    private fun read(input: InputStream): RemoteReply {
        val status = line(input).split(' ').getOrNull(1)?.toIntOrNull() ?: throw IOException("réponse illisible")
        val headers = generateSequence { line(input).ifEmpty { null } }.associate { it.substringBefore(':').trim().lowercase() to it.substringAfter(':').trim() }
        val length = headers["content-length"]?.toIntOrNull()
        val body = when {
            status == 204 || status == 304 -> ByteArray(0)
            headers["transfer-encoding"]?.lowercase() == "chunked" -> chunks(input)
            length != null -> exactly(input, length)
            else -> input.readUpTo(MAX)
        }
        return RemoteReply(status, headers["content-type"], body)
    }

    private fun chunks(input: InputStream): ByteArray {
        val out = ByteArrayOutputStream()
        while (true) {
            val size = line(input).substringBefore(';').trim().toIntOrNull(16) ?: throw IOException("réponse illisible")
            if (size == 0) return out.toByteArray()
            if (size < 0 || out.size() + size > MAX) throw IOException("trop long")
            out.write(exactly(input, size))
            line(input)
        }
    }

    private fun exactly(input: InputStream, size: Int): ByteArray {
        if (size !in 0..MAX) throw IOException("trop long")
        val bytes = ByteArray(size)
        var read = 0
        while (read < size) {
            val count = input.read(bytes, read, size - read)
            if (count < 0) throw IOException("réponse coupée")
            read += count
        }
        return bytes
    }

    private fun line(input: InputStream): String {
        val out = StringBuilder()
        while (true) {
            val c = input.read()
            if (c < 0) throw IOException("réponse coupée")
            if (c == '\n'.code) return out.toString().trimEnd('\r')
            if (out.length > 16 * 1024) throw IOException("trop long")
            out.append(c.toChar())
        }
    }
}
