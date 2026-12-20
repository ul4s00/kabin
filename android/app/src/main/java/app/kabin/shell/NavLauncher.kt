package app.kabin.shell

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import app.kabin.obd.Json

/**
 * Navigasyon intent'leri. Hedef metin olarak verilir (adres ya da "lat,lon").
 * Yandex Navigasyon: `yandexnavi://map_search?text=…` · Google Haritalar: `google.navigation:q=…`
 * Waze: `https://waze.com/ul?q=…&navigate=yes` · geri dönüş: `geo:0,0?q=…` (herhangi bir harita uygulaması).
 */
object NavLauncher {
    private data class Target(val pkg: String, val label: String, val uri: (String) -> String)

    private val TARGETS = listOf(
        Target("ru.yandex.yandexnavi", "Yandex Navigasyon") { "yandexnavi://map_search?text=${enc(it)}" },
        Target("com.google.android.apps.maps", "Google Haritalar") { "google.navigation:q=${enc(it)}" },
        Target("com.waze", "Waze") { "https://waze.com/ul?q=${enc(it)}&navigate=yes" },
        Target("ru.yandex.yandexmaps", "Yandex Haritalar") { "geo:0,0?q=${enc(it)}" },
    )

    fun targetsJson(context: Context): String {
        val pm = context.packageManager
        return TARGETS.filter { AppCatalog.isInstalled(pm, it.pkg) }
            .joinToString(",", "[", "]") { t -> Json.obj { string("id", t.pkg); string("label", t.label) } }
    }

    /** [pkg] boşsa yüklü ilk hedef (Yandex → Google → Waze), o da yoksa `geo:`. */
    fun navigate(context: Context, destination: String, pkg: String): Boolean {
        val pm = context.packageManager
        val chosen = if (pkg.isNotEmpty()) TARGETS.firstOrNull { it.pkg == pkg }
        else TARGETS.firstOrNull { AppCatalog.isInstalled(pm, it.pkg) }
        if (chosen != null && start(context, chosen.uri(destination), chosen.pkg)) return true
        return start(context, "geo:0,0?q=${enc(destination)}", null)
    }

    private fun start(context: Context, uri: String, pkg: String?): Boolean {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(uri)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (pkg != null) intent.setPackage(pkg)
        return try {
            context.startActivity(intent)
            true
        } catch (_: ActivityNotFoundException) {
            false
        }
    }

    private fun enc(s: String): String = Uri.encode(s.trim())
}
