package app.kabin.obd

import java.io.IOException
import java.io.InputStream
import java.io.OutputStream

/**
 * Akış tabanlı [Transport]: Bluetooth soketi gibi zaman aşımı desteklemeyen akışlar için
 * `available()` yoklamasıyla zaman aşımı uygular (BluetoothSocket okuması bloklar ve
 * zaman aşımı almaz). Android'deki Bluetooth transport'u bunu sarar.
 */
open class StreamTransport(
    private val input: InputStream,
    private val output: OutputStream,
    private val onClose: () -> Unit = {},
    private val clock: () -> Long = System::currentTimeMillis,
    private val pollIntervalMs: Long = 5,
    private val maxResponseChars: Int = 4096,
) : Transport {
    @Volatile private var closed = false
    private val buffer = StringBuilder()
    /** İstemden sonra aynı parçada gelen baytlar: bir sonraki okumaya kalır. */
    private val leftover = StringBuilder()

    override fun write(data: ByteArray) {
        ensureOpen()
        try {
            output.write(data)
            output.flush()
        } catch (e: IOException) {
            throw TransportClosedException("Yazma başarısız: ${e.message}", e)
        }
    }

    override fun readUntilPrompt(timeoutMs: Long): String {
        ensureOpen()
        buffer.setLength(0)
        if (leftover.isNotEmpty()) {
            val carried = leftover.toString()
            leftover.setLength(0)
            consume(carried)?.let { return it }
        }
        val deadline = clock() + timeoutMs
        val chunk = ByteArray(256)
        while (true) {
            val available = try {
                input.available()
            } catch (e: IOException) {
                throw TransportClosedException("Okuma başarısız: ${e.message}", e)
            }
            if (available > 0) {
                val n = try {
                    input.read(chunk, 0, minOf(available, chunk.size))
                } catch (e: IOException) {
                    throw TransportClosedException("Okuma başarısız: ${e.message}", e)
                }
                if (n < 0) throw TransportClosedException("Bağlantı kapandı")
                val text = String(CharArray(n) { (chunk[it].toInt() and 0xFF).toChar() })
                consume(text)?.let { return it }
                if (buffer.length > maxResponseChars) throw TransportTimeoutException("Yanıt çok uzun, istem yok")
            } else {
                if (closed) throw TransportClosedException("Bağlantı kapandı")
                if (clock() >= deadline) throw TransportTimeoutException("İstem $timeoutMs ms içinde gelmedi")
                sleepQuietly(pollIntervalMs)
            }
        }
    }

    /** Metni tampona ekler; istem bulunursa yanıtı döndürür, kalanını [leftover]'a koyar. */
    private fun consume(text: String): String? {
        for (i in text.indices) {
            val c = text[i]
            if (c == '>') {
                leftover.append(text, i + 1, text.length)
                return buffer.toString()
            }
            // ELM327 bazen istemden önce NUL (0x00) gönderir; atla.
            if (c != '\u0000') buffer.append(c)
        }
        return null
    }

    override fun drain() {
        leftover.setLength(0)
        try {
            while (input.available() > 0) input.read(ByteArray(input.available()))
        } catch (_: IOException) {
            // kopma bir sonraki okuma/yazmada raporlanır
        }
    }

    override fun close() {
        if (closed) return
        closed = true
        runCatching { input.close() }
        runCatching { output.close() }
        onClose()
    }

    private fun ensureOpen() {
        if (closed) throw TransportClosedException("Bağlantı kapalı")
    }

    private fun sleepQuietly(ms: Long) {
        try {
            Thread.sleep(ms)
        } catch (e: InterruptedException) {
            Thread.currentThread().interrupt()
            throw TransportClosedException("Okuma kesildi", e)
        }
    }
}
