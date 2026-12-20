package app.kabin.obd

/**
 * JavaScript metin davranışının Kotlin karşılıkları. TS çekirdeğiyle birebir eşlik için:
 * Java'nın `\s` sınıfı JS'ninkinden dardır (ör. U+00A0 içermez), `trim()` da farklı
 * karakterleri kırpar. Bu yüzden JS'nin boşluk kümesi açıkça yazıldı.
 */
internal object JsText {
    /** JS `\s`: ECMAScript WhiteSpace + LineTerminator. */
    private const val WS_CLASS =
        "\\t\\n\\u000B\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF"

    private val WS_RUN = Regex("[$WS_CLASS]+")
    private val EDGE_WS = Regex("^[$WS_CLASS]+|[$WS_CLASS]+$")

    /** JS: `s.replace(/\s+/g, '')` */
    fun stripWhitespace(s: String): String = WS_RUN.replace(s, "")

    /** JS: `s.trim()` */
    fun trim(s: String): String = EDGE_WS.replace(s, "")
}
