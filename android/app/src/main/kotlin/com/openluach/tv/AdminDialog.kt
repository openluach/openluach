package com.openluach.tv

import android.app.Activity
import android.app.AlertDialog
import android.graphics.Typeface
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import com.openluach.board.LanAddress
import com.openluach.board.Pairing
import com.openluach.board.SessionStore
import java.io.IOException

/** Montre l'adresse de l'administration et le code d'appairage. Le code n'existe que tant que cette fenêtre est ouverte. */
class AdminDialog(
    private val activity: Activity,
    private val pairing: Pairing,
    private val sessions: SessionStore,
    private val port: () -> Int?,
) {
    private val handler = Handler(Looper.getMainLooper())
    private var open: AlertDialog? = null

    fun show() {
        close()
        pairing.show()
        val steps = line(18f)
        val address = line(30f, Typeface.MONOSPACE)
        val label = line(18f).apply { setText(R.string.pair_code) }
        val code = line(56f, Typeface.MONOSPACE)
        val note = line(16f)
        val view = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 24, 48, 8)
            listOf(steps, address, label, code, note).forEach(::addView)
        }
        val dialog = AlertDialog.Builder(activity)
            .setTitle(R.string.pair_title)
            .setView(view)
            .setPositiveButton(R.string.done, null)
            .setNeutralButton(R.string.pair_new, null)
            .apply { if (sessions.sessions.isNotEmpty()) setNegativeButton(activity.getString(R.string.pair_forget, sessions.sessions.size)) { _, _ -> forgetAll() } }
            .create()
        open = dialog

        val refresh = object : Runnable {
            override fun run() {
                val hosts = LanAddress.all()
                val port = port()
                val status = pairing.status()
                if (status == Pairing.Status.Hidden) return close()
                val ready = port != null && hosts.isNotEmpty()
                val waiting = (status as? Pairing.Status.Waiting)?.takeIf { ready }
                steps.setText(if (port == null) R.string.pair_failed else if (hosts.isEmpty()) R.string.pair_offline else R.string.pair_steps)
                address.text = hosts.joinToString("\n") { "http://$it:$port" }
                code.text = waiting?.code?.chunked(3)?.joinToString(" ")
                note.text = when (status) {
                    is Pairing.Status.Waiting -> activity.getString(R.string.pair_left, status.secondsLeft)
                    is Pairing.Status.Paired -> activity.getString(R.string.pair_done, status.device)
                    Pairing.Status.Exhausted -> activity.getString(R.string.pair_exhausted)
                    Pairing.Status.Hidden -> null // Déjà fermée ci-dessus.
                }
                address.visible(ready)
                label.visible(waiting != null)
                code.visible(waiting != null)
                note.visible(ready)
                handler.postDelayed(this, 1_000)
            }
        }
        dialog.setOnDismissListener {
            handler.removeCallbacks(refresh)
            // Une fenêtre plus récente a déjà son propre code.
            if (open === dialog) {
                open = null
                pairing.hide()
            }
        }
        dialog.show()
        // Posé après l'affichage : le bouton ne ferme pas la fenêtre.
        dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener {
            pairing.show()
            handler.removeCallbacks(refresh)
            refresh.run()
        }
        refresh.run()
    }

    fun close() {
        val closing = open ?: return
        open = null
        pairing.hide()
        closing.dismiss()
    }

    private fun forgetAll() {
        val done = try {
            sessions.revokeAll()
            true
        } catch (_: IOException) {
            false
        }
        Toast.makeText(activity, if (done) R.string.pair_forgotten else R.string.save_failed, Toast.LENGTH_LONG).show()
    }

    private fun line(size: Float, face: Typeface? = null) = TextView(activity).apply {
        textSize = size
        gravity = Gravity.CENTER
        setPadding(0, 8, 0, 8)
        // Chiffres et adresse se lisent de gauche à droite, même quand la télé est en hébreu.
        face?.let { typeface = it; textDirection = View.TEXT_DIRECTION_LTR }
    }

    private fun View.visible(value: Boolean) {
        visibility = if (value) View.VISIBLE else View.GONE
    }
}
