package app.kabin.shell

import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.annotation.RequiresApi
import androidx.webkit.WebViewAssetLoader

/**
 * - Kendi kökenimizdeki istekleri APK içindeki `assets/` klasöründen sunar.
 * - Ana çerçevede başka kökene gidişi engeller; http(s)/intent bağlantılarını harici uygulamaya verir.
 * - Sayfa başka bir kökende başlarsa köprüyü kaldırır (bir sonraki yüklemede etkili olur) ve
 *   [OriginGuard] ile köprü yöntemlerini hemen susturur.
 */
class KabinWebViewClient(
    private val assetLoader: WebViewAssetLoader,
    private val origin: OriginGuard,
    private val onRendererGone: () -> Unit,
) : WebViewClient() {

    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
        assetLoader.shouldInterceptRequest(request.url)

    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
        if (OriginGuard.isOwn(request.url)) return false
        if (request.isForMainFrame && request.hasGesture()) openExternally(view, request.url)
        return true
    }

    override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
        origin.update(url)
        if (!origin.trusted) {
            view.stopLoading()
            view.removeJavascriptInterface(KabinBridge.NAME)
        }
        super.onPageStarted(view, url, favicon)
    }

    @RequiresApi(Build.VERSION_CODES.O)
    override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
        // Düşük bellekli ünitelerde WebView işlemcisi öldürülebilir: uygulamayı çökertme, yeniden kur.
        onRendererGone()
        return true
    }

    private fun openExternally(view: WebView, uri: Uri) {
        val scheme = uri.scheme ?: return
        if (scheme != "http" && scheme != "https" && scheme != "geo") return
        try {
            view.context.startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (_: ActivityNotFoundException) {
            // açabilecek uygulama yok
        }
    }
}
