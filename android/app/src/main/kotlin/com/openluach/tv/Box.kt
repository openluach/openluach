package com.openluach.tv

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.SystemClock
import com.openluach.board.Backup
import com.openluach.board.BoxClock
import com.openluach.board.ContentStore
import com.openluach.board.MediaStore
import com.openluach.board.Ntp
import com.openluach.board.Pairing
import com.openluach.board.RemoteAccess
import com.openluach.board.SessionStore
import com.openluach.board.Site
import com.openluach.board.SiteStore
import java.io.File
import java.util.TimeZone
import kotlin.concurrent.thread

/**
 * Les données de la box, une seule fois par processus : si Android recrée l'écran, l'ancien et le
 * nouveau serveur partagent les mêmes, et une saisie faite entre les deux n'est pas écrasée.
 */
class Box private constructor(context: Context) {
    private val dir: File = context.filesDir
    val clock = BoxClock(File(dir, "clock.json"), elapsed = SystemClock::elapsedRealtime)
    val site = SiteStore(File(dir, "site.json")) { Site.default(TimeZone.getDefault().id) }
    val media = MediaStore(File(dir, "media"))
    val content = ContentStore(File(dir, "content.json"), File(dir, "board.ln.json"), site::site, clock::now, media)
    val backup = Backup(File(dir, "backup"), site, content, media, clock::now).apply { resume() }
    val sessions = SessionStore(File(dir, "sessions.json"))
    val remote = RemoteAccess(File(dir, "remote.json"), BuildConfig.REMOTE_SITE, sessions)
    val updater: Updater

    init {
        context.registerReceiver(object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) = clock.deviceChanged()
        }, IntentFilter(Intent.ACTION_TIME_CHANGED))
        Updater(context, this).also { updater = it }.watch()
        remote.start()
        // Internet n'est pas nécessaire : sans lui, on réessaie de temps en temps, sans rien bloquer.
        thread(isDaemon = true, name = "heure") {
            val ntp = Ntp(elapsed = SystemClock::elapsedRealtime)
            while (true) {
                val reading = runCatching { ntp.read() }.getOrNull()
                reading?.let(clock::setFromInternet)
                SystemClock.sleep(if (reading == null) RETRY_MS else REFRESH_MS)
            }
        }
    }

    companion object {
        val pairing = Pairing()
        private var box: Box? = null

        @Synchronized
        fun of(context: Context): Box = box ?: Box(context.applicationContext).also { box = it }

        private const val RETRY_MS = 10 * 60_000L
        private const val REFRESH_MS = 6 * 3_600_000L
    }
}
