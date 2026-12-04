package expo.modules.nativetools

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.os.Build
import org.json.JSONObject

/**
 * Books the full-screen alarms and remembers them. Android drops every alarm
 * an app booked when the phone restarts; BootReceiver calls restoreAll() so a
 * Working Dashboard due time or deadline still rings after a reboot, with the
 * app never opened.
 *
 * With exact alarms allowed it books an alarm clock (setAlarmClock): the one
 * kind Android never delays for Doze or battery saving, and the one most
 * phone makers leave alone after the app is swiped from Recents.
 */
object AlarmStore {
  private const val PREFS = "mpt_full_screen_alarms"

  private fun prefs(ctx: Context): SharedPreferences = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  /*
   * Until when the web app counts as in use (ms since epoch; 0 = not in use). The app writes it as the web
   * app's "in use" note arrives (src/RealtimeSync.js). While it is in the future, a Working Dashboard alarm
   * posts a quiet notification instead of ringing - the web app is ringing at the desk. Anything unknown
   * (never written, or the note stopped arriving) leaves it in the past, so the phone rings.
   */
  private const val WEB_ACTIVE_UNTIL = "web_active_until"
  fun setWebActiveUntil(ctx: Context, ms: Long) { prefs(ctx).edit().putLong(WEB_ACTIVE_UNTIL, ms).apply() }
  fun webInUse(ctx: Context): Boolean = System.currentTimeMillis() < prefs(ctx).getLong(WEB_ACTIVE_UNTIL, 0L)

  private fun flags(): Int = PendingIntent.FLAG_UPDATE_CURRENT or
    (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)

  fun firePendingIntent(ctx: Context, taskId: String, title: String, body: String): PendingIntent {
    val intent = Intent(ctx, AlarmReceiver::class.java).apply {
      putExtra(AlarmRingingActivity.EXTRA_TASK_ID, taskId)
      putExtra(AlarmRingingActivity.EXTRA_TITLE, title)
      putExtra(AlarmRingingActivity.EXTRA_BODY, body)
    }
    return PendingIntent.getBroadcast(ctx, taskId.hashCode(), intent, flags())
  }

  private fun book(ctx: Context, taskId: String, at: Long, title: String, body: String) {
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val pi = firePendingIntent(ctx, taskId, title, body)
    val exactOk = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()
    if (!exactOk) {
      am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
      return
    }
    // Tapping the alarm icon in the status bar opens the app.
    val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: Intent()
    val show = PendingIntent.getActivity(ctx, taskId.hashCode() xor 7, launch, flags())
    try {
      am.setAlarmClock(AlarmManager.AlarmClockInfo(at, show), pi)
    } catch (_: Exception) {
      am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
    }
  }

  fun schedule(ctx: Context, taskId: String, at: Long, title: String, body: String) {
    book(ctx, taskId, at, title, body)
    prefs(ctx).edit().putString(taskId, JSONObject().put("at", at).put("title", title).put("body", body).toString()).apply()
  }

  fun cancel(ctx: Context, taskId: String) {
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    am.cancel(firePendingIntent(ctx, taskId, "", ""))
    forget(ctx, taskId)
  }

  fun forget(ctx: Context, taskId: String) {
    prefs(ctx).edit().remove(taskId).apply()
  }

  /** Re-books every remembered alarm still ahead; ones whose time passed while the phone was off get a "Missed" notice. */
  fun restoreAll(ctx: Context) {
    val now = System.currentTimeMillis()
    val p = prefs(ctx)
    val edit = p.edit()
    for ((id, raw) in p.all) {
      if (id.startsWith("__")) continue
      try {
        val o = JSONObject(raw as String)
        val at = o.getLong("at")
        if (at <= now) {
          // Passed while the phone was off or restarting (a flat battery overnight): not rung, but not lost either -
          // a "Missed" notice for anything from the last few hours (a setting, 12 by default), then forgotten.
          val title = o.optString("title")
          if (ringMissedOnBoot(ctx) && AlarmHistory.counts(id) && now - at <= 30 * 60_000L) {
            AlarmReceiver.ringNow(ctx, id, title, o.optString("body"))      // still ringing-worthy: ring it as soon as the phone is up
          } else if (now - at <= missedHours(ctx) * 3_600_000L) {
            AlarmHistory.add(ctx, id, "missed-boot", title)
            AlarmReceiver.postMissed(ctx, id, title, o.optString("body"))
          }
          edit.remove(id); continue
        }
        book(ctx, id, at, o.optString("title"), o.optString("body"))
      } catch (_: Exception) { edit.remove(id) }
    }
    edit.apply()
  }

  /** The ringtone the app chose for alarms ("default", "chime", "bell", "ping", "drop", "alarm" or "silent"). */
  fun setSound(ctx: Context, id: String) { prefs(ctx).edit().putString("__sound", id).apply() }
  fun sound(ctx: Context): String = prefs(ctx).getString("__sound", "default") ?: "default"

  /** The ring sound of the Alarms-screen alarms only (the app sets it); to-do and medicine rings keep the one above. */
  fun setClockSound(ctx: Context, id: String) { prefs(ctx).edit().putString("__clocksound", id).apply() }
  fun clockSound(ctx: Context): String = prefs(ctx).getString("__clocksound", null) ?: sound(ctx)

  /*
   * Ringing options chosen in the app: seconds the volume takes to rise from quiet (0 = full at once), a floor for the
   * alarm volume in percent (0 = leave the volume as the person set it), and whether an unanswered alarm rings once
   * more five minutes after it gave up.
   */
  fun setOptions(ctx: Context, o: JSONObject) {
    prefs(ctx).edit()
      .putInt("__ramp", o.optInt("rampSeconds", 0).coerceIn(0, 120)).putInt("__minvol", o.optInt("minVolumePct", 50).coerceIn(0, 100))
      .putBoolean("__rering", o.optBoolean("reRing", false)).putInt("__giveup", o.optInt("giveUpMinutes", 10).coerceIn(1, 60))
      .putInt("__reringmin", o.optInt("reRingMinutes", 5).coerceIn(1, 60)).putInt("__missedh", o.optInt("missedHours", 12).coerceIn(1, 72))
      .putString("__challenge", o.optString("challenge", "none")).putBoolean("__wake", o.optBoolean("wakeCheck", false))
      .putBoolean("__bootring", o.optBoolean("ringMissedOnBoot", false))
      .putBoolean("__medchallenge", o.optBoolean("challengeMedicine", false)).apply()
  }
  /** What must be done before Done works on an Alarms-screen alarm: "none", "math" or "shake". */
  fun challenge(ctx: Context): String = prefs(ctx).getString("__challenge", "none") ?: "none"
  /** Whether the same challenge is also asked before Done works on a medicine dose alarm ("alarm:med-..."). */
  fun challengeMedicine(ctx: Context): Boolean = prefs(ctx).getBoolean("__medchallenge", false)
  fun wakeCheck(ctx: Context): Boolean = prefs(ctx).getBoolean("__wake", false)
  fun ringMissedOnBoot(ctx: Context): Boolean = prefs(ctx).getBoolean("__bootring", false)
  fun rampSeconds(ctx: Context): Int = prefs(ctx).getInt("__ramp", 0)
  fun minVolumePct(ctx: Context): Int = prefs(ctx).getInt("__minvol", 50)   // the app default: at least half volume
  fun reRing(ctx: Context): Boolean = prefs(ctx).getBoolean("__rering", false)
  fun giveUpMinutes(ctx: Context): Int = prefs(ctx).getInt("__giveup", 10)
  fun reRingMinutes(ctx: Context): Int = prefs(ctx).getInt("__reringmin", 5)
  fun missedHours(ctx: Context): Int = prefs(ctx).getInt("__missedh", 12)

  /** Ids of every alarm still booked, so the app can cancel ones it no longer wants. */
  fun ids(ctx: Context): List<String> = prefs(ctx).all.keys.filter { !it.startsWith("__") }
}
