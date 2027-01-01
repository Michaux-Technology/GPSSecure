package com.gpssecure.car

import androidx.car.app.CarContext
import androidx.car.app.Screen
import androidx.car.app.model.Action
import androidx.car.app.model.ItemList
import androidx.car.app.model.Row
import androidx.car.app.model.Template
import androidx.car.app.model.SearchTemplate
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner

/** Saisie au clavier de la voiture (ou à la voix) ; la recherche est faite par l'application. */
class SearchScreen(context: CarContext) : Screen(context) {
  private var searched = false
  private var waiting = false
  private var last = CarState.results

  private val listener = {
    if (CarState.results !== last) {
      last = CarState.results
      waiting = false
      invalidate()
    }
  }

  init {
    lifecycle.addObserver(object : DefaultLifecycleObserver {
      override fun onCreate(owner: LifecycleOwner) = CarState.listen(listener)
      override fun onDestroy(owner: LifecycleOwner) = CarState.unlisten(listener)
    })
  }

  override fun onGetTemplate(): Template {
    val callback = object : SearchTemplate.SearchCallback {
      override fun onSearchSubmitted(searchText: String) {
        if (searchText.isBlank()) return
        searched = true
        waiting = true
        CarState.command("search", text = searchText)
        invalidate()
      }
    }
    val builder = SearchTemplate.Builder(callback)
      .setHeaderAction(Action.BACK)
      .setSearchHint("Où allez-vous ?")
      .setShowKeyboardByDefault(false)

    if (waiting) return builder.setLoading(true).build()

    val results = if (searched) CarState.results else CarState.recent
    val items = ItemList.Builder().setNoItemsMessage(if (searched) "Aucun résultat" else "Aucune destination récente")
    results.take(6).forEachIndexed { index, result ->
      val row = Row.Builder().setTitle(result.name.ifBlank { "Lieu" })
      if (result.detail.isNotBlank()) row.addText(result.detail)
      row.setOnClickListener {
        CarState.command(if (searched) "go" else "goRecent", index = index)
        screenManager.popToRoot()
      }
      items.addItem(row.build())
    }
    return builder.setItemList(items.build()).build()
  }
}
