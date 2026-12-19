package expo.modules.voicecontrol

import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class VoiceControlModule : Module() {
  private var recognizer: SpeechRecognizer? = null

  override fun definition() = ModuleDefinition {
    Name("VoiceControl")
    Events("onVoiceResult", "onVoiceError", "onVoiceState")

    AsyncFunction("startListening") { languageTag: String ->
      val context = appContext.reactContext ?: throw IllegalStateException("Android context недоступен")
      if (!SpeechRecognizer.isRecognitionAvailable(context)) {
        throw IllegalStateException("Распознавание речи недоступно на этом телефоне")
      }
      if (context.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
        throw SecurityException("Нет разрешения на микрофон")
      }

      recognizer?.destroy()
      recognizer = SpeechRecognizer.createSpeechRecognizer(context).also { speech ->
        speech.setRecognitionListener(object : RecognitionListener {
          override fun onReadyForSpeech(params: Bundle?) = sendEvent("onVoiceState", mapOf("state" to "listening"))
          override fun onBeginningOfSpeech() = sendEvent("onVoiceState", mapOf("state" to "speaking"))
          override fun onRmsChanged(rmsdB: Float) = Unit
          override fun onBufferReceived(buffer: ByteArray?) = Unit
          override fun onEndOfSpeech() = sendEvent("onVoiceState", mapOf("state" to "processing"))
          override fun onPartialResults(partialResults: Bundle?) = Unit
          override fun onEvent(eventType: Int, params: Bundle?) = Unit
          override fun onError(error: Int) {
            sendEvent("onVoiceError", mapOf("message" to errorMessage(error)))
            sendEvent("onVoiceState", mapOf("state" to "idle"))
          }
          override fun onResults(results: Bundle?) {
            val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
            if (text.isNotBlank()) sendEvent("onVoiceResult", mapOf("text" to text))
            sendEvent("onVoiceState", mapOf("state" to "idle"))
          }
        })
      }

      val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        putExtra(RecognizerIntent.EXTRA_LANGUAGE, languageTag.ifBlank { "en-US" })
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, languageTag.ifBlank { "en-US" })
        putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
        putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
      }
      recognizer?.startListening(intent)
      null
    }

    AsyncFunction("stopListening") {
      recognizer?.stopListening()
      recognizer?.destroy()
      recognizer = null
      sendEvent("onVoiceState", mapOf("state" to "idle"))
      null
    }

    OnDestroy {
      recognizer?.destroy()
      recognizer = null
    }
  }

  private fun errorMessage(error: Int): String = when (error) {
    SpeechRecognizer.ERROR_AUDIO -> "Microphone audio error"
    SpeechRecognizer.ERROR_CLIENT -> "Voice recognition client error"
    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Microphone permission is required"
    SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "Voice recognition needs a network connection"
    SpeechRecognizer.ERROR_NO_MATCH -> "I did not understand the command"
    SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "Voice recognition is busy"
    SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "No speech detected"
    else -> "Voice recognition error"
  }
}
