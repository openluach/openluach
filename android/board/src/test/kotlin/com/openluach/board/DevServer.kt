package com.openluach.board

import com.jewcal.core.places.Cities
import java.io.File
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking

/**
 * Fait tourner la box sur l'ordinateur : l'écran et l'administration. Le code d'appairage est écrit
 * dans la console au lieu de la télé. Arguments : écrans, fonds, administration, port, dossier de données.
 */
fun main(args: Array<String>): Unit = runBlocking {
    val roots = mapOf("display" to File(args[0]), "themes" to File(args[1]), "admin" to File(args[2]))
    val data = File(args.getOrElse(4) { "build/board-dev" }).apply { mkdirs() }
    val assets = Assets { path ->
        roots[path.substringBefore('/')]?.let { File(it, path.substringAfter('/')) }?.takeIf { it.isFile }?.inputStream()
    }
    val sites = SiteStore(File(data, "site.json")) { Site.of(Cities.byId("jerusalem")!!).copy(name = "בית הכנסת") }
    val media = MediaStore(File(data, "media"))
    val contents = ContentStore(File(data, "content.json"), File(data, "board.ln.json"), sites::site, media = media)
    val backup = Backup(File(data, "backup"), sites, contents, media).apply { resume() }
    val clock = BoxClock(File(data, "clock.json")) { System.nanoTime() / 1_000_000 }
    val board = BoardServer(sites::site, assets, contents::content, clock::now, allowSimulatedTime = true, media = media)
    val port = board.start(args.getOrElse(3) { "8090" }.toInt())
    val pairing = Pairing()
    val sessions = SessionStore(File(data, "sessions.json"))
    // L'accès par Internet, avec un relais d'essai : REMOTE_SITE=http://localhost:8791
    val internet = System.getenv("REMOTE_SITE")?.let { RemoteAccess(File(data, "remote.json"), it, sessions) }
    val server = AdminServer(board, sites, contents, sessions, pairing, assets, clock = clock, backup = backup, internet = internet)
    val admin = server.start()
    internet?.let { remote ->
        remote.apply { target = server::remote; turnOn(); start(); showLink() }
        println("Accès par internet : ${(remote.link() as RemoteAccess.Link.Waiting).url}")
    }
    println("Tableau : http://127.0.0.1:$port/display/h")
    println("Administration : http://127.0.0.1:$admin/admin/")
    pairing.show()
    val shown = AtomicReference("")
    while (true) {
        when (val status = pairing.status()) {
            is Pairing.Status.Waiting -> if (shown.getAndSet(status.code) != status.code) println("Code : ${status.code}")
            else -> pairing.show()
        }
        delay(500)
    }
}
