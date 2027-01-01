@file:OptIn(ExperimentalTime::class)

package com.openluach.tv

import android.app.Activity
import android.app.PendingIntent
import android.content.ActivityNotFoundException
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import android.widget.Toast
import com.openluach.board.Release
import com.openluach.board.ReleaseSource
import com.openluach.board.UpdateWindow
import java.io.File
import java.io.IOException
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread
import kotlin.time.ExperimentalTime
import kotlin.time.Instant

/**
 * Les mises à jour de l'application. Android n'accepte qu'un fichier signé avec la même clé que celle-ci.
 * Depuis Android 12, tout se fait seul, à un moment calme (voir [UpdateWindow]) ; avant, il faut appuyer sur
 * « Installer », depuis les réglages. Le choix est propre à l'appareil : il n'est pas dans la sauvegarde.
 */
class Updater(private val context: Context, private val box: Box) {
    private val prefs = context.getSharedPreferences("updates", Context.MODE_PRIVATE)
    private val source = ReleaseSource(BuildConfig.UPDATE_URL)
    private val busy = AtomicBoolean()

    var on: Boolean
        get() = prefs.getBoolean("on", true)
        set(value) = prefs.edit().putBoolean("on", value).apply()

    var offered: Boolean
        get() = prefs.getBoolean("offered", false)
        set(value) = prefs.edit().putBoolean("offered", value).apply()

    /** « Installer des applis inconnues », accordé à OpenLuach pour elle-même. */
    val allowed: Boolean get() = Build.VERSION.SDK_INT < Build.VERSION_CODES.O || context.packageManager.canRequestPackageInstalls()

    /** La dernière nouvelle version trouvée, si elle convient à cette box. */
    @Volatile var available: Release? = null
        private set

    /** La page d'Android où l'accorder. Faux si cette box n'en a pas. */
    fun askPermission(activity: Activity): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false
        return try {
            activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.fromParts("package", context.packageName, null)))
            true
        } catch (_: ActivityNotFoundException) {
            false
        } catch (_: SecurityException) {
            false
        }
    }

    /** Surveille en arrière-plan, sans jamais gêner le tableau. */
    fun watch() {
        thread(isDaemon = true, name = "mises à jour") {
            SystemClock.sleep(FIRST_MS)
            while (true) {
                runCatching { if (on) round() }
                SystemClock.sleep(ROUND_MS)
            }
        }
    }

    private fun round() {
        val now = box.clock.now()
        if (now.toEpochMilliseconds() - prefs.getLong("checked", 0) !in 0..CHECK_MS || available == null && prefs.getInt("known", 0) > BuildConfig.VERSION_CODE) check()
        val release = available ?: return
        if (!silent || !allowed || !MainActivity.onScreen) return
        // Après un échec, on attend : une box ne doit pas télécharger en boucle.
        if (now.toEpochMilliseconds() - prefs.getLong("tried", 0) in 0..RETRY_MS) return
        val known = Instant.fromEpochMilliseconds(prefs.getLong("known_since", now.toEpochMilliseconds()))
        if (!UpdateWindow.isOpen(box.site.site, box.content.content.schedule, now, known)) return
        prefs.edit().putLong("tried", now.toEpochMilliseconds()).commit()
        install(release, byHand = false)
    }

    /** Demande au site. Lève [IOException] sans internet. */
    fun check(): Release? {
        val now = box.clock.now().toEpochMilliseconds()
        val latest = source.latest() ?: throw IOException("annonce illisible")
        prefs.edit().putLong("checked", now).apply()
        val release = latest.takeIf { it.code > BuildConfig.VERSION_CODE && it.minSdk <= Build.VERSION.SDK_INT }
        if (release != null && prefs.getInt("known", 0) != release.code) prefs.edit().putInt("known", release.code).putLong("known_since", now).apply()
        available = release
        return release
    }

    /** Télécharge, vérifie et confie le fichier à Android, qui ferme l'application pour la remplacer. */
    fun install(release: Release, byHand: Boolean) {
        if (!busy.compareAndSet(false, true)) return
        val file = File(context.cacheDir, "mise-a-jour.apk")
        try {
            source.download(release, file)
            val info = context.packageManager.getPackageArchiveInfo(file.path, 0)
            @Suppress("DEPRECATION")
            if (info == null || info.packageName != context.packageName || info.versionCode != release.code) throw IOException("ce n'est pas la version annoncée")
            commit(file, byHand)
        } finally {
            file.delete()
            busy.set(false)
        }
    }

    private fun commit(file: File, byHand: Boolean) {
        val installer = context.packageManager.packageInstaller
        // Un essai coupé en route garderait sa place sur le disque.
        installer.mySessions.forEach { runCatching { installer.abandonSession(it.sessionId) } }
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(context.packageName)
            setSize(file.length())
            if (silent) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        }
        val id = installer.createSession(params)
        try {
            installer.openSession(id).use { session ->
                session.openWrite("openluach.apk", 0, file.length()).use { out ->
                    file.inputStream().use { it.copyTo(out) }
                    session.fsync(out)
                }
                val answer = Intent(context, UpdateReceiver::class.java).putExtra(BY_HAND, byHand)
                // Android ajoute sa réponse à cette demande : elle doit rester modifiable. Elle ne vise que notre récepteur.
                val mutable = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
                session.commit(PendingIntent.getBroadcast(context, id, answer, PendingIntent.FLAG_UPDATE_CURRENT or mutable).intentSender)
            }
        } catch (e: Exception) {
            runCatching { installer.abandonSession(id) }
            throw e
        }
    }

    companion object {
        /** Android 12 et plus : une application peut se mettre à jour elle-même sans rien demander. */
        val silent = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
        const val BY_HAND = "by_hand"
        private const val FIRST_MS = 2 * 60_000L
        private const val ROUND_MS = 15 * 60_000L
        private const val CHECK_MS = 20 * 3_600_000L
        private const val RETRY_MS = 20 * 3_600_000L
    }
}

/** Ce qu'Android répond à une installation. Réussie, elle a déjà fermé l'application : voir [BootReceiver]. */
class UpdateReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val byHand = intent.getBooleanExtra(Updater.BY_HAND, false)
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_SUCCESS -> {}
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                @Suppress("DEPRECATION")
                val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                // Personne devant l'écran : pas de question posée par-dessus le tableau.
                if (byHand && confirm != null) context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                else runCatching { context.packageManager.packageInstaller.abandonSession(intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, 0)) }
            }
            PackageInstaller.STATUS_FAILURE_ABORTED -> {}
            else -> if (byHand) Toast.makeText(context, R.string.update_failed, Toast.LENGTH_LONG).show()
        }
    }
}
