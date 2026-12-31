@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import com.jewcal.core.calendar.Weekday
import com.jewcal.core.calendar.Weekday.FRIDAY
import com.jewcal.core.calendar.Weekday.SATURDAY
import com.jewcal.core.holidays.HolidayEvent
import com.jewcal.core.holidays.Holidays
import com.jewcal.core.zmanim.Zman
import com.jewcal.core.zmanim.ZmanimCalculator
import kotlin.time.Duration.Companion.minutes
import kotlin.time.ExperimentalTime
import kotlin.time.Instant

/** Les horaires d'un jour particulier à venir. */
data class HolidayServices(val code: Int, val event: HolidayEvent, val services: List<ResolvedService>)

/** Un cours des jours qui viennent. [days] : les jours civils où il a lieu ; [next] : la prochaine fois. */
data class ClassSession(val days: List<Int>, val next: ResolvedService)

/**
 * Quels offices ont lieu quel jour. Un office propre au jour (ou à la veille de la fête du lendemain)
 * remplace celui de même nature ; les autres offices habituels restent.
 */
class DayPlan(private val site: Site, private val entries: List<ScheduleEntry>, private val calculator: ZmanimCalculator, private val resolver: ScheduleResolver) {
    private enum class Kind(val names: Regex) {
        SHACHARIT(Regex("שחרית|sha[ck]?harit|cha[ck]?h?arit", RegexOption.IGNORE_CASE)),
        MINCHA(Regex("מנחה|min[ck]?h?a", RegexOption.IGNORE_CASE)),
        ARVIT(ScheduleEntry.ARVIT),
    }

    private val special = entries.filter { it.dayCode in DayTypes.special }

    private fun kind(entry: ScheduleEntry): Kind? =
        if (entry.isClass) null else Kind.entries.firstOrNull { it.names.containsMatchIn(entry.service) }

    private fun yomTov(day: Int) = Holidays.isYomTov(day, site.israel)
    private fun rest(day: Int) = Weekday.of(day) == SATURDAY || yomTov(day)
    private fun isOn(entry: ScheduleEntry, day: Int) = DayTypes.eventOn(entry.dayCode, day, site.israel) != null
    private fun usual(code: Int, day: Int, eve: Boolean = false) =
        resolver.resolve(entries.filter { it.dayCode == code && it.onEve == eve }, code, day)

    /** Les offices propres au jour particulier [day]. */
    private fun ownOf(day: Int) =
        special.filter { !it.onEve && isOn(it, day) && happens(it, day) }.sortedBy { it.order }.mapNotNull { resolver.resolve(it, day) }

    /** On ne sonne pas du chofar le Chabbat. */
    private fun happens(entry: ScheduleEntry, day: Int) =
        entry.onEve || Weekday.of(day) != SATURDAY || !SHOFAR.containsMatchIn(entry.service)

    /** Dans l'ordre de la journée ; sans heure, à la fin. */
    private fun List<ResolvedService>.chronological() = sortedBy { it.at.firstOrNull() ?: Instant.DISTANT_FUTURE }

    /** Les offices de la veille [day] du jour particulier qui commence le soir. */
    private fun eveOf(day: Int) =
        special.filter { it.onEve && isOn(it, day + 1) && !isOn(it, day) }.sortedBy { it.order }.mapNotNull { resolver.resolve(it, day + 1) }

    private fun List<ResolvedService>.replacedBy(own: List<ResolvedService>): List<ResolvedService> {
        val kinds = own.mapNotNull { kind(it.entry) }.toSet()
        return filter { kind(it.entry) !in kinds } + own
    }

    /** La liste de semaine du jour ouvrable [day], avec ce qu'une fête ou un jeûne y change. */
    fun weekday(day: Int): List<ResolvedService> {
        val usual = usual(DayTypes.WEEKDAY, day)
        val own = ownOf(day)
        val eve = eveOf(day)
        if (own.isEmpty() && eve.isEmpty()) return usual
        val lighting = if (yomTov(day + 1)) candleLighting(day) else null
        return usual.replacedBy(own).mapNotNull { if (lighting == null) it else it.before(lighting) }.replacedBy(eve).chronological()
    }

    private fun candleLighting(day: Int) = calculator.compute(day)[Zman.SUNSET]?.minus(site.candleMinutes.minutes)

    /** Tous les offices qui ont vraiment lieu le jour civil [day]. */
    fun on(day: Int): List<ResolvedService> {
        val shabbatEve = if (Weekday.of(day) == FRIDAY) usual(DayTypes.SHABBAT, day + 1, eve = true) else emptyList()
        // Vendredi soir de fête : les horaires de la fête passent avant ceux d'un Chabbat ordinaire.
        val eve = eveOf(day).let { own -> if (own.isNotEmpty() && yomTov(day + 1)) own else shabbatEve.replacedBy(own) }
        if (!rest(day)) {
            // La veille d'un jour saint, les offices de semaine s'arrêtent : à midi si la veille a les siens, sinon à l'allumage.
            val limit = when {
                !rest(day + 1) -> null
                eve.isNotEmpty() -> calculator.compute(day)[Zman.CHATZOT]
                else -> candleLighting(day)
            }
            return usual(DayTypes.WEEKDAY, day).replacedBy(ownOf(day))
                .mapNotNull { service -> if (limit == null) service else service.before(limit) }
                .replacedBy(eve)
        }
        var base = if (yomTov(day)) ownOf(day) else usual(DayTypes.SHABBAT, day)
        if (base.isEmpty() && Weekday.of(day) == SATURDAY) base = usual(DayTypes.SHABBAT, day)
        // Un autre jour saint suit : il n'y a pas encore de sortie.
        if (rest(day + 1)) base = base.filter { !ENDING.containsMatchIn(it.service) }
        return base.replacedBy(eve)
    }

    /** Les cours d'aujourd'hui à dans sept jours, un par ligne, le prochain d'abord. */
    fun classes(today: Int, now: Instant): List<ClassSession> = entries.filter { it.isClass }.mapNotNull { entry ->
        val sessions = (today..today + 7).mapNotNull { day -> classOn(entry, day)?.let { day to it } }
        // Un cours d'aujourd'hui déjà fini laisse la place à sa prochaine fois ; sinon il disparaît.
        val length = (entry.lengthMinutes ?: DEFAULT_CLASS_MINUTES).minutes
        val coming = sessions.filter { (day, session) -> day > today || session.at.isEmpty() || session.at.last() + length > now }
        coming.firstOrNull()?.let { (_, next) -> ClassSession(sessions.map { it.first }, next) to coming.first().first }
    }.sortedWith(compareBy({ it.second }, { it.first.next.at.firstOrNull() ?: Instant.DISTANT_FUTURE }, { it.first.next.entry.order })).map { it.first }

    /** Le cours [entry] le jour civil [day], ou null. */
    private fun classOn(entry: ScheduleEntry, day: Int): ResolvedService? {
        val context = if (entry.onEve) day + 1 else day
        val saturday = Weekday.of(context) == SATURDAY
        val takesPlace = when (entry.dayCode) {
            DayTypes.WEEKDAY -> !rest(day)
            // Un Chabbat de fête suit les horaires de la fête, s'il y en a.
            DayTypes.SHABBAT -> saturday && !(yomTov(context) && ownOf(context).isNotEmpty())
            else -> isOn(entry, context) && (!saturday || yomTov(context)) && !(entry.onEve && isOn(entry, day))
        }
        return if (takesPlace) resolver.resolve(entry, context) else null
    }

    private fun ResolvedService.before(limit: Instant): ResolvedService? {
        val kept = at.indices.filter { at[it] < limit }
        return if (kept.isEmpty()) null else copy(times = kept.map { times[it] }, at = kept.map { at[it] })
    }

    /** Les jours particuliers qui approchent ou sont en cours, avec leurs horaires dans l'ordre. */
    fun holidays(today: Int): List<HolidayServices> = special.groupBy { it.dayCode }.mapNotNull { (code, list) ->
        val day = (today..today + MAX_DAYS_BEFORE).firstOrNull { day ->
            // Pendant 'Hol Hamoed et 'Hanouka, le Chabbat garde ses propres horaires.
            DayTypes.eventOn(code, day, site.israel) != null && (Weekday.of(day) != SATURDAY || yomTov(day))
        } ?: return@mapNotNull null
        // Le jour venu, la veille est passée.
        val services = list.filter { day - today <= (it.daysBefore ?: DAYS_BEFORE) && !(it.onEve && day == today) && happens(it, day) }
            .sortedBy { it.order }.mapNotNull { resolver.resolve(it, day) }.chronological()
        if (services.isEmpty()) null else HolidayServices(code, DayTypes.eventOn(code, day, site.israel)!!, services)
    }.sortedBy { it.event.fixed }

    private companion object {
        const val MAX_DAYS_BEFORE = 10
        const val DAYS_BEFORE = 5
        const val DEFAULT_CLASS_MINUTES = 60
        val SHOFAR = Regex("שופר|shofar|chofar", RegexOption.IGNORE_CASE)
        val ENDING = Regex("מוצ|צאת|sortie|motsa|motza|conclusion", RegexOption.IGNORE_CASE)
    }
}
