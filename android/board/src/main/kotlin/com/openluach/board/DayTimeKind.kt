@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import com.jewcal.core.calendar.HebrewDate
import com.jewcal.core.calendar.Weekday
import com.jewcal.core.holidays.HolidayId
import com.jewcal.core.holidays.Holidays
import com.jewcal.core.i18n.Lang
import com.jewcal.core.zmanim.DayTimes
import com.jewcal.core.zmanim.Rounding
import com.jewcal.core.zmanim.SpecialTimeKind
import com.jewcal.core.zmanim.Zman
import com.jewcal.core.zmanim.ZmanimCalculator
import com.jewcal.core.zmanim.ZmanimOptions
import com.openluach.board.Board.Companion.toMinute
import kotlin.time.Duration.Companion.minutes
import kotlin.time.ExperimentalTime
import kotlin.time.Instant

/**
 * Les horaires que la synagogue peut afficher. [onlySomeDays] : n'existe que certains jours (Chabbat, jeûne, veille de Pessa'h).
 * Les codes déjà employés par l'API gardent leur sens : « alot_hashachar_72 » est l'aube à 16,1°.
 */
enum class DayTimeKind(
    val code: String,
    private val he: String,
    private val fr: String,
    private val en: String,
    val byDefault: Boolean = false,
    val onlySomeDays: Boolean = false,
) {
    ALOT_90("alot_90", "עלות 90 דק׳", "Aube 90 min", "Dawn 90 min"),
    ALOT_72("alot_72_min", "עלות 72 דק׳", "Aube 72 min", "Dawn 72 min"),
    ALOT("alot_hashachar_72", "עלות השחר", "Aube", "Dawn", byDefault = true),
    MISHEYAKIR("misheyakir", "טלית ותפילין", "Talit, tefilin", "Tallit, tefillin", byDefault = true),
    SUNRISE("sunrise", "זריחה", "Lever", "Sunrise", byDefault = true),
    SUNRISE_VISIBLE("sunrise_visible", "זריחה נראית", "Lever visible", "Visible sunrise"),
    SHMA_MGA("sof_zman_shma_mga", "ק״ש מג״א", "Chema MA", "Shema MA", byDefault = true),
    SHMA_GRA("sof_zman_shma_gra", "ק״ש גר״א", "Chema Gra", "Shema Gra", byDefault = true),
    TFILA_MGA("sof_zman_tfila_mga", "תפילה מג״א", "Tefila MA", "Tefilla MA"),
    TFILA_GRA("sof_zman_tfila_gra", "תפילה גר״א", "Tefila Gra", "Tefilla Gra", byDefault = true),
    CHAMETZ_EAT_MGA("chametz_eat_mga", "אכילת חמץ מג״א", "Hamets MA", "Eat chametz MA", byDefault = true, onlySomeDays = true),
    CHAMETZ_EAT_GRA("chametz_eat_gra", "אכילת חמץ גר״א", "Hamets Gra", "Eat chametz Gra", onlySomeDays = true),
    CHAMETZ_BURN_MGA("chametz_burn_mga", "ביעור חמץ מג״א", "Biour MA", "Burn chametz MA", byDefault = true, onlySomeDays = true),
    CHAMETZ_BURN_GRA("chametz_burn_gra", "ביעור חמץ גר״א", "Biour Gra", "Burn chametz Gra", onlySomeDays = true),
    CHATZOT("chatzot", "חצות", "'Hatsot", "Chatzot", byDefault = true),
    MINCHA_GEDOLA("mincha_gedola", "מנחה גדולה", "Min'ha guedola", "Mincha gedola", byDefault = true),
    MINCHA_KETANA("mincha_ketana", "מנחה קטנה", "Min'ha ketana", "Mincha ketana", byDefault = true),
    PLAG("plag_mincha", "פלג המנחה", "Plag", "Plag", byDefault = true),
    CANDLES("candle_lighting", "הדלקת נרות", "Bougies", "Candles", byDefault = true, onlySomeDays = true),
    SUNSET("sunset", "שקיעה", "Coucher", "Sunset", byDefault = true),
    SUNSET_VISIBLE("sunset_visible", "שקיעה נראית", "Coucher visible", "Visible sunset"),
    FAST_BEGINS("fast_begins", "כניסת הצום", "Début du jeûne", "Fast begins", byDefault = true, onlySomeDays = true),
    FAST_ENDS("fast_ends", "צאת הצום", "Fin du jeûne", "Fast ends", byDefault = true, onlySomeDays = true),
    THREE_STARS("tset_3_stars", "צאת הכוכבים", "Étoiles", "Nightfall", byDefault = true),
    TZEIT_8_5("tset_8_5", "צאת 8.5°", "Étoiles 8,5°", "Nightfall 8.5°"),
    TZEIT_72("tset_72", "צאת 72 דק׳", "Nuit 72 min", "Nightfall 72"),
    HOLY_END("holy_end", "צאת שבת וחג", "Sortie", "Ends", byDefault = true, onlySomeDays = true),
    HOLY_END_RT("holy_end_rt", "ר״ת 72 דק׳", "R. Tam 72 min", "R. Tam 72 min", onlySomeDays = true),
    HOLY_END_RT_ZMANIYOT("holy_end_rt_zmaniyot", "ר״ת זמניות", "R. Tam zman.", "R. Tam zman.", onlySomeDays = true),
    CHATZOT_NIGHT("chatzot_night", "חצות הלילה", "Minuit", "Midnight");

    fun label(lang: Lang): String = when (lang) {
        Lang.HE -> he
        Lang.FR -> fr
        Lang.EN -> en
    }

    companion object {
        val DEFAULT: List<DayTimeKind> = entries.filter { it.byDefault }
        fun of(code: String): DayTimeKind? = entries.firstOrNull { it.code == code }
    }
}

/** Calcule ces horaires pour un jour civil, à la minute, arrondis dans le sens de la prudence. */
internal class DayTimeSheet(private val site: Site, private val calculator: ZmanimCalculator, private val nightfall: (Int) -> Instant?) {
    private val high by lazy { ZmanimCalculator(site.location, ZmanimOptions(useElevation = true)) }

    fun on(day: Int): Map<DayTimeKind, Instant> {
        val zmanim = calculator.compute(day)
        val sunrise = zmanim[Zman.SUNRISE]
        val sunset = zmanim[Zman.SUNSET]
        val special = DayTimes.forDay(day, calculator).associate { it.kind to it.time }
        val leaving = if (SpecialTimeKind.HAVDALAH in special) nightfall(day) else null
        val events = Holidays.on(day, site.israel).map { it.id }
        // Le jeûne des premiers-nés ne concerne qu'eux : pas d'heures de jeûne pour tous la veille du Séder.
        val fast = HolidayId.TAANIT_BECHOROT !in events
        // Quand la veille de Pessa'h est un Chabbat, on brûle le 'hamets le vendredi et on finit d'en manger le Chabbat.
        val hebrew = HebrewDate.fromFixed(day)
        val eve = day + PESACH_EVE - hebrew.day
        val nissan = hebrew.month == NISSAN
        val eating = nissan && day == eve
        val burning = nissan && day == if (Weekday.of(eve) == Weekday.SATURDAY) eve - 1 else eve

        fun up(time: Instant?) = time?.toMinute(Rounding.UP)
        fun down(time: Instant?) = time?.toMinute(Rounding.DOWN)
        fun hours(from: Instant?, to: Instant?, count: Double) = if (from == null || to == null) null else from + (to - from) / 12 * count
        fun time(kind: DayTimeKind): Instant? = when (kind) {
            DayTimeKind.ALOT_90 -> up(sunrise?.minus(90.minutes))
            DayTimeKind.ALOT_72 -> up(zmanim[Zman.ALOT_HASHACHAR_72])
            DayTimeKind.ALOT -> up(zmanim[Zman.ALOT_HASHACHAR])
            DayTimeKind.MISHEYAKIR -> up(zmanim[Zman.MISHEYAKIR])
            DayTimeKind.SUNRISE -> up(sunrise)
            DayTimeKind.SUNRISE_VISIBLE -> up(high.sunrise(day))
            DayTimeKind.SHMA_MGA -> down(zmanim[Zman.SOF_ZMAN_SHMA_MGA])
            DayTimeKind.SHMA_GRA -> down(zmanim[Zman.SOF_ZMAN_SHMA_GRA])
            DayTimeKind.TFILA_MGA -> down(zmanim[Zman.SOF_ZMAN_TFILLA_MGA])
            DayTimeKind.TFILA_GRA -> down(zmanim[Zman.SOF_ZMAN_TFILLA_GRA])
            DayTimeKind.CHAMETZ_EAT_MGA -> if (eating) down(zmanim[Zman.SOF_ZMAN_TFILLA_MGA]) else null
            DayTimeKind.CHAMETZ_EAT_GRA -> if (eating) down(zmanim[Zman.SOF_ZMAN_TFILLA_GRA]) else null
            DayTimeKind.CHAMETZ_BURN_MGA -> if (burning) down(hours(zmanim[Zman.ALOT_HASHACHAR_72], zmanim[Zman.TZEIT_72], 5.0)) else null
            DayTimeKind.CHAMETZ_BURN_GRA -> if (burning) down(hours(sunrise, sunset, 5.0)) else null
            DayTimeKind.CHATZOT -> up(zmanim[Zman.CHATZOT])
            DayTimeKind.MINCHA_GEDOLA -> up(zmanim[Zman.MINCHA_GEDOLA])
            DayTimeKind.MINCHA_KETANA -> up(zmanim[Zman.MINCHA_KETANA])
            DayTimeKind.PLAG -> up(zmanim[Zman.PLAG_HAMINCHA])
            DayTimeKind.CANDLES -> down(special[SpecialTimeKind.CANDLE_LIGHTING])
                ?: if (SpecialTimeKind.CANDLE_LIGHTING_AFTER_NIGHTFALL in special) up(nightfall(day)) else null
            DayTimeKind.SUNSET -> down(sunset)
            DayTimeKind.SUNSET_VISIBLE -> down(high.sunset(day))
            DayTimeKind.FAST_BEGINS -> if (fast) down(special[SpecialTimeKind.FAST_BEGINS]) else null
            DayTimeKind.FAST_ENDS -> if (fast) up(special[SpecialTimeKind.FAST_ENDS]) else null
            DayTimeKind.THREE_STARS -> up(zmanim[Zman.TZEIT_7_083])
            DayTimeKind.TZEIT_8_5 -> up(zmanim[Zman.TZEIT_HAKOCHAVIM])
            DayTimeKind.TZEIT_72 -> up(zmanim[Zman.TZEIT_72])
            DayTimeKind.HOLY_END -> up(leaving)
            DayTimeKind.HOLY_END_RT -> leaving?.let { up(zmanim[Zman.TZEIT_72]) }
            // 72 minutes proportionnelles : un dixième de la journée du lever au coucher.
            DayTimeKind.HOLY_END_RT_ZMANIYOT -> leaving?.let { up(hours(sunrise, sunset, 13.2)) }
            DayTimeKind.CHATZOT_NIGHT -> up(zmanim[Zman.CHATZOT_NIGHT])
        }
        return DayTimeKind.entries.mapNotNull { kind -> time(kind)?.let { kind to it } }.toMap()
    }

    private companion object {
        const val NISSAN = 1
        const val PESACH_EVE = 14
    }
}
