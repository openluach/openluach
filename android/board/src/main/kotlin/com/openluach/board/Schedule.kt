@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import com.jewcal.core.calendar.Gregorian
import com.jewcal.core.calendar.HebrewDate
import com.jewcal.core.calendar.Weekday
import com.jewcal.core.calendar.toFixed
import com.jewcal.core.holidays.Holidays
import com.jewcal.core.zmanim.DayZmanim
import com.jewcal.core.zmanim.Rounding
import com.jewcal.core.zmanim.Zman
import com.jewcal.core.zmanim.ZmanimCalculator
import kotlin.time.Duration.Companion.minutes
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.LocalTime
import kotlinx.datetime.TimeZone
import kotlinx.datetime.offsetAt
import kotlinx.datetime.toInstant
import kotlinx.datetime.toLocalDateTime

/** Le zman de référence d'un horaire d'office. */
enum class Anchor {
    ALOT, MISHEYAKIR, SUNRISE, SHMA_MGA, SHMA_GRA, TFILA_MGA, TFILA_GRA, CHATZOT, MINCHA_GEDOLA, MINCHA_KETANA, PLAG, SUNSET,

    /** Sortie des étoiles selon l'avis de la synagogue : c'est aussi la sortie de Chabbat et des fêtes. */
    NIGHTFALL,

    /** Rabbénou Tam. */
    TZEIT_72,
    CHATZOT_NIGHT,

    /** L'entrée de Chabbat ou de la fête ; pour un office de semaine, celle du Chabbat qui vient. */
    CANDLE_LIGHTING,

    /** L'entrée du Chabbat précédent. */
    LAST_CANDLE_LIGHTING,
}

/** Une période de l'année où un office a lieu. */
enum class Period { TEN_DAYS, SELICHOT_SEPHARDI, SELICHOT_ASHKENAZI }

/** Le zman le plus tôt ou le plus tard des jours de la semaine. */
enum class ReferenceWeek { EARLIEST, LATEST }

/** Arrondi d'affichage d'un horaire d'office. */
enum class Rounding5 { NONE, CLOSEST, UP, DOWN }

/** Comment un horaire d'office est fixé. */
sealed interface TimeSpec

/** Heure fixe, éventuellement différente en été (heure d'hiver/d'été). */
data class FixedTime(val summer: String, val winter: String) : TimeSpec

/** Heure relative à un zman, décalée de [offsetMinutes] (négatif = avant). */
data class RelativeTime(val anchor: Anchor, val offsetMinutes: Int) : TimeSpec

/** Office affiché sans heure. */
data object NoTime : TimeSpec

/**
 * Un office ou un cours.
 * @param dayCode type de jour, voir [DayTypes].
 * @param service nom affiché (« שחרית », « מנחה »…).
 * @param referenceDay 0 = dimanche … 6 = chabbat pour calculer le zman un jour fixe de la semaine, null = le jour même.
 * @param minyanim un horaire par minyan.
 */
data class ScheduleEntry(
    val dayCode: Int,
    val service: String,
    val order: Int,
    val minyanim: List<TimeSpec>,
    val referenceDay: Int? = null,
    val rounding: Rounding5 = Rounding5.NONE,
    val isClass: Boolean = false,
    /** Jours fixes (bornes comprises) où l'office a lieu ; null = toute l'année. */
    val validDays: IntRange? = null,
    val roshChodeshOnly: Boolean = false,
    /** Période hébraïque, à la place de [validDays]. */
    val hebrewPeriod: HebrewPeriod? = null,
    /** L'office a lieu la veille du jour [dayCode] ; null = on le devine. */
    val eve: Boolean? = null,
    /** Seulement ces jours de la semaine ; vide = tous. */
    val weekdays: Set<Int> = emptySet(),
    val period: Period? = null,
    val referenceWeek: ReferenceWeek? = null,
    /** Précision sous le nom, par exemple le lieu. */
    val description: String = "",
    val lengthMinutes: Int? = null,
    /** Pour un jour particulier : combien de jours avant on montre ses horaires. */
    val daysBefore: Int? = null,
    val hidden: Boolean = false,
    /** Qui donne le cours. */
    val teacher: String = "",
) {
    /** L'office a lieu la veille. Sans indication, on le reconnaît à son nom, ou au zman du vendredi dont il dépend. */
    val onEve: Boolean
        get() = when {
            dayCode == DayTypes.WEEKDAY -> false
            eve != null -> eve
            dayCode == DayTypes.SHABBAT -> referenceDay == 5 || SHABBAT_EVE.containsMatchIn(service)
            else -> HOLIDAY_EVE.containsMatchIn(service)
        }

    /** Vrai si l'office a lieu ce jour civil-là, d'après ses conditions. Le type de jour, et [onJewishDay] qui dépend de l'heure, sont vérifiés à part. */
    fun appliesOn(fixed: Int): Boolean =
        (validDays == null || fixed in validDays) &&
            (weekdays.isEmpty() || dayCode !in DayTypes.spansWeek || Weekday.of(fixed) in weekdays) &&
            (period == null || inPeriod(period, fixed))

    /** Les conditions sur la date hébraïque, qui change le soir : l'Arvit de Roch 'Hodech est celui qui le commence. */
    fun onJewishDay(day: Int): Boolean = (!roshChodeshOnly || isRoshChodesh(day)) && hebrewPeriod?.covers(day) != false

    private fun isRoshChodesh(fixed: Int): Boolean {
        val date = HebrewDate.fromFixed(fixed)
        return date.day == 30 || (date.day == 1 && date.month != 7) // 1er Tichri = Roch Hachana
    }

    private fun inPeriod(period: Period, fixed: Int): Boolean {
        val date = HebrewDate.fromFixed(fixed)
        if (date.month == 7) return date.day <= 9
        if (date.month != 6 || period == Period.TEN_DAYS) return false
        if (period == Period.SELICHOT_SEPHARDI) return date.day >= 2
        // Achkénazes : dès le dimanche qui laisse au moins quatre jours avant Roch Hachana.
        val roshHashana = HebrewDate(date.year + 1, 7, 1).toFixed()
        return fixed >= Weekday.onOrBefore(Weekday.SUNDAY, roshHashana - 4)
    }

    internal companion object {
        val ARVIT = Regex("ערבית|מעריב|ar[vb]it|ma'?ariv", RegexOption.IGNORE_CASE)
        private val SHABBAT_EVE = Regex("ערב שבת|ער[\"״]?ש|ע[\"״]ש|קבלת שבת|שיר השירים|ערבית (של|ליל) שבת|veille|erev|eve of|kabb?alat|vendredi|friday", RegexOption.IGNORE_CASE)
        private val HOLIDAY_EVE = Regex("ערב |ליל|כל נדרי|^ערבית (חג|פורים|הושענא)|תיקון|קינות|veille|erev|eve of|kol nidr", RegexOption.IGNORE_CASE)
    }
}

/** Un office résolu pour un jour donné : heures « HH:mm » et, dans le même ordre, instants. */
data class ResolvedService(val service: String, val times: List<String>, val at: List<Instant>, val entry: ScheduleEntry)

/** Calcule les horaires d'offices à partir des zmanim du lieu. */
class ScheduleResolver(private val site: Site, private val calculator: ZmanimCalculator) {
    private val zone = TimeZone.of(site.timeZone)

    /** Les offices du [dayCode] résolus pour le jour [contextFixed] : le Chabbat ou la fête même, y compris pour ceux de la veille. */
    fun resolve(entries: List<ScheduleEntry>, dayCode: Int, contextFixed: Int): List<ResolvedService> =
        entries.filter { it.dayCode == dayCode }.sortedBy { it.order }.mapNotNull { resolve(it, contextFixed) }

    /** Null si l'office n'a pas lieu ce jour-là. */
    fun resolve(entry: ScheduleEntry, contextFixed: Int): ResolvedService? {
        val day = if (entry.onEve) contextFixed - 1 else contextFixed
        if (!entry.appliesOn(day)) return null
        // Le 15 Nissan à 20:00, c'est le soir du Séder : après le coucher du soleil, le jour hébraïque est déjà le suivant.
        val at = entry.minyanim.mapNotNull { time(it, entry, day, contextFixed) }.filter { entry.onJewishDay(jewishDay(entry, it)) }
        if (at.isEmpty() && (NoTime !in entry.minyanim || !entry.onJewishDay(contextFixed))) return null
        return ResolvedService(entry.service, at.map(::format), at, entry)
    }

    private fun time(spec: TimeSpec, entry: ScheduleEntry, day: Int, context: Int): Instant? = when (spec) {
        NoTime -> null
        is FixedTime -> {
            val time = if (isSummer(day)) spec.summer else spec.winter
            // « 00:30 » la veille d'une fête, c'est la nuit de la fête.
            instant(if (entry.onEve && time < "04:00") context else day, time)
        }
        is RelativeTime -> referenceDays(entry, day)
            .mapNotNull { onDay(spec, entry, it, day, context) }
            .let { if (entry.referenceWeek == ReferenceWeek.LATEST) it.maxOrNull() else it.minOrNull() }
    }

    /** Les jours dont on prend le zman : un seul, ou toute la semaine pour en garder le plus tôt ou le plus tard. */
    private fun referenceDays(entry: ScheduleEntry, day: Int): List<Int> {
        val sunday = day - Weekday.of(day)
        return when {
            entry.dayCode !in DayTypes.spansWeek && entry.dayCode != DayTypes.SHABBAT -> listOf(day)
            entry.referenceWeek != null && entry.dayCode in DayTypes.spansWeek ->
                (0..5).filter { entry.weekdays.isEmpty() || it in entry.weekdays }.ifEmpty { listOf(Weekday.of(day)) }.map { sunday + it }
            else -> listOf(entry.referenceDay?.let { sunday + it } ?: day)
        }
    }

    /** L'horaire calculé sur le jour [reference], reporté au jour [day] où l'office a lieu. */
    private fun onDay(spec: RelativeTime, entry: ScheduleEntry, reference: Int, day: Int, context: Int): Instant? {
        val anchorDay = when (spec.anchor) {
            Anchor.CANDLE_LIGHTING ->
                if (entry.dayCode == DayTypes.SHABBAT || Holidays.isYomTov(context, site.israel) && entry.dayCode != DayTypes.WEEKDAY) context - 1
                else Weekday.onOrAfter(Weekday.FRIDAY, reference)
            Anchor.LAST_CANDLE_LIGHTING -> reference - Weekday.of(reference) - 2
            else -> reference
        }
        val time = round((anchorInstant(spec.anchor, anchorDay) ?: return null) + spec.offsetMinutes.minutes, entry.rounding)
        val shift = time.toLocalDateTime(zone).date.toFixed() - anchorDay // le milieu de la nuit tombe le lendemain
        return instant(day + shift, format(time))
    }

    /** Le jour juif auquel appartient un office. Arvit est déjà celui du lendemain, même dit un peu avant le coucher du soleil. */
    private fun jewishDay(entry: ScheduleEntry, at: Instant): Int {
        val civil = at.toLocalDateTime(zone).date.toFixed()
        val afternoon = calculator.compute(civil)[Zman.CHATZOT]?.let { at > it } == true
        return if (afternoon && !entry.isClass && ScheduleEntry.ARVIT.containsMatchIn(entry.service)) civil + 1 else jewishDay(at)
    }

    /** Le jour juif en cours à l'instant [at] : il commence au coucher du soleil. */
    internal fun jewishDay(at: Instant): Int {
        val civil = at.toLocalDateTime(zone).date.toFixed()
        val sunset = calculator.compute(civil)[Zman.SUNSET]
        return if (sunset != null && at >= sunset) civil + 1 else civil
    }

    /** Le zman [anchor] du jour civil [fixed]. */
    internal fun anchorInstant(anchor: Anchor, fixed: Int): Instant? {
        val zmanim = calculator.compute(fixed)
        return when (anchor) {
            Anchor.ALOT -> zmanim[Zman.ALOT_HASHACHAR]
            Anchor.MISHEYAKIR -> zmanim[Zman.MISHEYAKIR]
            Anchor.SUNRISE -> zmanim[Zman.SUNRISE]
            Anchor.SHMA_MGA -> zmanim[Zman.SOF_ZMAN_SHMA_MGA]
            Anchor.SHMA_GRA -> zmanim[Zman.SOF_ZMAN_SHMA_GRA]
            Anchor.TFILA_MGA -> zmanim[Zman.SOF_ZMAN_TFILLA_MGA]
            Anchor.TFILA_GRA -> zmanim[Zman.SOF_ZMAN_TFILLA_GRA]
            Anchor.CHATZOT -> zmanim[Zman.CHATZOT]
            Anchor.MINCHA_GEDOLA -> zmanim[Zman.MINCHA_GEDOLA]
            Anchor.MINCHA_KETANA -> zmanim[Zman.MINCHA_KETANA]
            Anchor.PLAG -> zmanim[Zman.PLAG_HAMINCHA]
            Anchor.SUNSET -> zmanim[Zman.SUNSET]
            Anchor.NIGHTFALL -> nightfall(zmanim)
            Anchor.TZEIT_72 -> zmanim[Zman.TZEIT_72]
            Anchor.CHATZOT_NIGHT -> zmanim[Zman.CHATZOT_NIGHT]
            Anchor.CANDLE_LIGHTING, Anchor.LAST_CANDLE_LIGHTING ->
                // Le soir d'un jour déjà saint, on allume après la sortie des étoiles.
                if (Weekday.of(fixed) == Weekday.SATURDAY || Weekday.of(fixed) != Weekday.FRIDAY && Holidays.isYomTov(fixed, site.israel)) nightfall(zmanim)
                else zmanim[Zman.SUNSET]?.minus(site.candleMinutes.minutes)
        }
    }

    private fun nightfall(zmanim: DayZmanim): Instant? = when (site.havdalah) {
        Havdalah.DEG_8_5 -> zmanim[Zman.TZEIT_HAKOCHAVIM]
        Havdalah.THREE_STARS -> zmanim[Zman.TZEIT_7_083]
        Havdalah.MIN_72 -> zmanim[Zman.TZEIT_72]
    }

    /** Été = l'heure d'été est en vigueur ce jour-là (décalage horaire plus grand qu'au 15 janvier). */
    private fun isSummer(fixed: Int): Boolean {
        val year = Gregorian.fromFixed(fixed).year
        return offsetSeconds(fixed) > offsetSeconds(Gregorian.toFixed(year, 1, 15))
    }

    private fun offsetSeconds(fixed: Int): Int {
        val noon = Instant.fromEpochSeconds((fixed - Gregorian.UNIX_EPOCH_FIXED).toLong() * 86_400L + 12 * 3600)
        return zone.offsetAt(noon).totalSeconds
    }

    private fun round(instant: Instant, rounding: Rounding5): Instant {
        val ms = instant.toEpochMilliseconds()
        val minute = ms - ms.mod(60_000L)
        if (rounding == Rounding5.NONE) {
            // Minute pleine, prudente (vers le bas) : l'écran n'affiche pas les secondes.
            return Instant.fromEpochMilliseconds(minute)
        }
        val m = minute / 60_000L
        val rounded = when (rounding) {
            Rounding5.UP -> (m + 4) / 5 * 5
            Rounding5.DOWN -> m / 5 * 5
            Rounding5.CLOSEST -> (m + 2) / 5 * 5
            Rounding5.NONE -> m
        }
        return Instant.fromEpochMilliseconds(rounded * 60_000L)
    }

    /** « 16:24 » le jour civil [fixed], à la synagogue. */
    internal fun instant(fixed: Int, time: String): Instant {
        val (hour, minute) = time.split(":").map { it.toInt() }
        val date = LocalDate.fromEpochDays(fixed - Gregorian.UNIX_EPOCH_FIXED)
        return LocalDateTime(date, LocalTime(hour, minute)).toInstant(zone)
    }

    private fun format(instant: Instant): String {
        val local = instant.toLocalDateTime(zone)
        return "${local.hour.toString().padStart(2, '0')}:${local.minute.toString().padStart(2, '0')}"
    }
}
