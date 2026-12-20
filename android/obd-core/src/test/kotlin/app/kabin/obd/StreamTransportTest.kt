package app.kabin.obd

import org.junit.jupiter.api.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.PipedInputStream
import java.io.PipedOutputStream
import kotlin.concurrent.thread
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

class StreamTransportTest {
    @Test
    fun readsUntilPromptAndSkipsNul() {
        val input = ByteArrayInputStream("41 0C 1A F8\r\r\u0000>41 0D 3C\r\r>".toByteArray())
        val out = ByteArrayOutputStream()
        val t = StreamTransport(input, out)
        t.write("010C\r".toByteArray())
        assertEquals("010C\r", out.toString())
        assertEquals("41 0C 1A F8\r\r", t.readUntilPrompt(100))
        assertEquals("41 0D 3C\r\r", t.readUntilPrompt(100))
    }

    @Test
    fun timesOutWithoutPrompt() {
        val pipeIn = PipedInputStream()
        val pipeOut = PipedOutputStream(pipeIn)
        pipeOut.write("41 0C".toByteArray())
        val t = StreamTransport(pipeIn, ByteArrayOutputStream())
        val start = System.nanoTime()
        assertFailsWith<TransportTimeoutException> { t.readUntilPrompt(60) }
        assertTrue((System.nanoTime() - start) / 1_000_000 >= 55)
    }

    @Test
    fun promptArrivingLaterIsRead() {
        val pipeIn = PipedInputStream()
        val pipeOut = PipedOutputStream(pipeIn)
        val t = StreamTransport(pipeIn, ByteArrayOutputStream())
        thread {
            Thread.sleep(30)
            pipeOut.write("OK\r\r>".toByteArray())
            pipeOut.flush()
        }
        assertEquals("OK\r\r", t.readUntilPrompt(2000))
    }

    @Test
    fun brokenStreamMeansClosed() {
        val broken = object : InputStream() {
            override fun read(): Int = throw IOException("socket closed")
            override fun available(): Int = throw IOException("socket closed")
        }
        val t = StreamTransport(broken, ByteArrayOutputStream())
        assertFailsWith<TransportClosedException> { t.readUntilPrompt(100) }
    }

    @Test
    fun closeIsIdempotentAndBlocksFurtherIo() {
        var closes = 0
        val t = StreamTransport(ByteArrayInputStream(ByteArray(0)), ByteArrayOutputStream(), onClose = { closes++ })
        t.close(); t.close()
        assertEquals(1, closes)
        assertFailsWith<TransportClosedException> { t.write(byteArrayOf(1)) }
        assertFailsWith<TransportClosedException> { t.readUntilPrompt(10) }
    }
}
