package app.kabin.obd

/**
 * Desteklenen PID keşfi: 0100 → (0x20 destekliyse) 0120 → (0x40 destekliyse) 0140.
 * Çok ECU yanıtlarında (her satır bir ECU) maskelerin birleşimi alınır.
 */
class PidDiscovery(private val session: Elm327Session) {

    /** Desteklenen Mod 01 PID'leri. Araç bağlanamazsa [ObdException]. */
    fun discover(): Set<Int> {
        val supported = sortedSetOf<Int>()
        var base = 0x00
        while (base <= 0x40) { // 0100, 0120, 0140 (bilinen PID'ler 0x5E'ye kadar)
            val r = session.query(Pids.request(base))
            if (r.kind == ElmKind.UNABLE_TO_CONNECT) {
                throw ObdException("Araçla bağlantı kurulamadı (kontak kapalı olabilir)")
            }
            if (base == 0x00 && r.kind == ElmKind.TIMEOUT) throw ObdException("Araç yanıt vermedi (0100)")
            if (!r.isData) break
            supported += unionOfLines(r.text, base)
            if (base == 0x00) session.refreshProtocol()
            // Bir sonraki aralık, bu aralığın son biti (base+0x20) destekleniyorsa vardır.
            if ((base + 0x20) !in supported) break
            base += 0x20
        }
        return supported
    }

    companion object {
        private val LINE_BREAKS = Regex("[\\r\\n]+")

        fun unionOfLines(text: String, base: Int): Set<Int> =
            text.split(LINE_BREAKS).flatMap { Pids.decodeSupported(it, base) }.toSet()

        /** Desteklenen PID'lerden bilinen sensörler, SENSOR_KEYS sırasıyla. */
        fun sensorsFor(supported: Set<Int>): List<SensorKey> {
            val keys = Pids.ALL.filter { it.pid in supported }.map { it.key }.toSet()
            return SensorKey.entries.filter { it in keys }
        }
    }
}

/** Arıza kodu okuma: 03 (kayıtlı) + 07 (bekleyen). Silme (04) yoktur ve eklenmeyecektir. */
class DtcReader(private val session: Elm327Session) {
    fun read(): DtcResult {
        val can = session.isCan
        return DtcResult(stored = readMode("03", can), pending = readMode("07", can))
    }

    private fun readMode(mode: String, can: Boolean): List<String> {
        val r = session.query(mode)
        return when (r.kind) {
            ElmKind.DATA -> DtcParser.parse(r.text, mode, can)
            ElmKind.NO_DATA -> emptyList()
            ElmKind.UNABLE_TO_CONNECT -> throw ObdException("Araçla bağlantı kurulamadı (kontak kapalı olabilir)")
            else -> throw ObdException("Arıza kodları okunamadı (Mod $mode: ${r.kind})")
        }
    }
}
