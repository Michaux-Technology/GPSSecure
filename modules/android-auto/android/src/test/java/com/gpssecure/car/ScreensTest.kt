package com.gpssecure.car

import android.os.Looper
import androidx.car.app.navigation.model.MessageInfo
import androidx.car.app.navigation.model.NavigationTemplate
import androidx.car.app.navigation.model.RoutingInfo
import androidx.car.app.model.SearchTemplate
import androidx.car.app.testing.TestCarContext
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** La construction d'un modèle Android Auto échoue si ses règles ne sont pas respectées. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class ScreensTest {
  private val context = TestCarContext.createCarContext(ApplicationProvider.getApplicationContext())

  private fun publish(json: String) {
    CarState.publishState(json)
    shadowOf(Looper.getMainLooper()).idle()
  }

  private fun navigation() =
    NavigationScreen(context, CarMap(context) { false }).onGetTemplate() as NavigationTemplate

  @Test
  fun templatesFollowTheState() {
    assertTrue(navigation().navigationInfo is MessageInfo)

    publish("""{"navigating":false,"hasRoute":true,"muted":false}""")
    assertEquals(4, navigation().actionStrip!!.actions.size)

    publish(
      """{"navigating":true,"hasRoute":true,"muted":true,
        "progress":{"instruction":"Tournez à droite","toNext":240,"remainingM":12500,"remainingS":900}}""",
    )
    val guiding = navigation()
    assertTrue(guiding.navigationInfo is RoutingInfo)
    assertEquals(900L, guiding.destinationTravelEstimate!!.remainingTimeSeconds)
  }

  @Test
  fun searchListsRecentDestinations() {
    CarState.publishRecent("""[{"name":"Forbach","detail":"57600, France"},{"name":"","detail":""}]""")
    shadowOf(Looper.getMainLooper()).idle()
    val template = SearchScreen(context).onGetTemplate() as SearchTemplate
    assertEquals(2, template.itemList!!.items.size)
  }
}
