package com.openluach.board

import com.jewcal.core.i18n.Lang
import com.jewcal.core.places.Cities
import com.jewcal.core.places.City
import com.jewcal.core.zmanim.Location
import java.io.File
import java.time.ZoneId
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray

/** Avis suivi pour la sortie de Chabbat et des fêtes. [code] = valeur de l'API d'openluach. */
enum class Havdalah(val code: String) {
    DEG_8_5("tset_8.5deg"),
    THREE_STARS("tset_3_stars"),
    MIN_72("tset_72min");

    companion object {
        /** Un code inconnu donne 8,5°, plus tardif que 7,083° : on ne sort jamais trop tôt par erreur. */
        fun fromCode(code: String?): Havdalah = when (code) {
            "tset_gra", "tset_3_stars" -> THREE_STARS
            "tset_72min", "rt_72min" -> MIN_72
            else -> DEG_8_5
        }
    }
}

/** Les réglages de la synagogue. */
data class Site(
    val name: String,
    val cityId: String,
    val latitude: Double,
    val longitude: Double,
    val elevation: Double,
    val timeZone: String,
    val israel: Boolean,
    val candleMinutes: Int,
    val havdalah: Havdalah = Havdalah.DEG_8_5,
    val language: String = "he",
    val vertical: Boolean = false,
    val theme: String = "modern_dark",
    val layout: Layout = Layout(),
    val dayTimes: Set<DayTimeKind> = DayTimeKind.DEFAULT.toSet(),
    val countdowns: Countdowns = Countdowns(),
    val evenings: Evenings = Evenings(),
    /** Le logo de la synagogue, une image de [MediaStore]. */
    val logo: Long? = null,
    /** Pendant Chabbat et les fêtes : « board », le tableau de tous les jours, ou « static_frozen », un écran fixe. */
    val shabbatMode: String = BOARD,
) {
    val lang: Lang get() = Lang.fromCode(language) ?: Lang.HE

    val location: Location
        get() = Location(name, latitude, longitude, timeZone, elevation, israel, candleMinutes)

    /** Change de ville, avec sa coutume d'allumage et ses règles (Israël ou diaspora). */
    fun inCity(city: City): Site = copy(
        cityId = city.id,
        latitude = city.latitude,
        longitude = city.longitude,
        elevation = city.elevation,
        timeZone = city.timeZoneId,
        israel = city.israel,
        candleMinutes = city.candleLightingMinutes,
    )

    /** Forme du contrat OpenAPI (SiteConfig). Les gabarits sont fixes sur la box. */
    internal fun toAdminJson(): JsonObject = JsonObject(
        toJson() + mapOf(
            "secondary_language" to JsonNull,
            "active_template_h" to JsonPrimitive("shul_h"),
            "active_template_v" to JsonPrimitive("shul_v"),
            "show_seconds" to JsonPrimitive(false),
        ),
    )

    /** Applique les champs reçus de l'administration. Tout champ absent garde sa valeur. */
    internal fun patched(input: JsonObject): Site {
        fun bad(key: String, why: String): Nothing = throw InvalidInput("$key : $why")
        input.entries.firstOrNull { it.key !in EDITABLE && it.value != JsonNull }?.let { bad(it.key, "champ non pris en charge") }
        fun value(key: String) = input[key]?.takeIf { it != JsonNull }?.let { it as? JsonPrimitive ?: bad(key, "valeur simple attendue") }
        fun text(key: String) = value(key)?.let { if (it.isString) it.content.trim() else bad(key, "texte attendu") }
        fun number(key: String, range: ClosedRange<Double>) =
            value(key)?.let { it.doubleOrNull?.takeIf { n -> !it.isString && n in range } ?: bad(key, "nombre entre ${range.start} et ${range.endInclusive}") }
        fun flag(key: String) = value(key)?.let { it.booleanOrNull?.takeIf { _ -> !it.isString } ?: bad(key, "vrai ou faux attendu") }
        fun choice(key: String, values: kotlin.collections.Collection<String>) =
            text(key)?.also { if (it !in values) bad(key, "valeurs possibles : ${values.joinToString()}") }

        val city = text("city_id")?.takeIf { it != cityId && it != CUSTOM_CITY }?.let { Cities.byId(it) ?: bad("city_id", "ville inconnue") }
        val base = city?.let { inCity(it) } ?: this
        val next = base.copy(
            name = text("name")?.also { if (it.isEmpty() || it.length > 200) bad("name", "de 1 à 200 caractères") } ?: name,
            latitude = number("latitude", -90.0..90.0) ?: base.latitude,
            longitude = number("longitude", -180.0..180.0) ?: base.longitude,
            elevation = number("elevation_m", -1000.0..9000.0) ?: base.elevation,
            timeZone = text("timezone")?.also { if (it !in ZoneId.getAvailableZoneIds()) bad("timezone", "fuseau inconnu") } ?: base.timeZone,
            israel = flag("israel") ?: base.israel,
            candleMinutes = number("candle_lighting_offset_min", 0.0..120.0)
                ?.let { if (it % 1.0 == 0.0) it.toInt() else bad("candle_lighting_offset_min", "nombre entier attendu") } ?: base.candleMinutes,
            havdalah = choice("havdalah_opinion", Havdalah.entries.map { it.code })?.let(Havdalah::fromCode) ?: havdalah,
            language = choice("primary_language", listOf("he", "fr", "en")) ?: language,
            vertical = flag("vertical") ?: vertical,
            theme = choice("theme", THEMES) ?: theme,
            layout = input["layout"]?.takeIf { it != JsonNull }?.let(layout::patched) ?: layout,
            dayTimes = input["day_times"]?.takeIf { it != JsonNull }?.let { list ->
                val codes = (list as? JsonArray ?: bad("day_times", "liste attendue")).map { (it as? JsonPrimitive)?.contentOrNull.orEmpty() }
                if (codes.isEmpty()) bad("day_times", "au moins un horaire")
                codes.map { DayTimeKind.of(it) ?: bad("day_times", "horaire inconnu : ${it.take(40)}") }.toSet()
            } ?: dayTimes,
            countdowns = input["countdowns"]?.takeIf { it != JsonNull }?.let(countdowns::patched) ?: countdowns,
            evenings = input["evenings"]?.takeIf { it != JsonNull }?.let(evenings::patched) ?: evenings,
            shabbatMode = choice("shabbat_mode", SHABBAT_MODES) ?: shabbatMode,
            // Ici, null a un sens : retirer le logo.
            logo = when (val image = input["logo_media_id"]) {
                null -> logo
                JsonNull -> null
                else -> (image as? JsonPrimitive)?.takeIf { !it.isString }?.longOrNull?.takeIf { it > 0 } ?: bad("logo_media_id", "numéro d'image attendu")
            },
        )
        // Une position corrigée à la main n'est plus celle de la ville : ne pas afficher un nom trompeur.
        val moved = next.latitude != base.latitude || next.longitude != base.longitude || next.timeZone != base.timeZone
        return if (moved || text("city_id") == CUSTOM_CITY) next.copy(cityId = CUSTOM_CITY) else next
    }

    fun toJson(): JsonObject = buildJsonObject {
        put("name", name)
        put("city_id", cityId)
        put("latitude", latitude)
        put("longitude", longitude)
        put("elevation_m", elevation)
        put("timezone", timeZone)
        put("israel", israel)
        put("candle_lighting_offset_min", candleMinutes)
        put("havdalah_opinion", havdalah.code)
        put("primary_language", language)
        put("vertical", vertical)
        put("theme", theme)
        put("layout", layout.toJson())
        putJsonArray("day_times") { DayTimeKind.entries.filter { it in dayTimes }.forEach { add(it.code) } }
        put("countdowns", countdowns.toJson())
        put("evenings", evenings.toJson())
        put("logo_media_id", logo)
        put("shabbat_mode", shabbatMode)
    }

    companion object {
        /** Les thèmes de web/display/src/core/themes.ts ; un test vérifie que les deux listes sont les mêmes. */
        val THEMES = listOf("modern_dark", "warm_classic", "daylight", "starry_night", "legacy", "jerusalem")

        const val BOARD = "board"
        val SHABBAT_MODES = listOf(BOARD, "static_frozen")

        /** Un lieu saisi à la main, absent de la liste des villes. */
        const val CUSTOM_CITY = "custom"

        private val EDITABLE = setOf(
            "name", "city_id", "latitude", "longitude", "elevation_m", "timezone", "israel",
            "candle_lighting_offset_min", "havdalah_opinion", "primary_language", "vertical", "theme", "layout",
            "day_times", "countdowns", "evenings", "logo_media_id", "shabbat_mode",
        )

        fun of(city: City, language: String = "he"): Site = Site(
            name = "", cityId = city.id, latitude = city.latitude, longitude = city.longitude,
            elevation = city.elevation, timeZone = city.timeZoneId, israel = city.israel,
            candleMinutes = city.candleLightingMinutes, language = language,
        )

        /** Réglages de départ, avant que l'utilisateur ait choisi sa ville. */
        fun default(timeZoneId: String): Site =
            of(Cities.forTimeZone(timeZoneId) ?: Cities.byId("jerusalem")!!)

        fun fromJson(json: JsonObject): Site {
            fun text(key: String) = json.getValue(key).jsonPrimitive.content
            fun number(key: String) = json.getValue(key).jsonPrimitive.doubleOrNull ?: error("$key invalide")
            fun flag(key: String) = json.getValue(key).jsonPrimitive.booleanOrNull ?: error("$key invalide")
            return Site(
                name = text("name"), cityId = text("city_id"),
                latitude = number("latitude"), longitude = number("longitude"), elevation = number("elevation_m"),
                timeZone = text("timezone"), israel = flag("israel"),
                candleMinutes = json.getValue("candle_lighting_offset_min").jsonPrimitive.intOrNull ?: error("minutes invalides"),
                havdalah = Havdalah.fromCode(text("havdalah_opinion")),
                language = text("primary_language"), vertical = flag("vertical"),
                theme = (json["theme"] as? JsonPrimitive)?.contentOrNull ?: "modern_dark",
                layout = Layout.fromFile(json["layout"]),
                // Un horaire qu'une autre version aurait enregistré est ignoré, sans perdre les autres.
                dayTimes = (json["day_times"] as? JsonArray)?.mapNotNull { code -> (code as? JsonPrimitive)?.contentOrNull?.let(DayTimeKind::of) }
                    ?.toSet()?.ifEmpty { null } ?: DayTimeKind.DEFAULT.toSet(),
                countdowns = Countdowns.fromFile(json["countdowns"]),
                evenings = Evenings.fromFile(json["evenings"]),
                logo = (json["logo_media_id"] as? JsonPrimitive)?.longOrNull,
                shabbatMode = (json["shabbat_mode"] as? JsonPrimitive)?.contentOrNull?.takeIf { it in SHABBAT_MODES } ?: BOARD,
            )
        }
    }
}

/** Garde les réglages dans un fichier de l'appareil. */
class SiteStore(file: File, private val fallback: () -> Site) {
    private val storage = SafeFile(file)

    /** Prévenu après chaque enregistrement, sur le fil qui enregistre. */
    @Volatile
    var onChange: () -> Unit = {}

    /** Faux tant que rien n'a été enregistré (premier lancement) ou si le fichier est illisible. */
    @Volatile
    var configured: Boolean = false
        private set

    @Volatile
    var site: Site = load()
        private set

    private fun load(): Site =
        storage.read { Site.fromJson(Json.parseToJsonElement(it).jsonObject) }?.also { configured = true } ?: fallback()

    fun save(value: Site) {
        update { value }
    }

    /** Modifie les réglages actuels sans écraser un changement fait au même moment ailleurs. */
    fun update(change: (Site) -> Site): Site {
        val saved = synchronized(this) {
            change(site).also {
                storage.write(it.toJson().toString())
                site = it
                configured = true
            }
        }
        onChange()
        return saved
    }
}
