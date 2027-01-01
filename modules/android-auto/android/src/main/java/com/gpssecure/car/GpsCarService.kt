package com.gpssecure.car

import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.res.Configuration
import androidx.car.app.AppManager
import androidx.car.app.CarAppService
import androidx.car.app.Screen
import androidx.car.app.Session
import androidx.car.app.validation.HostValidator
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner

class GpsCarService : CarAppService() {
  override fun createHostValidator(): HostValidator =
    if (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0) {
      HostValidator.ALLOW_ALL_HOSTS_VALIDATOR
    } else {
      HostValidator.Builder(applicationContext)
        .addAllowedHosts(androidx.car.app.R.array.hosts_allowlist_sample)
        .build()
    }

  override fun onCreateSession(): Session = GpsSession()
}

class GpsSession : Session() {
  private var map: CarMap? = null

  override fun onCreateScreen(intent: Intent): Screen {
    val carMap = CarMap(carContext) { carContext.isDarkMode }
    map = carMap
    carContext.getCarService(AppManager::class.java).setSurfaceCallback(carMap)
    lifecycle.addObserver(object : DefaultLifecycleObserver {
      override fun onDestroy(owner: LifecycleOwner) {
        carMap.release()
      }
    })
    return NavigationScreen(carContext, carMap)
  }

  override fun onCarConfigurationChanged(newConfiguration: Configuration) {
    map?.applyTheme()
  }
}
