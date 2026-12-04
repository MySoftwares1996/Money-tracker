package expo.modules.nativetools

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * A short diary of what the alarm did (fired, which sound played, why a sound failed), kept on the phone so a silent
 * alarm can be explained afterwards. Newest last, at most MAX entries; shown in the Alarms screen.
 */
object AlarmLog {
  private const val PREFS = "mpt_alarm_log"
  private const val KEY = "log"
  private const val MAX = 40

  @Synchronized fun add(ctx: Context, message: String) {
    try {
      val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val old = try { JSONArray(p.getString(KEY, "[]")) } catch (_: Exception) { JSONArray() }
      val out = JSONArray()
      val from = maxOf(0, old.length() - (MAX - 1))
      for (i in from until old.length()) out.put(old.get(i))
      out.put(JSONObject().put("at", System.currentTimeMillis()).put("msg", message.take(200)))
      p.edit().putString(KEY, out.toString()).apply()
    } catch (_: Exception) {}
  }

  @Synchronized fun get(ctx: Context): String =
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]") ?: "[]"

  @Synchronized fun clear(ctx: Context) {
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(KEY).apply()
  }
}
