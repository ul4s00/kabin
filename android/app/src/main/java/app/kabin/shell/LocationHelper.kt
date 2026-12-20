package app.kabin.shell

import android.annotation.SuppressLint
import android.content.Context
import android.location.Location
import android.location.LocationManager
import app.kabin.obd.Json

/** Son bilinen konum: `{lat,lon,accuracyM,at}` ya da `"null"` (izin/konum yoksa). */
object LocationHelper {
    @SuppressLint("MissingPermission") // izin hemen üstte denetleniyor
    fun lastJson(context: Context): String {
        if (!Permissions.hasLocation(context)) return "null"
        val lm = context.getSystemService(LocationManager::class.java) ?: return "null"
        val best: Location = lm.getProviders(true)
            .mapNotNull { p -> runCatching { lm.getLastKnownLocation(p) }.getOrNull() }
            .maxByOrNull { it.time } ?: return "null"
        return Json.obj {
            number("lat", best.latitude)
            number("lon", best.longitude)
            number("accuracyM", if (best.hasAccuracy()) best.accuracy.toDouble() else null)
            number("at", best.time)
        }
    }
}
