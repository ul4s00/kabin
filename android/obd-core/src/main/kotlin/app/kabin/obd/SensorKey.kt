package app.kabin.obd

/**
 * OBD'den okunabilen sensörler. [key] TS `SensorKey` ile aynıdır ve sıra
 * `SENSOR_KEYS` (src/core/types.ts) ile aynıdır; JSON alan adları buradan gelir.
 */
enum class SensorKey(val key: String) {
    SPEED_KMH("speedKmh"),
    RPM("rpm"),
    COOLANT_C("coolantC"),
    INTAKE_C("intakeC"),
    BATTERY_V("batteryV"),
    ENGINE_LOAD_PCT("engineLoadPct"),
    THROTTLE_PCT("throttlePct"),
    MAF_GS("mafGs"),
    MAP_KPA("mapKpa"),
    FUEL_RATE_LH("fuelRateLh");

    companion object {
        fun fromKey(key: String): SensorKey? = entries.firstOrNull { it.key == key }
    }
}
