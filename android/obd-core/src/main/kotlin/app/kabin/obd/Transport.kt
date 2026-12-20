package app.kabin.obd

import java.io.Closeable
import java.io.IOException

/**
 * Adaptöre giden ham bağlantı (Bluetooth SPP, ileride Wi-Fi/USB).
 * Uygulamalar [Elm327Session] dışında kullanılmamalı: salt-okunur kilit oturumdadır.
 */
interface Transport : Closeable {
    /** Baytları yazar. Bağlantı koparsa [TransportClosedException] fırlatır. */
    @Throws(IOException::class)
    fun write(data: ByteArray)

    /**
     * ELM327 `>` istemine kadar okur ve istem HARİÇ metni döndürür.
     * [timeoutMs] içinde istem gelmezse [TransportTimeoutException] fırlatır.
     */
    @Throws(IOException::class)
    fun readUntilPrompt(timeoutMs: Long): String

    /** Okunmamış artıkları atar (zaman aşımından sonra geç gelen yanıtlar için). */
    fun drain() {}
}

/** İstem zamanında gelmedi. Bağlantı açık olabilir. */
class TransportTimeoutException(message: String) : IOException(message)

/** Bağlantı koptu ya da kapandı. Yeniden bağlanmak gerekir. */
class TransportClosedException(message: String, cause: Throwable? = null) : IOException(message, cause)
