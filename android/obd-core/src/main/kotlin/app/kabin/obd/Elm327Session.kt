package app.kabin.obd

import java.io.IOException

data class SessionConfig(
    /** ATZ sıfırlaması yavaştır (klonlarda 1–2 sn). */
    val resetTimeoutMs: Long = 4000,
    val commandTimeoutMs: Long = 1500,
    /** İlk sorguda protokol araması (ATSP0) birkaç saniye sürebilir. */
    val searchTimeoutMs: Long = 8000,
    /** TIMEOUT/STOPPED/BUS_ERROR için ek deneme sayısı. */
    val retries: Int = 1,
    val retryDelayMs: Long = 100,
    /** Art arda bu kadar zaman aşımı → bağlantı kopmuş sayılır. */
    val maxConsecutiveTimeouts: Int = 3,
)

/** Adaptör/araç kullanılamıyor (başlatma başarısız, araç yanıt vermiyor…). */
class ObdException(message: String, cause: Throwable? = null) : IOException(message, cause)

/**
 * ELM327 oturumu. Araca giden HER komut önce [ReadOnlyGuard]'dan geçer; yasak komut
 * transport'a asla yazılmaz ([ReadOnlyViolation] fırlatılır). İş parçacığı güvenli
 * değildir: tek bir iş parçacığından kullanılmalı (bkz. [ObdRunner]).
 */
class Elm327Session(
    private val transport: Transport,
    private val config: SessionConfig = SessionConfig(),
    private val sleeper: (Long) -> Unit = { Thread.sleep(it) },
) {
    var adapterVersion: String? = null
        private set
    /** ATDPN yanıtı, ör. "A6" (otomatik, ISO 15765-4 CAN 11 bit 500 kb). */
    var protocol: String? = null
        private set
    /** Kritik olmayan başlatma komutlarının hataları (tanı için). */
    val initWarnings: MutableList<String> = ArrayList()
    private var consecutiveTimeouts = 0
    private var searched = false

    /** ATZ, ATE0, ATL0, ATS0, ATH0, ATSP0. Başarısızsa [ObdException]. */
    fun initialize() {
        var reset = execute("ATZ", config.resetTimeoutMs)
        if (reset.kind == ElmKind.TIMEOUT) reset = execute("ATZ", config.resetTimeoutMs)
        if (reset.kind == ElmKind.TIMEOUT) throw ObdException("Adaptör yanıt vermiyor (ATZ)")
        adapterVersion = reset.text.lineSequence().map { it.trim() }
            .firstOrNull { it.contains("ELM", ignoreCase = true) } ?: reset.text.takeIf { it.isNotBlank() }
        initWarnings.clear()
        for (cmd in INIT_SEQUENCE) {
            val r = query(cmd)
            val ok = r.kind == ElmKind.TEXT && r.text.contains("OK", ignoreCase = true)
            // Bazı klonlar ATL0/ATS0/ATH0'ı tanımaz; çözücüler boşluklu/boşluksuz iki biçimi de
            // okur, yankı da ayıklanır. Yalnızca zaman aşımı ve protokol seçimi (ATSP0) kritik.
            if (r.kind == ElmKind.TIMEOUT || (!ok && cmd == "ATSP0")) {
                throw ObdException("Adaptör başlatılamadı: $cmd → ${r.kind} ${r.text}".trim())
            }
            if (!ok) initWarnings.add("$cmd → ${r.kind}")
        }
        searched = false
    }

    /**
     * Tek deneme. Guard'dan geçmeyen komut için [ReadOnlyViolation] fırlatır ve HİÇBİR
     * şey yazmaz. Bağlantı koparsa ya da art arda çok zaman aşımı olursa
     * [TransportClosedException] fırlatır.
     */
    fun execute(command: String, timeoutMs: Long = timeoutFor(command)): ElmResponse {
        val normalized = ReadOnlyGuard.assertReadOnly(command)
        transport.write((normalized + "\r").toByteArray(Charsets.US_ASCII))
        val raw = try {
            transport.readUntilPrompt(timeoutMs)
        } catch (e: TransportTimeoutException) {
            consecutiveTimeouts++
            transport.drain()
            if (consecutiveTimeouts >= config.maxConsecutiveTimeouts) {
                throw TransportClosedException("Adaptör art arda $consecutiveTimeouts kez yanıt vermedi", e)
            }
            return ElmResponse.TIMEOUT
        }
        consecutiveTimeouts = 0
        if (!normalized.startsWith("AT")) searched = true
        return ElmResponse.classify(raw, normalized)
    }

    /** [execute] + geçici hatalarda (zaman aşımı, STOPPED, veri yolu hatası) yeniden deneme. */
    fun query(command: String): ElmResponse {
        var attempt = 0
        while (true) {
            val r = execute(command)
            val transient = r.kind == ElmKind.TIMEOUT || r.kind == ElmKind.STOPPED || r.kind == ElmKind.BUS_ERROR
            if (!transient || attempt >= config.retries) return r
            attempt++
            sleeper(config.retryDelayMs)
        }
    }

    /** İlk başarılı sorgudan sonra çağrılır: protokolü (ATDPN) okur. */
    fun refreshProtocol(): String? {
        val r = query("ATDPN")
        if (r.kind == ElmKind.TEXT || r.kind == ElmKind.DATA) protocol = r.text.trim().uppercase()
        return protocol
    }

    /**
     * CAN mı? ATDPN: "6".."9" ISO 15765-4, "A" J1939, "B"/"C" kullanıcı CAN; başında
     * "A" otomatik demektir. Bilinmiyorsa (henüz okunmadıysa) CAN varsayılır (Juke 2014: doğrulanacak).
     */
    val isCan: Boolean
        get() {
            val p = protocol?.removePrefix("A")?.takeIf { it.isNotEmpty() } ?: return true
            val n = p.last().digitToIntOrNull(16) ?: return true
            return n == 0 || n >= 6
        }

    private fun timeoutFor(command: String): Long =
        if (!searched && !JsText.stripWhitespace(command).uppercase().startsWith("AT")) config.searchTimeoutMs
        else config.commandTimeoutMs

    companion object {
        val INIT_SEQUENCE = listOf("ATE0", "ATL0", "ATS0", "ATH0", "ATSP0")
    }
}
