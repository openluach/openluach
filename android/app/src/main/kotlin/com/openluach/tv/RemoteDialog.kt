package com.openluach.tv

import android.app.Activity
import android.app.AlertDialog
import android.graphics.Bitmap
import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import com.openluach.board.QrCode
import com.openluach.board.RemoteAccess
import java.io.IOException

/** L'accès par Internet : l'activer, puis associer un téléphone avec le QR code, qui n'existe que fenêtre ouverte. */
class RemoteDialog(private val activity: Activity, private val remote: RemoteAccess) {
    private val handler = Handler(Looper.getMainLooper())
    private var open: AlertDialog? = null

    fun show() {
        close()
        if (remote.on) showCode() else offer()
    }

    fun close() {
        val closing = open ?: return
        open = null
        remote.hideLink()
        closing.dismiss()
    }

    private fun offer() {
        open = AlertDialog.Builder(activity)
            .setTitle(R.string.remote)
            .setMessage(R.string.remote_offer)
            .setPositiveButton(R.string.remote_turn_on) { _, _ -> if (saved { remote.turnOn() }) show() }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun showCode() {
        remote.showLink()
        val steps = line(18f).apply { setText(R.string.remote_scan) }
        val code = ImageView(activity).apply { setPadding(0, 16, 0, 16) }
        val note = line(16f)
        val status = line(14f)
        val view = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(48, 16, 48, 0)
            listOf(steps, code, note, status).forEach(::addView)
        }
        val dialog = AlertDialog.Builder(activity)
            .setTitle(R.string.remote)
            .setView(view)
            .setPositiveButton(R.string.done, null)
            .setNegativeButton(R.string.remote_turn_off) { _, _ -> saved { remote.turnOff() } }
            .create()
        open = dialog
        var drawn: String? = null
        val refresh = object : Runnable {
            override fun run() {
                val link = remote.link()
                if (link == RemoteAccess.Link.Hidden) return close()
                val waiting = link as? RemoteAccess.Link.Waiting
                if (waiting != null && waiting.url != drawn) {
                    drawn = waiting.url
                    code.setImageBitmap(draw(waiting.url))
                }
                val connected = remote.state == RemoteAccess.State.CONNECTED
                // Inutile de lire un code qui ne mènerait nulle part.
                code.visibility = if (waiting != null && connected) View.VISIBLE else View.GONE
                steps.visibility = code.visibility
                note.text = when (link) {
                    is RemoteAccess.Link.Waiting -> if (connected) activity.getString(R.string.pair_left, link.secondsLeft) else null
                    is RemoteAccess.Link.Paired -> activity.getString(R.string.pair_done, link.device)
                    RemoteAccess.Link.Hidden -> null // Déjà fermée ci-dessus.
                }
                status.setText(if (connected) R.string.remote_connected else R.string.remote_connecting)
                handler.postDelayed(this, 1_000)
            }
        }
        dialog.setOnDismissListener {
            handler.removeCallbacks(refresh)
            if (open === dialog) {
                open = null
                remote.hideLink()
            }
        }
        dialog.show()
        refresh.run()
    }

    /** Chaque carré garde un nombre entier de points : net, donc facile à lire de loin. */
    private fun draw(text: String): Bitmap {
        val code = QrCode.of(text)
        val side = QrCode.SIZE + 2 * MARGIN
        val scale = maxOf(4, activity.resources.displayMetrics.heightPixels * 45 / 100 / side)
        val pixels = IntArray(side * scale * side * scale) { i ->
            val row = i / (side * scale) / scale - MARGIN
            val column = i % (side * scale) / scale - MARGIN
            if (code.getOrNull(row)?.getOrNull(column) == true) Color.BLACK else Color.WHITE
        }
        return Bitmap.createBitmap(pixels, side * scale, side * scale, Bitmap.Config.RGB_565)
    }

    private fun saved(action: () -> Unit): Boolean = try {
        action()
        true
    } catch (_: IOException) {
        Toast.makeText(activity, R.string.save_failed, Toast.LENGTH_LONG).show()
        false
    }

    private fun line(size: Float) = TextView(activity).apply {
        textSize = size
        gravity = Gravity.CENTER
        setPadding(0, 6, 0, 6)
    }

    private companion object { const val MARGIN = 4 }
}
