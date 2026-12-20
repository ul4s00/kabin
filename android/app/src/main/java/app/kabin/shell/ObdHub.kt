package app.kabin.shell

import app.kabin.obd.ConnectionState
import app.kabin.obd.ConnectionStatus
import app.kabin.obd.DtcResult
import app.kabin.obd.Json
import app.kabin.obd.ObdListener
import app.kabin.obd.ObdRunner
import app.kabin.obd.SensorKey
import app.kabin.obd.TelemetrySample

/**
 * Süreç içi OBD durumu: servis (üretici) ile köprü/WebView (tüketici) arasında.
 * ObdRunner'ın iş parçacığından çağrılır; olaylar [NativeEvents] ile ana iş parçacığına geçer.
 */
object ObdHub : ObdListener {
    @Volatile var status: ConnectionStatus = ConnectionStatus(ConnectionState.DISCONNECTED)
        private set
    @Volatile var supported: List<SensorKey> = emptyList()
        private set
    @Volatile var runner: ObdRunner? = null
    @Volatile var events: NativeEvents? = null
    /** Servis bildirimini güncellemek için. */
    @Volatile var statusObserver: ((ConnectionStatus) -> Unit)? = null

    fun supportedJson(): String = Json.stringArray(supported.map { it.key })

    override fun onStatus(status: ConnectionStatus) {
        this.status = status
        if (status.state == ConnectionState.DISCONNECTED) supported = emptyList()
        events?.emit("obd.status", status.toJson())
        statusObserver?.invoke(status)
    }

    override fun onSupported(sensors: List<SensorKey>) {
        supported = sensors
    }

    override fun onSample(sample: TelemetrySample) {
        events?.emit("obd.sample", sample.toJson())
    }

    override fun onDtcs(result: DtcResult) {
        events?.emit("obd.dtcs", result.toJson())
    }

    /** Ek olay (v1 uyumlu): `obd.dtcsError` `{ error }` */
    override fun onDtcError(message: String) {
        events?.emitText("obd.dtcsError", "error", message)
    }
}
