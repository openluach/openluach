@file:OptIn(ExperimentalTime::class)

package com.openluach.board

import com.jewcal.core.calendar.HebrewDate
import com.jewcal.core.calendar.Weekday
import com.jewcal.core.calendar.Weekday.SATURDAY
import com.jewcal.core.calendar.toFixed
import com.jewcal.core.holidays.HolidayCategory
import com.jewcal.core.holidays.HolidayEvent
import com.jewcal.core.holidays.HolidayId
import com.jewcal.core.holidays.Holidays
import com.jewcal.core.i18n.Format
import com.jewcal.core.i18n.Lang
import com.jewcal.core.i18n.Names
import com.jewcal.core.learning.DafYomi
import com.jewcal.core.learning.StudyNames
import com.jewcal.core.learning.YerushalmiYomi
import com.jewcal.core.learning.Omer
import com.jewcal.core.parasha.ParashaCalculator
import com.jewcal.core.zmanim.DayTimes
import com.jewcal.core.zmanim.DayZmanim
import com.jewcal.core.zmanim.Rounding
import com.jewcal.core.zmanim.SpecialTimeKind
import com.jewcal.core.zmanim.Zman
import com.jewcal.core.zmanim.ZmanimCalculator
import java.time.Instant as JavaInstant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlin.time.Duration.Companion.minutes
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import kotlinx.serialization.json.JsonArrayBuilder
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject

/** Où l'on se trouve par rapport à Chabbat ou à la fête. */
enum class HolyState(val code: String) { NORMAL("normal"), PRE("pre"), ACTIVE("active"), MOTZAEI("motzaei") }

/** Une ligne d'horaire : allumage, 2e allumage, sortie. */
data class HolyTime(val kind: SpecialTimeKind, val fixed: Int, val time: Instant)

/** Chabbat, fête, ou les deux à la suite : de l'allumage à la sortie. */
data class HolyWindow(val firstDay: Int, val lastDay: Int, val start: Instant, val end: Instant, val times: List<HolyTime>)

/** Tout ce que le tableau affiche à un instant donné. Aucun accès au réseau ni au disque. */
class Board(
    private val site: Site,
    schedule: List<ScheduleEntry> = emptyList(),
    private val memorials: List<Memorial> = emptyList(),
    private val bulletins: Bulletins = Bulletins.EMPTY,
) {
    private val zone = TimeZone.of(site.timeZone)
    private val javaZone = ZoneId.of(site.timeZone)
    private val calculator = ZmanimCalculator(site.location)
    private val resolver = ScheduleResolver(site, calculator)
    private val schedule = schedule.filter { !it.hidden }
    private val plan = DayPlan(site, this.schedule, calculator, resolver)
    private val timing = AnnouncementTiming(site, resolver)
    private val lang: Lang = site.lang
    private val dayTimes = DayTimeSheet(site, calculator) { nightfall(calculator.compute(it)) }

    /** Le jour civil à la synagogue. */
    fun civilDay(now: Instant): Int = now.toLocalDateTime(zone).date.toFixed()

    /** Le jour juif : il commence au coucher du soleil. */
    fun jewishDay(now: Instant): Int = resolver.jewishDay(now)

    private fun isRest(fixed: Int) = Weekday.of(fixed) == Weekday.SATURDAY || Holidays.isYomTov(fixed, site.israel)

    private fun nightfall(zmanim: DayZmanim): Instant? = when (site.havdalah) {
        Havdalah.DEG_8_5 -> zmanim[Zman.TZEIT_HAKOCHAVIM]
        Havdalah.THREE_STARS -> zmanim[Zman.TZEIT_7_083]
        Havdalah.MIN_72 -> zmanim[Zman.TZEIT_72]
    }

    /** Le Chabbat ou la fête en cours, sinon le prochain. Null si le soleil ne se couche pas (pôles). */
    fun holyWindow(now: Instant): HolyWindow? {
        var day = civilDay(now)
        while (isRest(day - 1)) day--
        // Au plus 3 jours saints de suite, et jamais plus de 7 jours sans Chabbat.
        repeat(3) {
            while (!isRest(day)) day++
            val first = day
            while (isRest(day + 1)) day++
            val window = window(first, day) ?: return null
            if (now < window.end + MOTZAEI) return window
            day++
        }
        return null
    }

    private fun window(first: Int, last: Int): HolyWindow? {
        val times = (first - 1..last).flatMap { day ->
            DayTimes.forDay(day, calculator).mapNotNull { special ->
                when (special.kind) {
                    SpecialTimeKind.CANDLE_LIGHTING ->
                        HolyTime(special.kind, day, special.time.toMinute(Rounding.DOWN))
                    // DayTimes ne connaît pas l'avis à 7,083° : on prend celui de la synagogue.
                    SpecialTimeKind.CANDLE_LIGHTING_AFTER_NIGHTFALL, SpecialTimeKind.HAVDALAH ->
                        nightfall(calculator.compute(day))?.let { HolyTime(special.kind, day, it.toMinute(Rounding.UP)) }
                    else -> null
                }
            }
        }
        val start = times.firstOrNull { it.kind == SpecialTimeKind.CANDLE_LIGHTING } ?: return null
        val end = times.lastOrNull { it.kind == SpecialTimeKind.HAVDALAH } ?: return null
        return HolyWindow(first, last, start.time, end.time, times)
    }

    fun state(now: Instant): HolyState {
        val window = holyWindow(now) ?: return HolyState.NORMAL
        return when {
            now < window.start - PRE -> HolyState.NORMAL
            now < window.start -> HolyState.PRE
            now < window.end -> HolyState.ACTIVE
            else -> HolyState.MOTZAEI
        }
    }

    /** Étiquettes du jour [fixed], avec les mêmes noms que le serveur d'origine. */
    fun tags(fixed: Int): List<String> {
        val events = Holidays.on(fixed, site.israel)
        val tags = linkedSetOf<String>()
        if (Weekday.of(fixed) == Weekday.SATURDAY) tags += "shabbat"
        if (Weekday.of(fixed) == Weekday.FRIDAY) tags += "erev_shabbat"
        if (events.any { it.isYomTov }) tags += "yom_tov"
        else if (Holidays.isYomTov(fixed + 1, site.israel)) tags += "erev_yom_tov"
        for (event in events) {
            when (event.category) {
                HolidayCategory.ROSH_CHODESH -> tags += "rosh_chodesh"
                HolidayCategory.CHOL_HAMOED -> tags += "chol_hamoed"
                HolidayCategory.MINOR_FAST, HolidayCategory.MAJOR_FAST -> tags += "fast"
                else -> Unit
            }
            tags += event.id.name.lowercase()
            when (event.id) {
                HolidayId.CHOL_HAMOED_PESACH -> tags += "pesach"
                HolidayId.CHOL_HAMOED_SUKKOT, HolidayId.HOSHANA_RABBA -> tags += "sukkot"
                HolidayId.YOM_KIPPUR -> tags += "fast"
                else -> Unit
            }
        }
        return tags.toList()
    }

    /** L'ambiance (fond et couleur) du jour juif. */
    fun mood(jewishDay: Int): String {
        val tags = tags(jewishDay)
        fun has(vararg names: String) = names.any { it in tags }
        return when {
            has("tisha_bav") -> "tisha_bav"
            has("chanukah") -> "chanukah"
            has("pesach") -> "pesach"
            has("sukkot", "shemini_atzeret", "simchat_torah") -> "sukkot"
            has("rosh_hashana", "yom_kippur") -> "yamim_noraim"
            has("lag_baomer") -> "lag_baomer"
            has("yom_tov") -> "yom_tov"
            has("shabbat") -> "shabbat"
            else -> "default"
        }
    }

    private fun parashaLabel(fixed: Int): String? =
        ParashaCalculator.forWeekOf(fixed, site.israel).second?.let { list ->
            val prefix = when (lang) {
                Lang.HE -> "פרשת"
                Lang.FR -> "Paracha"
                Lang.EN -> "Parashat"
            }
            "$prefix ${Names.parashiot(list, lang)}"
        }

    /** « Paracha Chemot », ou le nom de la fête. */
    private fun title(window: HolyWindow): String {
        val names = (window.firstDay..window.lastDay)
            .flatMap { Holidays.on(it, site.israel) }
            .filter { it.isYomTov }
            .map { Names.holiday(it.id, lang) }
        val shabbat = (window.firstDay..window.lastDay).firstOrNull { Weekday.of(it) == Weekday.SATURDAY }
        val all = (names + listOfNotNull(shabbat?.let { parashaLabel(it) })).distinct()
        if (all.isNotEmpty() || shabbat == null) return all.joinToString(" · ")
        // Chabbat 'Hol Hamoed : ni fête chômée, ni paracha de la semaine.
        val occasion = Holidays.on(shabbat, site.israel).firstOrNull { it.category == HolidayCategory.CHOL_HAMOED }
        return listOfNotNull(Names.weekday(Weekday.SATURDAY, lang), occasion?.let { Names.holiday(it.id, lang) }).joinToString(" ")
    }

    /** La fête de cette période, ou « shabbat » : choisit l'image et la salutation. */
    fun occasion(window: HolyWindow): String {
        val tags = (window.firstDay..window.lastDay).flatMap { day -> tags(day).filter { "yom_tov" in tags(day) } }.toSet()
        return OCCASIONS.firstOrNull { it in tags }?.let { if (it == "shemini_atzeret") "simchat_torah" else it } ?: "shabbat"
    }

    private fun hasShabbat(window: HolyWindow) =
        (window.firstDay..window.lastDay).any { Weekday.of(it) == Weekday.SATURDAY }

    private fun greeting(window: HolyWindow): String = when (occasion(window)) {
        "shabbat" -> text("שבת שלום", "Chabbat Chalom", "Shabbat Shalom")
        "rosh_hashana" -> text("שנה טובה", "Chana Tova", "Shana Tova")
        "yom_kippur" -> text("גמר חתימה טובה", "Gmar Hatima Tova", "Gmar Chatima Tova")
        else ->
            if (hasShabbat(window)) text("שבת שלום וחג שמח", "Chabbat Chalom et Hag Saméah", "Shabbat Shalom and Chag Sameach")
            else text("חג שמח", "Hag Saméah", "Chag Sameach")
    }

    private fun endLabel(window: HolyWindow): String = when {
        Weekday.of(window.lastDay) == Weekday.SATURDAY && occasion(window) != "yom_kippur" ->
            text("צאת השבת", "Sortie de Chabbat", "Shabbat ends")
        occasion(window) == "yom_kippur" -> text("צאת הצום", "Fin du jeûne", "Fast ends")
        else -> text("צאת החג", "Sortie de la fête", "Yom Tov ends")
    }

    /** Hanouka, Pourim, Roch Hodech… : les jours marqués qui ne sont pas chômés. */
    private fun JsonObjectBuilder.putOccasion(jewishDay: Int) {
        val events = Holidays.on(jewishDay, site.israel)
        val main = DAY_OCCASIONS.firstNotNullOfOrNull { (id, image) -> events.firstOrNull { it.id == id }?.let { image } }
        if (main == null || Holidays.isYomTov(jewishDay, site.israel)) {
            put("day_occasion", JsonNull)
            return
        }
        putJsonObject("day_occasion") {
            put("id", main)
            put("title", events.filter { it.id in DAY_OCCASIONS }.joinToString(" · ") { Format.event(it, lang) })
            put("greeting", when (main) {
                "chanukah" -> text("חנוכה שמח", "Hanouka Saméah", "Happy Chanukah")
                "purim" -> text("פורים שמח", "Pourim Saméah", "Happy Purim")
                "rosh_chodesh" -> text("חודש טוב", "Hodech Tov", "Chodesh Tov")
                "pesach", "sukkot" -> text("מועדים לשמחה", "Moadim LeSimha", "Moadim LeSimcha")
                // Pas de salutation un jour de deuil.
                else -> ""
            })
        }
    }

    private fun text(he: String, fr: String, en: String) = when (lang) {
        Lang.HE -> he
        Lang.FR -> fr
        Lang.EN -> en
    }

    fun data(now: Instant, theme: (mood: String) -> String): JsonObject = synchronized(ENGINE_LOCK) {
        val civil = civilDay(now)
        val jewish = jewishDay(now)
        val zmanim = calculator.compute(civil)
        val window = holyWindow(now)
        val mood = mood(jewish)
        val hebrew = HebrewDate.fromFixed(civil)
        val daf = DafYomi.on(civil)
        // Le compte ne change qu'à la nuit : pas avant qu'on ait pu le dire.
        val omer = Omer.dayOn(if (nightfall(zmanim)?.let { now >= it.toMinute(Rounding.UP) } == true) civil + 1 else civil)
        buildJsonObject {
            put("now", iso(now))
            putJsonObject("calendar") {
                put("gregorian", iso(now))
                put("gregorian_label", Format.gregorianDate(civil, lang))
                putJsonObject("hebrew") {
                    put("year", hebrew.year)
                    put("month", Names.hebrewMonth(hebrew.month, hebrew.year, Lang.EN))
                    put("day", hebrew.day)
                }
                put("hebrew_label", Format.hebrewDate(HebrewDate.fromFixed(jewish), lang))
                // Pas de paracha quand ce Chabbat est une fête : on affiche la fête.
                put("parasha", parashaLabel(civil) ?: window?.let { title(it) }.orEmpty())
                putJsonObject("daf") {
                    put("tractate", daf?.let { Names.masechet(it.masechet, lang) }.orEmpty())
                    put("page", daf?.daf ?: 0)
                }
                put("daf_label", daf?.let { Format.daf(it, lang) }.orEmpty())
                // Vide à Yom Kippour et au 9 Av : ce cycle s'interrompt ces jours-là.
                put("yerushalmi_label", YerushalmiYomi.on(civil)?.let { StudyNames.yerushalmi(it, lang) }.orEmpty())
                putJsonObject("omer") {
                    put("in_omer", omer != null)
                    put("day", omer ?: 0)
                }
                put("omer_label", omer?.let { Format.omer(it, lang) })
                putJsonArray("tags") { tags(civil).forEach { add(it) } }
                putJsonArray("events") {
                    Holidays.on(jewish, site.israel).forEach { add(Format.event(it, lang)) }
                }
                putJsonArray("hiloulot") {}
            }
            putJsonObject("zmanim") {
                put("date", iso(now))
                for ((key, zman) in ZMANIM) put(key, zmanim[zman]?.let { iso(it.toMinute(zman.rounding)) })
                put("candle_lighting", window?.let { iso(it.start) })
            }
            putJsonArray("day_times") {
                dayTimes.on(civil).filterKeys { it in site.dayTimes }.entries.sortedBy { it.value }.forEach { (kind, at) ->
                    addJsonObject {
                        put("key", kind.code)
                        put("label", kind.label(lang))
                        put("at", iso(at))
                    }
                }
            }
            putCountdowns(civil)
            putEvenings(civil)
            if (window == null) put("holy_window", JsonNull) else putJsonObject("holy_window") {
                put("title", title(window))
                put("occasion", occasion(window))
                put("greeting", greeting(window))
                put("end_label", endLabel(window))
                put("starts_at", iso(window.start))
                put("ends_at", iso(window.end))
                putJsonArray("times") { window.times.forEach { addTime(it) } }
            }
            putOccasion(jewish)
            putJsonObject("theme") {
                put("mood", mood)
                put("accent_color", ACCENTS.getValue(mood))
                put("background_data_url", theme(mood))
            }
            val saturday = Weekday.onOrAfter(SATURDAY, civil)
            // Le jour même, ou le prochain jour ouvrable pendant Chabbat et les fêtes.
            val workday = generateSequence(civil) { it + 1 }.first { !isRest(it) }
            val holidays = plan.holidays(civil)
            putJsonObject("prayers") {
                putJsonArray("weekday") { plan.weekday(workday).forEach { addService(it) } }
                putJsonArray("shabbat") {
                    // Un Chabbat de fête : ses horaires sont ceux de la fête.
                    if (holidays.none { it.event.fixed == saturday }) prayers(DayTypes.SHABBAT, saturday).forEach { addService(it) }
                }
                putJsonArray("holidays") {
                    holidays.forEach { holiday ->
                        addJsonObject {
                            put("code", holiday.code)
                            put("title", holidayTitle(holiday.event))
                            put("day_label", Names.weekday(Weekday.of(holiday.event.fixed), lang))
                            putJsonArray("lines") { holiday.services.forEach { addService(it) } }
                        }
                    }
                }
            }
            putJsonArray("next_services") { nextServices(now).forEach { addNext(it) } }
            putJsonArray("classes") {
                plan.classes(civil, now).forEach { addClass(it, civil) }
            }
            putJsonArray("memorials") { memorials(jewish).forEach { addMemorial(it) } }
            bulletins.active(now, civil, jewish, timing).forEach { (key, items) -> put(key, items) }
            for (key in EMPTY_LISTS) putJsonArray(key) {}
            put("shabbat_state", state(now).code)
        }
    }

    /** Les comptes à rebours du jour. L'écran suit seul les heures : ils marchent même si la box est occupée. */
    private fun JsonObjectBuilder.putCountdowns(day: Int) = putJsonArray("countdowns") {
        val settings = site.countdowns
        val times = dayTimes.on(day)
        fun add(key: String, countdown: Countdown, kind: DayTimeKind, title: String, opinion: String) {
            // L'heure affichée, à la minute prudente : le décompte finit quand l'heure écrite arrive.
            val at = times[kind]?.takeIf { countdown.on } ?: return
            addJsonObject {
                put("key", key)
                put("title", title)
                put("opinion", opinion)
                put("at", iso(at))
                put("starts_at", iso(at - countdown.startMin.minutes))
                put("holds_at", iso(at - countdown.holdMin.minutes))
                put("ends_at", iso(at + countdown.afterMin.minutes))
                put("full", countdown.full)
            }
        }
        add("netz", settings.netz, if (settings.netzVisible) DayTimeKind.SUNRISE_VISIBLE else DayTimeKind.SUNRISE, text("נץ החמה", "Netz ha'hama", "Netz · Sunrise"), "")
        val shma = text("סוף זמן קריאת שמע", "Fin du temps du Chema", "Latest time for Shema")
        if (settings.shmaMga) add("shma_mga", settings.shma, DayTimeKind.SHMA_MGA, shma, text("מגן אברהם", "Maguen Avraham", "Magen Avraham"))
        if (settings.shmaGra) add("shma_gra", settings.shma, DayTimeKind.SHMA_GRA, shma, text("גר״א ובעל התניא", "Gra, Baal HaTanya", "Gra, Baal HaTanya"))
    }

    /** Le compte du Omer ou les lumières de Hanouka du soir de [day]. */
    private fun JsonObjectBuilder.putEvenings(day: Int) = putJsonArray("evenings") {
        val zmanim = calculator.compute(day)
        val night = nightfall(zmanim)?.toMinute(Rounding.UP) ?: return@putJsonArray
        val midnight = Instant.fromEpochMilliseconds(LocalDate.ofEpochDay(day + 1L - EPOCH).atStartOfDay(javaZone).toInstant().toEpochMilli())
        fun add(key: String, count: Int, evening: Evening, start: Instant, hold: Instant, end: Instant, title: String, text: String, note: String, blessings: List<String>) = addJsonObject {
            put("key", key)
            put("count", count)
            put("title", title)
            put("text", text)
            put("note", note)
            putJsonArray("blessings") { if (evening.blessing) blessings.forEach { add(it) } }
            put("starts_at", iso(start))
            put("holds_until", iso(minOf(hold, end)))
            put("ends_at", iso(end))
            put("full", evening.full)
        }
        val omer = site.evenings.omer
        Omer.dayOn(day + 1)?.takeIf { omer.on }?.let { count ->
            // Jamais avant la nuit : on ne compte pas plus tôt, et lire le compte à voix haute empêcherait de bénir.
            val start = night + omer.offsetMin.minutes
            if (start < midnight) add("omer", count, omer, start, start + omer.holdMin.minutes, midnight, text("ספירת העומר", "Compte du Omer", "Counting of the Omer"),
                EveningTexts.omer(count, omer.variant), if (lang == Lang.HE) "" else Format.omer(count, lang), listOf(EveningTexts.OMER_BLESSING))
        }
        val lights = site.evenings.chanukah
        Holidays.on(day + 1, site.israel).firstOrNull { it.id == HolidayId.CHANUKAH }?.day?.takeIf { lights.on }?.let { count ->
            val title = text("נר ${EveningTexts.ORDINALS[count - 1]} של חנוכה", "Hanouka : ${if (count == 1) "1re" else "${count}e"} bougie", "Chanukah: candle $count")
            fun lighting(start: Instant, hold: Instant, end: Instant) = add("chanukah", count, lights, start, hold, end, title, "", "", EveningTexts.chanukah(count, lights.variant))
            if (Weekday.of(day) == Weekday.FRIDAY) {
                // Le vendredi, on allume avant les bougies de Chabbat, et plus rien ensuite.
                val candles = zmanim[Zman.SUNSET]?.minus(site.candleMinutes.minutes)?.toMinute(Rounding.DOWN) ?: return@let
                lighting(candles - lights.holdMin.coerceAtLeast(15).minutes, if (lights.holdMin == 0) Instant.DISTANT_PAST else candles, candles)
            } else {
                // À la sortie de Chabbat, jamais avant la nuit.
                val from = if (site.evenings.chanukahAtNightfall || Weekday.of(day) == SATURDAY) night else zmanim[Zman.SUNSET]?.toMinute(Rounding.UP) ?: return@let
                val start = from + lights.offsetMin.minutes
                if (start < midnight) lighting(start, start + lights.holdMin.minutes, midnight)
            }
        }
    }

    /** Tous les horaires au choix, avec leur heure d'aujourd'hui, pour la page d'administration. */
    fun dayTimeChoices(now: Instant): JsonObject = synchronized(ENGINE_LOCK) {
        val today = dayTimes.on(civilDay(now))
        buildJsonObject {
            putJsonArray("items") {
                DayTimeKind.entries.forEach { kind ->
                    addJsonObject {
                        put("key", kind.code)
                        putJsonObject("labels") { Lang.entries.forEach { put(it.name.lowercase(), kind.label(it)) } }
                        put("on", kind in site.dayTimes)
                        put("by_default", kind.byDefault)
                        put("only_some_days", kind.onlySomeDays)
                        put("today", today[kind]?.let { iso(it) })
                    }
                }
            }
        }
    }

    /** Ce qui passe à l'écran en ce moment. */
    internal fun active(content: Content, now: Instant) = content.bulletins.active(now, civilDay(now), jewishDay(now), timing)

    private fun prayers(dayCode: Int, context: Int): List<ResolvedService> =
        resolver.resolve(schedule, dayCode, context)

    /** « Roch Hachana 5788 », « Pessa'h VII » ; sans numéro quand la fête n'a qu'un jour ou que tous ses jours se valent. */
    private fun holidayTitle(event: HolidayEvent): String {
        val numbered = event.id == HolidayId.ROSH_HASHANA || event.day > 2 || (event.isYomTov && !site.israel && event.day > 0)
        val spans = event.category == HolidayCategory.CHOL_HAMOED || event.id == HolidayId.CHANUKAH
        return if (numbered && !spans) Format.event(event, lang) else Names.holiday(event.id, lang)
    }

    /** Un office à venir. [index] : son rang parmi les minyanim du même office ; [time] : son heure affichée. */
    data class NextService(val list: String, val code: Int, val service: String, val index: Int, val time: String, val at: Instant)

    /** Les prochains offices, sans les cours, y compris celui qui vient de commencer. */
    fun nextServices(now: Instant): List<NextService> {
        val today = civilDay(now)
        // Depuis hier : un office de la nuit appartient au jour qui précède.
        return (today - 1..today + 3).flatMap { day ->
            plan.on(day).filter { !it.entry.isClass }.flatMap { service ->
                val code = service.entry.dayCode
                val list = when {
                    code == DayTypes.SHABBAT -> "shabbat"
                    isRest(day) -> "holiday"
                    else -> "weekday"
                }
                service.at.mapIndexed { i, at -> NextService(list, code, service.service, i, service.times[i], at) }
            }
        }.filter { it.at > now - STARTED }.sortedBy { it.at }.take(12)
    }

    private fun JsonArrayBuilder.addNext(next: NextService) = addJsonObject {
        put("list", next.list)
        put("code", next.code)
        put("service", next.service)
        put("index", next.index)
        put("time", next.time)
        put("at", iso(next.at))
    }

    /** Les hazkarot de la semaine qui vient (sept jours), celles d'aujourd'hui d'abord. */
    private fun memorials(jewishDay: Int): List<Triple<Memorial, Int, Boolean>> {
        // Comme sur l'ancien tableau, toutes les hazkarot sont affichées ; celle du jour est marquée,
        // et les plus proches viennent en premier.
        return memorials.map { m ->
            val next = m.next(jewishDay)
            Triple(m, next, next == jewishDay)
        }.sortedBy { it.second - jewishDay }
    }

    private fun JsonArrayBuilder.addClass(session: ClassSession, today: Int) = addJsonObject {
        putService(session.next)
        put("day_label", weekdays(session.days))
        put("is_today", session.next.at.firstOrNull()?.let { civilDay(it) == today } ?: (today in session.days))
    }

    /** « dimanche – jeudi », « lundi, mercredi », « tous les jours ». */
    private fun weekdays(days: List<Int>): String {
        val chosen = days.map { Weekday.of(it) }.distinct().sorted()
        if (chosen.size == 7) return text("כל יום", "tous les jours", "every day")
        val runs = chosen.fold(listOf<List<Int>>()) { runs, day ->
            if (runs.lastOrNull()?.last() == day - 1) runs.dropLast(1) + listOf(runs.last() + day) else runs + listOf(listOf(day))
        }
        // En hébreu, « ימים א׳–ה׳ » : plus court et plus lisible que les noms entiers.
        if (lang == Lang.HE && chosen.size > 1) {
            fun letter(day: Int) = if (day == SATURDAY) "שבת" else "${'א' + day}׳"
            return "ימים " + runs.joinToString(", ") { run -> if (run.size < 3) run.joinToString(", ", transform = ::letter) else "${letter(run.first())}–${letter(run.last())}" }
        }
        return runs.joinToString(", ") { run ->
            if (run.size < 3) run.joinToString(", ") { Names.weekday(it, lang) }
            else "${Names.weekday(run.first(), lang)} – ${Names.weekday(run.last(), lang)}"
        }
    }

    private fun JsonArrayBuilder.addService(service: ResolvedService) = addJsonObject { putService(service) }

    private fun JsonObjectBuilder.putService(service: ResolvedService) {
        put("service", service.service)
        putJsonArray("times") { service.times.forEach { add(it) } }
        val length = service.entry.lengthMinutes?.let { "$it ${text("דק׳", "min", "min")}" }
        put("note", listOfNotNull(service.entry.teacher.ifEmpty { null }, service.entry.description.ifEmpty { null }, length).joinToString(" · "))
    }

    private fun JsonArrayBuilder.addMemorial(entry: Triple<Memorial, Int, Boolean>) = addJsonObject {
        val (m, _, isToday) = entry
        put("name", m.name)
        put("male", m.male)
        put("parents", m.parents)
        put("hebrew_label", m.hebrewLabel(lang))
        put("is_today", isToday)
    }

    private fun JsonArrayBuilder.addTime(time: HolyTime) = addJsonObject {
        put("kind", time.kind.name.lowercase())
        put("label", Names.specialTime(time.kind, lang))
        put("day_label", Names.weekday(Weekday.of(time.fixed), lang))
        put("at", iso(time.time))
    }

    fun config(): JsonObject = buildJsonObject {
        put("name", site.name)
        put("latitude", site.latitude)
        put("longitude", site.longitude)
        put("elevation_m", site.elevation)
        put("timezone", site.timeZone)
        put("primary_language", site.language)
        put("secondary_language", JsonNull)
        put("active_template_h", "shul_h")
        put("active_template_v", "shul_v")
        put("show_seconds", false)
        put("shabbat_mode", site.shabbatMode)
        put("candle_lighting_offset_min", site.candleMinutes)
        put("havdalah_opinion", site.havdalah.code)
        put("logo_url", site.logo?.let { "/api/media/$it" })
        put("theme", site.theme)
        put("layout", site.layout.toJson())
    }

    private fun iso(instant: Instant): String =
        DateTimeFormatter.ISO_OFFSET_DATE_TIME.format(
            JavaInstant.ofEpochMilli(instant.toEpochMilliseconds()).atZone(javaZone),
        )

    companion object {
        private val PRE = 3.minutes

        /** Le 1er janvier 1970, dans la numérotation des jours de jewcal. */
        private const val EPOCH = 719_163

        /** Un office commencé reste annoncé un moment, pour les retardataires. */
        private val STARTED = 10.minutes
        private val MOTZAEI = 5.minutes

        /** Les caches de jewcal ne sont pas prévus pour plusieurs fils d'exécution. */
        internal val ENGINE_LOCK = Any()

        /** Noms de l'API d'openluach. « alot_hashachar_72 » y contient en fait l'aube à 16,1° : on garde ce sens. */
        private val ZMANIM = listOf(
            "alot_hashachar_72" to Zman.ALOT_HASHACHAR,
            "misheyakir" to Zman.MISHEYAKIR,
            "sunrise" to Zman.SUNRISE,
            "sof_zman_shma_gra" to Zman.SOF_ZMAN_SHMA_GRA,
            "sof_zman_shma_mga" to Zman.SOF_ZMAN_SHMA_MGA,
            "sof_zman_tfila_gra" to Zman.SOF_ZMAN_TFILLA_GRA,
            "sof_zman_tfila_mga" to Zman.SOF_ZMAN_TFILLA_MGA,
            "chatzot" to Zman.CHATZOT,
            "mincha_gedola" to Zman.MINCHA_GEDOLA,
            "mincha_ketana" to Zman.MINCHA_KETANA,
            "plag_mincha" to Zman.PLAG_HAMINCHA,
            "sunset" to Zman.SUNSET,
            "tset_3_stars" to Zman.TZEIT_7_083,
            "tset_72" to Zman.TZEIT_72,
        )

        /** Du plus au moins important : Roch Hodech Tévet tombe pendant Hanouka. */
        private val DAY_OCCASIONS = linkedMapOf(
            HolidayId.TISHA_BAV to "tisha_bav",
            HolidayId.CHANUKAH to "chanukah",
            HolidayId.PURIM to "purim",
            HolidayId.SHUSHAN_PURIM to "purim",
            HolidayId.CHOL_HAMOED_PESACH to "pesach",
            HolidayId.CHOL_HAMOED_SUKKOT to "sukkot",
            HolidayId.HOSHANA_RABBA to "sukkot",
            HolidayId.ROSH_CHODESH to "rosh_chodesh",
        )
        private val OCCASIONS =
            listOf("rosh_hashana", "yom_kippur", "sukkot", "shemini_atzeret", "simchat_torah", "pesach", "shavuot")
        private val EMPTY_LISTS = listOf(
            "azkarot", "hiloulot", "screens",
        )

        private val ACCENTS = mapOf(
            "default" to "#a3b8d8", "chanukah" to "#f6c45e", "pesach" to "#d6d2c4",
            "yamim_noraim" to "#c98787", "sukkot" to "#9dc384", "shabbat" to "#e6dcc4",
            "yom_tov" to "#e7c98a", "tisha_bav" to "#5b5b66", "lag_baomer" to "#e89556",
        )

        /** Minute pleine, arrondie dans le sens de la prudence : l'écran n'affiche pas les secondes. */
        internal fun Instant.toMinute(rounding: Rounding): Instant {
            val ms = toEpochMilliseconds()
            val down = ms - ms.mod(60_000L)
            return Instant.fromEpochMilliseconds(if (rounding == Rounding.UP && down != ms) down + 60_000 else down)
        }
    }
}
