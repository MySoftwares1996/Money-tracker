package expo.modules.nativetools

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Which alarm-clock alarms rang, were snoozed, done or missed, kept on the phone (newest last, at most MAX) so the
 * Alarms screen can show "you snoozed 4 times this week" and the sleep log can read the wake-up time.
 * outcome: rang | snoozed | done | missed | missed-boot | wake-check
 */
object AlarmHistory {
  private const val PREFS = "mpt_alarm_history"
  private const val KEY = "h"
  private const val MAX = 300

  /** Only Alarms-screen alarms ("alarm:<id>:...", not medicine doses) are kept. */
  fun counts(taskId: String?): Boolean = taskId != null && taskId.startsWith("alarm:") && !taskId.startsWith("alarm:med-") && !taskId.startsWith("alarm:test-")

  @Synchronized fun add(ctx: Context, taskId: String?, outcome: String, label: String = "") {
    if (!counts(taskId)) return
    try {
      val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val old = try { JSONArray(p.getString(KEY, "[]")) } catch (_: Exception) { JSONArray() }
      val out = JSONArray()
      for (i in maxOf(0, old.length() - (MAX - 1)) until old.length()) out.put(old.get(i))
      val alarmId = taskId!!.split(":").getOrNull(1) ?: ""
      out.put(JSONObject().put("at", System.currentTimeMillis()).put("alarmId", alarmId).put("label", label.take(60)).put("outcome", outcome))
      p.edit().putString(KEY, out.toString()).apply()
    } catch (_: Exception) {}
  }

  @Synchronized fun get(ctx: Context): String = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]") ?: "[]"
  @Synchronized fun clear(ctx: Context) { ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(KEY).apply() }
}
