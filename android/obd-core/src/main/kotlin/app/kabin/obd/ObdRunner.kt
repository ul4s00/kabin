package app.kabin.obd

import java.io.IOException
import java.util.concurrent.atomic.AtomicBoolean

/** Çalıştırıcı olayları. Çalıştırıcının iş parçacığından çağrılır. */
interface ObdListener {
    fun onStatus(status: ConnectionStatus)
    fun onSupported(sensors: List<SensorKey>)
    fun onSample(sample: TelemetrySample)
    fun onDtcs(result: DtcResult)
    fun onDtcError(message: String)
}

data class RunnerConfig(
    /** Tur aralığı hedefi (1 Hz kayıt). Tur daha uzun sürerse beklemeden devam edilir. */
    val roundIntervalMs: Long = 1000,
    val reconnectInitialMs: Long = 2000,
    val reconnectMaxMs: Long = 30_000,
    val session: SessionConfig = SessionConfig(),
    val poll: PollConfig = PollConfig(),
)

/**
 * Bağlan → başlat → PID keşfi → döngüde yokla. Kopmada üstel geri çekilmeyle yeniden
 * bağlanır. Adaptöre tek iş parçacığı erişir; arıza okuma isteği turlar arasına sıkıştırılır.
 * [run] bloklar: Android'de ön plan servisinin iş parçacığından çağrılır.
 */
class ObdRunner(
    private val connect: () -> Transport,
    private val listener: ObdListener,
    private val config: RunnerConfig = RunnerConfig(),
    private val clock: () -> Long = System::currentTimeMillis,
    private val sleeper: (Long) -> Unit = { Thread.sleep(it) },
) {
    @Volatile private var stopRequested = false
    @Volatile private var transport: Transport? = null
    @Volatile var connected: Boolean = false
        private set
    private val dtcRequested = AtomicBoolean(false)

    /** Arıza okuma iste; sonuç [ObdListener.onDtcs] ya da [ObdListener.onDtcError] ile gelir. */
    fun requestDtcRead() {
        if (!connected) listener.onDtcError("OBD bağlı değil") else dtcRequested.set(true)
    }

    /** Başka iş parçacığından çağrılabilir. Bekleyen okumayı bağlantıyı kapatarak keser. */
    fun stop() {
        stopRequested = true
        transport?.let { runCatching { it.close() } }
    }

    fun run() {
        var backoff = config.reconnectInitialMs
        try {
            while (!stopRequested) {
                listener.onStatus(ConnectionStatus(ConnectionState.CONNECTING))
                try {
                    runConnected { backoff = config.reconnectInitialMs }
                } catch (e: ReadOnlyViolation) {
                    // Programlama hatası: yasak komut denendi (yazılmadı). Döngüyü durdur.
                    listener.onStatus(ConnectionStatus(ConnectionState.ERROR, "Salt-okunur kilit: ${e.message}"))
                    stopRequested = true
                } catch (e: InterruptedException) {
                    throw e
                } catch (e: Exception) {
                    if (stopRequested) break
                    val msg = (e as? IOException)?.message ?: "Beklenmeyen hata: ${e.javaClass.simpleName}"
                    listener.onStatus(ConnectionStatus(ConnectionState.ERROR, msg))
                } finally {
                    connected = false
                    transport?.let { runCatching { it.close() } }
                    transport = null
                }
                if (stopRequested) break
                sleeper(backoff)
                backoff = minOf(backoff * 2, config.reconnectMaxMs)
            }
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
        }
        connected = false
        listener.onStatus(ConnectionStatus(ConnectionState.DISCONNECTED))
    }

    private fun runConnected(onConnected: () -> Unit) {
        val t = connect()
        transport = t
        if (stopRequested) return
        val session = Elm327Session(t, config.session, sleeper)
        session.initialize()
        val supported = PidDiscovery(session).discover()
        listener.onSupported(PidDiscovery.sensorsFor(supported))
        connected = true
        onConnected()
        val detail = listOfNotNull(session.adapterVersion, session.protocol?.let { "protokol $it" })
            .joinToString(" · ").ifEmpty { null }
        listener.onStatus(ConnectionStatus(ConnectionState.CONNECTED, detail))
        val poller = Poller(session, supported, config.poll, clock)
        while (!stopRequested) {
            val started = clock()
            if (dtcRequested.getAndSet(false)) readDtcs(session)
            listener.onSample(poller.pollRound())
            val wait = config.roundIntervalMs - (clock() - started)
            if (wait > 0 && !stopRequested) sleeper(wait)
        }
    }

    private fun readDtcs(session: Elm327Session) {
        val result = try {
            DtcReader(session).read()
        } catch (e: IOException) {
            listener.onDtcError(e.message ?: "Arıza kodları okunamadı")
            if (e is ObdException) return else throw e // kopma: yeniden bağlan
        }
        listener.onDtcs(result)
    }
}
