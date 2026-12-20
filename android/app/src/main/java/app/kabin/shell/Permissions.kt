package app.kabin.shell

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build

/**
 * Çalışma zamanı izinleri. Android 12+ (API 31): BLUETOOTH_CONNECT; 13+ (API 33):
 * POST_NOTIFICATIONS; konum ve mikrofon tüm sürümlerde. Eski sürümlerde Bluetooth
 * izinleri kurulumda verilir (manifestte maxSdkVersion=30).
 */
object Permissions {
    const val REQUEST_INITIAL = 41
    const val REQUEST_BLUETOOTH = 42
    const val REQUEST_BLUETOOTH_THEN_OBD = 43
    const val REQUEST_MICROPHONE = 44

    private fun has(context: Context, permission: String) =
        context.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED

    fun hasBluetooth(context: Context): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.S || has(context, Manifest.permission.BLUETOOTH_CONNECT)

    fun hasLocation(context: Context): Boolean =
        has(context, Manifest.permission.ACCESS_FINE_LOCATION) || has(context, Manifest.permission.ACCESS_COARSE_LOCATION)

    fun hasMicrophone(context: Context): Boolean = has(context, Manifest.permission.RECORD_AUDIO)

    /** İlk açılışta: Bluetooth (12+), bildirim (13+), konum. Mikrofon ilk sesli komutta istenir. */
    fun requestInitial(activity: Activity) {
        val wanted = ArrayList<String>()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) wanted += Manifest.permission.BLUETOOTH_CONNECT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) wanted += Manifest.permission.POST_NOTIFICATIONS
        wanted += Manifest.permission.ACCESS_FINE_LOCATION
        wanted += Manifest.permission.ACCESS_COARSE_LOCATION
        val missing = wanted.filterNot { has(activity, it) }
        if (missing.isNotEmpty()) activity.requestPermissions(missing.toTypedArray(), REQUEST_INITIAL)
    }

    fun requestBluetooth(activity: Activity, thenStartObd: Boolean) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        val code = if (thenStartObd) REQUEST_BLUETOOTH_THEN_OBD else REQUEST_BLUETOOTH
        activity.requestPermissions(arrayOf(Manifest.permission.BLUETOOTH_CONNECT), code)
    }

    fun requestMicrophone(activity: Activity) {
        activity.requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQUEST_MICROPHONE)
    }
}
