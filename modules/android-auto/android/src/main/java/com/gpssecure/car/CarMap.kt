package com.gpssecure.car

import android.app.Presentation
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.car.app.SurfaceCallback
import androidx.car.app.SurfaceContainer
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapLibreMapOptions
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.layers.LineLayer
import org.maplibre.android.style.layers.Property
import org.maplibre.android.style.layers.PropertyFactory
import org.maplibre.android.style.layers.SymbolLayer
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.geojson.Feature
import org.maplibre.geojson.FeatureCollection
import org.maplibre.geojson.LineString
import org.maplibre.geojson.Point
import kotlin.math.roundToInt

/**
 * La carte de l'écran voiture. Android Auto ne fournit qu'une surface de dessin :
 * on y branche un écran virtuel qui affiche une carte MapLibre et les compteurs.
 */
class CarMap(private val carContext: Context, private val isDark: () -> Boolean) : SurfaceCallback {
  private var display: VirtualDisplay? = null
  private var presentation: Presentation? = null
  private var mapView: MapView? = null
  private var map: MapLibreMap? = null
  private var style: Style? = null
  private var overlay: Overlay? = null
  private var visible: Rect? = null
  private var zoomOffset = 0.0
  private val listener = { render() }

  override fun onSurfaceAvailable(container: SurfaceContainer) {
    release()
    val surface = container.surface ?: return
    val manager = carContext.getSystemService(Context.DISPLAY_SERVICE) as DisplayManager
    val virtual = manager.createVirtualDisplay(
      "gpssecure-car",
      container.width,
      container.height,
      container.dpi,
      surface,
      DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY,
    )
    display = virtual
    val screen = Presentation(carContext, virtual.display)
    presentation = screen

    MapLibre.getInstance(screen.context)
    val options = MapLibreMapOptions.createFromAttributes(screen.context)
      .textureMode(true)
      .logoEnabled(false)
      .compassEnabled(false)
    val view = MapView(screen.context, options)
    mapView = view
    val panels = Overlay(screen.context)
    overlay = panels

    val root = FrameLayout(screen.context)
    root.addView(view, FrameLayout.LayoutParams(MATCH, MATCH))
    root.addView(panels.view, FrameLayout.LayoutParams(MATCH, MATCH))
    screen.setContentView(root)
    screen.show()

    view.onCreate(null)
    view.onStart()
    view.onResume()
    view.getMapAsync {
      map = it
      applyTheme()
    }
    applyInsets(container.width, container.height)
    CarState.listen(listener)
    render()
  }

  override fun onVisibleAreaChanged(visibleArea: Rect) {
    visible = Rect(visibleArea)
    val d = display?.display ?: return
    val size = android.graphics.Point()
    @Suppress("DEPRECATION")
    d.getRealSize(size)
    applyInsets(size.x, size.y)
    render()
  }

  override fun onSurfaceDestroyed(container: SurfaceContainer) = release()

  fun release() {
    CarState.unlisten(listener)
    mapView?.let {
      it.onPause()
      it.onStop()
      it.onDestroy()
    }
    presentation?.dismiss()
    display?.release()
    mapView = null
    map = null
    style = null
    overlay = null
    presentation = null
    display = null
  }

  fun zoom(step: Double) {
    zoomOffset = (zoomOffset + step).coerceIn(-6.0, 3.0)
    render()
  }

  fun recenter() {
    zoomOffset = 0.0
    render()
  }

  /** Carte claire le jour, sombre la nuit, comme sur le téléphone. */
  fun applyTheme() {
    val target = map ?: return
    val name = if (isDark()) "dark" else "liberty"
    style = null
    target.setStyle("https://tiles.openfreemap.org/styles/$name") { loaded ->
      loaded.addSource(GeoJsonSource("car-route"))
      loaded.addSource(GeoJsonSource("car-position"))
      loaded.addImage("car-arrow", arrow())
      loaded.addLayer(
        LineLayer("car-route", "car-route").withProperties(
          PropertyFactory.lineColor("#1565C0"),
          PropertyFactory.lineWidth(9f),
          PropertyFactory.lineCap(Property.LINE_CAP_ROUND),
          PropertyFactory.lineJoin(Property.LINE_JOIN_ROUND),
        ),
      )
      loaded.addLayer(
        SymbolLayer("car-position", "car-position").withProperties(
          PropertyFactory.iconImage("car-arrow"),
          PropertyFactory.iconAllowOverlap(true),
          PropertyFactory.iconRotationAlignment(Property.ICON_ROTATION_ALIGNMENT_MAP),
          PropertyFactory.iconRotate(org.maplibre.android.style.expressions.Expression.get("heading")),
        ),
      )
      style = loaded
      render()
    }
  }

  private fun applyInsets(width: Int, height: Int) {
    val area = visible ?: Rect(0, 0, width, height)
    overlay?.view?.setPadding(area.left, area.top, width - area.right, height - area.bottom)
  }

  private fun render() {
    val state = CarState.state
    overlay?.show(state)
    val target = map ?: return
    val loaded = style ?: return

    val line = CarState.route
    val points = (0 until line.length()).map {
      val p = line.getJSONArray(it)
      Point.fromLngLat(p.getDouble(0), p.getDouble(1))
    }
    loaded.getSourceAs<GeoJsonSource>("car-route")?.setGeoJson(
      if (points.size > 1) FeatureCollection.fromFeature(Feature.fromGeometry(LineString.fromLngLats(points)))
      else FeatureCollection.fromFeatures(emptyArray<Feature>()),
    )

    val position = state?.optJSONArray("position") ?: return
    val lon = position.getDouble(0)
    val lat = position.getDouble(1)
    val heading = state.optDouble("heading", 0.0)
    val car = Feature.fromGeometry(Point.fromLngLat(lon, lat))
    car.addNumberProperty("heading", heading)
    loaded.getSourceAs<GeoJsonSource>("car-position")?.setGeoJson(car)

    val speed = state.optDouble("speed", 0.0)
    val zoom = (if (speed > 90) 14.5 else if (speed > 55) 15.5 else 16.5) + zoomOffset
    val view = overlay?.view
    // La voiture est placée dans le tiers bas de la partie visible, pour voir loin devant.
    val top = view?.paddingTop ?: 0
    val bottom = view?.paddingBottom ?: 0
    val height = view?.height ?: 0
    val camera = CameraPosition.Builder()
      .target(LatLng(lat, lon))
      .zoom(zoom)
      .bearing(heading)
      .tilt(45.0)
      .padding(
        (view?.paddingLeft ?: 0).toDouble(),
        top + (height - top - bottom) * 0.4,
        (view?.paddingRight ?: 0).toDouble(),
        bottom.toDouble(),
      )
      .build()
    target.easeCamera(CameraUpdateFactory.newCameraPosition(camera), 900)
  }

  /** Flèche de position, pointe vers le haut. */
  private fun arrow(): Bitmap {
    val size = (48 * carContext.resources.displayMetrics.density).roundToInt()
    val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val s = size.toFloat()
    val path = Path().apply {
      moveTo(s * 0.5f, s * 0.08f)
      lineTo(s * 0.85f, s * 0.9f)
      lineTo(s * 0.5f, s * 0.7f)
      lineTo(s * 0.15f, s * 0.9f)
      close()
    }
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    paint.color = Color.parseColor("#1565C0")
    canvas.drawPath(path, paint)
    paint.style = Paint.Style.STROKE
    paint.strokeWidth = s * 0.07f
    paint.color = Color.WHITE
    canvas.drawPath(path, paint)
    return bitmap
  }

  private companion object {
    const val MATCH = ViewGroup.LayoutParams.MATCH_PARENT
  }
}

/** Vitesse, limite et alerte, posées en bas à gauche de la carte. */
class Overlay(private val context: Context) {
  private val speed = circle(30f, 92)
  private val limit = circle(24f, 68)
  private val alert = TextView(context).apply {
    setTextColor(Color.WHITE)
    setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
    setTypeface(typeface, Typeface.BOLD)
    setPadding(dp(14), dp(8), dp(14), dp(8))
    visibility = View.GONE
  }

  val view = FrameLayout(context)

  init {
    val row = LinearLayout(context).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.BOTTOM
      addView(speed)
      addView(limit, LinearLayout.LayoutParams(dp(68), dp(68)).apply { marginStart = dp(8) })
    }
    val column = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      addView(alert, LinearLayout.LayoutParams(-2, -2).apply { bottomMargin = dp(8) })
      addView(row)
    }
    view.addView(
      column,
      FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM or Gravity.START).apply { setMargins(dp(12), dp(12), dp(12), dp(12)) },
    )
    show(null)
  }

  fun show(state: org.json.JSONObject?) {
    val kmh = state?.takeIf { !it.isNull("speed") }?.optDouble("speed")
    val level = state?.optString("level")
    speed.text = kmh?.roundToInt()?.toString() ?: "–"
    speed.background = oval(
      when (level) {
        "alarm" -> "#D32F2F"
        "over" -> "#EF6C00"
        else -> "#1C222D"
      },
    )

    val unlimited = state?.optBoolean("unlimited") == true
    val max = state?.takeIf { !it.isNull("limit") }?.optInt("limit")
    limit.visibility = if (state?.optString("mode", "car") != "car") View.GONE else View.VISIBLE
    limit.text = if (unlimited) "∞" else max?.toString() ?: "?"
    limit.setTextColor(Color.BLACK)
    limit.background = oval("#FFFFFF").apply { setStroke(dp(7), Color.parseColor(if (unlimited) "#777777" else "#D32F2F")) }

    val message = state?.optString("alert").orEmpty()
    alert.text = message
    alert.visibility = if (message.isEmpty()) View.GONE else View.VISIBLE
    alert.background = GradientDrawable().apply {
      cornerRadius = dp(10).toFloat()
      setColor(Color.parseColor("#D32F2F"))
    }
  }

  private fun circle(textSize: Float, size: Int) = TextView(context).apply {
    setTextColor(Color.WHITE)
    setTextSize(TypedValue.COMPLEX_UNIT_SP, textSize)
    setTypeface(typeface, Typeface.BOLD)
    gravity = Gravity.CENTER
    layoutParams = LinearLayout.LayoutParams(dp(size), dp(size))
  }

  private fun oval(color: String) = GradientDrawable().apply {
    shape = GradientDrawable.OVAL
    setColor(Color.parseColor(color))
  }

  private fun dp(value: Int) = (value * context.resources.displayMetrics.density).roundToInt()
}
