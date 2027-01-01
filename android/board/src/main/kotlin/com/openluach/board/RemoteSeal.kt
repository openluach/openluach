package com.openluach.board

import java.security.GeneralSecurityException
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject

/**
 * Ce qui voyage entre un téléphone et la box par Internet. Le relais n'en voit que des octets chiffrés
 * (AES-256-GCM) ; la moindre modification est refusée. La page du téléphone fait la même chose :
 * voir web/admin/src/lib/remote.ts.
 *
 * Demande : version, sorte, appareil (8 octets), puis le message. Réponse : version, sorte, puis le message.
 * Message : vecteur (12 octets) et texte chiffré. Une fois ouvert : taille de l'en-tête (4 octets), en-tête JSON, corps.
 */
internal object RemoteSeal {
    const val VERSION: Byte = 1
    const val PAIR: Byte = 1
    const val CALL: Byte = 2
    /** La box ne connaît pas, ou plus, cet appareil. */
    const val UNKNOWN: Byte = 3
    const val HEAD = 10
    private const val IV = 12
    private const val TAG = 16

    private val random = SecureRandom()

    class Message(val head: JsonObject, val body: ByteArray)

    fun bytes(count: Int) = ByteArray(count).also(random::nextBytes)

    fun hex(bytes: ByteArray) = bytes.joinToString("") { (it.toInt() and 0xff).toString(16).padStart(2, '0') }

    fun unhex(text: String): ByteArray {
        require(text.length % 2 == 0)
        return ByteArray(text.length / 2) { text.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
    }

    /** L'adresse publique de la box sur le relais, qui la calcule de même à partir du secret [token]. */
    fun boxId(token: String) = hex(MessageDigest.getInstance("SHA-256").digest("openluach-box:$token".toByteArray()).copyOf(16))

    /** La clé qui protège l'association, tirée du secret du QR code (HKDF-SHA256). */
    fun pairingKey(secret: ByteArray, box: String): ByteArray {
        val inner = hmac(unhex(box), secret)
        return hmac(inner, "openluach pair 1".toByteArray() + 1)
    }

    /** [about] lie le message à sa place : sens, box, appareil, demande. Il n'est pas transmis. */
    fun seal(key: ByteArray, about: String, head: JsonObject, body: ByteArray): ByteArray {
        val text = head.toString().toByteArray()
        val size = text.size
        val iv = bytes(IV)
        val plain = byteArrayOf((size shr 24).toByte(), (size shr 16).toByte(), (size shr 8).toByte(), size.toByte()) + text + body
        return iv + cipher(Cipher.ENCRYPT_MODE, key, iv, about).doFinal(plain)
    }

    /** Null si le message n'a pas été fait avec cette clé et pour cet usage. */
    fun open(key: ByteArray, about: String, sealed: ByteArray): Message? {
        if (sealed.size < IV + TAG + 4) return null
        return try {
            val plain = cipher(Cipher.DECRYPT_MODE, key, sealed.copyOf(IV), about).doFinal(sealed, IV, sealed.size - IV)
            val size = (0..3).fold(0) { sum, i -> sum shl 8 or (plain[i].toInt() and 0xff) }
            if (size !in 0..plain.size - 4) return null
            Message(Json.parseToJsonElement(plain.decodeToString(4, 4 + size)).jsonObject, plain.copyOfRange(4 + size, plain.size))
        } catch (_: GeneralSecurityException) {
            null
        } catch (_: IllegalArgumentException) {
            null
        }
    }

    private fun cipher(mode: Int, key: ByteArray, iv: ByteArray, about: String) = Cipher.getInstance("AES/GCM/NoPadding").apply {
        init(mode, SecretKeySpec(key, "AES"), GCMParameterSpec(TAG * 8, iv))
        updateAAD(about.toByteArray())
    }

    private fun hmac(key: ByteArray, data: ByteArray) = Mac.getInstance("HmacSHA256").run {
        init(SecretKeySpec(key, "HmacSHA256"))
        doFinal(data)
    }
}
