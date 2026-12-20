package app.kabin.obd

import org.junit.jupiter.api.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class PollerTest {
    private val noSleep: (Long) -> Unit = {}

    private fun connected(car: FakeCar): Pair<Elm327Session, Set<Int>> {
        val s = Elm327Session(car.transport(), sleeper = noSleep)
        s.initialize()
        val supported = PidDiscovery(s).discover()
        car.asked.clear()
        return s to supported
    }

    @Test
    fun discoveryFollowsChainedMasks() {
        val car = FakeCar()
        val s = Elm327Session(car.transport(), sleeper = noSleep)
        s.initialize()
        car.asked.clear()
        val supported = PidDiscovery(s).discover()
        assertEquals(listOf("0100", "ATDPN", "0120", "0140"), car.asked)
        assertTrue(0x42 in supported && 0x0C in supported && 0x5E !in supported)
        assertEquals(
            listOf(SensorKey.SPEED_KMH, SensorKey.RPM, SensorKey.COOLANT_C, SensorKey.INTAKE_C, SensorKey.BATTERY_V,
                SensorKey.ENGINE_LOAD_PCT, SensorKey.THROTTLE_PCT, SensorKey.MAF_GS, SensorKey.MAP_KPA),
            PidDiscovery.sensorsFor(supported),
        )
    }

    @Test
    fun discoveryStopsWhenNextRangeUnsupported() {
        val car = FakeCar(supportedMask00 = "41 00 98 3B 80 12") // 0x20 biti yok
        val s = Elm327Session(car.transport(), sleeper = noSleep)
        val supported = PidDiscovery(s).discover()
        assertEquals(listOf("0100", "ATDPN"), car.asked)
        assertFalse(0x42 in supported)
    }

    @Test
    fun discoveryUnionsMultipleEcus() {
        val car = FakeCar(supportedMask00 = "41 00 00 18 00 00\r41 00 08 00 00 01")
        val s = Elm327Session(car.transport(), sleeper = noSleep)
        val supported = PidDiscovery(s).discover()
        assertTrue(0x0C in supported && 0x0D in supported && 0x05 in supported && 0x20 in supported)
    }

    @Test
    fun discoveryUnableToConnectThrows() {
        val car = FakeCar()
        car.queue("0100", Reply.Text("SEARCHING...\rUNABLE TO CONNECT\r\r"))
        assertFailsWith<ObdException> { PidDiscovery(Elm327Session(car.transport(), sleeper = noSleep)).discover() }
    }

    @Test
    fun fastEveryRoundSlowEveryNth() {
        val car = FakeCar()
        val (s, supported) = connected(car)
        val p = Poller(s, supported, PollConfig(slowEvery = 3), clock = { 1000L })
        val fast = listOf("010C", "010D", "0104", "0110", "010B", "0111") // 015E desteklenmiyor
        val slow = listOf("0105", "010F", "0142")
        repeat(4) { p.pollRound() }
        assertEquals(fast + slow + fast + fast + fast + slow, car.asked)
        assertFalse(car.asked.contains("015E"))
    }

    @Test
    fun neverAsksUnsupportedPid() {
        val car = FakeCar(supportedMask00 = "41 00 00 18 00 00") // yalnız 0C, 0D
        val (s, supported) = connected(car)
        val p = Poller(s, supported, PollConfig(slowEvery = 1))
        repeat(3) { p.pollRound() }
        assertEquals(setOf("010C", "010D"), car.asked.toSet())
    }

    @Test
    fun sampleCarriesSlowValuesBetweenSlowRounds() {
        val car = FakeCar()
        val (s, supported) = connected(car)
        var now = 0L
        val p = Poller(s, supported, PollConfig(slowEvery = 5), clock = { now })
        val first = p.pollRound()
        assertEquals(83.0, first[SensorKey.COOLANT_C])
        assertEquals(1726.0, first[SensorKey.RPM])
        assertEquals(14.11, first[SensorKey.BATTERY_V]!!, 1e-9)
        assertNull(first[SensorKey.FUEL_RATE_LH])
        car.values["0105"] = "41 05 7C"
        now = 1000
        val second = p.pollRound()
        assertEquals(83.0, second[SensorKey.COOLANT_C]) // yavaş: taşındı, sorulmadı
        assertEquals(1000L, second.t)
        assertEquals("real", second.origin)
    }

    @Test
    fun repeatedNoDataDropsPid() {
        val car = FakeCar()
        car.values.remove("0111") // keşifte var ama hep NO DATA
        val (s, supported) = connected(car)
        val p = Poller(s, supported, PollConfig(slowEvery = 100, noDataLimit = 3))
        repeat(5) { p.pollRound() }
        assertEquals(3, car.asked.count { it == "0111" })
        assertFalse(0x11 in p.activePids)
        assertNull(p.pollRound()[SensorKey.THROTTLE_PCT])
    }

    @Test
    fun noDataCounterResetsOnSuccess() {
        val car = FakeCar()
        val (s, supported) = connected(car)
        car.queue("0111", Reply.Text("NO DATA\r"), Reply.Text("NO DATA\r"))
        val p = Poller(s, supported, PollConfig(slowEvery = 100, noDataLimit = 3))
        repeat(6) { p.pollRound() }
        assertTrue(0x11 in p.activePids)
    }

    @Test
    fun unableToConnectMidPollThrows() {
        val car = FakeCar()
        val (s, supported) = connected(car)
        car.queue("010D", Reply.Text("UNABLE TO CONNECT\r"))
        assertFailsWith<ObdException> { Poller(s, supported).pollRound() }
    }

    @Test
    fun dtcReaderReadsStoredAndPending() {
        val car = FakeCar(pending = "47 01 04 01")
        val (s, _) = connected(car)
        val r = DtcReader(s).read()
        assertEquals(listOf("P0217", "P0087", "P2463"), r.stored)
        assertEquals(listOf("P0401"), r.pending)
        assertEquals(listOf("03", "07"), car.asked)
    }

    @Test
    fun dtcNoDataIsEmpty() {
        val car = FakeCar(stored = "NO DATA", pending = "NO DATA")
        val (s, _) = connected(car)
        assertEquals(DtcResult(emptyList(), emptyList()), DtcReader(s).read())
    }
}
