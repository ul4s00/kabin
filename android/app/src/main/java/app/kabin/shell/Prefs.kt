package app.kabin.shell

import android.content.Context

/** Kalıcı kabuk ayarları (arayüz ayarları WebView'in kendi depolamasındadır). */
object Prefs {
    private const val FILE = "kabin.shell"
    private const val KEY_OBD_ADDRESS = "obd.address"

    fun obdAddress(context: Context): String? =
        context.getSharedPreferences(FILE, Context.MODE_PRIVATE).getString(KEY_OBD_ADDRESS, null)

    fun setObdAddress(context: Context, address: String) {
        context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().putString(KEY_OBD_ADDRESS, address).apply()
    }
}
