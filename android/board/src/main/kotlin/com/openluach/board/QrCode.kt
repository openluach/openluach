package com.openluach.board

/**
 * Un QR code de taille fixe (version 5, correction L : 37 modules de côté, 106 octets au plus). C'est assez
 * pour l'adresse d'association, et cette taille tient en un seul bloc de correction, ce qui reste simple.
 */
object QrCode {
    const val SIZE = 37
    const val MAX_BYTES = 106
    private const val DATA = 108
    private const val CORRECTION = 26
    private const val ALIGNMENT = 30

    /** [SIZE] lignes de [SIZE] modules ; vrai = noir. La marge blanche de 4 modules reste à ajouter. */
    fun of(text: String): Array<BooleanArray> {
        val data = codewords(text.toByteArray())
        val dark = Array(SIZE) { BooleanArray(SIZE) }
        val fixed = Array(SIZE) { BooleanArray(SIZE) }
        fun set(row: Int, column: Int, value: Boolean) {
            dark[row][column] = value
            fixed[row][column] = true
        }

        for (i in 0 until SIZE) {
            set(6, i, i % 2 == 0)
            set(i, 6, i % 2 == 0)
        }
        // Les trois coins, avec leur bord blanc.
        for ((top, left) in listOf(0 to 0, 0 to SIZE - 7, SIZE - 7 to 0)) {
            for (r in -1..7) for (c in -1..7) {
                if (top + r !in 0 until SIZE || left + c !in 0 until SIZE) continue
                val ring = maxOf(kotlin.math.abs(r - 3), kotlin.math.abs(c - 3))
                set(top + r, left + c, ring != 2 && ring != 4)
            }
        }
        for (r in -2..2) for (c in -2..2) set(ALIGNMENT + r, ALIGNMENT + c, maxOf(kotlin.math.abs(r), kotlin.math.abs(c)) != 1)
        // Correction L, masque 0, avec leur propre contrôle.
        val format = format(0b01_000)
        for (i in 0..14) {
            val bit = format shr i and 1 == 1
            when {
                i < 6 -> set(i, 8, bit)
                i < 8 -> set(i + 1, 8, bit)
                i == 8 -> set(8, 7, bit)
                else -> set(8, 14 - i, bit)
            }
            if (i < 8) set(8, SIZE - 1 - i, bit) else set(SIZE - 15 + i, 8, bit)
        }
        set(SIZE - 8, 8, true)

        // Les données montent et descendent par colonnes de deux, depuis le coin en bas à droite.
        var index = 0
        var column = SIZE - 1
        var up = true
        while (column > 0) {
            if (column == 6) column--
            for (step in 0 until SIZE) {
                val row = if (up) SIZE - 1 - step else step
                for (c in intArrayOf(column, column - 1)) {
                    if (fixed[row][c]) continue
                    val bit = index < data.size * 8 && data[index / 8] shr (7 - index % 8) and 1 == 1
                    dark[row][c] = bit != ((row + c) % 2 == 0)
                    index++
                }
            }
            up = !up
            column -= 2
        }
        return dark
    }

    private fun codewords(text: ByteArray): IntArray {
        require(text.size <= MAX_BYTES) { "texte trop long pour le QR code" }
        val bits = ArrayList<Boolean>(DATA * 8)
        fun put(value: Int, count: Int) {
            for (i in count - 1 downTo 0) bits += value shr i and 1 == 1
        }
        put(0b0100, 4) // des octets
        put(text.size, 8)
        text.forEach { put(it.toInt() and 0xff, 8) }
        put(0, 4)
        val data = IntArray(DATA) { i -> if (i * 8 < bits.size) (0..7).fold(0) { sum, b -> sum * 2 + if (bits[i * 8 + b]) 1 else 0 } else 0 }
        for ((i, at) in (bits.size / 8 until DATA).withIndex()) data[at] = if (i % 2 == 0) 0xec else 0x11
        return data + correction(data)
    }

    /** Le reste de la division de Reed-Solomon, dans le corps à 256 éléments des QR codes. */
    private fun correction(data: IntArray): IntArray {
        var generator = intArrayOf(1)
        var root = 1
        repeat(CORRECTION) {
            val next = IntArray(generator.size + 1)
            generator.forEachIndexed { i, g ->
                next[i] = next[i] xor g
                next[i + 1] = next[i + 1] xor times(g, root)
            }
            generator = next
            root = times(root, 2)
        }
        val rest = data.copyOf(DATA + CORRECTION)
        for (i in 0 until DATA) {
            val lead = rest[i]
            for (j in generator.indices) rest[i + j] = rest[i + j] xor times(generator[j], lead)
        }
        return rest.copyOfRange(DATA, DATA + CORRECTION)
    }

    private fun times(a: Int, b: Int): Int {
        var x = a
        var y = b
        var product = 0
        while (y > 0) {
            if (y and 1 == 1) product = product xor x
            x = x shl 1
            if (x > 0xff) x = x xor 0x11d
            y = y shr 1
        }
        return product
    }

    private fun format(value: Int): Int {
        var rest = value shl 10
        for (i in 14 downTo 10) if (rest shr i and 1 == 1) rest = rest xor (0b10100110111 shl (i - 10))
        return (value shl 10 or rest) xor 0b101010000010010
    }
}
