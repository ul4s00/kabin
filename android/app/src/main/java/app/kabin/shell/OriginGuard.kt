package app.kabin.shell

import android.net.Uri

/**
 * Köprü yalnızca kendi kökenimizden (WebViewAssetLoader) yüklenen sayfaya hizmet eder.
 * WebViewClient her sayfa başlangıcında [update] çağırır; köprü yöntemleri [trusted]
 * yanlışsa hiçbir şey yapmaz ve boş/güvenli değer döndürür.
 */
class OriginGuard {
    @Volatile
    var trusted: Boolean = false
        private set

    fun update(url: String?) {
        trusted = isOwn(url?.let(Uri::parse))
    }

    companion object {
        const val HOST = "appassets.androidplatform.net"
        const val START_URL = "https://$HOST/assets/web/index.html"

        fun isOwn(uri: Uri?): Boolean =
            uri != null && uri.scheme == "https" && uri.host == HOST && (uri.port == -1 || uri.port == 443)
    }
}
