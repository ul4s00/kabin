package app.kabin.shell

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.webkit.JavascriptInterface
import app.kabin.obd.Json

/**
 * `window.KabinAndroid` — docs/ANDROID_KOPRU.md sözleşmesi (v1) + geriye uyumlu ekler.
 * Yöntemler WebView'in "JavaBridge" iş parçacığında çağrılır; arayüz işi ana iş
 * parçacığına aktarılır. Sayfa kendi kökenimizde değilse ([OriginGuard]) hiçbir şey yapmaz.
 * Değerler dize/boolean; yapılar JSON dizesi.
 */
class KabinBridge(
    private val activity: Activity,
    private val origin: OriginGuard,
    private val events: NativeEvents,
    private val speech: SpeechHelper,
    private val network: NetworkMonitor,
) {
    private val ctx = activity.applicationContext
    private val trusted get() = origin.trusted

    @JavascriptInterface fun bridgeVersion(): String = VERSION

    // ---- Uygulamalar ve navigasyon ----
    @JavascriptInterface fun listApps(): String = if (trusted) AppCatalog.listJson(ctx) else "[]"

    @JavascriptInterface fun launchApp(pkg: String?): Boolean =
        trusted && !pkg.isNullOrBlank() && AppCatalog.launch(activity, pkg)

    @JavascriptInterface fun navTargets(): String = if (trusted) NavLauncher.targetsJson(ctx) else "[]"

    @JavascriptInterface fun navigate(destination: String?, pkgOrEmpty: String?): Boolean =
        trusted && !destination.isNullOrBlank() && NavLauncher.navigate(activity, destination, pkgOrEmpty.orEmpty())

    // ---- Medya ----
    @JavascriptInterface fun mediaState(): String = if (trusted) MediaHub.stateJson() else "null"

    @JavascriptInterface fun mediaCommand(cmd: String?) {
        if (trusted && cmd != null) MediaHub.command(ctx, cmd)
    }

    /** Ek (v1 uyumlu): medya bildirimi erişimi verildi mi? */
    @JavascriptInterface fun mediaAccessGranted(): Boolean = trusted && MediaHub.accessGranted(ctx)

    /** Ek (v1 uyumlu): "Bildirim erişimi" ayar ekranını açar. */
    @JavascriptInterface fun openMediaAccessSettings() {
        if (!trusted) return
        activity.runOnUiThread {
            runCatching { activity.startActivity(Intent(MediaHub.LISTENER_SETTINGS)) }
        }
    }

    // ---- Ağ ve konum ----
    @JavascriptInterface fun isOnline(): Boolean = trusted && network.isOnline()

    @JavascriptInterface fun lastLocation(): String = if (trusted) LocationHelper.lastJson(ctx) else "null"

    // ---- OBD (salt-okunur) ----
    @JavascriptInterface fun obdStart() {
        if (!trusted) return
        activity.runOnUiThread {
            if (Permissions.hasBluetooth(ctx)) ObdService.start(ctx)
            else Permissions.requestBluetooth(activity, thenStartObd = true)
        }
    }

    @JavascriptInterface fun obdStop() {
        if (trusted) activity.runOnUiThread { ObdService.stop(ctx) }
    }

    @JavascriptInterface fun obdStatus(): String = ObdHub.status.toJson()

    @JavascriptInterface fun obdSupported(): String = if (trusted) ObdHub.supportedJson() else "[]"

    /** Sonuç `obd.dtcs` olayıyla; hata `obd.dtcsError` olayıyla (ek). */
    @JavascriptInterface fun obdReadDtcs() {
        if (!trusted) return
        val runner = ObdHub.runner
        if (runner == null) ObdHub.onDtcError("OBD bağlı değil") else runner.requestDtcRead()
    }

    /** Ek (v1 uyumlu): eşleştirilmiş Bluetooth aygıtları `[{address,name}]`. İzin yoksa ister, `[]` döner. */
    @JavascriptInterface fun obdDevices(): String {
        if (!trusted) return "[]"
        if (!Permissions.hasBluetooth(ctx)) {
            activity.runOnUiThread { Permissions.requestBluetooth(activity, thenStartObd = false) }
            return "[]"
        }
        return BluetoothTransport.bondedDevicesJson(ctx)
    }

    /** Ek (v1 uyumlu): OBD adaptörünü seçer (kalıcı). Bağlantı açıksa yeni adaptörle yeniden başlatır. */
    @JavascriptInterface fun obdSelectDevice(address: String?): Boolean {
        if (!trusted || address == null || !BluetoothTransport.isValidAddress(address)) return false
        Prefs.setObdAddress(ctx, address)
        if (ObdHub.runner != null) activity.runOnUiThread { ObdService.restart(ctx) }
        return true
    }

    /** Ek (v1 uyumlu): seçili adaptör adresi ya da `""`. */
    @JavascriptInterface fun obdSelectedDevice(): String = if (trusted) Prefs.obdAddress(ctx).orEmpty() else ""

    // ---- Ses ----
    @JavascriptInterface fun speak(text: String?) {
        if (trusted && !text.isNullOrBlank()) speech.speak(text)
    }

    @JavascriptInterface fun listen() {
        if (!trusted) return
        activity.runOnUiThread {
            if (Permissions.hasMicrophone(ctx)) speech.listen()
            else {
                Permissions.requestMicrophone(activity)
                events.emitText("speech.error", "error", "permission")
            }
        }
    }

    /** Ek (v1 uyumlu): kabuk bilgisi `{versionName, sdkInt}` (tanı ekranı için). */
    @JavascriptInterface fun shellInfo(): String = Json.obj {
        string("versionName", runCatching {
            ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName
        }.getOrNull())
        number("sdkInt", Build.VERSION.SDK_INT)
    }

    companion object {
        const val NAME = "KabinAndroid"
        const val VERSION = "1"
    }
}
