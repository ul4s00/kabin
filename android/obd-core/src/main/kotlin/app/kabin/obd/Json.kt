package app.kabin.obd

/**
 * Bağımlılıksız küçük JSON yazıcı (yalnızca köprü olayları için yeterli).
 * Sonlu olmayan sayılar (NaN/sonsuz) `null` yazılır; JSON'da karşılıkları yok.
 */
object Json {
    fun obj(build: ObjectWriter.() -> Unit): String {
        val w = ObjectWriter()
        w.build()
        return w.finish()
    }

    fun quote(s: String): String {
        val sb = StringBuilder(s.length + 2).append('"')
        for (c in s) {
            when (c) {
                '"' -> sb.append("\\\"")
                '\\' -> sb.append("\\\\")
                '\n' -> sb.append("\\n")
                '\r' -> sb.append("\\r")
                '\t' -> sb.append("\\t")
                '\b' -> sb.append("\\b")
                '\u000C' -> sb.append("\\f")
                // U+2028/2029 JS dizgesinde satır sonudur; evaluateJavascript'e güvenli girsin
                '\u2028' -> sb.append("\\u2028")
                '\u2029' -> sb.append("\\u2029")
                else -> if (c < ' ') sb.append("\\u%04x".format(c.code)) else sb.append(c)
            }
        }
        return sb.append('"').toString()
    }

    fun number(v: Number?): String = when (v) {
        null -> "null"
        is Double -> if (v.isFinite()) formatDouble(v) else "null"
        is Float -> if (v.isFinite()) formatDouble(v.toDouble()) else "null"
        else -> v.toString()
    }

    fun stringArray(items: List<String>): String = items.joinToString(",", "[", "]") { quote(it) }

    /** Tam sayı değerli double'ları "60" yazar (JS çıktısıyla aynı), diğerlerini olduğu gibi. */
    private fun formatDouble(d: Double): String =
        if (d == Math.rint(d) && kotlin.math.abs(d) < 1e15) d.toLong().toString() else d.toString()

    class ObjectWriter internal constructor() {
        private val sb = StringBuilder("{")
        private var first = true

        private fun key(k: String) {
            if (!first) sb.append(',')
            first = false
            sb.append(quote(k)).append(':')
        }

        fun string(k: String, v: String?) { key(k); sb.append(if (v == null) "null" else quote(v)) }
        fun number(k: String, v: Number?) { key(k); sb.append(number(v)) }
        fun bool(k: String, v: Boolean) { key(k); sb.append(v) }
        fun stringArray(k: String, v: List<String>) { key(k); sb.append(stringArray(v)) }
        /** Önceden üretilmiş JSON parçası (güvenilir kaynaktan). */
        fun raw(k: String, json: String) { key(k); sb.append(json) }

        internal fun finish(): String = sb.append('}').toString()
    }
}
