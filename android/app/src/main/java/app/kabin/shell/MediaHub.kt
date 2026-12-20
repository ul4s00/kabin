package app.kabin.shell

import android.content.ComponentName
import android.content.Context
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.KeyEvent
import androidx.core.app.NotificationManagerCompat
import app.kabin.obd.Json

/**
 * Etkin medya oturumu (Spotify, YouTube Music, ünitenin müzik uygulaması…) → `MediaState`.
 * Değişiklikler `media.state` olayıyla gönderilir. Bildirim erişimi yoksa durum `null`,
 * komutlar ise medya tuşu olarak gönderilir (izin gerektirmez).
 */
object MediaHub {
    const val LISTENER_SETTINGS = "android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS"

    private val main = Handler(Looper.getMainLooper())
    private var manager: MediaSessionManager? = null
    @Volatile private var controller: MediaController? = null
    @Volatile var events: NativeEvents? = null
    private var appContext: Context? = null

    private val sessionsListener = MediaSessionManager.OnActiveSessionsChangedListener { list ->
        select(list.orEmpty())
    }

    private val callback = object : MediaController.Callback() {
        override fun onPlaybackStateChanged(state: PlaybackState?) = publish()
        override fun onMetadataChanged(metadata: MediaMetadata?) = publish()
        override fun onSessionDestroyed() {
            controller?.unregisterCallback(this)
            controller = null
            publish()
        }
    }

    fun accessGranted(context: Context): Boolean =
        NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)

    /** Dinleyici bağlandığında ve etkinlik açıldığında çağrılır. İzin yoksa sessizce çıkar. */
    fun attach(context: Context) {
        main.post {
            if (manager != null) return@post
            val app = context.applicationContext
            val mgr = app.getSystemService(MediaSessionManager::class.java) ?: return@post
            val component = ComponentName(app, MediaListener::class.java)
            try {
                mgr.addOnActiveSessionsChangedListener(sessionsListener, component, main)
                manager = mgr
                appContext = app
                select(mgr.getActiveSessions(component))
            } catch (_: SecurityException) {
                // Bildirim erişimi verilmemiş
            }
        }
    }

    fun detach() {
        main.post {
            manager?.removeOnActiveSessionsChangedListener(sessionsListener)
            manager = null
            controller?.unregisterCallback(callback)
            controller = null
            publish()
        }
    }

    private fun select(list: List<MediaController>) {
        val best = list.firstOrNull { it.playbackState?.state == PlaybackState.STATE_PLAYING } ?: list.firstOrNull()
        if (best?.sessionToken != controller?.sessionToken) {
            controller?.unregisterCallback(callback)
            best?.registerCallback(callback, main)
            controller = best
        }
        publish()
    }

    private fun publish() {
        events?.emit("media.state", stateJson())
    }

    fun stateJson(): String {
        val c = controller ?: return "null"
        val meta = c.metadata
        val state = c.playbackState
        val playing = state?.state == PlaybackState.STATE_PLAYING
        var positionMs = state?.position ?: 0L
        if (state != null && playing && state.lastPositionUpdateTime > 0) {
            positionMs += ((SystemClock.elapsedRealtime() - state.lastPositionUpdateTime) * state.playbackSpeed).toLong()
        }
        val durationMs = meta?.getLong(MediaMetadata.METADATA_KEY_DURATION) ?: 0L
        return Json.obj {
            string("title", meta?.getString(MediaMetadata.METADATA_KEY_TITLE).orEmpty())
            string("artist", (meta?.getString(MediaMetadata.METADATA_KEY_ARTIST)
                ?: meta?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST)).orEmpty())
            string("source", sourceLabel(c.packageName))
            bool("playing", playing)
            number("positionS", (positionMs.coerceAtLeast(0) / 1000.0))
            number("durationS", (durationMs.coerceAtLeast(0) / 1000.0))
        }
    }

    /** `play` `pause` `next` `previous` */
    fun command(context: Context, cmd: String) {
        val c = controller
        if (c != null) {
            val t = c.transportControls
            when (cmd) {
                "play" -> t.play()
                "pause" -> t.pause()
                "next" -> t.skipToNext()
                "previous" -> t.skipToPrevious()
            }
            return
        }
        val key = when (cmd) {
            "play" -> KeyEvent.KEYCODE_MEDIA_PLAY
            "pause" -> KeyEvent.KEYCODE_MEDIA_PAUSE
            "next" -> KeyEvent.KEYCODE_MEDIA_NEXT
            "previous" -> KeyEvent.KEYCODE_MEDIA_PREVIOUS
            else -> return
        }
        val audio = context.getSystemService(AudioManager::class.java) ?: return
        audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, key))
        audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, key))
    }

    private fun sourceLabel(pkg: String): String {
        val ctx = appContext ?: return pkg
        return try {
            val pm = ctx.packageManager
            pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
        } catch (_: Exception) {
            pkg
        }
    }
}
