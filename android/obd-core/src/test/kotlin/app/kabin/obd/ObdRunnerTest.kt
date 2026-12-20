package app.kabin.obd

import org.junit.jupiter.api.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class ObdRunnerTest {
    private class Recorder : ObdListener {
        val events = ArrayList<String>()
        val samples = ArrayList<TelemetrySample>()
        var dtcs: DtcResult? = null
        var onSampleHook: (Int) -> Unit = {}
        override fun onStatus(status: ConnectionStatus) { events += "status:${status.state.json}:${status.detail ?: ""}" }
        override fun onSupported(sensors: List<SensorKey>) { events += "supported:${sensors.size}" }
        override fun onSample(sample: TelemetrySample) { samples += sample; events += "sample"; onSampleHook(samples.size) }
        override fun onDtcs(result: DtcResult) { dtcs = result; events += "dtcs" }
        override fun onDtcError(message: String) { events += "dtcError:$message" }
    }

    @Test
    fun connectsDiscoversPollsAndStops() {
        val car = FakeCar()
        val rec = Recorder()
        val sleeps = ArrayList<Long>()
        var now = 0L
        lateinit var runner: ObdRunner
        rec.onSampleHook = { n -> now += 300; if (n == 3) runner.stop() }
        runner = ObdRunner({ car.transport() }, rec, RunnerConfig(roundIntervalMs = 1000), { now }, { sleeps += it })
        runner.run()
        assertEquals("status:connecting:", rec.events[0])
        assertEquals("supported:9", rec.events[1])
        assertEquals("status:connected:ELM327 v1.5 · protokol A6", rec.events[2])
        assertEquals(3, rec.samples.size)
        assertEquals("status:disconnected:", rec.events.last())
        assertEquals(listOf(700L, 700L), sleeps) // 1000 ms hedef − 300 ms tur
        assertTrue(rec.samples.all { it.origin == "real" })
    }

    @Test
    fun dtcRequestServedBetweenRounds() {
        val car = FakeCar()
        val rec = Recorder()
        lateinit var runner: ObdRunner
        rec.onSampleHook = { n ->
            if (n == 1) runner.requestDtcRead()
            if (n == 2) runner.stop()
        }
        runner = ObdRunner({ car.transport() }, rec, RunnerConfig(), { 0L }, {})
        runner.requestDtcRead() // bağlı değilken: hemen hata
        runner.run()
        assertEquals("dtcError:OBD bağlı değil", rec.events[0])
        assertEquals(listOf("P0217", "P0087", "P2463"), rec.dtcs?.stored)
        val i = rec.events.indexOf("dtcs")
        assertEquals("sample", rec.events[i - 1])
        assertEquals("sample", rec.events[i + 1])
    }

    @Test
    fun reconnectsWithBackoffAfterDrop() {
        val rec = Recorder()
        val sleeps = ArrayList<Long>()
        var connects = 0
        lateinit var runner: ObdRunner
        val factory = {
            connects++
            val car = FakeCar()
            when (connects) {
                1 -> car.queue("ATZ", Reply.Closed)                                  // adaptör yok
                2 -> car.queue("0100", Reply.Text("UNABLE TO CONNECT\r"))           // kontak kapalı
                3 -> car.queue("010D", Reply.Closed)                                 // yolda koptu
            }
            car.transport()
        }
        rec.onSampleHook = { if (connects == 4) runner.stop() }
        runner = ObdRunner(factory, rec, RunnerConfig(reconnectInitialMs = 100, reconnectMaxMs = 250), { 0L }, { sleeps += it })
        runner.run()
        assertEquals(4, connects)
        val errors = rec.events.filter { it.startsWith("status:error") }
        assertEquals(3, errors.size)
        assertTrue(errors[1].contains("kontak"))
        // geri çekilme: 100, 200; bağlantı kurulunca sıfırlanır → 100
        assertEquals(listOf(100L, 200L, 100L), sleeps.filter { it in setOf(100L, 200L, 250L) })
    }

    @Test
    fun connectFailureIsReported() {
        val rec = Recorder()
        var attempts = 0
        lateinit var runner: ObdRunner
        runner = ObdRunner({
            attempts++
            if (attempts == 2) runner.stop()
            throw java.io.IOException("Bluetooth soketi açılamadı")
        }, rec, RunnerConfig(), { 0L }, {})
        runner.run()
        assertEquals("status:error:Bluetooth soketi açılamadı", rec.events[1])
        assertEquals("status:disconnected:", rec.events.last())
    }
}
