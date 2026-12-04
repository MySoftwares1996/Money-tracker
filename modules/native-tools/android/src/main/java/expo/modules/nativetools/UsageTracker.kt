package expo.modules.nativetools

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

/**
 * Screen time from Android's usage access (the same data as the phone's own Digital Wellbeing): how long each app was on
 * screen, how long the screen was on, how many times the phone was picked up and unlocked, and the time in each hour.
 * Everything stays on the phone. The person grants "Usage access" to the app in Android's settings (the app cannot grant it
 * itself); until then hasAccess() is false and read() gives nothing.
 */
object UsageTracker {
  // UsageEvents.Event types by number, so this compiles whatever the SDK level: 15 screen on, 16 screen off, 18 unlocked.
  private const val SCREEN_ON = 15
  private const val SCREEN_OFF = 16
  private const val KEYGUARD_HIDDEN = 18
  private const val MAX_APPS = 60
  private val SKIP = setOf("com.android.systemui", "android")

  @Suppress("DEPRECATION")
  private fun opMode(ctx: Context, ops: AppOpsManager): Int =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
    else ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)

  fun hasAccess(ctx: Context): Boolean {
    return try {
      val ops = ctx.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
      opMode(ctx, ops) == AppOpsManager.MODE_ALLOWED
    } catch (_: Exception) { false }
  }

  /** Opens Android's "Usage access" page, straight to this app where the phone supports it. */
  fun openSettings(ctx: Context): Boolean {
    return try {
      val direct = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS, Uri.parse("package:" + ctx.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try { ctx.startActivity(direct) } catch (_: Exception) { ctx.startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
      true
    } catch (_: Exception) { false }
  }

  private fun labelOf(ctx: Context, pkg: String): Pair<String, Int> {
    return try {
      val pm = ctx.packageManager
      val info = pm.getApplicationInfo(pkg, 0)
      val cat = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) info.category else -1
      Pair(pm.getApplicationLabel(info).toString(), cat)
    } catch (_: Exception) {
      Pair(pkg.substringAfterLast('.').replaceFirstChar { it.uppercase() }, -1)
    }
  }

  /** Adds the time between a and b to each hour of the day it falls in. */
  private fun spreadHours(hours: LongArray, a: Long, b: Long) {
    val cal = Calendar.getInstance()
    var t = a
    while (t < b) {
      cal.timeInMillis = t
      val hour = cal.get(Calendar.HOUR_OF_DAY)
      cal.set(Calendar.MINUTE, 0); cal.set(Calendar.SECOND, 0); cal.set(Calendar.MILLISECOND, 0)
      cal.add(Calendar.HOUR_OF_DAY, 1)
      val end = minOf(b, cal.timeInMillis)
      hours[hour] += end - t
      t = end
    }
  }

  /** One window's usage, as JSON: { apps: [{ pkg, label, ms, cat }], screenMs, unlocks, pickups, hours: [24 ms] }. */
  fun read(ctx: Context, from: Long, to: Long): String {
    val out = JSONObject()
    if (!hasAccess(ctx) || to <= from) {
      return out.put("apps", JSONArray()).put("screenMs", 0).put("unlocks", 0).put("pickups", 0).put("hours", JSONArray()).toString()
    }
    val usm = ctx.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val events = usm.queryEvents(from, to)
    val e = UsageEvents.Event()
    val started = HashMap<String, Long>()
    val total = HashMap<String, Long>()
    val hours = LongArray(24)
    var screenOn = false
    var screenSince = 0L
    var screenMs = 0L
    var unlocks = 0
    var pickups = 0

    fun add(pkg: String, a: Long, b: Long) {
      if (b <= a) return
      total[pkg] = (total[pkg] ?: 0L) + (b - a)
      spreadHours(hours, a, b)
    }

    while (events.hasNextEvent()) {
      events.getNextEvent(e)
      val pkg = e.packageName ?: ""
      when (e.eventType) {
        UsageEvents.Event.ACTIVITY_RESUMED -> if (pkg.isNotEmpty() && pkg !in SKIP) started[pkg] = e.timeStamp
        UsageEvents.Event.ACTIVITY_PAUSED, UsageEvents.Event.ACTIVITY_STOPPED -> {
          val s = started.remove(pkg)
          if (s != null) add(pkg, s, e.timeStamp)
        }
        SCREEN_ON -> { screenOn = true; screenSince = e.timeStamp; pickups++ }
        SCREEN_OFF -> {
          if (screenOn) screenMs += e.timeStamp - screenSince
          screenOn = false
          for ((p, s) in started) add(p, s, e.timeStamp)
          started.clear()
        }
        KEYGUARD_HIDDEN -> unlocks++
      }
    }
    val end = minOf(to, System.currentTimeMillis())
    for ((p, s) in started) add(p, s, end)
    if (screenOn && end > screenSince) screenMs += end - screenSince

    val apps = JSONArray()
    total.entries.filter { it.value >= 1000L }.sortedByDescending { it.value }.take(MAX_APPS).forEach { (pkg, ms) ->
      val (label, cat) = labelOf(ctx, pkg)
      apps.put(JSONObject().put("pkg", pkg).put("label", label).put("ms", ms).put("cat", cat))
    }
    val h = JSONArray()
    for (v in hours) h.put(v)
    return out.put("apps", apps).put("screenMs", screenMs).put("unlocks", unlocks).put("pickups", pickups).put("hours", h).toString()
  }
}
