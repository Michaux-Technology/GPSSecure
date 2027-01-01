package com.gpssecure.car

import androidx.car.app.CarContext
import androidx.car.app.Screen
import androidx.car.app.model.Action
import androidx.car.app.model.ActionStrip
import androidx.car.app.model.CarIcon
import androidx.car.app.model.DateTimeWithZone
import androidx.car.app.model.Distance
import androidx.car.app.model.Template
import androidx.car.app.navigation.NavigationManager
import androidx.car.app.navigation.NavigationManagerCallback
import androidx.car.app.navigation.model.MessageInfo
import androidx.car.app.navigation.model.NavigationTemplate
import androidx.car.app.navigation.model.RoutingInfo
import androidx.car.app.navigation.model.Step
import androidx.car.app.navigation.model.TravelEstimate
import androidx.core.graphics.drawable.IconCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import java.util.TimeZone
import kotlin.math.roundToInt

class NavigationScreen(context: CarContext, private val map: CarMap) : Screen(context) {
  private var shown = ""
  private var navigating = false

  private val listener = {
    syncNavigation()
    // L'écran n'est redessiné que si ce qu'il affiche change : la position, elle, ne concerne que la carte.
    if (summary() != shown) invalidate()
  }

  init {
    lifecycle.addObserver(object : DefaultLifecycleObserver {
      override fun onCreate(owner: LifecycleOwner) {
        manager().setNavigationManagerCallback(object : NavigationManagerCallback {
          override fun onStopNavigation() {
            navigating = false
            CarState.command("stop")
          }
        })
        CarState.listen(listener)
        CarState.command("ready")
        syncNavigation()
      }

      override fun onDestroy(owner: LifecycleOwner) {
        CarState.unlisten(listener)
        if (navigating) manager().navigationEnded()
        navigating = false
        manager().clearNavigationManagerCallback()
      }
    })
  }

  private fun manager() = carContext.getCarService(NavigationManager::class.java)

  /** Android Auto doit savoir quand un guidage est en cours (musique, autres GPS). */
  private fun syncNavigation() {
    val now = CarState.state?.optBoolean("navigating") == true
    if (now == navigating) return
    navigating = now
    if (now) manager().navigationStarted() else manager().navigationEnded()
  }

  private fun summary(): String {
    val s = CarState.state ?: return "vide"
    val progress = s.optJSONObject("progress")
    return listOf(
      s.optBoolean("navigating"),
      s.optBoolean("muted"),
      s.optBoolean("hasRoute"),
      progress?.optString("instruction"),
      progress?.let { distance(it.optDouble("toNext")) },
      progress?.let { (it.optDouble("remainingS") / 60).roundToInt() },
    ).joinToString("|")
  }

  private fun distance(metres: Double): Distance {
    val m = if (metres.isFinite()) metres.coerceAtLeast(0.0) else 0.0
    return if (m < 1000) {
      Distance.create(((m / 10).roundToInt() * 10).toDouble(), Distance.UNIT_METERS)
    } else {
      Distance.create(m / 1000, Distance.UNIT_KILOMETERS_P1)
    }
  }

  private fun icon(id: Int) = CarIcon.Builder(IconCompat.createWithResource(carContext, id)).build()

  private fun button(id: Int, onClick: () -> Unit) =
    Action.Builder().setIcon(icon(id)).setOnClickListener(onClick).build()

  override fun onGetTemplate(): Template {
    shown = summary()
    val s = CarState.state
    val isNavigating = s?.optBoolean("navigating") == true
    val hasRoute = s?.optBoolean("hasRoute") == true

    val actions = ActionStrip.Builder()
      .addAction(button(R.drawable.car_search) { screenManager.push(SearchScreen(carContext)) })
      .addAction(button(if (s?.optBoolean("muted") == true) R.drawable.car_muted else R.drawable.car_sound) {
        CarState.command("mute")
      })
    if (hasRoute && !isNavigating) actions.addAction(button(R.drawable.car_start) { CarState.command("start") })
    if (hasRoute) actions.addAction(button(R.drawable.car_stop) { CarState.command("stop") })

    val builder = NavigationTemplate.Builder()
      .setActionStrip(actions.build())
      .setMapActionStrip(
        ActionStrip.Builder()
          .addAction(button(R.drawable.car_plus) { map.zoom(1.0) })
          .addAction(button(R.drawable.car_minus) { map.zoom(-1.0) })
          .addAction(button(R.drawable.car_center) { map.recenter() })
          .build(),
      )

    if (s == null) {
      builder.setNavigationInfo(MessageInfo.Builder("Ouvrez GPSSecure sur le téléphone").build())
    }
    val progress = s?.optJSONObject("progress")
    if (isNavigating && progress != null) {
      val instruction = progress.optString("instruction").ifEmpty { "Continuez" }
      builder.setNavigationInfo(
        RoutingInfo.Builder()
          .setCurrentStep(Step.Builder(instruction).build(), distance(progress.optDouble("toNext")))
          .build(),
      )
      val seconds = progress.optDouble("remainingS", 0.0).toLong().coerceAtLeast(0)
      val arrival = DateTimeWithZone.create(System.currentTimeMillis() + seconds * 1000, TimeZone.getDefault())
      builder.setDestinationTravelEstimate(
        TravelEstimate.Builder(distance(progress.optDouble("remainingM")), arrival)
          .setRemainingTimeSeconds(seconds)
          .build(),
      )
    }
    return builder.build()
  }
}
