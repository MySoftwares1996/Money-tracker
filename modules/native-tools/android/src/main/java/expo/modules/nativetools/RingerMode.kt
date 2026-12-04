package expo.modules.nativetools

import android.content.Context
import android.media.AudioManager

/**
 * The phone's own ringer switch: Normal (sound), Vibrate (vibration only) or Silent (nothing). The app follows it: a ringing alarm,
 * a timer and the reminders make no sound when the phone is on Vibrate or Silent, and no vibration at all when it is on Silent.
 */
object RingerMode {
  const val NORMAL = "normal"
  const val VIBRATE = "vibrate"
  const val SILENT = "silent"

  fun of(ctx: Context): String = try {
    when ((ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager).ringerMode) {
      AudioManager.RINGER_MODE_SILENT -> SILENT
      AudioManager.RINGER_MODE_VIBRATE -> VIBRATE
      else -> NORMAL
    }
  } catch (_: Exception) { NORMAL }

  fun soundAllowed(ctx: Context) = of(ctx) == NORMAL
  fun vibrationAllowed(ctx: Context) = of(ctx) != SILENT
}
