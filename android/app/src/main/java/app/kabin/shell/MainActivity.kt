package app.kabin.shell

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.os.Bundle
import android.view.WindowManager
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader

/**
 * Kabin ana ekranı (HOME/LAUNCHER): tam ekran WebView, arayüz APK içindeki `assets/web`
 * klasöründen `https://appassets.androidplatform.net/assets/web/index.html` olarak açılır.
 */
class MainActivity : Activity() {
    private lateinit var webView: WebView
    private lateinit var events: NativeEvents
    private lateinit var speech: SpeechHelper
    private lateinit var network: NetworkMonitor
    private val origin = OriginGuard()

    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        WindowCompat.setDecorFitsSystemWindows(window, false)

        webView = WebView(this)
        setContentView(webView)
        enterImmersive()

        events = NativeEvents(webView, origin)
        speech = SpeechHelper(this, events)
        network = NetworkMonitor(applicationContext, events)
        ObdHub.events = events
        MediaHub.events = events

        val assetLoader = WebViewAssetLoader.Builder()
            .setDomain(OriginGuard.HOST)
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        with(webView.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            mediaPlaybackRequiresUserGesture = false
        }
        webView.setBackgroundColor(android.graphics.Color.BLACK)
        webView.webViewClient = KabinWebViewClient(assetLoader, origin) { recreate() }
        webView.addJavascriptInterface(
            KabinBridge(this, origin, events, speech, network),
            KabinBridge.NAME,
        )
        webView.loadUrl(OriginGuard.START_URL)

        network.start()
        MediaHub.attach(applicationContext)
        Permissions.requestInitial(this)
    }

    override fun onResume() {
        super.onResume()
        enterImmersive()
        MediaHub.attach(applicationContext) // erişim ayarlardan yeni verildiyse
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) enterImmersive()
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        val night = (newConfig.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
        events.emitFlag("night", "on", night)
    }

    /** Ana ekran: HOME tuşu yeniden bu etkinliği getirir; sayfayı yeniden yüklemeyiz. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
    }

    /** Ana ekrandan geri tuşuyla çıkılmaz; WebView geçmişi varsa geri gider. */
    @Deprecated("Android 13+ OnBackInvokedCallback; targetSdk 34'te bu yol hâlâ çağrılır")
    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        if (webView.canGoBack()) webView.goBack()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        val granted = grantResults.isNotEmpty() && grantResults.all { it == PackageManager.PERMISSION_GRANTED }
        if (requestCode == Permissions.REQUEST_BLUETOOTH_THEN_OBD && granted) ObdService.start(applicationContext)
        if (requestCode == Permissions.REQUEST_MICROPHONE && granted) speech.listen()
    }

    override fun onDestroy() {
        network.stop()
        speech.release()
        if (ObdHub.events === events) ObdHub.events = null
        if (MediaHub.events === events) MediaHub.events = null
        webView.removeJavascriptInterface(KabinBridge.NAME)
        webView.destroy()
        super.onDestroy()
    }

    private fun enterImmersive() {
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.hide(WindowInsetsCompat.Type.systemBars())
        controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    }
}
