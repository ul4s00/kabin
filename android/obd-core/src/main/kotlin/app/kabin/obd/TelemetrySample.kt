package app.kabin.obd

/**
 * TS `TelemetrySample` (src/core/types.ts) karşılığı. JSON alan adları TS ile aynıdır;
 * Kotlin tarafı yalnızca gerçek araçtan veri ürettiği için `origin` daima "real".
 */
data class TelemetrySample(
    /** Unix zamanı (ms) */
    val t: Long,
    val values: Map<SensorKey, Double?>,
) {
    val origin: String get() = ORIGIN

    operator fun get(key: SensorKey): Double? = values[key]

    /** `{"speedKmh":…,"rpm":…,…,"fuelRateLh":…,"t":…,"origin":"real"}` — SENSOR_KEYS sırasıyla. */
    fun toJson(): String = Json.obj {
        for (key in SensorKey.entries) number(key.key, values[key])
        number("t", t)
        string("origin", ORIGIN)
    }

    companion object {
        const val ORIGIN = "real"
    }
}

enum class ConnectionState(val json: String) {
    DISCONNECTED("disconnected"), CONNECTING("connecting"), CONNECTED("connected"), ERROR("error"),
}

/** TS `ConnectionStatus`: `{ state, origin: "real", detail? }` */
data class ConnectionStatus(val state: ConnectionState, val detail: String? = null) {
    fun toJson(): String = Json.obj {
        string("state", state.json)
        string("origin", TelemetrySample.ORIGIN)
        if (detail != null) string("detail", detail)
    }
}

/** Kayıtlı (03) ve bekleyen (07) arıza kodları: `{ stored: [...], pending: [...] }` */
data class DtcResult(val stored: List<String>, val pending: List<String>) {
    fun toJson(): String = Json.obj {
        stringArray("stored", stored)
        stringArray("pending", pending)
    }
}
