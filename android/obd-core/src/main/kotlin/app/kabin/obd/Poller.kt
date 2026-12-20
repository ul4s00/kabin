package app.kabin.obd

data class PollConfig(
    /** Her turda sorulanlar: devir, hız, yük, MAF, MAP, gaz kelebeği, yakıt debisi. */
    val fastPids: List<Int> = listOf(0x0C, 0x0D, 0x04, 0x10, 0x0B, 0x11, 0x5E),
    /** [slowEvery] turda bir sorulanlar: su, emme havası, akü. */
    val slowPids: List<Int> = listOf(0x05, 0x0F, 0x42),
    val slowEvery: Int = 5,
    /** Keşifte "destekleniyor" görünüp art arda bu kadar NO DATA dönen PID bir daha sorulmaz. */
    val noDataLimit: Int = 3,
)

/**
 * Bir tur = hızlı PID'ler (+ sıradaysa yavaşlar) → bir [TelemetrySample].
 * Desteklenmeyen PID asla sorulmaz. Yavaş değerler arada son okunan değerle taşınır.
 * Zamanlama (tur aralığı) [ObdRunner]'dadır; bu sınıf saf ve test edilebilirdir.
 */
class Poller(
    private val session: Elm327Session,
    supportedPids: Set<Int>,
    private val config: PollConfig = PollConfig(),
    private val clock: () -> Long = System::currentTimeMillis,
) {
    private val active: MutableSet<Int> = supportedPids.filter { Pids.byPid(it) != null }.toMutableSet()
    private val noDataCount = HashMap<Int, Int>()
    private val lastValues = HashMap<SensorKey, Double?>()
    var round: Long = 0
        private set

    /** Şu an sorulmaya devam eden PID'ler. */
    val activePids: Set<Int> get() = active.toSet()

    /** Bu turda sorulacak PID'ler (sıralı). */
    fun plannedPids(roundIndex: Long = round): List<Int> {
        val slowTurn = roundIndex % config.slowEvery.coerceAtLeast(1) == 0L
        val list = config.fastPids + (if (slowTurn) config.slowPids else emptyList())
        return list.filter { it in active }
    }

    fun pollRound(): TelemetrySample {
        for (pid in plannedPids()) {
            val def = Pids.byPid(pid) ?: continue
            val r = session.query(Pids.request(pid))
            val decoded = if (r.isData) Pids.decodeMode01(r.text)?.takeIf { it.pid == pid } else null
            when {
                decoded != null -> {
                    noDataCount.remove(pid)
                    lastValues[def.key] = decoded.value
                }
                r.kind == ElmKind.UNABLE_TO_CONNECT ->
                    throw ObdException("Araçla bağlantı koptu (kontak kapandı mı?)")
                r.kind == ElmKind.NO_DATA || r.kind == ElmKind.UNKNOWN_COMMAND || r.isData -> {
                    lastValues[def.key] = null
                    val n = (noDataCount[pid] ?: 0) + 1
                    noDataCount[pid] = n
                    if (n >= config.noDataLimit) active.remove(pid)
                }
                // Zaman aşımı/veri yolu hatası: geçici; son değeri bu tur için boşalt.
                else -> lastValues[def.key] = null
            }
        }
        round++
        val values = LinkedHashMap<SensorKey, Double?>()
        for (key in SensorKey.entries) values[key] = lastValues[key]
        return TelemetrySample(clock(), values)
    }
}
