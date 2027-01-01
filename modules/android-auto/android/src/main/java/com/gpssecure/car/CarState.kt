package com.gpssecure.car

import android.os.Handler
import android.os.Looper
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.CopyOnWriteArraySet

/** Résultat de recherche proposé sur l'écran de la voiture. */
data class Result(val name: String, val detail: String)

/**
 * Lien entre l'application (JavaScript) et les écrans de la voiture, dans le même processus.
 * L'application publie son état ; la voiture renvoie des commandes.
 */
object CarState {
  private val main = Handler(Looper.getMainLooper())
  private val listeners = CopyOnWriteArraySet<() -> Unit>()

  /** Null tant que l'application du téléphone n'a rien publié. */
  var state: JSONObject? = null
    private set
  var route: JSONArray = JSONArray()
    private set
  var results: List<Result> = emptyList()
    private set
  var recent: List<Result> = emptyList()
    private set

  var send: ((Map<String, Any?>) -> Unit)? = null

  fun publishState(json: String) = change { state = JSONObject(json) }

  fun publishRoute(json: String) = change { route = JSONArray(json) }

  fun publishResults(json: String) = change { results = parse(json) }

  fun publishRecent(json: String) = change { recent = parse(json) }

  fun command(type: String, text: String? = null, index: Int? = null) {
    send?.invoke(mapOf("type" to type, "text" to text, "index" to index))
  }

  fun listen(listener: () -> Unit) {
    listeners.add(listener)
  }

  fun unlisten(listener: () -> Unit) {
    listeners.remove(listener)
  }

  private fun change(update: () -> Unit) {
    main.post {
      update()
      listeners.forEach { it() }
    }
  }

  private fun parse(json: String): List<Result> {
    val list = JSONArray(json)
    return (0 until list.length()).map {
      val item = list.getJSONObject(it)
      Result(item.getString("name"), item.optString("detail"))
    }
  }
}
