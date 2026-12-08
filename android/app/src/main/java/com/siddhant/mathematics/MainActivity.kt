package com.siddhant.mathematics

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.DownloadManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.net.http.SslError
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.text.InputType
import android.util.Log
import android.view.View
import android.webkit.ConsoleMessage
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import androidx.webkit.WebViewAssetLoader
import java.io.ByteArrayInputStream
import java.io.File
import java.io.IOException
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class MainActivity : AppCompatActivity() {

    companion object {
        private const val TAG = "SiddhantWebView"
        private const val PREFS_NAME = "siddhant_app_prefs"
        private const val KEY_PRODUCTION_URL = "production_app_url"
        private const val BUNDLED_HOST = "appassets.androidplatform.net"
        private const val BUNDLED_ENTRY_URL = "https://$BUNDLED_HOST/index.html"
        private const val SPLASH_SAFETY_TIMEOUT_MS = 6000L
    }

    private lateinit var webView: WebView
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var topProgressBar: ProgressBar
    private lateinit var splashOverlay: LinearLayout
    private lateinit var offlineContainer: LinearLayout
    private lateinit var offlineMessageText: TextView
    private lateinit var retryButton: Button
    private lateinit var configureServerButton: Button
    private lateinit var openBundledButton: Button
    private lateinit var serverSetupBanner: LinearLayout
    private lateinit var serverBannerAction: Button

    private lateinit var networkMonitor: NetworkMonitor

    private val mainHandler = Handler(Looper.getMainLooper())
    private var isInitialLoadComplete = false
    private var lastBackPressedMs = 0L
    private var activeProductionUrl: String? = null
    private var activeProductionHost: String = ""
    private var isShowingBundledAssets: Boolean = false

    // File upload & Camera capture state
    private var pendingFileCallback: ValueCallback<Array<Uri>>? = null
    private var pendingFileChooserParams: WebChromeClient.FileChooserParams? = null
    private var pendingCameraImageUri: Uri? = null

    /**
     * Serves the real compiled Siddhant Mathematics Class web app bundled inside
     * Android assets/www/ over https://appassets.androidplatform.net/ with strict
     * ES module MIME types and CORS headers so <script type="module" crossorigin>
     * always executes cleanly.
     */
    private val assetLoader: WebViewAssetLoader by lazy {
        WebViewAssetLoader.Builder()
            .setDomain(BUNDLED_HOST)
            .addPathHandler("/") { rawPath ->
                serveBundledAsset(rawPath)
            }
            .build()
    }

    private val splashFallbackRunnable = Runnable {
        if (!isInitialLoadComplete) {
            Log.w(TAG, "Splash safety timeout triggered; revealing WebView.")
            isInitialLoadComplete = true
            hideSplashOverlay()
        }
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = pendingFileCallback
        pendingFileCallback = null
        if (callback == null) return@registerForActivityResult

        val uris: Array<Uri>? = when {
            result.resultCode != Activity.RESULT_OK -> null
            result.data?.clipData != null -> {
                val clip = result.data!!.clipData!!
                Array(clip.itemCount) { i -> clip.getItemAt(i).uri }
            }
            result.data?.data != null -> arrayOf(result.data!!.data!!)
            pendingCameraImageUri != null -> arrayOf(pendingCameraImageUri!!)
            else -> null
        }

        pendingCameraImageUri = null
        callback.onReceiveValue(uris)
    }

    private val cameraPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val params = pendingFileChooserParams
        pendingFileChooserParams = null
        if (pendingFileCallback != null) {
            launchFileAndCameraChooser(params, includeCamera = granted)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)

        configureSystemBars()
        setContentView(R.layout.activity_main)

        webView = findViewById(R.id.appWebView)
        swipeRefresh = findViewById(R.id.swipeRefresh)
        topProgressBar = findViewById(R.id.topProgressBar)
        splashOverlay = findViewById(R.id.splashOverlay)
        offlineContainer = findViewById(R.id.offlineContainer)
        offlineMessageText = findViewById(R.id.offlineMessageText)
        retryButton = findViewById(R.id.retryButton)
        configureServerButton = findViewById(R.id.configureServerButton)
        openBundledButton = findViewById(R.id.openBundledButton)
        serverSetupBanner = findViewById(R.id.serverSetupBanner)
        serverBannerAction = findViewById(R.id.serverBannerAction)

        resolveActiveProductionUrl()
        setupSwipeRefresh()
        setupWebView()
        setupBackNavigation()
        setupNetworkMonitoring()

        retryButton.setOnClickListener {
            reloadApp()
        }
        configureServerButton.setOnClickListener {
            showProductionUrlDialog()
        }
        openBundledButton.setOnClickListener {
            loadBundledAppInterface()
        }
        serverBannerAction.setOnClickListener {
            showProductionUrlDialog()
        }

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
            hideSplashOverlay()
        } else {
            loadInitialApp()
        }
    }

    private fun resolveActiveProductionUrl() {
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val savedUrl = prefs.getString(KEY_PRODUCTION_URL, null)?.trim()
        val buildUrl = BuildConfig.APP_URL.trim()

        val validSaved = savedUrl?.takeIf { isValidProductionUrl(it) }
        val validBuild = buildUrl.takeIf { isValidProductionUrl(it) }

        activeProductionUrl = validSaved ?: validBuild
        activeProductionHost = activeProductionUrl
            ?.let { Uri.parse(it).host?.lowercase(Locale.US) }
            .orEmpty()

        Log.d(
            TAG,
            "Resolved production URL=${activeProductionUrl ?: "<none; using bundled assets>"}"
        )
    }

    private fun isValidProductionUrl(url: String): Boolean {
        val normalized = url.trim().lowercase(Locale.US)
        if (!normalized.startsWith("https://")) return false
        val host = Uri.parse(normalized).host?.lowercase(Locale.US) ?: return false
        if (host.isBlank() || !host.contains('.')) return false
        if (host == "localhost" || host == "127.0.0.1" || host.endsWith(".local")) return false
        // Reject Google AI Studio preview proxy URLs (return 503 / auth redirect outside AI Studio)
        if (host.startsWith("ais-dev-") || host.startsWith("ais-pre-")) return false
        return true
    }

    private fun serveBundledAsset(rawPath: String): WebResourceResponse? {
        val cleaned = rawPath.trimStart('/')
        if (cleaned.contains("..")) {
            return WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden", emptyMap(), null)
        }

        // API calls cannot reach the live PostgreSQL backend until a deployed production HTTPS URL is set
        if (cleaned == "api" || cleaned.startsWith("api/")) {
            val payload = """{"error":"Live server URL is not connected yet. Tap 'Connect URL' below and enter your deployed HTTPS website URL to sign in with Student OTP or Admin credentials."}"""
            val headers = mapOf(
                "Access-Control-Allow-Origin" to "https://$BUNDLED_HOST",
                "Cache-Control" to "no-store"
            )
            return WebResourceResponse(
                "application/json",
                "UTF-8",
                503,
                "Service Unavailable",
                headers,
                ByteArrayInputStream(payload.toByteArray(Charsets.UTF_8))
            )
        }

        val targetPath = when {
            cleaned.isBlank() -> "index.html"
            !cleaned.contains('.') -> "index.html"
            else -> cleaned
        }

        val assetPath = "www/$targetPath"
        return try {
            val stream = assets.open(assetPath)
            val mimeType = guessMimeType(targetPath)
            val encoding = if (isTextMimeType(mimeType)) "UTF-8" else null
            val headers = mapOf(
                "Access-Control-Allow-Origin" to "https://$BUNDLED_HOST",
                "Cache-Control" to "no-cache"
            )
            WebResourceResponse(mimeType, encoding, 200, "OK", headers, stream)
        } catch (ex: IOException) {
            // SPA fallback for client-side routes
            if (!targetPath.contains('.')) {
                try {
                    val indexStream = assets.open("www/index.html")
                    val headers = mapOf(
                        "Access-Control-Allow-Origin" to "https://$BUNDLED_HOST",
                        "Cache-Control" to "no-cache"
                    )
                    return WebResourceResponse("text/html", "UTF-8", 200, "OK", headers, indexStream)
                } catch (_: IOException) {
                    // fall through to 404
                }
            }
            Log.w(TAG, "Bundled asset not found: $assetPath", ex)
            WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), null)
        }
    }

    private fun guessMimeType(path: String): String {
        return when (path.substringAfterLast('.', "").lowercase(Locale.US)) {
            "html", "htm" -> "text/html"
            "js", "mjs" -> "application/javascript"
            "css" -> "text/css"
            "json" -> "application/json"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "webp" -> "image/webp"
            "svg" -> "image/svg+xml"
            "ico" -> "image/x-icon"
            "woff2" -> "font/woff2"
            "woff" -> "font/woff"
            "ttf" -> "font/ttf"
            "pdf" -> "application/pdf"
            else -> "application/octet-stream"
        }
    }

    private fun isTextMimeType(mime: String): Boolean {
        return mime.startsWith("text/") ||
            mime == "application/javascript" ||
            mime == "application/json" ||
            mime == "image/svg+xml"
    }

    private fun configureSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(window, true)
        @Suppress("DEPRECATION")
        window.statusBarColor = Color.parseColor("#050811")
        @Suppress("DEPRECATION")
        window.navigationBarColor = Color.parseColor("#050811")
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.isAppearanceLightStatusBars = false
        controller.isAppearanceLightNavigationBars = false
    }

    private fun setupSwipeRefresh() {
        swipeRefresh.setColorSchemeColors(
            Color.parseColor("#38BDF8"),
            Color.parseColor("#F59E0B")
        )
        swipeRefresh.setProgressBackgroundColorSchemeColor(Color.parseColor("#0D1324"))
        swipeRefresh.setOnChildScrollUpCallback { _, _ ->
            webView.scrollY > 0
        }
        swipeRefresh.setOnRefreshListener {
            reloadApp()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupWebView() {
        if (BuildConfig.DEBUG) {
            WebView.setWebContentsDebuggingEnabled(true)
        }
        webView.setBackgroundColor(Color.BLACK)

        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        @Suppress("DEPRECATION")
        settings.databaseEnabled = true
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.loadWithOverviewMode = true
        settings.useWideViewPort = true
        settings.builtInZoomControls = false
        settings.displayZoomControls = false
        settings.setSupportZoom(false)
        settings.mediaPlaybackRequiresUserGesture = false
        settings.javaScriptCanOpenWindowsAutomatically = false
        settings.setSupportMultipleWindows(false)
        settings.allowFileAccess = false
        settings.allowContentAccess = true
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.userAgentString = "${settings.userAgentString} SiddhantMathApp/1.0.1"

        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(webView, true)

        val downloadBridge = BlobDownloadBridge(this, webView) { url ->
            isAllowedInternalAppUrl(url)
        }
        webView.addJavascriptInterface(downloadBridge, "AndroidDownloader")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val uri = request?.url ?: return null
                if (uri.host?.equals(BUNDLED_HOST, ignoreCase = true) == true) {
                    return assetLoader.shouldInterceptRequest(uri)
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return false
                return handleUrlNavigation(uri)
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
                Log.d(TAG, "onPageStarted: $url")
                topProgressBar.visibility = View.VISIBLE
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                Log.d(TAG, "onPageFinished: $url")
                swipeRefresh.isRefreshing = false
                topProgressBar.visibility = View.GONE
                CookieManager.getInstance().flush()
                mainHandler.removeCallbacks(splashFallbackRunnable)

                // Catch Google AI Studio cookie-check / auth-wall redirects cleanly
                if (url != null && url.contains("/__cookie_check.html", ignoreCase = true)) {
                    Log.e(TAG, "Blocked AI Studio preview auth redirect: $url")
                    showOfflineScreen(
                        "This URL is a private Google AI Studio preview link that blocks Android apps. Please deploy your website publicly and tap 'Set Live Website URL'."
                    )
                    return
                }

                if (isAllowedInternalAppUrl(url)) {
                    injectBlobDownloadInterceptor()
                }
                if (!isInitialLoadComplete) {
                    isInitialLoadComplete = true
                    hideSplashOverlay()
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                val code = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) error?.errorCode else -1
                val desc = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) error?.description else "Network error"
                Log.e(TAG, "onReceivedError (mainFrame=${request?.isForMainFrame}): code=$code desc=$desc url=${request?.url}")
                if (request?.isForMainFrame == true) {
                    swipeRefresh.isRefreshing = false
                    topProgressBar.visibility = View.GONE
                    mainHandler.removeCallbacks(splashFallbackRunnable)
                    showOfflineScreen(
                        "Unable to reach live website (${desc ?: "connection error"}). Check your internet or tap 'Set Live Website URL'."
                    )
                }
            }

            override fun onReceivedHttpError(
                view: WebView?,
                request: WebResourceRequest?,
                errorResponse: WebResourceResponse?
            ) {
                super.onReceivedHttpError(view, request, errorResponse)
                val status = errorResponse?.statusCode ?: 0
                val reqUrl = request?.url?.toString() ?: ""
                Log.e(TAG, "onReceivedHttpError (mainFrame=${request?.isForMainFrame}): HTTP $status url=$reqUrl")
                if (request?.isForMainFrame == true && status >= 400) {
                    swipeRefresh.isRefreshing = false
                    topProgressBar.visibility = View.GONE
                    mainHandler.removeCallbacks(splashFallbackRunnable)
                    val msg = when (status) {
                        503 -> "The server returned HTTP 503 (Service Unavailable). If you used a temporary preview URL, deploy your live website and tap 'Set Live Website URL'."
                        404 -> "Website returned HTTP 404 (Not Found). Please verify your deployed production HTTPS URL."
                        else -> "Website returned HTTP $status. Please retry or update your live website URL."
                    }
                    showOfflineScreen(msg)
                }
            }

            override fun onReceivedSslError(
                view: WebView?,
                handler: SslErrorHandler?,
                error: SslError?
            ) {
                Log.e(TAG, "onReceivedSslError: primaryError=${error?.primaryError} url=${error?.url}")
                handler?.cancel()
                swipeRefresh.isRefreshing = false
                topProgressBar.visibility = View.GONE
                mainHandler.removeCallbacks(splashFallbackRunnable)
                showOfflineScreen(
                    "Secure HTTPS certificate verification failed for this website URL. Please verify your SSL certificate and domain."
                )
            }

            override fun onRenderProcessGone(
                view: WebView?,
                detail: RenderProcessGoneDetail?
            ): Boolean {
                Log.e(TAG, "WebView render process gone (didCrash=${detail?.didCrash()}); reloading.")
                recreate()
                return true
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                topProgressBar.progress = newProgress
                topProgressBar.visibility = if (newProgress in 1..99) View.VISIBLE else View.GONE
            }

            override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean {
                if (consoleMessage != null) {
                    val msg = "${consoleMessage.message()} (${consoleMessage.sourceId()}:${consoleMessage.lineNumber()})"
                    when (consoleMessage.messageLevel()) {
                        ConsoleMessage.MessageLevel.ERROR -> Log.e(TAG, "JS Error: $msg")
                        ConsoleMessage.MessageLevel.WARNING -> Log.w(TAG, "JS Warn: $msg")
                        else -> Log.d(TAG, "JS Log: $msg")
                    }
                }
                return super.onConsoleMessage(consoleMessage)
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                pendingFileCallback?.onReceiveValue(null)
                pendingFileCallback = filePathCallback

                val acceptsImages = fileChooserParams?.acceptTypes?.any {
                    it.isNullOrBlank() || it.contains("image", ignoreCase = true) || it == "*/*"
                } ?: true

                val hasCameraFeature = packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)
                val hasCameraPermission = ContextCompat.checkSelfPermission(
                    this@MainActivity,
                    Manifest.permission.CAMERA
                ) == PackageManager.PERMISSION_GRANTED

                if (acceptsImages && hasCameraFeature && !hasCameraPermission) {
                    pendingFileChooserParams = fileChooserParams
                    cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
                } else {
                    launchFileAndCameraChooser(
                        fileChooserParams,
                        includeCamera = acceptsImages && hasCameraFeature && hasCameraPermission
                    )
                }
                return true
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                if (!isAllowedInternalAppUrl(request.origin?.toString())) {
                    request.deny()
                    return
                }
                val allowedResources = request.resources.filter {
                    it == PermissionRequest.RESOURCE_VIDEO_CAPTURE ||
                        it == PermissionRequest.RESOURCE_AUDIO_CAPTURE
                }
                if (allowedResources.isNotEmpty()) {
                    request.grant(allowedResources.toTypedArray())
                } else {
                    request.deny()
                }
            }
        }

        webView.setDownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
            if (url.startsWith("blob:") || url.startsWith("data:")) {
                triggerBlobOrDataDownload(url, contentDisposition, mimeType)
                return@setDownloadListener
            }
            if (url.startsWith("https://")) {
                enqueueHttpsDownload(url, userAgent, contentDisposition, mimeType)
            }
        }
    }

    private fun handleUrlNavigation(uri: Uri): Boolean {
        val scheme = uri.scheme?.lowercase(Locale.US) ?: return false
        val host = uri.host?.lowercase(Locale.US) ?: ""
        val path = uri.path ?: ""

        if (path.contains("__cookie_check.html", ignoreCase = true)) {
            Log.e(TAG, "Intercepted AI Studio auth redirect: $uri")
            showOfflineScreen(
                "This URL requires a Google AI Studio browser session and cannot open inside a standalone Android app. Please enter your deployed public HTTPS URL."
            )
            return true
        }

        if (scheme == "tel") {
            openExternalApp(Intent(Intent.ACTION_DIAL, uri), "No Phone app available.")
            return true
        }

        if (scheme == "mailto") {
            openExternalApp(Intent(Intent.ACTION_SENDTO, uri), "No Email app available.")
            return true
        }

        if (scheme == "whatsapp" || scheme == "upi" || scheme == "phonepe" || scheme == "tez" ||
            host == "wa.me" || host == "api.whatsapp.com"
        ) {
            openExternalApp(Intent(Intent.ACTION_VIEW, uri), "App not installed on this device.")
            return true
        }

        // Keep all internal HTTPS app routes & redirects strictly INSIDE this standalone Android app
        if (scheme == "https" && isAllowedHost(host)) {
            return false
        }

        if (scheme == "http") {
            Toast.makeText(this, "Only secure HTTPS links are allowed.", Toast.LENGTH_SHORT).show()
            return true
        }

        // Keep other HTTPS links inside WebView instead of breaking out to Chrome
        return false
    }

    private fun isAllowedHost(host: String): Boolean {
        if (host.isBlank()) return false
        if (host == BUNDLED_HOST) return true
        if (activeProductionHost.isNotBlank()) {
            val bareProd = activeProductionHost.removePrefix("www.")
            if (host == activeProductionHost || host == bareProd || host == "www.$bareProd" || host.endsWith(".$bareProd")) {
                return true
            }
        }
        return host.endsWith(".run.app") ||
            host.endsWith(".getmaya.cloud") ||
            host.endsWith(".firebaseapp.com") ||
            host.endsWith(".web.app") ||
            host == "accounts.google.com"
    }

    private fun isAllowedInternalAppUrl(url: String?): Boolean {
        if (url.isNullOrBlank()) return false
        val parsed = Uri.parse(url)
        return parsed.scheme?.equals("https", ignoreCase = true) == true &&
            isAllowedHost(parsed.host?.lowercase(Locale.US) ?: "")
    }

    private fun openExternalApp(intent: Intent, fallbackMsg: String) {
        try {
            startActivity(intent)
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, fallbackMsg, Toast.LENGTH_SHORT).show()
        }
    }

    private fun launchFileAndCameraChooser(
        params: WebChromeClient.FileChooserParams?,
        includeCamera: Boolean
    ) {
        try {
            val contentIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                val accepted = params?.acceptTypes?.filterNot { it.isNullOrBlank() }.orEmpty()
                type = if (accepted.size == 1) accepted.first() else "*/*"
                if (accepted.size > 1) {
                    putExtra(Intent.EXTRA_MIME_TYPES, accepted.toTypedArray())
                }
            }

            val extraIntents = mutableListOf<Intent>()
            if (includeCamera) {
                createCameraIntent()?.let { extraIntents.add(it) }
            }

            val chooser = Intent(Intent.ACTION_CHOOSER).apply {
                putExtra(Intent.EXTRA_INTENT, contentIntent)
                putExtra(Intent.EXTRA_TITLE, "Select Photo or Take Picture")
                if (extraIntents.isNotEmpty()) {
                    putExtra(Intent.EXTRA_INITIAL_INTENTS, extraIntents.toTypedArray())
                }
            }
            fileChooserLauncher.launch(chooser)
        } catch (_: Exception) {
            pendingFileCallback?.onReceiveValue(null)
            pendingFileCallback = null
            Toast.makeText(this, "Could not open file chooser.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun createCameraIntent(): Intent? {
        return try {
            val cameraDir = File(cacheDir, "camera").apply { mkdirs() }
            val timestamp = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())
            val photoFile = File(cameraDir, "SMC_${timestamp}.jpg")
            val photoUri = FileProvider.getUriForFile(
                this,
                "$packageName.fileprovider",
                photoFile
            )
            pendingCameraImageUri = photoUri
            Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, photoUri)
                addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
        } catch (_: Exception) {
            pendingCameraImageUri = null
            null
        }
    }

    private fun injectBlobDownloadInterceptor() {
        val script = """
            (function() {
              if (window.__siddhantBlobBridgeInstalled) return;
              window.__siddhantBlobBridgeInstalled = true;
              document.addEventListener('click', function(ev) {
                var el = ev.target && ev.target.closest ? ev.target.closest('a[download]') : null;
                if (!el) return;
                var href = el.getAttribute('href') || '';
                var name = el.getAttribute('download') || 'siddhant_document.pdf';
                if (href.startsWith('data:')) {
                  ev.preventDefault();
                  var mime = (href.match(/^data:([^;]+);/) || [])[1] || 'application/octet-stream';
                  window.AndroidDownloader.saveBase64File(href, name, mime);
                } else if (href.startsWith('blob:')) {
                  ev.preventDefault();
                  fetch(href).then(function(r) { return r.blob(); }).then(function(b) {
                    var reader = new FileReader();
                    reader.onloadend = function() {
                      if (typeof reader.result === 'string') {
                        window.AndroidDownloader.saveBase64File(reader.result, name, b.type || 'application/pdf');
                      }
                    };
                    reader.readAsDataURL(b);
                  });
                }
              }, true);
            })();
        """.trimIndent()
        webView.evaluateJavascript(script, null)
    }

    private fun triggerBlobOrDataDownload(url: String, contentDisposition: String?, mimeType: String?) {
        val fileName = URLUtil.guessFileName(url, contentDisposition, mimeType)
            .ifBlank { "siddhant_document.pdf" }
        val safeUrl = url.replace("\\", "\\\\").replace("'", "\\'")
        val safeName = fileName.replace("\\", "\\\\").replace("'", "\\'")
        val safeMime = (mimeType ?: "application/pdf").replace("'", "")

        if (url.startsWith("data:")) {
            val js = "window.AndroidDownloader.saveBase64File('$safeUrl', '$safeName', '$safeMime');"
            webView.evaluateJavascript(js, null)
        } else {
            val js = """
                fetch('$safeUrl').then(function(r){ return r.blob(); }).then(function(b){
                  var fr = new FileReader();
                  fr.onloadend = function() {
                    if (typeof fr.result === 'string') {
                      window.AndroidDownloader.saveBase64File(fr.result, '$safeName', b.type || '$safeMime');
                    }
                  };
                  fr.readAsDataURL(b);
                });
            """.trimIndent()
            webView.evaluateJavascript(js, null)
        }
    }

    private fun enqueueHttpsDownload(
        url: String,
        userAgent: String?,
        contentDisposition: String?,
        mimeType: String?
    ) {
        try {
            val fileName = URLUtil.guessFileName(url, contentDisposition, mimeType)
            val request = DownloadManager.Request(Uri.parse(url)).apply {
                setMimeType(mimeType)
                addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url))
                if (!userAgent.isNullOrBlank()) {
                    addRequestHeader("User-Agent", userAgent)
                }
                setTitle(fileName)
                setDescription("Downloading from Siddhant Mathematics Class")
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName)
            }
            val dm = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            dm.enqueue(request)
            Toast.makeText(this, "Downloading $fileName...", Toast.LENGTH_SHORT).show()
        } catch (_: Exception) {
            Toast.makeText(this, "Unable to start download.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                    return
                }
                val now = System.currentTimeMillis()
                if (now - lastBackPressedMs < 2000L) {
                    finish()
                } else {
                    lastBackPressedMs = now
                    Toast.makeText(
                        this@MainActivity,
                        getString(R.string.press_back_again),
                        Toast.LENGTH_SHORT
                    ).show()
                }
            }
        })
    }

    private fun setupNetworkMonitoring() {
        networkMonitor = NetworkMonitor(this) { online ->
            runOnUiThread {
                if (online && offlineContainer.visibility == View.VISIBLE && !activeProductionUrl.isNullOrBlank()) {
                    reloadApp()
                }
            }
        }
        networkMonitor.start()
    }

    private fun loadInitialApp() {
        mainHandler.removeCallbacks(splashFallbackRunnable)
        mainHandler.postDelayed(splashFallbackRunnable, SPLASH_SAFETY_TIMEOUT_MS)

        val liveUrl = activeProductionUrl
        if (!liveUrl.isNullOrBlank()) {
            if (!networkMonitor.isCurrentlyOnline()) {
                showOfflineScreen(getString(R.string.offline_subtitle))
                return
            }
            isShowingBundledAssets = false
            serverSetupBanner.visibility = View.GONE
            offlineContainer.visibility = View.GONE
            Log.d(TAG, "Loading live production website: $liveUrl")
            webView.loadUrl(liveUrl)
        } else {
            loadBundledAppInterface()
        }
    }

    private fun loadBundledAppInterface() {
        isShowingBundledAssets = true
        offlineContainer.visibility = View.GONE
        serverSetupBanner.visibility = View.VISIBLE
        Log.d(TAG, "Loading bundled Siddhant Mathematics Class web app: $BUNDLED_ENTRY_URL")
        webView.loadUrl(BUNDLED_ENTRY_URL)
    }

    private fun reloadApp() {
        val liveUrl = activeProductionUrl
        if (!liveUrl.isNullOrBlank()) {
            if (!networkMonitor.isCurrentlyOnline()) {
                swipeRefresh.isRefreshing = false
                showOfflineScreen(getString(R.string.offline_subtitle))
                return
            }
            isShowingBundledAssets = false
            serverSetupBanner.visibility = View.GONE
            offlineContainer.visibility = View.GONE
            val current = webView.url
            if (current.isNullOrBlank() || current == "about:blank" || current.startsWith("https://$BUNDLED_HOST")) {
                webView.loadUrl(liveUrl)
            } else {
                webView.reload()
            }
        } else {
            loadBundledAppInterface()
        }
    }

    private fun showProductionUrlDialog() {
        val input = EditText(this).apply {
            hint = "https://your-live-domain.com"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            setText(activeProductionUrl.orEmpty())
            setSelection(text.length)
            setPadding(48, 32, 48, 32)
        }

        AlertDialog.Builder(this)
            .setTitle("Live Production Website URL")
            .setMessage(
                "Enter your deployed HTTPS website URL (for example, your Cloud Run or custom domain URL). Do not enter AI Studio ais-dev/ais-pre preview URLs or localhost."
            )
            .setView(input)
            .setPositiveButton("Connect") { _, _ ->
                val entered = input.text.toString().trim().trimEnd('/')
                if (!isValidProductionUrl(entered)) {
                    Toast.makeText(
                        this,
                        "Enter a valid public HTTPS URL (no localhost or ais-dev/ais-pre preview links).",
                        Toast.LENGTH_LONG
                    ).show()
                    return@setPositiveButton
                }
                getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .putString(KEY_PRODUCTION_URL, entered)
                    .apply()
                resolveActiveProductionUrl()
                isInitialLoadComplete = false
                loadInitialApp()
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun hideSplashOverlay() {
        if (splashOverlay.visibility != View.VISIBLE) return
        splashOverlay.animate()
            .alpha(0f)
            .setDuration(280L)
            .withEndAction {
                splashOverlay.visibility = View.GONE
                splashOverlay.alpha = 1f
            }
            .start()
    }

    private fun showOfflineScreen(message: String) {
        hideSplashOverlay()
        offlineMessageText.text = message
        offlineContainer.visibility = View.VISIBLE
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onPause() {
        super.onPause()
        CookieManager.getInstance().flush()
        webView.onPause()
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
    }

    override fun onDestroy() {
        mainHandler.removeCallbacks(splashFallbackRunnable)
        networkMonitor.stop()
        pendingFileCallback?.onReceiveValue(null)
        pendingFileCallback = null
        webView.destroy()
        super.onDestroy()
    }
}
