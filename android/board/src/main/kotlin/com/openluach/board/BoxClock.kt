@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import java.io.File
import java.io.IOException
import kotlin.math.abs
import kotlin.time.Duration.Companion.days
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import kotlinx.serialization.json.put

/**
 * L'heure du tableau. Android n'autorise pas une application à régler l'appareil : on retient donc l'écart
 * avec l'heure juste, donnée par Internet ou, sans Internet, par le téléphone du responsable.
 * L'écart est gardé sur le disque pour survivre à une coupure de courant.
 */
class BoxClock(
    file: File,
    /** L'horloge de l'appareil, que l'utilisateur ou Android peuvent changer. */
    private val device: () -> Long = System::currentTimeMillis,
    /** Avance régulièrement et ne saute jamais, mais repart de zéro au démarrage de l'appareil. */
    private val elapsed: () -> Long,
) {
    enum class Source(val code: String) { INTERNET("internet"), PHONE("phone"), DEVICE("device") }

    data class Status(val now: Instant, val source: Source, val syncedAt: Instant?, val phoneAllowed: Boolean)

    private data class Correction(val source: Source, val offset: Long, val syncedAt: Long, val reading: TimeReading? = null)

    private val storage = SafeFile(file)
    private var correction: Correction? = storage.read { text ->
        val json = Json.parseToJsonElement(text).jsonObject
        val source = Source.entries.first { it.code == json.getValue("source").jsonPrimitive.content }
        if (source == Source.DEVICE) null
        else Correction(source, json.getValue("offset_ms").jsonPrimitive.long, json.getValue("synced_at").jsonPrimitive.long)
    }

    @Synchronized
    fun millis(): Long {
        val c = correction ?: return device()
        // Tant que l'appareil n'a pas redémarré, on ne dépend plus du tout de son heure.
        return c.reading?.let { it.time + (elapsed() - it.elapsed) } ?: (device() + c.offset)
    }

    fun now(): Instant = Instant.fromEpochMilliseconds(millis())

    @Synchronized
    fun status(): Status = correction.let { c ->
        Status(now(), c?.source ?: Source.DEVICE, c?.let { Instant.fromEpochMilliseconds(it.syncedAt) }, phoneAllowed())
    }

    @Synchronized
    fun setFromInternet(reading: TimeReading) = keep(Source.INTERNET, reading)

    /**
     * Non si Internet a donné l'heure récemment : c'est alors le téléphone qui se trompe. Après un redémarrage,
     * l'heure repose sur l'horloge de l'appareil, qui a pu se perdre : le téléphone peut de nouveau la corriger.
     */
    private fun phoneAllowed(): Boolean {
        val c = correction ?: return true
        return c.source != Source.INTERNET || c.reading == null || millis() - c.syncedAt !in 0..TRUST_INTERNET
    }

    /** Faux, sans rien changer, si le téléphone n'est pas admis. */
    @Synchronized
    fun setFromPhone(time: Instant): Boolean {
        if (!phoneAllowed()) return false
        keep(Source.PHONE, TimeReading(time.toEpochMilliseconds(), elapsed()))
        return true
    }

    private fun keep(source: Source, reading: TimeReading) {
        val before = correction
        val time = reading.time + (elapsed() - reading.elapsed)
        val next = Correction(source, time - device(), time, reading)
        correction = next
        // Le disque des petites box s'use : on n'écrit que ce qui change vraiment.
        val same = before != null && before.source == source && abs(before.offset - next.offset) < 500 && time - before.syncedAt < 1.days.inWholeMilliseconds
        if (!same) save(next)
    }

    /** L'heure de l'appareil vient d'être changée : l'ancien écart ne veut plus rien dire. */
    @Synchronized
    fun deviceChanged() {
        val c = correction ?: return
        val next = c.reading?.takeIf { c.source == Source.INTERNET }?.let { c.copy(offset = millis() - device()) }
        correction = next
        save(next)
    }

    private fun save(value: Correction?) {
        try {
            storage.write(buildJsonObject {
                put("source", (value?.source ?: Source.DEVICE).code)
                put("offset_ms", value?.offset ?: 0L)
                put("synced_at", value?.syncedAt ?: 0L)
            }.toString())
        } catch (_: IOException) {
            // L'heure reste juste jusqu'au prochain redémarrage.
        }
    }

    private companion object {
        val TRUST_INTERNET = 7.days.inWholeMilliseconds
    }
}
