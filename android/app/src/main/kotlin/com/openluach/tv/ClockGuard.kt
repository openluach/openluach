package com.openluach.tv

import android.content.SharedPreferences

/**
 * Repère une horloge remise à zéro après une coupure de courant.
 * L'heure ne peut pas précéder la fabrication de l'application, ni la dernière heure vue.
 */
class ClockGuard(private val memory: SharedPreferences) {
    fun isPlausible(now: Long): Boolean {
        val seen = memory.getLong(LAST_SEEN, 0)
        val floor = maxOf(BuildConfig.BUILD_TIME, seen - TOLERANCE_MS)
        if (now < floor) return false
        if (now - seen > SAVE_EVERY_MS) memory.edit().putLong(LAST_SEEN, now).apply()
        return true
    }

    /** L'utilisateur va régler l'heure : on oublie la dernière vue, qui venait peut-être d'une horloge en avance. */
    fun forgetLastSeen() = memory.edit().remove(LAST_SEEN).apply()

    private companion object {
        const val LAST_SEEN = "last_seen"
        const val TOLERANCE_MS = 10 * 60_000L
        const val SAVE_EVERY_MS = 10 * 60_000L
    }
}
