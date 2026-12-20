package app.kabin.shell

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import app.kabin.obd.ConnectionState
import app.kabin.obd.ConnectionStatus
import app.kabin.obd.ObdRunner

/**
 * Ön plan servisi: OBD bağlantısı arayüz kapalıyken de (ör. navigasyon tam ekranken) sürer.
 * Tür: connectedDevice (Android 14: FOREGROUND_SERVICE_CONNECTED_DEVICE + BLUETOOTH_CONNECT).
 * Adaptöre giden her komut obd-core'daki salt-okunur kilitten geçer.
 */
class ObdService : Service() {
    private var runner: ObdRunner? = null
    private var worker: Thread? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (!enterForeground()) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (intent?.action == ACTION_RESTART) stopRunner()
        if (worker?.isAlive == true) return START_STICKY

        val address = Prefs.obdAddress(this)
        if (address == null) {
            ObdHub.onStatus(ConnectionStatus(ConnectionState.ERROR, "OBD adaptörü seçilmedi"))
            stopSelf()
            return START_NOT_STICKY
        }
        val app = applicationContext
        val r = ObdRunner(connect = { BluetoothTransport.open(app, address) }, listener = ObdHub)
        runner = r
        ObdHub.runner = r
        ObdHub.statusObserver = ::updateNotification
        worker = Thread({ r.run() }, "kabin-obd").apply {
            isDaemon = true
            start()
        }
        return START_STICKY
    }

    override fun onDestroy() {
        stopRunner()
        ObdHub.statusObserver = null
        super.onDestroy()
    }

    private fun stopRunner() {
        runner?.stop()
        worker?.interrupt()
        if (ObdHub.runner === runner) ObdHub.runner = null
        runner = null
        worker = null
    }

    /** startForegroundService'ten sonra 5 sn içinde çağrılmalı. Başarısızsa false. */
    private fun enterForeground(): Boolean {
        ensureChannel()
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE
        } else {
            0
        }
        return try {
            ServiceCompat.startForeground(this, NOTIFICATION_ID, buildNotification(getString(R.string.obd_state_connecting)), type)
            true
        } catch (e: RuntimeException) {
            // Android 12+: arka plandan başlatma yasağı; Android 14: tür izni/ön koşul eksik
            ObdHub.onStatus(ConnectionStatus(ConnectionState.ERROR, "Ön plan servisi başlatılamadı: ${e.javaClass.simpleName}"))
            false
        }
    }

    private fun updateNotification(status: ConnectionStatus) {
        val text = when (status.state) {
            ConnectionState.CONNECTING -> getString(R.string.obd_state_connecting)
            ConnectionState.CONNECTED -> getString(R.string.obd_state_connected)
            ConnectionState.DISCONNECTED -> getString(R.string.obd_state_disconnected)
            ConnectionState.ERROR -> getString(R.string.obd_state_error, status.detail ?: "")
        }
        val nm = getSystemService(NotificationManager::class.java) ?: return
        runCatching { nm.notify(NOTIFICATION_ID, buildNotification(text)) }
    }

    private fun buildNotification(text: String): Notification {
        val open = PendingIntent.getActivity(
            this, 0,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
            .setContentTitle(getString(R.string.obd_notification_title))
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(open)
            .build()
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = getSystemService(NotificationManager::class.java) ?: return
        val channel = NotificationChannel(CHANNEL_ID, getString(R.string.obd_channel_name), NotificationManager.IMPORTANCE_LOW)
        channel.description = getString(R.string.obd_channel_description)
        nm.createNotificationChannel(channel)
    }

    companion object {
        private const val CHANNEL_ID = "obd"
        private const val NOTIFICATION_ID = 1001
        private const val ACTION_START = "app.kabin.shell.OBD_START"
        private const val ACTION_RESTART = "app.kabin.shell.OBD_RESTART"

        fun start(context: Context) = send(context, ACTION_START)

        fun restart(context: Context) = send(context, ACTION_RESTART)

        fun stop(context: Context) {
            context.stopService(Intent(context, ObdService::class.java))
        }

        private fun send(context: Context, action: String) {
            val intent = Intent(context, ObdService::class.java).setAction(action)
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent)
                else context.startService(intent)
            } catch (e: RuntimeException) {
                ObdHub.onStatus(ConnectionStatus(ConnectionState.ERROR, "Servis başlatılamadı: ${e.javaClass.simpleName}"))
            }
        }
    }
}
