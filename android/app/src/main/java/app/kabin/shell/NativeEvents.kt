package app.kabin.shell

import android.os.Handler
import android.os.Looper
import android.webkit.WebView
import app.kabin.obd.Json
import java.lang.ref.WeakReference

/**
 * Android → JS olayları (docs/ANDROID_KOPRU.md):
 * `window.dispatchEvent(new CustomEvent('kabin:native',{detail:{type,payload}}))`.
 * Herhangi bir iş parçacığından çağrılabilir; WebView'e ana iş parçacığında iletilir.
 * Sayfa kendi kökenimizde değilse ([OriginGuard]) hiçbir olay gönderilmez.
 */
class NativeEvents(webView: WebView, private val origin: OriginGuard) {
    private val webViewRef = WeakReference(webView)
    private val main = Handler(Looper.getMainLooper())

    /** [payloadJson] önceden üretilmiş geçerli JSON olmalı (obd-core Json ile). */
    fun emit(type: String, payloadJson: String) {
        val detail = Json.obj {
            string("type", type)
            raw("payload", payloadJson)
        }
        val script = "window.dispatchEvent(new CustomEvent('kabin:native',{detail:$detail}))"
        main.post {
            val view = webViewRef.get() ?: return@post
            if (origin.trusted) view.evaluateJavascript(script, null)
        }
    }

    fun emitFlag(type: String, field: String, value: Boolean) = emit(type, Json.obj { bool(field, value) })

    fun emitText(type: String, field: String, value: String) = emit(type, Json.obj { string(field, value) })
}
