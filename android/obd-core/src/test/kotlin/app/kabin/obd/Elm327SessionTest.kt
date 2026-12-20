package app.kabin.obd

import org.junit.jupiter.api.Test
import java.util.Locale
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class Elm327SessionTest {
    private val noSleep: (Long) -> Unit = {}

    @Test
    fun initSequenceInOrder() {
        val car = FakeCar()
        val t = car.transport()
        val s = Elm327Session(t, sleeper = noSleep)
        s.initialize()
        assertEquals(listOf("ATZ", "ATE0", "ATL0", "ATS0", "ATH0", "ATSP0"), t.commands)
        assertTrue(t.written.all { it.endsWith("\r") })
        assertEquals("ELM327 v1.5", s.adapterVersion)
        assertTrue(s.initWarnings.isEmpty())
    }

    @Test
    fun echoIsRemovedBeforeClassification() {
        val r = ElmResponse.classify("010C\r41 0C 1A F8\r\r", "010C")
        assertEquals(ElmKind.DATA, r.kind)
        assertEquals("41 0C 1A F8", r.text)
        assertEquals(1726.0, Pids.decodeMode01(r.text)!!.value)
    }

    @Test
    fun classifiesAdapterMessages() {
        assertEquals(ElmKind.NO_DATA, ElmResponse.classify("NO DATA\r\r", "0142").kind)
        assertEquals(ElmKind.UNKNOWN_COMMAND, ElmResponse.classify("?\r\r", "ATMA").kind)
        assertEquals(ElmKind.STOPPED, ElmResponse.classify("STOPPED\r", "010C").kind)
        assertEquals(ElmKind.UNABLE_TO_CONNECT, ElmResponse.classify("SEARCHING...\rUNABLE TO CONNECT\r", "0100").kind)
        assertEquals(ElmKind.BUS_ERROR, ElmResponse.classify("CAN ERROR\r", "010C").kind)
        assertEquals(ElmKind.BUS_ERROR, ElmResponse.classify("BUS INIT: ...ERROR\r", "0100").kind)
        assertEquals(ElmKind.DATA, ElmResponse.classify("BUS INIT: ...OK\r41 00 BE 1F A8 13\r", "0100").kind)
        assertEquals(ElmKind.DATA, ElmResponse.classify("410C1AF8\r", "010C").kind)
        assertEquals(ElmKind.DATA, ElmResponse.classify("00A\r0: 43 04 01 33 02 17\r1: 00 87 24 63 00 00", "03").kind)
        assertEquals(ElmKind.TEXT, ElmResponse.classify("12.6V\r", "ATRV").kind)
        assertEquals(ElmKind.TEXT, ElmResponse.classify("OK", "ATE0").kind)
    }

    @Test
    fun forbiddenCommandIsNeverWritten() {
        val car = FakeCar()
        val t = car.transport()
        val s = Elm327Session(t, sleeper = noSleep)
        s.initialize()
        val before = t.written.size
        for (cmd in listOf("04", "14 FF FF FF", "2E F1 90 00", "ATSH7E0", "STPX", "01;04", "ATZ\r04", "10 03", "")) {
            assertFailsWith<ReadOnlyViolation> { s.execute(cmd) }
            assertFailsWith<ReadOnlyViolation> { s.query(cmd) }
        }
        assertEquals(before, t.written.size)
        assertFalse(car.asked.any { it.startsWith("04") || it.startsWith("14") })
    }

    @Test
    fun sendsNormalizedCommandOnly() {
        val car = FakeCar()
        val t = car.transport()
        val s = Elm327Session(t, sleeper = noSleep)
        s.query(" 01 0c ")
        s.query("010C\r04") // satır sonu ikinci komut açamaz: tek istek olarak gider
        assertEquals(listOf("010C\r", "010C04\r"), t.written)
    }

    @Test
    fun turkishLocaleDoesNotBreakNormalization() {
        val old = Locale.getDefault()
        try {
            Locale.setDefault(Locale.forLanguageTag("tr-TR"))
            assertEquals("ATI", ReadOnlyGuard.assertReadOnly("ati"))
            assertEquals("ATDPN", ReadOnlyGuard.assertReadOnly("atdpn"))
            val r = ElmResponse.classify("ati\rELM327 v1.5", "ati")
            assertEquals("ELM327 v1.5", r.text)
        } finally {
            Locale.setDefault(old)
        }
    }

    @Test
    fun retriesTransientErrorsOnly() {
        val car = FakeCar()
        car.queue("010C", Reply.Timeout)
        car.queue("010D", Reply.Text("STOPPED\r"))
        car.queue("0142", Reply.Text("NO DATA\r"))
        val s = Elm327Session(car.transport(), SessionConfig(retries = 1), noSleep)
        assertEquals(ElmKind.DATA, s.query("010C").kind)
        assertEquals(ElmKind.DATA, s.query("010D").kind)
        assertEquals(ElmKind.NO_DATA, s.query("0142").kind)
        assertEquals(listOf("010C", "010C", "010D", "010D", "0142"), car.asked)
    }

    @Test
    fun consecutiveTimeoutsMeanDisconnect() {
        val car = FakeCar()
        repeat(5) { car.queue("010C", Reply.Timeout) }
        val s = Elm327Session(car.transport(), SessionConfig(retries = 1, maxConsecutiveTimeouts = 3), noSleep)
        assertEquals(ElmKind.TIMEOUT, s.query("010C").kind) // 2 zaman aşımı
        assertFailsWith<TransportClosedException> { s.query("010C") } // 3.
    }

    @Test
    fun timeoutCounterResetsOnSuccess() {
        val car = FakeCar()
        car.queue("010C", Reply.Timeout, Reply.Timeout)
        car.queue("010D", Reply.Timeout, Reply.Timeout)
        val s = Elm327Session(car.transport(), SessionConfig(retries = 0, maxConsecutiveTimeouts = 3), noSleep)
        assertEquals(ElmKind.TIMEOUT, s.query("010C").kind)
        assertEquals(ElmKind.TIMEOUT, s.query("010C").kind)
        assertEquals(ElmKind.DATA, s.query("010C").kind)
        assertEquals(ElmKind.TIMEOUT, s.query("010D").kind)
        assertEquals(ElmKind.TIMEOUT, s.query("010D").kind)
    }

    @Test
    fun linkDropPropagates() {
        val car = FakeCar()
        car.queue("010C", Reply.Closed)
        val s = Elm327Session(car.transport(), sleeper = noSleep)
        assertFailsWith<TransportClosedException> { s.query("010C") }
    }

    @Test
    fun atzTimeoutTwiceFailsInit() {
        val car = FakeCar()
        car.queue("ATZ", Reply.Timeout, Reply.Timeout)
        val s = Elm327Session(car.transport(), sleeper = noSleep)
        assertFailsWith<ObdException> { s.initialize() }
    }

    @Test
    fun atzRetriedOnceThenOk() {
        val car = FakeCar()
        car.queue("ATZ", Reply.Timeout)
        val s = Elm327Session(car.transport(), sleeper = noSleep)
        s.initialize()
        assertEquals("ELM327 v1.5", s.adapterVersion)
    }

    @Test
    fun cloneWithoutAts0StillInitialises() {
        val car = FakeCar()
        car.queue("ATS0", Reply.Text("?\r\r"))
        val s = Elm327Session(car.transport(), sleeper = noSleep)
        s.initialize()
        assertEquals(listOf("ATS0 → UNKNOWN_COMMAND"), s.initWarnings)
    }

    @Test
    fun atsp0FailureIsFatal() {
        val car = FakeCar()
        car.queue("ATSP0", Reply.Text("?\r\r"))
        assertFailsWith<ObdException> { Elm327Session(car.transport(), sleeper = noSleep).initialize() }
    }

    @Test
    fun protocolDetection() {
        val car = FakeCar()
        val s = Elm327Session(car.transport(), sleeper = noSleep)
        assertTrue(s.isCan) // bilinmiyorsa CAN
        s.refreshProtocol()
        assertEquals("A6", s.protocol)
        assertTrue(s.isCan)
        car.queue("ATDPN", Reply.Text("A5\r"))
        s.refreshProtocol()
        assertFalse(s.isCan) // ISO 14230-4 KWP
    }
}
