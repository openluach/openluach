package com.openluach.board

import com.jewcal.core.calendar.Anniversary
import com.jewcal.core.calendar.HebrewCalendar
import com.jewcal.core.calendar.HebrewDate
import com.jewcal.core.i18n.Format
import com.jewcal.core.i18n.Lang

/** Mois de la hazkara, les années de 13 mois, pour un décès en Adar d'une année simple. */
enum class AdarRule { FIRST, SECOND, BOTH }

/** Un défunt dont on dit la hazkara à sa date hébraïque de décès. */
data class Memorial(
    val name: String,
    val male: Boolean,
    val death: HebrewDate,
    val alwaysShown: Boolean = false,
    val parents: String = "",
    val adar: AdarRule = AdarRule.FIRST,
) {
    /** Jour fixe de la hazkara dans l'année hébraïque [year] (coutume Adar I par défaut). */
    fun yahrzeit(year: Int): Int = Anniversary.yahrzeit(death, year)

    /** Les jours de hazkara de l'année [year] selon la règle d'Adar : un seul, sauf [AdarRule.BOTH]. */
    fun yahrzeits(year: Int): List<Int> {
        val first = yahrzeit(year)
        val ambiguous = death.month == 12 && !HebrewCalendar.isLeapYear(death.year) && HebrewCalendar.isLeapYear(year)
        if (!ambiguous || adar == AdarRule.FIRST) return listOf(first)
        val second = HebrewCalendar.toFixed(year, 13, death.day)
        return if (adar == AdarRule.SECOND) listOf(second) else listOf(first, second)
    }

    /** La prochaine hazkara à partir du jour juif [jewishDay], ce jour compris. */
    fun next(jewishDay: Int): Int {
        val year = HebrewDate.fromFixed(jewishDay).year
        return (yahrzeits(year) + yahrzeits(year + 1)).filter { it >= jewishDay }.min()
    }

    fun hebrewLabel(lang: Lang): String = Format.hebrewDate(death, lang)
}

/** Lit une date hébraïque écrite en lettres, comme « כה סיון תשפד ». */
object HebrewDateParser {
    private val letters = mapOf(
        'א' to 1, 'ב' to 2, 'ג' to 3, 'ד' to 4, 'ה' to 5, 'ו' to 6, 'ז' to 7, 'ח' to 8, 'ט' to 9,
        'י' to 10, 'כ' to 20, 'ך' to 20, 'ל' to 30, 'מ' to 40, 'ם' to 40, 'נ' to 50, 'ן' to 50,
        'ס' to 60, 'ע' to 70, 'פ' to 80, 'ף' to 80, 'צ' to 90, 'ץ' to 90,
        'ק' to 100, 'ר' to 200, 'ש' to 300, 'ת' to 400,
    )

    // Noms acceptés pour chaque mois (plusieurs orthographes), sans signes de ponctuation.
    private val months = mapOf(
        "ניסן" to 1, "אייר" to 2, "סיון" to 3, "סיוון" to 3, "תמוז" to 4, "אב" to 5,
        "אלול" to 6, "תשרי" to 7, "חשון" to 8, "חשוון" to 8, "מרחשון" to 8, "מרחשוון" to 8,
        "כסלו" to 9, "כסליו" to 9, "טבת" to 10, "שבט" to 11,
        "אדר" to 12, "אדרא" to 12, "אדרב" to 13,
    )

    private fun gematria(token: String): Int = token.sumOf { letters[it] ?: 0 }

    /** Renvoie la date, ou null si le texte n'est pas lisible. */
    fun parse(text: String): HebrewDate? {
        val clean = text.replace("\"", "").replace("'", "").replace("״", "").replace("׳", "").trim()
        val parts = clean.split(Regex("\\s+")).filter { it.isNotEmpty() }
        if (parts.size < 3) return null
        val day = gematria(parts[0])
        // Le mois peut s'écrire en deux mots (« אדר ב ») : les deux mots d'abord, sinon Adar II serait lu Adar I.
        val month = months[parts[1] + parts[2]] ?: months[parts[1]]
        val yearToken = parts.last()
        val year = 5000 + gematria(yearToken)
        if (month == null || day !in 1..30) return null
        return runCatching {
            val m = if (month >= 12 && !HebrewCalendar.isLeapYear(year)) 12 else month
            HebrewDate(year, m, day)
        }.getOrNull()
    }
}
