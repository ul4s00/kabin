package app.kabin.obd

/** ELM327 yanıtının türü. */
enum class ElmKind {
    /** Onaltılık veri satırları (çözücülere `text` verilir). */
    DATA,
    /** AT komutu yanıtı: "OK", "ELM327 v1.5", "12.6V", "A6"… */
    TEXT,
    NO_DATA,
    /** "?" — adaptör komutu anlamadı. */
    UNKNOWN_COMMAND,
    /** "STOPPED" — yanıt beklenirken araya girildi. */
    STOPPED,
    /** "UNABLE TO CONNECT" — araç protokolü bulunamadı (kontak kapalı olabilir). */
    UNABLE_TO_CONNECT,
    /** CAN ERROR, BUS ERROR, BUS INIT…ERROR, BUFFER FULL, DATA ERROR… */
    BUS_ERROR,
    /** İstem zamanında gelmedi. */
    TIMEOUT,
}

/**
 * Temizlenmiş yanıt. [text]: yankı, "SEARCHING..." ve boş satırlar atılmış,
 * satırlar `\r` ile birleştirilmiş metin; [Pids] ve [DtcParser] doğrudan kullanır.
 */
data class ElmResponse(val kind: ElmKind, val text: String) {
    val isData: Boolean get() = kind == ElmKind.DATA

    companion object {
        private val LINE_BREAKS = Regex("[\\r\\n]+")
        private val HEX_LINE = Regex("^[0-9A-Fa-f ]+$")
        private val ISO_TP_LINE = Regex("^[0-9A-Fa-f]:[0-9A-Fa-f ]*$")
        private val BUS_ERROR_WORDS = Regex(
            "ERROR|BUFFER FULL|LV RESET|ACT ALERT|ERR\\d+|<RX ERROR|FB ERROR",
            RegexOption.IGNORE_CASE,
        )

        val TIMEOUT = ElmResponse(ElmKind.TIMEOUT, "")

        /** Ham metni (istem hariç) sınıflandırır. [sent]: yankıyı ayıklamak için gönderilen komut. */
        fun classify(raw: String, sent: String): ElmResponse {
            val sentKey = JsText.stripWhitespace(sent).uppercase()
            val lines = raw.split(LINE_BREAKS)
                .map { it.replace("\u0000", "").trim() }
                .filter { it.isNotEmpty() }
                .filterNot { JsText.stripWhitespace(it).uppercase() == sentKey } // yankı (ATE1 iken)
                .filterNot { it.equals("SEARCHING...", ignoreCase = true) }
                .filterNot { it.startsWith("BUS INIT", ignoreCase = true) && it.endsWith("OK", ignoreCase = true) }
            val text = lines.joinToString("\r")
            val upper = text.uppercase()
            val kind = when {
                lines.isEmpty() -> ElmKind.TEXT
                "UNABLE TO CONNECT" in upper -> ElmKind.UNABLE_TO_CONNECT
                "NO DATA" in upper -> ElmKind.NO_DATA
                lines.any { it == "?" } -> ElmKind.UNKNOWN_COMMAND
                "STOPPED" in upper -> ElmKind.STOPPED
                BUS_ERROR_WORDS.containsMatchIn(text) -> ElmKind.BUS_ERROR
                lines.all { HEX_LINE.matches(it) || ISO_TP_LINE.matches(it) } -> ElmKind.DATA
                else -> ElmKind.TEXT
            }
            return ElmResponse(kind, text)
        }
    }
}
