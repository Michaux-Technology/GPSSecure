package com.gpssecure.car

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AndroidAutoModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AndroidAuto")
    Events("onCommand")

    OnCreate {
      CarState.send = { sendEvent("onCommand", it) }
    }
    OnDestroy {
      CarState.send = null
    }

    Function("setState") { json: String -> CarState.publishState(json) }
    Function("setRoute") { json: String -> CarState.publishRoute(json) }
    Function("setResults") { json: String -> CarState.publishResults(json) }
    Function("setRecent") { json: String -> CarState.publishRecent(json) }
  }
}
