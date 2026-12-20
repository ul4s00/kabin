package app.kabin.obd

/**
 * SALT-OKUNUR GÜVENCE (Kotlin tarafı, ikinci kilit).
 *
 * `src/core/obd/readOnlyGuard.ts` ile BİREBİR aynı kurallar ve aynı ret nedenleri.
 * Eşlik `shared/obd-vectors.json` ile her iki tarafta test edilir; birinde değişiklik
 * yapılırsa diğeri ve vektör dosyası da güncellenmelidir.
 */
object ReadOnlyGuard {
    /** İzin verilen OBD-II modları (servisler). */
    val ALLOWED_OBD_MODES: Map<String, String> = linkedMapOf(
        "01" to "Anlık veriler",
        "02" to "Donmuş kare (freeze frame)",
        "03" to "Kayıtlı arıza kodları",
        "06" to "Test sonuçları",
        "07" to "Bekleyen arıza kodları",
        "09" to "Araç bilgisi (VIN vb.)",
        "0A" to "Kalıcı arıza kodları",
    )

    /** Açıkça yasaklananlar — neden yasak olduklarıyla birlikte. */
    val FORBIDDEN_OBD_MODES: Map<String, String> = linkedMapOf(
        "04" to "Arıza kodlarını ve emisyon hazır durumunu siler",
        "08" to "Araç bileşenlerini kontrol eder",
        "10" to "Teşhis oturumu değiştirir (UDS)",
        "11" to "ECU sıfırlar (UDS)",
        "14" to "Teşhis bilgisini siler (UDS)",
        "27" to "Güvenlik erişimi ister (UDS)",
        "28" to "İletişimi kontrol eder (UDS)",
        "2E" to "Veri yazar (UDS)",
        "2F" to "Giriş/çıkış kontrolü (UDS)",
        "31" to "Rutin çalıştırır (UDS)",
        "34" to "İndirme başlatır (yazılım yükleme)",
        "3B" to "Yerel veri yazar (KWP2000)",
        "3D" to "Belleğe yazar",
    )

    /** Adaptörün kendisini ayarlayan, araca hiçbir şey göndermeyen AT komutları. */
    private val ALLOWED_AT = setOf(
        "Z", "WS", "D", "E0", "E1", "L0", "L1", "S0", "S1", "H0", "H1",
        "SP0", "SP6", "TP0", "DP", "DPN", "RV", "I", "AT0", "AT1", "AT2",
        "ST32", "ST64", "ST96", "CAF1", "M0", "BD",
    )

    private val ALNUM = Regex("^[0-9A-Z]+$")
    private val HEX = Regex("^[0-9A-F]+$")

    fun check(command: String): GuardResult {
        // JS: command.replace(/\s+/g, '').toUpperCase() — Locale.ROOT ile (Türkçe 'i' → 'İ' olmasın)
        val cmd = JsText.stripWhitespace(command).uppercase()
        if (cmd.isEmpty()) return GuardResult.Rejected("Boş komut")
        if (!ALNUM.matches(cmd)) return GuardResult.Rejected("Geçersiz karakter")

        if (cmd.startsWith("AT")) {
            val at = cmd.substring(2)
            // ATSH (başlık ayarı) ve ATCRA gibi komutlar fiziksel adresleme açar; izin yok.
            return if (at in ALLOWED_AT) GuardResult.Allowed(cmd)
            else GuardResult.Rejected("İzin listesinde olmayan AT komutu: AT$at")
        }
        if (cmd.startsWith("ST")) return GuardResult.Rejected("STN özel komutlarına izin yok")
        if (!HEX.matches(cmd) || cmd.length % 2 != 0) {
            return GuardResult.Rejected("OBD isteği çift sayıda onaltılık karakter olmalı")
        }

        val mode = cmd.substring(0, 2)
        FORBIDDEN_OBD_MODES[mode]?.let { return GuardResult.Rejected("Mod $mode yasak: $it") }
        if (mode !in ALLOWED_OBD_MODES) return GuardResult.Rejected("Bilinmeyen/izinsiz mod: $mode")
        // Mod 01/02/09 tek PID (+ isteğe bağlı çerçeve) alır; uzun yükler yazma denemesi olabilir.
        if (cmd.length > 8) return GuardResult.Rejected("İstek çok uzun")
        return GuardResult.Allowed(cmd)
    }

    /** İzinliyse normalleştirilmiş komutu döndürür, değilse [ReadOnlyViolation] fırlatır. */
    fun assertReadOnly(command: String): String = when (val r = check(command)) {
        is GuardResult.Allowed -> r.normalized
        is GuardResult.Rejected -> throw ReadOnlyViolation(r.reason)
    }
}

sealed class GuardResult {
    data class Allowed(val normalized: String) : GuardResult()
    data class Rejected(val reason: String) : GuardResult()
}

class ReadOnlyViolation(reason: String) : RuntimeException(reason)
