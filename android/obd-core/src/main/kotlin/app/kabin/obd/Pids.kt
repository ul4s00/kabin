package app.kabin.obd

/**
 * SAE J1979 Mod 01 PID çözümleme. `src/core/obd/pids.ts` ile aynı tablo ve aynı kurallar.
 */
class PidDef(val pid: Int, val key: SensorKey, val bytes: Int, val decode: (IntArray) -> Double)

data class DecodedPid(val pid: Int, val key: SensorKey, val value: Double)

object Pids {
    val ALL: List<PidDef> = listOf(
        PidDef(0x04, SensorKey.ENGINE_LOAD_PCT, 1) { b -> b[0] * 100.0 / 255 },
        PidDef(0x05, SensorKey.COOLANT_C, 1) { b -> b[0] - 40.0 },
        PidDef(0x0B, SensorKey.MAP_KPA, 1) { b -> b[0].toDouble() },
        PidDef(0x0C, SensorKey.RPM, 2) { b -> (256 * b[0] + b[1]) / 4.0 },
        PidDef(0x0D, SensorKey.SPEED_KMH, 1) { b -> b[0].toDouble() },
        PidDef(0x0F, SensorKey.INTAKE_C, 1) { b -> b[0] - 40.0 },
        PidDef(0x10, SensorKey.MAF_GS, 2) { b -> (256 * b[0] + b[1]) / 100.0 },
        PidDef(0x11, SensorKey.THROTTLE_PCT, 1) { b -> b[0] * 100.0 / 255 },
        PidDef(0x42, SensorKey.BATTERY_V, 2) { b -> (256 * b[0] + b[1]) / 1000.0 },
        PidDef(0x5E, SensorKey.FUEL_RATE_LH, 2) { b -> (256 * b[0] + b[1]) / 20.0 },
    )

    private val BY_PID: Map<Int, PidDef> = ALL.associateBy { it.pid }

    fun byPid(pid: Int): PidDef? = BY_PID[pid]

    /** "0C" gibi bir PID için gönderilecek istek: 0x5E → "015E". */
    fun request(pid: Int): String = "01" + pid.toString(16).padStart(2, '0').uppercase()

    private val ERROR_WORDS = Regex("NO DATA|ERROR|UNABLE|STOPPED|\\?", RegexOption.IGNORE_CASE)
    private val SEARCHING = Regex("SEARCHING\\.\\.\\.", RegexOption.IGNORE_CASE)
    private val LINE_BREAKS = Regex("[\\r\\n]+")
    private val HEX_PAIRS = Regex("^([0-9A-Fa-f]{2})+$")

    /** ELM327 yanıtını bayt dizisine çevirir (yalnızca ilk satır): "41 0C 1A F8\r\r>" → [41,0C,1A,F8] */
    fun responseBytes(raw: String): IntArray? {
        val cleaned = JsText.trim(SEARCHING.replace(raw.replace(">", ""), ""))
        if (ERROR_WORDS.containsMatchIn(cleaned)) return null
        val hex = JsText.stripWhitespace(cleaned.split(LINE_BREAKS)[0])
        if (!HEX_PAIRS.matches(hex)) return null
        return IntArray(hex.length / 2) { i -> hex.substring(i * 2, i * 2 + 2).toInt(16) }
    }

    fun decodeMode01(raw: String): DecodedPid? {
        val bytes = responseBytes(raw) ?: return null
        if (bytes.size < 3 || bytes[0] != 0x41) return null
        val def = BY_PID[bytes[1]] ?: return null
        if (bytes.size < 2 + def.bytes) return null
        return DecodedPid(def.pid, def.key, def.decode(bytes.copyOfRange(2, 2 + def.bytes)))
    }

    /**
     * "Desteklenen PID'ler" yanıtı (0100, 0120, 0140…). 4 baytlık bit maskesi.
     * Örn. base=0x00 için bit 0 → PID 0x01. Yalnızca ilk satıra bakar (TS ile aynı);
     * çok ECU'lu birleşim [PidDiscovery]'de yapılır.
     */
    fun decodeSupported(raw: String, base: Int): List<Int> {
        val bytes = responseBytes(raw) ?: return emptyList()
        if (bytes.size < 6 || bytes[0] != 0x41 || bytes[1] != base) return emptyList()
        val supported = ArrayList<Int>()
        for (i in 0 until 32) {
            val byte = bytes[2 + i / 8]
            if (byte and (0x80 shr (i % 8)) != 0) supported.add(base + i + 1)
        }
        return supported
    }
}
