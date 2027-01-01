package com.openluach.tv

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings

/** Ouvrir le tableau quand la box s'allume. Propre à l'appareil : ce choix n'est pas dans la sauvegarde. */
class Autostart(private val context: Context) {
    private val prefs = context.getSharedPreferences("autostart", Context.MODE_PRIVATE)

    var on: Boolean
        get() = prefs.getBoolean("on", true)
        set(value) = prefs.edit().putBoolean("on", value).apply()

    /** On ne propose l'autorisation de soi-même qu'une fois, sauf si elle a été accordée puis perdue. */
    var offered: Boolean
        get() = prefs.getBoolean("offered", false)
        set(value) = prefs.edit().putBoolean("offered", value).apply()

    /** Depuis Android 10, ouvrir un écran sans que personne ne l'ait demandé exige « Afficher par-dessus les autres applis ». */
    val allowed: Boolean get() = Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || Settings.canDrawOverlays(context)

    /** Ouvre la page d'Android où l'accorder. Faux si cette box n'en a pas. */
    fun askPermission(activity: Activity): Boolean {
        val own = Uri.fromParts("package", activity.packageName, null)
        for (intent in listOf(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, own), Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION))) {
            try {
                activity.startActivity(intent)
                return true
            } catch (_: ActivityNotFoundException) {
                continue
            } catch (_: SecurityException) {
                continue
            }
        }
        return false
    }
}

/** Reçoit la fin du démarrage. Android ne prévient qu'une application déjà ouverte au moins une fois. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        // Après une mise à jour, on rouvre le tableau s'il était à l'écran, même sans l'ouverture au démarrage.
        val updated = intent.action == Intent.ACTION_MY_PACKAGE_REPLACED && MainActivity.wasOnScreen(context)
        if (!updated && (intent.action !in STARTED || !Autostart(context).on)) return
        // Sans l'autorisation, Android récent ignore cette demande ; certaines box l'acceptent quand même.
        context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    private companion object {
        /** Le second : le « démarrage rapide » de certaines box. */
        val STARTED = setOf(Intent.ACTION_BOOT_COMPLETED, "android.intent.action.QUICKBOOT_POWERON")
    }
}
