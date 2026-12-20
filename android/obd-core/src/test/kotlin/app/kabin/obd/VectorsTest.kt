package app.kabin.obd

import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Ortak vektör dosyasının TAMAMI: TS çekirdeğiyle eşlik. */
class VectorsTest {
    private fun name(v: Any?) = Json.quote(v.toString())

    @TestFactory
    fun guardAllowed() = Vectors.list("guard", "allowed").map { v ->
        DynamicTest.dynamicTest("izin verir ${name(v["input"])}") {
            assertEquals(GuardResult.Allowed(v["normalized"] as String), ReadOnlyGuard.check(v["input"] as String))
        }
    }

    @TestFactory
    fun guardForbidden() = Vectors.list("guard", "forbidden").map { v ->
        DynamicTest.dynamicTest("reddeder ${name(v["input"])} (${v["why"]})") {
            assertEquals(GuardResult.Rejected(v["reason"] as String), ReadOnlyGuard.check(v["input"] as String))
        }
    }

    @TestFactory
    fun pidRequests() = Vectors.list("pidRequests").map { v ->
        DynamicTest.dynamicTest("istek ${v["pid"]}") { assertEquals(v["request"], Pids.request(Vectors.hex(v["pid"]))) }
    }

    @TestFactory
    fun mode01() = Vectors.list("mode01").map { v ->
        DynamicTest.dynamicTest("çözer ${name(v["raw"])}") {
            val r = Pids.decodeMode01(v["raw"] as String)
            if (v["pid"] == null) {
                assertNull(r)
            } else {
                assertNotNull(r)
                assertEquals(Vectors.hex(v["pid"]), r.pid)
                assertEquals(v["key"], r.key.key)
                assertEquals(v["value"] as Double, r.value, 1e-9)
            }
        }
    }

    @TestFactory
    fun supportedPids() = Vectors.list("supportedPids").map { v ->
        DynamicTest.dynamicTest("maske ${name(v["raw"])} @${v["base"]}") {
            val expected = (v["pids"] as List<*>).map { Vectors.hex(it) }
            assertEquals(expected, Pids.decodeSupported(v["raw"] as String, Vectors.hex(v["base"])))
        }
    }

    @TestFactory
    fun dtcBytes() = Vectors.list("dtcBytes").map { v ->
        DynamicTest.dynamicTest("${v["a"]} ${v["b"]} → ${v["code"]}") {
            assertEquals(v["code"], DtcParser.decodeDtc(Vectors.hex(v["a"]), Vectors.hex(v["b"])))
        }
    }

    /** tsKnownGap vektörleri dahil: Kotlin hepsini çözmeli. */
    @TestFactory
    fun dtcResponses() = Vectors.list("dtcResponses").map { v ->
        DynamicTest.dynamicTest("${v["mode"]} ${v["note"]}") {
            assertEquals(v["codes"], DtcParser.parse(v["raw"] as String, v["mode"] as String, v["can"] as Boolean))
        }
    }

    @Test
    fun telemetryKeysMatchTypesTs() {
        val vectorKeys = Vectors.root["telemetrySampleKeys"].asList()
        assertEquals(Vectors.tsSensorKeys() + Vectors.tsSampleExtraKeys(), vectorKeys)
        assertEquals(SensorKey.entries.map { it.key } + listOf("t", "origin"), vectorKeys)
    }

    @Test
    fun vectorFileIsNotEmpty() {
        assertTrue(Vectors.list("guard", "allowed").size >= 40)
        assertTrue(Vectors.list("guard", "forbidden").size >= 40)
        assertTrue(Vectors.list("dtcResponses").any { it["tsKnownGap"] == true })
    }
}
