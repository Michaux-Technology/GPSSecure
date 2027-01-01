package com.gpssecure.speech

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.speech.RecognizerIntent
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val REQUEST = 4711

/**
 * Ouvre la boîte de dictée d'Android et ne renvoie que le texte reconnu.
 * Les autres données de la réponse (dont des objets que le pont JavaScript ne sait pas
 * convertir, ce qui faisait fermer l'application) ne sont jamais lues.
 */
class SpeechInputModule : Module() {
  private var pending: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("SpeechInput")

    AsyncFunction("recognize") { language: String, prompt: String, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null || pending != null) {
        promise.resolve(null)
        return@AsyncFunction
      }
      val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
        .putExtra(RecognizerIntent.EXTRA_PROMPT, prompt)
      pending = promise
      try {
        activity.startActivityForResult(intent, REQUEST)
      } catch (e: ActivityNotFoundException) {
        pending = null
        promise.reject("ERR_NO_SPEECH", "No speech recognizer", e)
      }
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != REQUEST) return@OnActivityResult
      val promise = pending ?: return@OnActivityResult
      pending = null
      val text = try {
        if (payload.resultCode == Activity.RESULT_OK) {
          payload.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
        } else null
      } catch (e: RuntimeException) {
        null
      }
      promise.resolve(text)
    }
  }
}
