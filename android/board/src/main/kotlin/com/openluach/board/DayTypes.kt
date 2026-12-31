package com.openluach.board

import com.jewcal.core.calendar.Weekday
import com.jewcal.core.holidays.HolidayEvent
import com.jewcal.core.holidays.HolidayId
import com.jewcal.core.holidays.Holidays

/** Les types de jour d'un office, avec les codes de l'ancien service. */
object DayTypes {
    const val WEEKDAY = 1
    const val SHABBAT = 2

    private class Rule(val id: HolidayId, val day: Int? = null, val israel: Boolean? = null)

    private val RULES: Map<Int, Rule> = mapOf(
        6 to Rule(HolidayId.YOM_HAATZMAUT),
        7 to Rule(HolidayId.TISHA_BAV),
        8 to Rule(HolidayId.PURIM),
        9 to Rule(HolidayId.CHANUKAH),
        10 to Rule(HolidayId.SHUSHAN_PURIM),
        11 to Rule(HolidayId.ROSH_HASHANA, day = 1),
        24 to Rule(HolidayId.ROSH_HASHANA, day = 2),
        18 to Rule(HolidayId.TZOM_GEDALIAH),
        12 to Rule(HolidayId.YOM_KIPPUR),
        13 to Rule(HolidayId.SUKKOT, day = 1),
        27 to Rule(HolidayId.SUKKOT, day = 2),
        14 to Rule(HolidayId.CHOL_HAMOED_SUKKOT),
        35 to Rule(HolidayId.HOSHANA_RABBA),
        15 to Rule(HolidayId.SHEMINI_ATZERET, israel = true),
        28 to Rule(HolidayId.SHEMINI_ATZERET, israel = false),
        36 to Rule(HolidayId.SIMCHAT_TORAH, israel = false),
        19 to Rule(HolidayId.ASARA_BETEVET),
        23 to Rule(HolidayId.TAANIT_ESTHER),
        16 to Rule(HolidayId.PESACH, day = 1),
        29 to Rule(HolidayId.PESACH, day = 2),
        17 to Rule(HolidayId.CHOL_HAMOED_PESACH),
        21 to Rule(HolidayId.PESACH, day = 7),
        30 to Rule(HolidayId.PESACH, day = 8),
        25 to Rule(HolidayId.YOM_HASHOAH),
        26 to Rule(HolidayId.YOM_HAZIKARON),
        32 to Rule(HolidayId.YOM_YERUSHALAYIM),
        22 to Rule(HolidayId.SHAVUOT, day = 1),
        31 to Rule(HolidayId.SHAVUOT, day = 2),
        20 to Rule(HolidayId.TZOM_TAMMUZ),
    )

    /** Tous les codes de jours particuliers. */
    val special: Set<Int> = RULES.keys

    /** Les codes qui couvrent plusieurs jours de semaine : là, un jour de référence a un sens. */
    val spansWeek: Set<Int> = setOf(WEEKDAY, 9, 14, 17)

    /** Pourquoi [fixed] est un jour de type [code], ou null s'il ne l'est pas. */
    fun eventOn(code: Int, fixed: Int, israel: Boolean): HolidayEvent? {
        val rule = RULES[code] ?: return null
        if (rule.israel != null && rule.israel != israel) return null
        val events = Holidays.on(fixed, israel)
        if (rule.id == HolidayId.SHUSHAN_PURIM) {
            // Pourim « triple » : si le 15 Adar est un Chabbat, les villes fortifiées lisent la Meguila le vendredi 14.
            if (Weekday.of(fixed) == Weekday.SATURDAY) return null
            if (Weekday.of(fixed) == Weekday.FRIDAY) events.firstOrNull { it.id == HolidayId.PURIM }?.let { return it }
        }
        return events.firstOrNull { it.id == rule.id && (rule.day == null || it.day == rule.day) }
    }
}
