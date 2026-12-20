package app.kabin.obd

/** Sahte adaptör yanıtı. */
sealed class Reply {
    data class Text(val raw: String) : Reply()
    object Timeout : Reply()
    object Closed : Reply()
}

/**
 * Sahte transport: yazılan her komutu kaydeder, yanıtı [responder]'dan alır.
 * Yasak komutun transport'a hiç ulaşmadığını [written] ile doğrularız.
 */
class FakeTransport(private val responder: (String) -> Reply) : Transport {
    val written = ArrayList<String>()
    var closed = false
        private set
    private var pending: String? = null

    override fun write(data: ByteArray) {
        if (closed) throw TransportClosedException("kapalı")
        val s = String(data, Charsets.US_ASCII)
        written.add(s)
        pending = s.removeSuffix("\r")
    }

    override fun readUntilPrompt(timeoutMs: Long): String {
        if (closed) throw TransportClosedException("kapalı")
        val cmd = pending ?: throw TransportTimeoutException("komut yok")
        pending = null
        return when (val r = responder(cmd)) {
            is Reply.Text -> r.raw
            Reply.Timeout -> throw TransportTimeoutException("zaman aşımı")
            Reply.Closed -> { closed = true; throw TransportClosedException("koptu") }
        }
    }

    override fun close() { closed = true }

    /** Gönderilen komutlar (sondaki \r olmadan). */
    val commands: List<String> get() = written.map { it.removeSuffix("\r") }
}

/**
 * ELM327 + araç benzetimi: ATZ sonrası yankı açık, ATE0 ile kapanır; desteklenen PID'lere
 * değer, diğerlerine NO DATA döner. [override] belirli komutların yanıtını değiştirir.
 */
class FakeCar(
    var supportedMask00: String = "41 00 98 3B 80 13",   // 01,04,05,0B,0C,0D,0F,10,11,1C,1F,20
    var supportedMask20: String = "41 20 00 00 00 01",   // 0x40
    var supportedMask40: String = "41 40 40 00 00 00",   // 0x42
    var values: MutableMap<String, String> = mutableMapOf(
        "010C" to "41 0C 1A F8", "010D" to "41 0D 3C", "0104" to "41 04 80", "0110" to "41 10 0B B8",
        "010B" to "41 0B 65", "0111" to "41 11 33", "0105" to "41 05 7B", "010F" to "41 0F 1E",
        "0142" to "41 42 37 1E",
    ),
    var stored: String = "43 02 02 17 00 87\r43 01 24 63",
    var pending: String = "47 00",
    val override: MutableMap<String, ArrayDeque<Reply>> = mutableMapOf(),
) {
    private var echo = true
    val asked = ArrayList<String>()

    fun respond(cmd: String): Reply {
        asked.add(cmd)
        override[cmd]?.removeFirstOrNull()?.let { return it }
        val body = when (cmd) {
            "ATZ" -> { echo = true; "\r\rELM327 v1.5" }
            "ATE0" -> { echo = false; "OK" }
            "ATDPN" -> "A6"
            "0100" -> "SEARCHING...\r$supportedMask00"
            "0120" -> supportedMask20
            "0140" -> supportedMask40
            "03" -> stored
            "07" -> pending
            else -> if (cmd.startsWith("AT")) "OK" else values[cmd] ?: "NO DATA"
        }
        val text = if (echo && cmd != "ATE0") "$cmd\r$body" else body
        return Reply.Text("$text\r\r")
    }

    fun transport() = FakeTransport(::respond)

    fun queue(cmd: String, vararg replies: Reply) {
        override.getOrPut(cmd) { ArrayDeque() }.addAll(replies)
    }
}
