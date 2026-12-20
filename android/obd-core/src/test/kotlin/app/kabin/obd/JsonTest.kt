package app.kabin.obd

import org.junit.jupiter.api.Test
import kotlin.test.assertEquals

class JsonTest {
    private fun sample(vararg v: Pair<SensorKey, Double?>) = TelemetrySample(1_700_000_000_000, mapOf(*v))

    @Test
    fun sampleJsonUsesTsFieldNamesInOrder() {
        val json = sample(SensorKey.RPM to 1726.0, SensorKey.BATTERY_V to 14.11).toJson()
        val parsed = MiniJson.parse(json).asMap()
        // src/core/types.ts SensorValues + TelemetrySample alanları, aynı sıra
        assertEquals(Vectors.tsSensorKeys() + Vectors.tsSampleExtraKeys(), parsed.keys.toList())
        assertEquals(Vectors.root["telemetrySampleKeys"], parsed.keys.toList())
        assertEquals("real", parsed["origin"])
        assertEquals(1726.0, parsed["rpm"])
        assertEquals(14.11, parsed["batteryV"])
        assertEquals(null, parsed["speedKmh"])
        assertEquals(1.7e12, parsed["t"])
    }

    @Test
    fun exactJsonText() {
        val json = sample(SensorKey.SPEED_KMH to 60.0, SensorKey.ENGINE_LOAD_PCT to 128 * 100.0 / 255).toJson()
        assertEquals(
            "{\"speedKmh\":60,\"rpm\":null,\"coolantC\":null,\"intakeC\":null,\"batteryV\":null," +
                "\"engineLoadPct\":50.19607843137255,\"throttlePct\":null,\"mafGs\":null,\"mapKpa\":null," +
                "\"fuelRateLh\":null,\"t\":1700000000000,\"origin\":\"real\"}",
            json,
        )
    }

    @Test
    fun nonFiniteBecomesNull() {
        val parsed = MiniJson.parse(sample(SensorKey.RPM to Double.NaN, SensorKey.MAF_GS to Double.POSITIVE_INFINITY).toJson()).asMap()
        assertEquals(null, parsed["rpm"])
        assertEquals(null, parsed["mafGs"])
    }

    @Test
    fun statusAndDtcJson() {
        assertEquals("{\"state\":\"connected\",\"origin\":\"real\",\"detail\":\"ELM327 v1.5\"}",
            ConnectionStatus(ConnectionState.CONNECTED, "ELM327 v1.5").toJson())
        assertEquals("{\"state\":\"disconnected\",\"origin\":\"real\"}", ConnectionStatus(ConnectionState.DISCONNECTED).toJson())
        assertEquals("{\"stored\":[\"P0217\"],\"pending\":[]}", DtcResult(listOf("P0217"), emptyList()).toJson())
    }

    @Test
    fun stringEscaping() {
        val s = "a\"b\\c\nd\u0001e\u2028f</script>"
        assertEquals(s, MiniJson.parse(Json.quote(s)))
        assertEquals("\"\\u2028\"", Json.quote("\u2028"))
    }
}
