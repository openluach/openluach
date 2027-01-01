package com.openluach.tv

import android.app.Activity
import android.app.AlertDialog
import android.text.InputType
import android.widget.EditText
import android.widget.Toast
import com.jewcal.core.places.Cities
import com.openluach.board.Havdalah
import com.openluach.board.Release
import com.openluach.board.Site
import com.openluach.board.SiteStore
import java.io.IOException
import kotlin.concurrent.thread

/** Réglages essentiels à la télécommande ; le reste se fait depuis le téléphone ([admin]). */
class SettingsDialog(private val activity: Activity, private val store: SiteStore, private val admin: AdminDialog) {
    private var open: AlertDialog? = null
    private var asked = false

    private val site get() = store.site
    private val autostart = Autostart(activity)
    private val remote get() = Box.of(activity).remote
    private val remoteDialog by lazy { RemoteDialog(activity, remote) }
    private val updater get() = Box.of(activity).updater

    fun show() {
        val rows = listOf<Triple<Int, String?, () -> Unit>>(
            Triple(R.string.phone, null, admin::show),
            Triple(R.string.remote, activity.getString(if (remote.on) R.string.yes else R.string.no), remoteDialog::show),
            Triple(R.string.name, site.name.ifEmpty { "—" }, ::editName),
            Triple(R.string.city, cityName(site.cityId), ::chooseCity),
            Triple(R.string.language, LANGUAGES.getValue(site.language), ::chooseLanguage),
            Triple(R.string.candles, minutes(site.candleMinutes), ::chooseCandles),
            Triple(R.string.havdalah, activity.getString(OPINIONS.getValue(site.havdalah)), ::chooseHavdalah),
            Triple(R.string.orientation, orientation(site.vertical), ::chooseOrientation),
            Triple(R.string.autostart, autostartState(), ::chooseAutostart),
            Triple(R.string.updates, updateState(), ::showUpdates),
        )
        open = AlertDialog.Builder(activity)
            .setTitle(R.string.settings)
            .setItems(rows.map { row -> activity.getString(row.first) + row.second?.let { " : $it" }.orEmpty() }.toTypedArray()) { _, i -> rows[i].third() }
            .setPositiveButton(R.string.done, null)
            .show()
    }

    /** Au tout premier lancement : la ville, puis l'ouverture au démarrage. */
    fun firstCity() = chooseCity { if (!offer()) show() }

    /** Propose, une seule fois chacune, les autorisations utiles. Faux s'il n'y a rien à demander. */
    fun offer(): Boolean = offerAutostart() || offerUpdates()

    private fun chooseCity() = chooseCity(::show)

    private fun chooseCity(then: () -> Unit) {
        val cities = Cities.all
        choose(R.string.choose_city, cities.map { it.names[site.lang] }, cities.indexOfFirst { it.id == site.cityId }, then) {
            site.inCity(cities[it])
        }
    }

    private fun chooseLanguage() {
        val codes = LANGUAGES.keys.toList()
        choose(R.string.language, LANGUAGES.values.toList(), codes.indexOf(site.language)) { site.copy(language = codes[it]) }
    }

    private fun chooseCandles() {
        val values = (listOf(15, 18, 20, 22, 30, 40) + site.candleMinutes).distinct().sorted()
        choose(R.string.candles, values.map(::minutes), values.indexOf(site.candleMinutes)) { site.copy(candleMinutes = values[it]) }
    }

    private fun chooseHavdalah() {
        val values = OPINIONS.keys.toList()
        choose(R.string.havdalah, OPINIONS.values.map(activity::getString), values.indexOf(site.havdalah)) {
            site.copy(havdalah = values[it])
        }
    }

    private fun chooseOrientation() =
        choose(R.string.orientation, listOf(orientation(false), orientation(true)), if (site.vertical) 1 else 0) {
            site.copy(vertical = it == 1)
        }

    /** Propose, une seule fois, d'autoriser l'ouverture au démarrage. Faux s'il n'y a rien à demander. */
    private fun offerAutostart(): Boolean {
        if (autostart.allowed) autostart.offered = false
        if (autostart.offered || !autostart.on || autostart.allowed) return false
        autostart.offered = true
        open = AlertDialog.Builder(activity)
            .setTitle(R.string.autostart)
            .setMessage(R.string.autostart_offer)
            .setPositiveButton(R.string.autostart_allow) { _, _ -> askPermission() }
            .setNegativeButton(R.string.autostart_later) { _, _ -> offerUpdates() }
            .show()
        return true
    }

    /** Propose, une seule fois, de laisser OpenLuach se mettre à jour. Utile seulement si Android le permet sans question. */
    private fun offerUpdates(): Boolean {
        if (!Updater.silent || updater.offered || !updater.on || updater.allowed) return false
        updater.offered = true
        open = AlertDialog.Builder(activity)
            .setTitle(R.string.updates)
            .setMessage(R.string.updates_offer)
            .setPositiveButton(R.string.autostart_allow) { _, _ -> askUpdates() }
            .setNegativeButton(R.string.autostart_later, null)
            .show()
        return true
    }

    private fun updateState() = when {
        updater.available != null -> activity.getString(R.string.updates_ready, updater.available!!.version)
        !updater.on -> activity.getString(R.string.no)
        !Updater.silent -> activity.getString(R.string.updates_by_hand)
        !updater.allowed -> activity.getString(R.string.autostart_blocked)
        else -> activity.getString(R.string.updates_auto)
    }

    private fun showUpdates() {
        val rows = mutableListOf<Pair<String, () -> Unit>>()
        rows += activity.getString(R.string.updates_check) to ::checkUpdates
        rows += activity.getString(if (updater.on) R.string.updates_turn_off else R.string.updates_turn_on) to {
            updater.on = !updater.on
            if (updater.on && Updater.silent && !updater.allowed) askUpdates() else show()
        }
        if (!updater.allowed) rows += activity.getString(R.string.updates_allow) to ::askUpdates
        open = AlertDialog.Builder(activity)
            .setTitle(activity.getString(R.string.updates_title, BuildConfig.VERSION_NAME))
            .setItems(rows.map { it.first }.toTypedArray()) { _, i -> rows[i].second() }
            .setNegativeButton(R.string.cancel) { _, _ -> show() }
            .show()
    }

    private fun askUpdates() {
        if (!updater.askPermission(activity)) tell(R.string.updates_no_page)
    }

    private fun checkUpdates() {
        tell(R.string.updates_checking)
        background({ updater.check() }) { result ->
            val release = result.getOrNull()
            if (result.isFailure) tell(R.string.updates_offline)
            else if (release == null) tell(R.string.updates_none)
            else {
                open?.dismiss()
                open = AlertDialog.Builder(activity)
                    .setTitle(activity.getString(R.string.updates_ready, release.version))
                    .setMessage(R.string.updates_install_text)
                    .setPositiveButton(R.string.updates_install) { _, _ -> if (updater.allowed) install(release) else askUpdates() }
                    .setNegativeButton(R.string.autostart_later, null)
                    .show()
            }
        }
    }

    private fun install(release: Release) {
        tell(R.string.updates_installing)
        // Android a le fichier : il ferme l'application, ou [UpdateReceiver] dit pourquoi il refuse.
        background({ updater.install(release, byHand = true) }) { if (it.isFailure) tell(R.string.update_failed) else open?.dismiss() }
    }

    private fun <T> background(work: () -> T, then: (Result<T>) -> Unit) {
        thread(isDaemon = true) {
            val result = runCatching(work)
            activity.runOnUiThread { if (!activity.isDestroyed && !activity.isFinishing) then(result) }
        }
    }

    private fun tell(text: Int) {
        open?.dismiss()
        open = AlertDialog.Builder(activity).setTitle(R.string.updates).setMessage(text).setPositiveButton(R.string.done, null).show()
    }

    private fun chooseAutostart() {
        val labels = arrayOf(activity.getString(R.string.yes), activity.getString(R.string.no))
        open = AlertDialog.Builder(activity)
            .setTitle(R.string.autostart)
            .setSingleChoiceItems(labels, if (autostart.on) 0 else 1) { dialog, index ->
                autostart.on = index == 0
                dialog.dismiss()
                if (autostart.on && !autostart.allowed) askPermission() else show()
            }
            .show()
    }

    /**
     * De retour de la page d'Android. Il garde l'autorisation en mémoire et ne l'écrit que plus tard, ou quand
     * la box s'éteint proprement : débranchée aussitôt, elle l'oublie. D'où le redémarrage demandé.
     */
    fun permissionAnswered() {
        if (!asked) return
        asked = false
        if (!autostart.allowed) return
        open = AlertDialog.Builder(activity).setTitle(R.string.autostart).setMessage(R.string.autostart_restart).setPositiveButton(R.string.done) { _, _ -> offerUpdates() }.show()
    }

    private fun askPermission() {
        asked = autostart.askPermission(activity)
        if (asked) return
        open = AlertDialog.Builder(activity).setTitle(R.string.autostart).setMessage(R.string.autostart_no_page).setPositiveButton(R.string.done, null).show()
    }

    private fun autostartState() = activity.getString(if (!autostart.on) R.string.no else if (autostart.allowed) R.string.yes else R.string.autostart_blocked)

    private fun editName() {
        val input = EditText(activity).apply {
            setText(site.name)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_WORDS
            setSingleLine()
        }
        open = AlertDialog.Builder(activity)
            .setTitle(R.string.name)
            .setView(input)
            .setPositiveButton(R.string.save) { _, _ -> save(site.copy(name = input.text.toString().trim())); show() }
            .setNegativeButton(R.string.cancel) { _, _ -> show() }
            .show()
    }

    private fun choose(title: Int, labels: List<String>, current: Int, then: () -> Unit = ::show, update: (Int) -> Site) {
        open = AlertDialog.Builder(activity)
            .setTitle(title)
            .setSingleChoiceItems(labels.toTypedArray(), current) { dialog, index ->
                save(update(index))
                dialog.dismiss()
                then()
            }
            .show()
    }

    /** Ferme ce qui est ouvert : une fenêtre ne doit pas survivre à l'écran qui la porte. */
    fun close() {
        open?.dismiss()
        admin.close()
        closeRemote()
    }

    /** Un QR code qu'on ne voit plus ne doit plus servir. */
    fun closeRemote() = remoteDialog.close()

    private fun save(value: Site) {
        try {
            store.save(value)
        } catch (_: IOException) {
            failed()
        } catch (_: IllegalStateException) {
            failed()
        }
    }

    private fun failed() = Toast.makeText(activity, R.string.save_failed, Toast.LENGTH_LONG).show()

    private fun cityName(id: String) = Cities.byId(id)?.names?.get(site.lang) ?: id
    private fun minutes(value: Int) = activity.getString(R.string.minutes, value)
    private fun orientation(vertical: Boolean) = activity.getString(if (vertical) R.string.vertical else R.string.horizontal)

    private companion object {
        val LANGUAGES = linkedMapOf("he" to "עברית", "fr" to "Français", "en" to "English")
        val OPINIONS = linkedMapOf(
            Havdalah.DEG_8_5 to R.string.deg_8_5,
            Havdalah.THREE_STARS to R.string.three_stars,
            Havdalah.MIN_72 to R.string.min_72,
        )
    }
}
