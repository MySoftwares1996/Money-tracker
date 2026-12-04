package expo.modules.nativetools

import android.app.Activity
import android.app.AlertDialog
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.text.InputType
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import kotlin.math.sqrt
import kotlin.random.Random

/**
 * What has to be done before Done works on an Alarms-screen alarm when a wake-up challenge is switched on:
 * "math" (a small sum) or "shake" (the phone shaken 20 times). The alarm keeps ringing meanwhile; Snooze is not
 * affected. Built in code like the rest of the ringing screen, so it stays one self-contained piece.
 */
object AlarmChallenge {
  private const val SHAKES = 20

  /** Runs the challenge; onSolved is called once it is. Returns false (nothing shown) for "none". */
  fun run(activity: Activity, kind: String, onSolved: () -> Unit): Boolean = when (kind) {
    "math" -> { math(activity, onSolved); true }
    "shake" -> { shake(activity, onSolved); true }
    else -> false
  }

  private fun math(activity: Activity, onSolved: () -> Unit) {
    var a = 0; var b = 0; var c = 0
    var answer = 0
    fun next() {
      a = Random.nextInt(12, 60); b = Random.nextInt(11, 40); c = Random.nextInt(2, 9)
      answer = a + b * c
    }
    next()
    val title = TextView(activity).apply { textSize = 24f; setPadding(48, 32, 48, 8) }
    val note = TextView(activity).apply { textSize = 14f; setPadding(48, 0, 48, 8); text = "Solve it to switch the alarm off." }
    val input = EditText(activity).apply { inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_SIGNED; setPadding(48, 24, 48, 24) }
    fun show() { title.text = "$a + $b × $c = ?"; input.setText(""); }
    show()
    val box = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL; addView(title); addView(input); addView(note) }
    val dialog = AlertDialog.Builder(activity).setTitle("Wake up!").setView(box).setCancelable(false)
      .setPositiveButton("Check", null).setNegativeButton("Back", null).create()
    dialog.setOnShowListener {
      dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
        if (input.text.toString().trim().toIntOrNull() == answer) { dialog.dismiss(); onSolved() }
        else { note.text = "Not right - here is another one."; next(); show() }
      }
      dialog.getButton(AlertDialog.BUTTON_NEGATIVE).setOnClickListener { dialog.dismiss() }
    }
    dialog.show()
  }

  private fun shake(activity: Activity, onSolved: () -> Unit) {
    val sm = activity.getSystemService(Activity.SENSOR_SERVICE) as SensorManager
    val accel = sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
    if (accel == null) { onSolved(); return }                        // a phone without the sensor must not trap the person
    var count = 0
    var lastShake = 0L
    val text = TextView(activity).apply { textSize = 26f; setPadding(48, 48, 48, 48); text = "Shake the phone: 0 / $SHAKES" }
    val dialog = AlertDialog.Builder(activity).setTitle("Wake up!").setView(text).setCancelable(false)
      .setNegativeButton("Back", null).create()
    val listener = object : SensorEventListener {
      override fun onSensorChanged(e: SensorEvent) {
        val g = sqrt((e.values[0] * e.values[0] + e.values[1] * e.values[1] + e.values[2] * e.values[2]).toDouble()) / SensorManager.GRAVITY_EARTH
        val now = System.currentTimeMillis()
        if (g > 2.3 && now - lastShake > 250) {
          lastShake = now
          count++
          text.text = "Shake the phone: $count / $SHAKES"
          if (count >= SHAKES) { sm.unregisterListener(this); dialog.dismiss(); onSolved() }
        }
      }
      override fun onAccuracyChanged(s: Sensor?, a: Int) {}
    }
    dialog.setOnDismissListener { sm.unregisterListener(listener) }
    dialog.show()
    sm.registerListener(listener, accel, SensorManager.SENSOR_DELAY_GAME)
  }
}
