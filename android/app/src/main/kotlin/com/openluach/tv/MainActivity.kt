package com.openluach.tv

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.WindowManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import com.openluach.board.AdminServer
import com.openluach.board.Assets
import com.openluach.board.BoardServer
import com.openluach.board.BoxClock
import com.openluach.board.ContentStore
import com.openluach.board.Pairing
import com.openluach.board.SessionStore
import com.openluach.board.SiteStore
import java.io.FileNotFoundException
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlinx.coroutines.runBlocking

/** Le tableau, en plein écran. La touche OK (ou Menu) de la télécommande ouvre les réglages. */
class MainActivity : Activity() {
    private lateinit var store: SiteStore
    private lateinit var content: ContentStore
    private lateinit var sessions: SessionStore
    private val pairing get() = Box.pairing
    private val onSiteChange = { runOnUiThread { if (!isDestroyed) showBoard() } }
    private var adminDialog: AdminDialog? = null
    private var dialog: SettingsDialog? = null
    private lateinit var time: BoxClock
    private lateinit var clock: ClockGuard
    private lateinit var root: FrameLayout
    private lateinit var message: TextView
    private var web: WebView? = null
    private var server: BoardServer? = null
    private var admin: AdminServer? = null
    /** Port de l'administration, ou null tant qu'elle n'a pas démarré. */
    @Volatile private var adminPort: Int? = null
    private var baseUrl: String? = null
    private var problem: String? = null
    private val handler = Handler(Looper.getMainLooper())
    private val clockCheck = object : Runnable {
        override fun run() {
            refreshMessage()
            handler.postDelayed(this, CLOCK_CHECK_MS)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val box = Box.of(this)
        store = box.site
        time = box.clock
        content = box.content
        sessions = box.sessions
        // Un réglage changé depuis le téléphone peut tourner l'écran.
        store.onChange = onSiteChange
        clock = ClockGuard(getSharedPreferences("clock", MODE_PRIVATE))
        message = TextView(this).apply {
            setBackgroundColor(Color.BLACK)
            setTextColor(Color.WHITE)
            textSize = 28f
            gravity = Gravity.CENTER
            setPadding(80, 80, 80, 80)
            visibility = View.GONE
        }
        root = FrameLayout(this).apply { addView(message, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT)) }
        setContentView(root)
        createWebView()
        if (!dedicationShown) showDedication()
        startServer()
        if (!store.configured) settings().firstCity()
        // Après la dédicace, et seulement si personne n'a ouvert les réglages entre-temps.
        else handler.postDelayed({ if (!isDestroyed && dialog == null) settings().offer() }, DEDICATION_MS)
    }

    /** Quelques secondes au démarrage, pendant que le tableau se prépare derrière. */
    private fun showDedication() {
        dedicationShown = true
        val view = TextView(this).apply {
            setBackgroundColor(Color.BLACK)
            setTextColor(Color.WHITE)
            text = getString(R.string.dedication)
            textSize = 34f
            gravity = Gravity.CENTER
            setPadding(80, 80, 80, 80)
        }
        // Sous le message : une heure fausse ou une panne reste visible.
        root.addView(view, root.indexOfChild(message), FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        handler.postDelayed({ view.animate().alpha(0f).setDuration(600).withEndAction { root.removeView(view) } }, DEDICATION_MS)
    }

    private fun settings(): SettingsDialog {
        dialog?.close()
        val remote = AdminDialog(this, pairing, sessions) { adminPort }.also { adminDialog = it }
        return SettingsDialog(this, store, remote).also { dialog = it }
    }

    private fun startServer() {
        val box = Box.of(this)
        val files = Assets { path ->
            try {
                assets.open(path)
            } catch (_: FileNotFoundException) {
                null
            }
        }
        val board = BoardServer(site = store::site, assets = files, content = content::content, clock = time::now, media = box.media)
        val remote = AdminServer(board, store, content, sessions, pairing, files, clock = time, backup = box.backup, internet = box.remote)
        server = board
        admin = remote
        SERVERS.execute {
            // Android crée parfois le nouvel écran avant de détruire l'ancien : sans cela, le port serait
            // encore pris et l'adresse de l'administration changerait.
            stopRunning()
            stopRunning = {
                remote.stop()
                board.stop()
            }
            val result = runCatching { runBlocking { board.start() } }
            runOnUiThread {
                if (isDestroyed) return@runOnUiThread
                result.onSuccess { port ->
                    baseUrl = "http://127.0.0.1:$port"
                    showBoard()
                }.onFailure {
                    problem = getString(R.string.server_failed, it.message ?: it.javaClass.simpleName)
                    refreshMessage()
                }
            }
            // Sans administration (ports occupés), le tableau fonctionne quand même.
            adminPort = runCatching { runBlocking { remote.start() } }.getOrNull()
            box.remote.target = remote::remote
        }
    }

    // Seules les pages embarquées dans l'application s'exécutent ici : voir shouldOverrideUrlLoading.
    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView() {
        val view = WebView(this)
        view.settings.javaScriptEnabled = true
        view.settings.useWideViewPort = true
        view.settings.textZoom = 100
        view.setBackgroundColor(Color.BLACK)
        view.isFocusable = false
        view.webViewClient = object : WebViewClient() {
            @Deprecated("Remplacé depuis Android 7, encore appelé par d'anciens WebView")
            override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean = !isOwn(url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                !isOwn(request.url.toString())

            // Le moteur web peut être tué par manque de mémoire : on le recrée au lieu de planter.
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                root.removeView(view)
                view.destroy()
                createWebView()
                showBoard()
                return true
            }
        }
        root.addView(view, 0, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        web = view
        val version = Regex("Chrome/(\\d+)").find(view.settings.userAgentString)?.groupValues?.get(1)?.toIntOrNull()
        if (version != null && version < MIN_CHROME) problem = getString(R.string.webview_old, version)
    }

    private fun showing(value: Boolean) {
        onScreen = value
        getSharedPreferences(SCREEN, MODE_PRIVATE).edit().putBoolean(SCREEN, value).apply()
    }

    private fun isOwn(url: String) = baseUrl?.let { url.startsWith("$it/") } == true

    private fun showBoard() {
        val base = baseUrl ?: return
        val url = "$base/display/" + if (store.site.vertical) "v" else "h"
        if (web?.url != url) web?.loadUrl(url)
        refreshMessage()
    }

    /** Un horaire faux est pire que pas d'horaire : le message couvre alors tout l'écran. */
    private fun refreshMessage() {
        val text = problem ?: if (clock.isPlausible(time.millis())) null else getString(R.string.clock_wrong)
        message.text = text
        message.visibility = if (text == null) View.GONE else View.VISIBLE
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val open = event.keyCode in OPEN_KEYS
        if (open && event.action == KeyEvent.ACTION_UP) {
            if (problem == null && !clock.isPlausible(time.millis())) openClockSettings()
            else settings().show()
        }
        return open || super.dispatchKeyEvent(event)
    }

    private fun openClockSettings() {
        clock.forgetLastSeen()
        for (action in listOf(Settings.ACTION_DATE_SETTINGS, Settings.ACTION_SETTINGS)) {
            try {
                return startActivity(Intent(action))
            } catch (_: ActivityNotFoundException) {
                continue
            }
        }
    }

    override fun onResume() {
        super.onResume()
        showing(true)
        web?.onResume()
        dialog?.permissionAnswered()
        handler.post(clockCheck)
    }

    override fun onPause() {
        handler.removeCallbacks(clockCheck)
        showing(false)
        // Un code qu'on ne voit plus ne doit plus servir.
        adminDialog?.close()
        dialog?.closeRemote()
        web?.onPause()
        super.onPause()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    @Suppress("DEPRECATION") // Seule façon commune à Android 7 et aux versions récentes.
    private fun hideSystemBars() {
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or
            View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
            View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
            View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
    }

    override fun onDestroy() {
        // Un écran plus récent a peut-être déjà pris la suite.
        if (store.onChange === onSiteChange) store.onChange = {}
        dialog?.close()
        val stopping = server
        val remote = admin
        server = null
        admin = null
        // Sans effet si le nouvel écran les a déjà arrêtés.
        SERVERS.execute {
            remote?.stop()
            stopping?.stop()
        }
        web?.destroy()
        web = null
        super.onDestroy()
    }

    companion object {
        /** Le tableau est affiché en ce moment. */
        @Volatile var onScreen = false
            private set

        private const val SCREEN = "screen"

        /** Il l'était quand Android a fermé l'application pour la remplacer. */
        fun wasOnScreen(context: Context) = context.getSharedPreferences(SCREEN, MODE_PRIVATE).getBoolean(SCREEN, false)

        /** Un seul fil : l'ancien serveur a rendu son port avant que le suivant démarre. */
        private val SERVERS: ExecutorService = Executors.newSingleThreadExecutor()

        /** Arrête les serveurs du dernier écran. Lu et changé seulement sur le fil [SERVERS]. */
        private var stopRunning: () -> Unit = {}

        /** Une fois par démarrage, pas à chaque fois que l'écran tourne. */
        private var dedicationShown = false
        private const val DEDICATION_MS = 5_000L
        private const val MIN_CHROME = 61
        private const val CLOCK_CHECK_MS = 10_000L
        private val OPEN_KEYS = setOf(KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_MENU, KeyEvent.KEYCODE_SETTINGS)
    }
}
