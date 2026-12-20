package app.kabin.shell

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import app.kabin.obd.Json
import java.text.Collator
import java.util.Locale

/** Yüklü (başlatılabilir) uygulamalar: `AppEntry[]` (src/platform/PlatformBridge.ts). */
object AppCatalog {
    private val TR = Locale.forLanguageTag("tr-TR")
    private val PALETTE = listOf(
        "#3B82F6", "#10B981", "#F59E0B", "#EF4444", "#8B5CF6", "#06B6D4", "#EC4899", "#84CC16",
    )

    fun listJson(context: Context): String {
        val pm = context.packageManager
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val seen = HashSet<String>()
        val entries = pm.queryIntentActivities(intent, 0)
            .mapNotNull { ri ->
                val info = ri.activityInfo ?: return@mapNotNull null
                val pkg = info.packageName
                if (pkg == context.packageName || !seen.add(pkg)) return@mapNotNull null
                val label = ri.loadLabel(pm)?.toString()?.trim().orEmpty().ifEmpty { pkg }
                val flags = info.applicationInfo?.flags ?: 0
                val system = flags and (ApplicationInfo.FLAG_SYSTEM or ApplicationInfo.FLAG_UPDATED_SYSTEM_APP) != 0
                Entry(pkg, label, system)
            }
        val collator = Collator.getInstance(TR)
        return entries.sortedWith { a, b -> collator.compare(a.label, b.label) }
            .joinToString(",", "[", "]") { e ->
                Json.obj {
                    string("id", e.id)
                    string("label", e.label)
                    bool("system", e.system)
                    string("color", PALETTE[Math.floorMod(e.id.hashCode(), PALETTE.size)])
                    string("glyph", glyph(e.label))
                }
            }
    }

    fun launch(context: Context, pkg: String): Boolean {
        val intent = context.packageManager.getLaunchIntentForPackage(pkg) ?: return false
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
        return try {
            context.startActivity(intent)
            true
        } catch (_: ActivityNotFoundException) {
            false
        } catch (_: SecurityException) {
            false
        }
    }

    fun isInstalled(pm: PackageManager, pkg: String): Boolean = pm.getLaunchIntentForPackage(pkg) != null

    /** 1–2 harf: "Yandex Navigasyon" → "YN", "Spotify" → "SP". */
    private fun glyph(label: String): String {
        val words = label.split(' ', '-', '_').filter { w -> w.isNotEmpty() && w[0].isLetterOrDigit() }
        val g = if (words.size >= 2) "${words[0][0]}${words[1][0]}" else label.filter { it.isLetterOrDigit() }.take(2)
        return g.ifEmpty { "?" }.uppercase(TR)
    }

    private data class Entry(val id: String, val label: String, val system: Boolean)
}
