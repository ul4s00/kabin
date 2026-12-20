package app.kabin.shell

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import java.util.Locale

/**
 * Konuşma: Android TextToSpeech (Türkçe) ve SpeechRecognizer.
 * Sonuçlar `speech.result` `{text}` / `speech.error` `{error}` olaylarıyla.
 * [listen] ve [release] ana iş parçacığından çağrılmalı.
 */
class SpeechHelper(private val context: Context, private val events: NativeEvents) {
    private val turkish = Locale.forLanguageTag("tr-TR")
    @Volatile private var ttsReady = false
    private var utterance = 0
    private val tts: TextToSpeech
    init {
        var created: TextToSpeech? = null
        created = TextToSpeech(context) { status ->
            // setLanguage int döndürür; Kotlin özellik sözdizimi kullanılamaz
            val lang = created?.setLanguage(turkish) ?: TextToSpeech.LANG_NOT_SUPPORTED
            ttsReady = status == TextToSpeech.SUCCESS && lang >= TextToSpeech.LANG_AVAILABLE
        }
        tts = created
    }
    private var recognizer: SpeechRecognizer? = null

    fun speak(text: String) {
        if (!ttsReady) return
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "kabin-${utterance++}")
    }

    fun listen() {
        if (!SpeechRecognizer.isRecognitionAvailable(context)) {
            events.emitText("speech.error", "error", "unavailable")
            return
        }
        val r = recognizer ?: SpeechRecognizer.createSpeechRecognizer(context).also {
            it.setRecognitionListener(listener)
            recognizer = it
        }
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "tr-TR")
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        r.cancel()
        r.startListening(intent)
    }

    fun release() {
        recognizer?.destroy()
        recognizer = null
        tts.stop()
        tts.shutdown()
    }

    private val listener = object : RecognitionListener {
        override fun onResults(results: Bundle?) {
            val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
            if (text.isNullOrBlank()) events.emitText("speech.error", "error", "no-match")
            else events.emitText("speech.result", "text", text)
        }

        override fun onError(error: Int) = events.emitText("speech.error", "error", errorName(error))
        override fun onReadyForSpeech(params: Bundle?) {}
        override fun onBeginningOfSpeech() {}
        override fun onRmsChanged(rmsdB: Float) {}
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onEndOfSpeech() {}
        override fun onPartialResults(partialResults: Bundle?) {}
        override fun onEvent(eventType: Int, params: Bundle?) {}
    }

    private fun errorName(code: Int): String = when (code) {
        SpeechRecognizer.ERROR_NO_MATCH -> "no-match"
        SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "timeout"
        SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "network"
        SpeechRecognizer.ERROR_AUDIO -> "audio"
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "permission"
        SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "busy"
        SpeechRecognizer.ERROR_SERVER -> "server"
        SpeechRecognizer.ERROR_CLIENT -> "client"
        else -> "unknown"
    }
}
