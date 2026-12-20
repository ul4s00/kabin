package app.kabin.shell

import android.service.notification.NotificationListenerService

/**
 * Bildirim dinleyicisi: kendisi bildirim işlemez; yalnızca kullanıcı "Bildirim erişimi"
 * verdiğinde MediaSessionManager'ın etkin oturumları okumasına izin sağlar.
 */
class MediaListener : NotificationListenerService() {
    override fun onListenerConnected() {
        super.onListenerConnected()
        MediaHub.attach(applicationContext)
    }

    override fun onListenerDisconnected() {
        MediaHub.detach()
        super.onListenerDisconnected()
    }
}
