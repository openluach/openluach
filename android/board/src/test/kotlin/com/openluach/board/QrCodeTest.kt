package com.openluach.board

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

class QrCodeTest {
    /** L'image a été relue par un autre programme (zbar) : elle ne doit plus changer. */
    @Test
    fun staysReadable() {
        val code = QrCode.of("https://openluach.com/tele/#00112233445566778899aabbccddeeff.ffeeddccbbaa99887766554433221100")
        assertEquals(QrCode.SIZE, code.size)
        assertEquals("c832999fb86a389e9bb6b822c957c7e2fee27a5ce48b39bee2658ce9c782e28e", RemoteSeal.hex(java.security.MessageDigest.getInstance("SHA-256").digest(code.joinToString("\n") { row -> row.joinToString("") { if (it) "#" else "." } }.toByteArray())))
        assertFailsWith<IllegalArgumentException> { QrCode.of("x".repeat(QrCode.MAX_BYTES + 1)) }
    }
}
