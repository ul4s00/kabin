package app.kabin.obd

/**
 * Mod 03/07/0A arıza kodu çözümleme. `src/core/dtc/parse.ts` ile aynı kurallar;
 * ek olarak CAN çok çerçeveli (ISO-TP) yanıtları birleştirir (TS'te henüz yok,
 * vektörlerde `tsKnownGap`).
 */
object DtcParser {
    private val LETTERS = charArrayOf('P', 'C', 'B', 'U')
    private val LINE_BREAKS = Regex("[\\r\\n]+")
    /** ISO-TP ilk satırı: toplam bayt sayısı, 3 onaltılık hane (ör. "00A"). */
    private val ISO_TP_LENGTH = Regex("^[0-9A-Fa-f]{3}$")
    /** ISO-TP çerçeve satırı: "0: 43 04 01 33 02 17" */
    private val ISO_TP_FRAME = Regex("^([0-9A-Fa-f]):\\s*(.*)$")

    /** İki bayttan arıza kodu: 0x01 0x33 → "P0133". 0x0000 → null (boş yuva). */
    fun decodeDtc(a: Int, b: Int): String? {
        if (a == 0 && b == 0) return null
        val letter = LETTERS[(a shr 6) and 0x03]
        val d1 = (a shr 4) and 0x03
        val d2 = a and 0x0F
        return "$letter$d1${d2.toString(16)}${b.toString(16).padStart(2, '0')}".uppercase()
    }

    /**
     * Mod 03/07/0A yanıtını çözer. CAN araçlarda yanıt "43 <adet> <A B>…" şeklindedir;
     * eski protokollerde adet baytı yoktur. Çok satırlı yanıtlarda her satır ayrı ECU'dur.
     */
    fun parse(raw: String, mode: String = "03", can: Boolean = true): List<String> {
        val header = mode.toInt(16) + 0x40
        val codes = LinkedHashSet<String>()
        for (line in assembleIsoTp(raw.split(LINE_BREAKS))) {
            val bytes = Pids.responseBytes(line) ?: continue
            if (bytes.isEmpty() || bytes[0] != header) continue
            val start = if (can) 2 else 1
            var i = start
            while (i + 1 < bytes.size) {
                decodeDtc(bytes[i], bytes[i + 1])?.let { codes.add(it) }
                i += 2
            }
        }
        return codes.toList()
    }

    /**
     * ATCAF1 + ATH0 ile çok çerçeveli CAN yanıtı:
     * ```
     * 00A
     * 0: 43 04 01 33 02 17
     * 1: 00 87 24 63 00 00
     * ```
     * Uzunluk satırı ile başlayan çerçeveleri tek bir onaltılık satıra birleştirir ve
     * uzunluğa göre keser (dolgu baytları atılır). Diğer satırlara dokunmaz.
     */
    internal fun assembleIsoTp(lines: List<String>): List<String> {
        val out = ArrayList<String>()
        var pending: StringBuilder? = null
        var pendingLength = 0
        fun flush() {
            val p = pending ?: return
            val hex = p.toString()
            out.add(hex.take(pendingLength * 2))
            pending = null
        }
        for (rawLine in lines) {
            val line = JsText.trim(rawLine)
            val frame = ISO_TP_FRAME.find(line)
            when {
                ISO_TP_LENGTH.matches(line) -> {
                    flush()
                    pending = StringBuilder()
                    pendingLength = line.toInt(16)
                }
                frame != null && pending != null ->
                    pending!!.append(JsText.stripWhitespace(frame.groupValues[2]))
                else -> {
                    flush()
                    out.add(rawLine)
                }
            }
        }
        flush()
        return out
    }
}
