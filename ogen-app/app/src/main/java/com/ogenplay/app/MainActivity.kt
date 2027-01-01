package com.ogenplay.app

import android.content.Context
import android.Manifest
import android.annotation.SuppressLint
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.net.http.SslError
import android.os.Build
import android.os.Bundle
import android.os.Message
import android.text.InputType
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.browser.customtabs.CustomTabsClient
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.content.ContextCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.ogenplay.app.databinding.ActivityMainBinding
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

class MainActivity : AppCompatActivity() {

    private lateinit var ui: ActivityMainBinding
    private val web: WebView get() = ui.web

    private var pageReady = false
    private var loadFailed = false
    private var innerScrolled = false
    private var lastBack = 0L
    private var filePicker: ValueCallback<Array<Uri>>? = null
    private var fullscreenView: View? = null
    private var fullscreenCallback: WebChromeClient.CustomViewCallback? = null
    private var pendingDownload: Pair<String, String>? = null
    private var selecting = false

    private val tabs = mapOf(
        R.id.nav_store to "/",
        R.id.nav_forum to "/forum",
        R.id.nav_messages to "/messages",
        R.id.nav_profile to "/profile"
    )

    private val pickFiles = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val data = result.data
        val clip = data?.clipData
        val uris: Array<Uri>? = when {
            result.resultCode != RESULT_OK || data == null -> null
            clip != null -> Array(clip.itemCount) { clip.getItemAt(it).uri }
            else -> data.data?.let { arrayOf(it) }
        }
        filePicker?.onReceiveValue(uris)
        filePicker = null
    }

    private val askStorage = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val download = pendingDownload
        pendingDownload = null
        if (granted && download != null) DownloadService.start(this, download.first, download.second)
        else if (!granted) toast(R.string.need_storage)
    }

    private val askNotifications = registerForActivityResult(ActivityResultContracts.RequestPermission()) {}

    override fun onCreate(savedInstanceState: Bundle?) {
        val splash = installSplashScreen()
        super.onCreate(savedInstanceState)
        ui = ActivityMainBinding.inflate(layoutInflater)
        setContentView(ui.root)

        // מסך הפתיחה נשאר עד שהדף הראשון מוכן (ולכל היותר 4 שניות)
        val started = System.currentTimeMillis()
        splash.setKeepOnScreenCondition { !pageReady && System.currentTimeMillis() - started < 4000 }

        setUpInsets()
        setUpWebView()
        setUpNavigation()

        ui.refresh.setColorSchemeResources(R.color.primary, R.color.accent)
        ui.refresh.setProgressBackgroundColorSchemeResource(R.color.surface2)
        ui.refresh.setOnChildScrollUpCallback { _, _ -> web.scrollY > 0 || innerScrolled }
        ui.refresh.setOnRefreshListener { web.reload() }
        ui.retry.setOnClickListener { retry() }
        ui.offlineDownloads.setOnClickListener { openDownloads() }
        ui.searchFab.setOnClickListener { showSearch() }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() = goBack()
        })

        val fromLink = urlFromIntent(intent)
        if (fromLink != null) web.loadUrl(fromLink)
        else if (savedInstanceState == null || web.restoreState(savedInstanceState) == null) web.loadUrl(Config.BASE + "/")

        checkWebViewVersion()
        showWhatsNew()
        // בהפעלה הראשונה שואלים על הסינון, ואם החיבור נכשל קודם - טוענים שוב אחרי הבחירה
        if (Settings(this).filter == null) Filter.choose(this, false) { retry() }
    }

    /** אחרי עדכון (לא בהתקנה ראשונה) - פעם אחת, מה השתנה בגרסה. */
    private fun showWhatsNew() {
        val prefs = getSharedPreferences("app", Context.MODE_PRIVATE)
        if (prefs.getInt("whats_new_seen", 0) >= BuildConfig.VERSION_CODE) return
        val updated = runCatching {
            @Suppress("DEPRECATION")
            val info = packageManager.getPackageInfo(packageName, 0)
            info.lastUpdateTime > info.firstInstallTime
        }.getOrDefault(false)
        prefs.edit().putInt("whats_new_seen", BuildConfig.VERSION_CODE).apply()
        if (!updated) return
        AlertDialog.Builder(this)
            .setTitle(getString(R.string.whats_new_title, BuildConfig.VERSION_NAME))
            .setMessage(R.string.whats_new_body)
            .setPositiveButton(R.string.ok, null)
            .show()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        urlFromIntent(intent)?.let { web.loadUrl(it) }
    }

    /** קישור לאתר, חזרה מהתחברות Google, או לחיצה על התראה. */
    private fun urlFromIntent(intent: Intent?): String? {
        val uri = intent?.data ?: return null
        if (uri.scheme == "ogenplay") {
            if (uri.host != "auth" || uri.path != "/callback") return null
            // הקוד תקף רק יחד עם המפתח ששמור בעוגיות של האפליקציה (PKCE)
            return "${Config.BASE}/auth/callback?${uri.encodedQuery.orEmpty()}"
        }
        if (!Config.isSite(uri)) return null
        // כשקישורי האתר מאומתים, החזרה מההתחברות מגיעה ישר לכאן - אין צורך בדף המעבר
        if (uri.path == "/auth/callback") return withoutParameter(uri, "app").toString()
        return uri.toString()
    }

    private fun withoutParameter(uri: Uri, parameter: String): Uri {
        val builder = uri.buildUpon().clearQuery()
        for (name in uri.queryParameterNames) {
            if (name == parameter) continue
            uri.getQueryParameters(name).forEach { builder.appendQueryParameter(name, it) }
        }
        return builder.build()
    }

    private fun setUpInsets() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        ViewCompat.setOnApplyWindowInsetsListener(ui.root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime())
            val typing = insets.isVisible(WindowInsetsCompat.Type.ime())
            // בזמן הקלדה הסרגל התחתון מוסתר כדי להשאיר מקום
            ui.nav.visibility = if (typing) View.GONE else View.VISIBLE
            view.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, keyboard.bottom))
            WindowInsetsCompat.CONSUMED
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setUpWebView() {
        web.setBackgroundColor(ContextCompat.getColor(this, R.color.bg))
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            allowFileAccess = false
            allowContentAccess = true
            setSupportZoom(false)
            useWideViewPort = true
            loadWithOverviewMode = true
            textZoom = 100
            userAgentString = "$userAgentString OgenPlayApp/${BuildConfig.VERSION_NAME}"
        }
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true)
        setUpBridge()
        ClientIdentity.apply()

        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                // מסגרות פנימיות (פרסומות, נגנים) נטענות כרגיל
                if (!request.isForMainFrame) return false
                return route(request.url)
            }

            override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
                loadFailed = false
                innerScrolled = false
            }

            override fun onPageCommitVisible(view: WebView, url: String) {
                pageReady = true
            }

            override fun onPageFinished(view: WebView, url: String) {
                pageReady = true
                ui.refresh.isRefreshing = false
                if (!loadFailed) ui.offline.visibility = View.GONE
                CookieManager.getInstance().flush()
                maybeAskForNotifications()
            }

            override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
                selectTab(Uri.parse(url))
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (!request.isForMainFrame) return
                val ssl = error.errorCode == ERROR_FAILED_SSL_HANDSHAKE
                showOffline(if (ssl) R.string.ssl_body else R.string.offline_body)
            }

            override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
                // לעולם לא ממשיכים מעל שגיאת אבטחה
                handler.cancel()
                if (view.url == null || error.url == view.url) showOffline(R.string.ssl_body)
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                // מנוע התצוגה קרס (בדרך כלל מחוסר זיכרון) - בונים את המסך מחדש במקום לקרוס
                (view.parent as? ViewGroup)?.removeView(view)
                view.destroy()
                recreate()
                return true
            }
        }

        web.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView, newProgress: Int) {
                ui.progress.progress = newProgress
                ui.progress.visibility = if (newProgress in 1..99) View.VISIBLE else View.GONE
            }

            override fun onShowFileChooser(
                webView: WebView,
                filePathCallback: ValueCallback<Array<Uri>>,
                fileChooserParams: FileChooserParams
            ): Boolean {
                filePicker?.onReceiveValue(null)
                filePicker = filePathCallback
                return try {
                    pickFiles.launch(filePickerIntent(fileChooserParams))
                    true
                } catch (e: ActivityNotFoundException) {
                    filePicker = null
                    false
                }
            }

            override fun onShowCustomView(view: View, callback: CustomViewCallback) {
                if (fullscreenView != null) {
                    callback.onCustomViewHidden()
                    return
                }
                fullscreenView = view
                fullscreenCallback = callback
                view.setBackgroundColor(Color.BLACK)
                (window.decorView as FrameLayout).addView(view, FrameLayout.LayoutParams(-1, -1))
                WindowCompat.getInsetsController(window, view).hide(WindowInsetsCompat.Type.systemBars())
            }

            override fun onHideCustomView() = leaveFullscreen()

            override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message) = false
        }

        web.setDownloadListener { url, _, disposition, mime, _ ->
            if (url.startsWith("https://")) download(url, URLUtil.guessFileName(url, disposition, mime))
        }
    }

    /** מחזיר true אם הקישור טופל כאן ולא צריך להיטען בתוך האפליקציה. */
    private fun route(uri: Uri): Boolean {
        if (Config.isFileDownload(uri)) {
            download(uri.toString(), fileNameFrom(uri))
            return true
        }
        if (Config.isSite(uri)) {
            // Google חוסם התחברות מתוך אפליקציות - פותחים בדפדפן וחוזרים עם קוד
            if (uri.path == "/api/sb/auth/v1/authorize") {
                openBrowser(forAppLogin(uri))
                web.post { web.reload() }
                return true
            }
            return false
        }
        openExternal(uri)
        return true
    }

    /** מסמן לאתר שאחרי ההתחברות יש לחזור לאפליקציה. */
    private fun forAppLogin(authorize: Uri): Uri {
        val builder = authorize.buildUpon().clearQuery()
        for (name in authorize.queryParameterNames) {
            var value = authorize.getQueryParameter(name) ?: continue
            if (name == "redirect_to") {
                value = Uri.parse(value).buildUpon().appendQueryParameter("app", "1").build().toString()
            }
            builder.appendQueryParameter(name, value)
        }
        return builder.build()
    }

    private fun openBrowser(uri: Uri) {
        try {
            val tabs = CustomTabsIntent.Builder().setShowTitle(true).build()
            // חייבים לכוון לדפדפן עצמו: אחרת קישור של האתר היה נפתח שוב באפליקציה
            val browser = CustomTabsClient.getPackageName(this, emptyList()) ?: defaultBrowser()
            if (browser == null) {
                toast(R.string.no_app_to_open)
                return
            }
            tabs.intent.setPackage(browser)
            tabs.launchUrl(this, uri)
        } catch (e: ActivityNotFoundException) {
            toast(R.string.no_app_to_open)
        }
    }

    private fun defaultBrowser(): String? {
        val probe = Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com")).addCategory(Intent.CATEGORY_BROWSABLE)
        val name = packageManager.resolveActivity(probe, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName
        return name?.takeIf { it != "android" }
            ?: packageManager.queryIntentActivities(probe, PackageManager.MATCH_ALL).firstOrNull()?.activityInfo?.packageName
    }

    private fun openExternal(uri: Uri) {
        try {
            val intent = when (uri.scheme) {
                "intent" -> Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME).apply {
                    // קישור מהרשת לא יכול לכוון לרכיב פנימי של אפליקציה
                    addCategory(Intent.CATEGORY_BROWSABLE)
                    component = null
                    selector = null
                }
                "http", "https", "mailto", "tel", "sms", "smsto", "whatsapp", "market" -> Intent(Intent.ACTION_VIEW, uri)
                else -> return
            }
            startActivity(intent)
        } catch (e: Exception) {
            toast(R.string.no_app_to_open)
        }
    }

    private fun fileNameFrom(uri: Uri): String {
        val disposition = uri.getQueryParameter("response-content-disposition").orEmpty()
        val utf8 = Regex("filename\\*=UTF-8''([^;]+)", RegexOption.IGNORE_CASE).find(disposition)?.groupValues?.get(1)
        val ascii = Regex("filename=\"([^\"]+)\"").find(disposition)?.groupValues?.get(1)
        return utf8?.let { Uri.decode(it) } ?: ascii ?: uri.lastPathSegment ?: "download"
    }

    private fun download(url: String, fileName: String) {
        maybeAskForNotifications()
        if (Build.VERSION.SDK_INT < 29 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED
        ) {
            pendingDownload = url to fileName
            askStorage.launch(Manifest.permission.WRITE_EXTERNAL_STORAGE)
            return
        }
        DownloadService.start(this, url, fileName)
    }

    private fun filePickerIntent(params: WebChromeClient.FileChooserParams): Intent {
        val types = params.acceptTypes.flatMap { it.split(",") }.map { it.trim() }.filter { it.isNotEmpty() }
        // סיומות כמו ‎.apk לא תמיד מזוהות כסוג קובץ - אז מציגים הכל
        val onlyMime = types.isNotEmpty() && types.all { it.contains("/") }
        return Intent(Intent.ACTION_GET_CONTENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = if (onlyMime && types.size == 1) types[0] else "*/*"
            if (onlyMime && types.size > 1) putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray())
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE)
        }
    }

    /** גשר בין האתר לאפליקציה - זמין אך ורק לדפים של ogenplay.com. */
    private fun setUpBridge() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) ||
            !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
        ) return
        val origins = setOf(Config.BASE, "https://www.${Config.HOST}")
        WebViewCompat.addWebMessageListener(web, "OgenNative", origins) { _, message, _, isMainFrame, _ ->
            if (!isMainFrame) return@addWebMessageListener
            val json = runCatching { JSONObject(message.data.orEmpty()) }.getOrNull() ?: return@addWebMessageListener
            when (json.optString("type")) {
                "share" -> share(json.optString("text"))
                "copy" -> copy(json.optString("text"))
                "scroll" -> innerScrolled = json.optBoolean("scrolled")
                "theme" -> applyTheme(json.optBoolean("light"))
                "appDownload" -> StoreUpdates.expect(json.optString("url"), json.optString("appId"))
            }
        }
        val script = assets.open("bridge.js").bufferedReader().use { it.readText() }
        WebViewCompat.addDocumentStartJavaScript(web, script, origins)
    }

    private fun share(text: String) {
        if (text.isBlank()) return
        val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
        startActivity(Intent.createChooser(send, getString(R.string.share)))
    }

    private fun copy(text: String) {
        getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("ogenplay", text))
        // מאנדרואיד 13 המערכת מציגה הודעה משלה
        if (Build.VERSION.SDK_INT < 33) toast(R.string.copied)
    }

    /** שורת המצב והסרגל התחתון עוקבים אחרי מצב בהיר/כהה של האתר. */
    @Suppress("DEPRECATION")
    private fun applyTheme(light: Boolean) {
        val bg = Color.parseColor(if (light) "#F6F7FB" else "#0A0B10")
        val surface = Color.parseColor(if (light) "#FFFFFF" else "#12141C")
        ui.root.setBackgroundColor(bg)
        web.setBackgroundColor(bg)
        ui.nav.setBackgroundColor(surface)
        window.statusBarColor = bg
        if (Build.VERSION.SDK_INT >= 27) window.navigationBarColor = bg
        WindowCompat.getInsetsController(window, ui.root).apply {
            isAppearanceLightStatusBars = light
            isAppearanceLightNavigationBars = light
        }
    }

    private fun setUpNavigation() {
        ui.nav.setOnItemSelectedListener { item ->
            if (selecting) return@setOnItemSelectedListener true
            if (item.itemId == R.id.nav_downloads) {
                openDownloads()
                return@setOnItemSelectedListener false
            }
            tabs[item.itemId]?.let { open(it) }
            true
        }
        ui.nav.setOnItemReselectedListener { item ->
            if (selecting) return@setOnItemReselectedListener
            val path = tabs[item.itemId] ?: return@setOnItemReselectedListener
            if (Uri.parse(web.url.orEmpty()).path == path) {
                web.evaluateJavascript("window.scrollTo({top:0,behavior:'smooth'})", null)
            } else {
                open(path)
            }
        }
    }

    private fun selectTab(uri: Uri) {
        if (!Config.isSite(uri)) return
        val path = uri.path ?: "/"
        val id = when {
            path == "/" || path.startsWith("/apps") -> R.id.nav_store
            path.startsWith("/forum") -> R.id.nav_forum
            path.startsWith("/messages") -> R.id.nav_messages
            path.startsWith("/profile") -> R.id.nav_profile
            else -> return
        }
        selecting = true
        ui.nav.selectedItemId = id
        selecting = false
        ui.searchFab.visibility = if (id == R.id.nav_store) View.VISIBLE else View.GONE
    }

    private fun open(path: String) {
        ui.offline.visibility = View.GONE
        web.loadUrl(Config.BASE + path)
    }

    /** חיפוש בחנות: שדה קטן נפתח, והתוצאות מוצגות באתר עצמו (אותו חיפוש שיש בדף הבית). */
    private fun showSearch() {
        val pad = (20 * resources.displayMetrics.density).toInt()
        val input = EditText(this).apply {
            hint = getString(R.string.search_hint)
            inputType = InputType.TYPE_CLASS_TEXT
            imeOptions = EditorInfo.IME_ACTION_SEARCH
            isSingleLine = true
            setPadding(pad, pad, pad, pad)
        }
        val dialog = AlertDialog.Builder(this)
            .setTitle(R.string.search_title)
            .setView(input)
            .setPositiveButton(R.string.search_go) { _, _ -> search(input.text.toString()) }
            .setNegativeButton(R.string.cancel, null)
            .create()
        input.setOnEditorActionListener { _, actionId, _ ->
            if (actionId != EditorInfo.IME_ACTION_SEARCH) return@setOnEditorActionListener false
            dialog.dismiss()
            search(input.text.toString())
            true
        }
        dialog.show()
        input.requestFocus()
    }

    private fun search(text: String) {
        val query = text.trim().take(100)
        if (query.isEmpty()) return
        ui.offline.visibility = View.GONE
        web.loadUrl(Config.BASE + "/?q=" + Uri.encode(query))
    }

    private fun openDownloads() = startActivity(Intent(this, DownloadsActivity::class.java))

    private fun showOffline(message: Int) {
        loadFailed = true
        pageReady = true
        ui.refresh.isRefreshing = false
        ui.offlineBody.setText(message)
        ui.offline.visibility = View.VISIBLE
    }

    private fun retry() {
        ui.offline.visibility = View.GONE
        if (web.url == null) web.loadUrl(Config.BASE + "/") else web.reload()
    }

    private fun goBack() {
        val path = Uri.parse(web.url.orEmpty()).path
        when {
            fullscreenView != null -> leaveFullscreen()
            web.canGoBack() -> {
                ui.offline.visibility = View.GONE
                web.goBack()
            }
            !path.isNullOrEmpty() && path != "/" -> open("/")
            System.currentTimeMillis() - lastBack < 2000 -> finish()
            else -> {
                lastBack = System.currentTimeMillis()
                toast(R.string.exit_hint)
            }
        }
    }

    private fun leaveFullscreen() {
        val view = fullscreenView ?: return
        fullscreenView = null
        (window.decorView as FrameLayout).removeView(view)
        WindowCompat.getInsetsController(window, window.decorView).show(WindowInsetsCompat.Type.systemBars())
        fullscreenCallback?.onCustomViewHidden()
        fullscreenCallback = null
    }

    /** מבקשים הרשאת התראות פעם אחת, ורק אחרי שהמשתמש התחבר. */
    private fun maybeAskForNotifications() {
        if (Build.VERSION.SDK_INT < 33) return
        val loggedIn = CookieManager.getInstance().getCookie(Config.BASE)?.contains(Config.AUTH_COOKIE) == true
        val prefs = getSharedPreferences("app", MODE_PRIVATE)
        if (!loggedIn || prefs.getBoolean("asked_notifications", false)) return
        prefs.edit().putBoolean("asked_notifications", true).apply()
        askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    private fun checkWebViewVersion() {
        val version = WebViewCompat.getCurrentWebViewPackage(this)?.versionName ?: return
        val major = version.substringBefore('.').toIntOrNull() ?: return
        if (major >= Config.MIN_WEBVIEW_MAJOR) return
        AlertDialog.Builder(this).setMessage(R.string.webview_old).setPositiveButton(R.string.ok, null).show()
    }

    private fun toast(message: Int) = Toast.makeText(this, message, Toast.LENGTH_SHORT).show()

    override fun onResume() {
        super.onResume()
        web.onResume()
        ClientIdentity.apply()
    }

    override fun onPause() {
        CookieManager.getInstance().flush()
        web.onPause()
        super.onPause()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }
}
