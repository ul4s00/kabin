package app.kabin.shell

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.Context
import android.os.Build
import app.kabin.obd.Json
import app.kabin.obd.ObdException
import app.kabin.obd.StreamTransport
import app.kabin.obd.Transport
import java.io.IOException
import java.util.UUID

/**
 * ELM327 adaptörüne Bluetooth Classic SPP (RFCOMM) bağlantısı. Okuma zaman aşımı
 * obd-core [StreamTransport] tarafından `available()` yoklamasıyla yapılır.
 * BLE adaptörler (ör. bazı "iOS uyumlu" modeller) bu yoldan çalışmaz.
 */
object BluetoothTransport {
    val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")

    fun isValidAddress(address: String): Boolean = BluetoothAdapter.checkBluetoothAddress(address)

    private fun adapter(context: Context): BluetoothAdapter? =
        context.getSystemService(BluetoothManager::class.java)?.adapter

    /** Eşleştirilmiş aygıtlar `[{address,name}]`; izin denetimi çağırandadır. */
    @SuppressLint("MissingPermission")
    fun bondedDevicesJson(context: Context): String {
        val devices = try {
            adapter(context)?.bondedDevices.orEmpty()
        } catch (_: SecurityException) {
            emptySet()
        }
        return devices.sortedBy { it.name ?: it.address }.joinToString(",", "[", "]") { d ->
            Json.obj {
                string("address", d.address)
                string("name", d.name ?: d.address)
            }
        }
    }

    /** Bloklar (birkaç saniye sürebilir); ObdRunner'ın iş parçacığında çağrılır. */
    @SuppressLint("MissingPermission")
    fun open(context: Context, address: String): Transport {
        if (!Permissions.hasBluetooth(context)) throw ObdException("Bluetooth izni verilmedi")
        val adapter = adapter(context) ?: throw ObdException("Bu cihazda Bluetooth yok")
        if (!adapter.isEnabled) throw ObdException("Bluetooth kapalı")
        if (!isValidAddress(address)) throw ObdException("Geçersiz adaptör adresi")
        // Arama açıksa RFCOMM bağlantısı yavaşlar. API 31+ BLUETOOTH_SCAN ister; onu istemiyoruz.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) runCatching { adapter.cancelDiscovery() }
        val device = adapter.getRemoteDevice(address)
        val socket = connect(device)
        return StreamTransport(
            input = socket.inputStream,
            output = socket.outputStream,
            onClose = { runCatching { socket.close() } },
        )
    }

    @SuppressLint("MissingPermission")
    private fun connect(device: BluetoothDevice): BluetoothSocket {
        val secure = device.createRfcommSocketToServiceRecord(SPP_UUID)
        try {
            secure.connect()
            return secure
        } catch (_: IOException) {
            runCatching { secure.close() }
        }
        // Bazı klon adaptörler güvenli (şifreli) bağlantıyı reddeder.
        val insecure = device.createInsecureRfcommSocketToServiceRecord(SPP_UUID)
        try {
            insecure.connect()
            return insecure
        } catch (e: IOException) {
            runCatching { insecure.close() }
            throw ObdException("Adaptöre bağlanılamadı (açık ve eşleştirilmiş mi?): ${e.message}", e)
        } catch (e: SecurityException) {
            runCatching { insecure.close() }
            throw ObdException("Bluetooth izni verilmedi", e)
        }
    }
}
