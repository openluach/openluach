package com.openluach.board

import java.io.IOException
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketTimeoutException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * La porte d'entrée du réseau : elle relaie vers le serveur web de l'administration, qui n'écoute
 * que sur l'appareil. Ktor ne plafonne pas les connexions ; sans elle, un seul appareil du Wi-Fi
 * pourrait épuiser la mémoire ou les fichiers ouverts, et le tableau s'éteindrait avec.
 */
internal class Gate(private val inner: Int, private val maxTotal: Int = 24, private val maxPerPeer: Int = 10, private val idleMillis: Long = 60_000) {
    private val pairs = ConcurrentHashMap<Int, Pair>()
    private val workers: ExecutorService = Executors.newCachedThreadPool { Thread(it, "admin-gate").apply { isDaemon = true } }
    private var listener: ServerSocket? = null

    /** Un visiteur et la connexion interne qui lui répond. */
    private class Pair(val peer: String, val client: Socket, val upstream: Socket) {
        @Volatile var lastMove = System.nanoTime()

        fun close() {
            runCatching { client.close() }
            runCatching { upstream.close() }
        }
    }

    /** Écoute sur [port] et renvoie le port réel. Lève une IOException s'il est pris. */
    fun open(port: Int): Int {
        val socket = ServerSocket()
        try {
            // Sans cela, un redémarrage rapide trouverait son propre port encore occupé et changerait d'adresse.
            socket.reuseAddress = true
            socket.bind(InetSocketAddress("0.0.0.0", port))
            socket.soTimeout = 1_000
        } catch (e: IOException) {
            socket.close()
            throw e
        }
        listener = socket
        workers.execute { listen(socket) }
        return socket.localPort
    }

    /** L'adresse du visiteur derrière la connexion interne partie de [port], ou null si elle ne vient pas d'ici. */
    fun peer(port: Int): String? = pairs[port]?.peer

    fun close() {
        listener?.close()
        pairs.values.forEach { it.close() }
        workers.shutdown()
    }

    private fun listen(socket: ServerSocket) {
        while (!socket.isClosed) {
            try {
                welcome(socket.accept())
            } catch (_: SocketTimeoutException) {
                // Rien de neuf : juste l'occasion de faire le ménage.
            } catch (_: IOException) {
                // Plus de fichiers disponibles, par exemple : on réessaie sans tourner à vide.
                if (!socket.isClosed) Thread.sleep(200)
            }
            val oldest = System.nanoTime() - idleMillis * 1_000_000
            pairs.values.filter { it.lastMove - oldest < 0 }.forEach { it.close() }
        }
    }

    private fun welcome(client: Socket) {
        val peer = client.inetAddress.hostAddress.orEmpty()
        val upstream = Socket()
        val pair = Pair(peer, client, upstream)
        if (pairs.size >= maxTotal || pairs.values.count { it.peer == peer } >= maxPerPeer) return pair.close()
        try {
            client.tcpNoDelay = true
            upstream.tcpNoDelay = true
            val loopback = InetAddress.getByAddress(byteArrayOf(127, 0, 0, 1))
            upstream.bind(InetSocketAddress(loopback, 0))
            // Inscrit avant toute demande : le serveur doit toujours savoir qui parle.
            pairs[upstream.localPort] = pair
            val key = upstream.localPort
            upstream.connect(InetSocketAddress(loopback, inner), 2_000)
            workers.execute { relay(client, upstream, pair, key) }
            workers.execute { relay(upstream, client, pair, key) }
        } catch (e: Exception) {
            pairs.values.remove(pair)
            pair.close()
            if (e is IOException) throw e
        }
    }

    /** Copie dans un sens ; dès qu'un côté s'arrête, les deux sont fermés. */
    private fun relay(from: Socket, to: Socket, pair: Pair, key: Int) {
        try {
            val buffer = ByteArray(8 * 1024)
            val input = from.getInputStream()
            val output = to.getOutputStream()
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                pair.lastMove = System.nanoTime()
                output.write(buffer, 0, count)
                pair.lastMove = System.nanoTime()
            }
        } catch (_: IOException) {
            // Connexion coupée : rien à dire.
        } finally {
            pair.close()
            pairs.remove(key, pair)
        }
    }
}
