package expo.modules.nativetools

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorManager
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

/**
 * The sitting alert: "you have not walked for N minutes". TrackerService already listens to the step counter all day, so
 * this adds no sensor and no wake lock. Two moments matter:
 *
 *  - every step event calls onSteps(): a "walk" is at least WALK_STEPS (20) steps inside one WALK_WINDOW_MS (60 s) window,
 *    so a single twitch or a trip to the next room does not reset the clock. A walk sets lastWalkAt.
 *  - the service's 2-minute heartbeat calls tick(): it asks shouldFire() and, if true, rings or notifies.
 *
 * The decision (shouldFire, nextCheckAt, burst, inWindow, inQuiet) is pure: numbers in, answer out, no Android classes.
 * Everything else here only stores settings and state in SharedPreferences ("mpt_sitting") and posts the alert.
 * The settings come from the app through configure() (setSittingAlert); the state is read by stateJson() (getSittingState).
 */
object SittingAlert {
  const val PREFS = "mpt_sitting"
  const val KEY_CONFIG = "cfg"                  // the settings JSON exactly as the app sent it
  const val KEY_LAST_WALK = "last_walk_at"      // wall time of the last walk (see onSteps)
  const val KEY_BURST_AT = "burst_at"           // start of the 60 s step window being counted
  const val KEY_BURST_STEPS = "burst_steps"     // steps counted in that window
  const val KEY_OBSERVE_SINCE = "observe_since" // when the service started observing (a fresh start never fires at once)
  const val KEY_SKIPPED_UNTIL = "skipped_until" // "Skip until tomorrow": next local midnight
  const val KEY_SNOOZE_UNTIL = "snooze_until"   // a snoozed alert is held until its alarm rings
  const val KEY_LAST_FIRE = "last_fire_at"
  const val KEY_EPISODE = "episode_fires"       // alerts since the last walk (1 = the first, the rest are repeats)
  const val KEY_FIRED_DAY = "fired_day"
  const val KEY_FIRED_TODAY = "fired_today"

  const val WALK_STEPS = 20
  const val WALK_WINDOW_MS = 60_000L
  const val MAX_PER_DAY = 12                    // a safety cap, whatever the repeat settings say
  const val NOTIF_ID = 4730
  const val CHANNEL = "mpt_sitting"

  data class Config(
    val enabled: Boolean, val afterMin: Int, val fromMin: Int, val toMin: Int, val days: Set<Int>,
    val repeatEveryMin: Int, val maxRepeats: Int, val mode: String, val title: String, val body: String,
    val snoozeMin: Int, val quietFrom: Int, val quietTo: Int,          // quietFrom < 0 = no quiet hours
    val silentUntil: Long = 0L,                                         // "Silent today" in the Walking tool: no alert before this time
  )

  data class State(
    val lastWalkAt: Long, val observeSince: Long, val skippedUntil: Long, val snoozeUntil: Long,
    val lastFireAt: Long, val episodeFires: Int, val firedToday: Int,
  )

  /* ---------- pure decisions ---------- */

  /** Minutes after midnight inside [from, to]; from > to means a window that runs past midnight. */
  fun inWindow(minute: Int, from: Int, to: Int): Boolean =
    if (from <= to) minute in from..to else (minute >= from || minute <= to)

  /** Quiet hours from (included) to to (excluded); from == to, or from < 0, means none. May run past midnight. */
  fun inQuiet(minute: Int, from: Int, to: Int): Boolean {
    if (from < 0 || to < 0 || from == to) return false
    return if (from < to) (minute >= from && minute < to) else (minute >= from || minute < to)
  }

  /** The step window after one more step event: (window start, steps in it). A window older than WALK_WINDOW_MS starts afresh. */
  fun burst(prevAt: Long, prevSteps: Int, at: Long, delta: Int): Pair<Long, Int> =
    if (prevAt <= 0L || at < prevAt || at - prevAt > WALK_WINDOW_MS) Pair(at, delta) else Pair(prevAt, prevSteps + delta)

  fun isWalk(stepsInWindow: Int): Boolean = stepsInWindow >= WALK_STEPS

  /** The moment sitting is counted from: the last walk, the start of observing, or the start of today's window, whichever is latest. */
  fun idleSince(lastWalkAt: Long, observeSince: Long, windowStart: Long): Long = maxOf(lastWalkAt, observeSince, windowStart)

  /** Whether an alert is due now. `windowDow` is the weekday (0 = Sunday) of the day the active window started on. */
  fun shouldFire(cfg: Config, st: State, now: Long, minute: Int, windowDow: Int, windowStart: Long): Boolean {
    if (!cfg.enabled) return false
    if (!inWindow(minute, cfg.fromMin, cfg.toMin)) return false
    if (!cfg.days.contains(windowDow)) return false
    if (inQuiet(minute, cfg.quietFrom, cfg.quietTo)) return false
    if (now < cfg.silentUntil) return false
    if (now < st.skippedUntil || now < st.snoozeUntil) return false
    if (st.firedToday >= MAX_PER_DAY) return false
    if (now - idleSince(st.lastWalkAt, st.observeSince, windowStart) < cfg.afterMin * 60_000L) return false
    if (st.episodeFires > 0) {
      if (cfg.repeatEveryMin <= 0 || st.episodeFires > cfg.maxRepeats) return false
      if (now - st.lastFireAt < cfg.repeatEveryMin * 60_000L) return false
    }
    return true
  }

  /** The earliest time the idle and repeat rules allow the next alert (window, days and quiet hours may defer it further); 0 = none due. */
  fun nextCheckAt(cfg: Config, st: State, windowStart: Long): Long {
    if (!cfg.enabled) return 0L
    var t = idleSince(st.lastWalkAt, st.observeSince, windowStart) + cfg.afterMin * 60_000L
    if (st.episodeFires > 0) {
      if (cfg.repeatEveryMin <= 0 || st.episodeFires > cfg.maxRepeats) return 0L
      t = maxOf(t, st.lastFireAt + cfg.repeatEveryMin * 60_000L)
    }
    return maxOf(t, st.skippedUntil, st.snoozeUntil)
  }

  /** The most recent moment at or before `now` that was `fromMin` minutes after local midnight. */
  fun windowStart(now: Long, fromMin: Int): Long {
    val cal = java.util.Calendar.getInstance()
    cal.timeInMillis = now
    cal.set(java.util.Calendar.HOUR_OF_DAY, fromMin / 60); cal.set(java.util.Calendar.MINUTE, fromMin % 60)
    cal.set(java.util.Calendar.SECOND, 0); cal.set(java.util.Calendar.MILLISECOND, 0)
    if (cal.timeInMillis > now) cal.add(java.util.Calendar.DAY_OF_MONTH, -1)
    return cal.timeInMillis
  }

  /** 0 = Sunday .. 6 = Saturday, local time. */
  fun weekdayOf(ms: Long): Int {
    val cal = java.util.Calendar.getInstance()
    cal.timeInMillis = ms
    return cal.get(java.util.Calendar.DAY_OF_WEEK) - 1
  }

  fun minuteOfDay(ms: Long): Int {
    val cal = java.util.Calendar.getInstance()
    cal.timeInMillis = ms
    return cal.get(java.util.Calendar.HOUR_OF_DAY) * 60 + cal.get(java.util.Calendar.MINUTE)
  }

  /** The next local midnight after `now`. */
  fun nextMidnight(now: Long): Long {
    val cal = java.util.Calendar.getInstance()
    cal.timeInMillis = now
    cal.set(java.util.Calendar.HOUR_OF_DAY, 0); cal.set(java.util.Calendar.MINUTE, 0)
    cal.set(java.util.Calendar.SECOND, 0); cal.set(java.util.Calendar.MILLISECOND, 0)
    cal.add(java.util.Calendar.DAY_OF_MONTH, 1)
    return cal.timeInMillis
  }

  private fun dayKey(ms: Long): String = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(java.util.Date(ms))

  /* ---------- settings and state ---------- */

  private fun prefs(ctx: Context): SharedPreferences = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  /** Reads the settings the app sent; values are clamped again here so a bad file cannot make it fire constantly. */
  fun parse(raw: String?): Config? {
    if (raw.isNullOrEmpty()) return null
    return try {
      val o = JSONObject(raw)
      val days = HashSet<Int>()
      val arr: JSONArray? = o.optJSONArray("days")
      if (arr == null) { for (d in 1..5) days.add(d) }
      else for (i in 0 until arr.length()) { val d = arr.optInt(i, -1); if (d in 0..6) days.add(d) }
      val quiet = o.optJSONObject("quiet")
      Config(
        enabled = o.optBoolean("enabled", false),
        afterMin = o.optInt("afterMin", 60).coerceIn(5, 240),
        fromMin = o.optInt("fromMin", 540).coerceIn(0, 1439),
        toMin = o.optInt("toMin", 1080).coerceIn(0, 1439),
        days = days,
        repeatEveryMin = o.optInt("repeatEveryMin", 0).coerceIn(0, 240),
        maxRepeats = o.optInt("maxRepeats", 0).coerceIn(0, 5),
        mode = if (o.optString("mode", "alarm") == "notification") "notification" else "alarm",
        title = o.optString("title", "").trim().take(80),
        body = o.optString("body", "").trim().take(200),
        snoozeMin = o.optInt("snoozeMin", 10).coerceIn(5, 60),
        quietFrom = if (quiet != null) quiet.optInt("fromMin", -1).coerceIn(-1, 1439) else -1,
        quietTo = if (quiet != null) quiet.optInt("toMin", -1).coerceIn(-1, 1439) else -1,
        silentUntil = o.optLong("silentUntil", 0L).coerceAtLeast(0L),
      )
    } catch (_: Exception) { null }
  }

  fun load(ctx: Context): Config? = parse(prefs(ctx).getString(KEY_CONFIG, null))

  fun state(ctx: Context, now: Long = System.currentTimeMillis()): State {
    val p = prefs(ctx)
    return State(
      lastWalkAt = p.getLong(KEY_LAST_WALK, 0L), observeSince = p.getLong(KEY_OBSERVE_SINCE, 0L),
      skippedUntil = p.getLong(KEY_SKIPPED_UNTIL, 0L), snoozeUntil = p.getLong(KEY_SNOOZE_UNTIL, 0L),
      lastFireAt = p.getLong(KEY_LAST_FIRE, 0L), episodeFires = p.getInt(KEY_EPISODE, 0),
      firedToday = if (p.getString(KEY_FIRED_DAY, "") == dayKey(now)) p.getInt(KEY_FIRED_TODAY, 0) else 0,
    )
  }

  fun hasStepSensor(ctx: Context): Boolean = try {
    (ctx.getSystemService(Context.SENSOR_SERVICE) as SensorManager).getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null
  } catch (_: Exception) { false }

  private fun hasActivityPermission(ctx: Context): Boolean =
    Build.VERSION.SDK_INT < 29 || ctx.checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED

  /** setSittingAlert: stores the settings. False on a phone without a step counter (nothing can be observed there). */
  fun configure(ctx: Context, json: String): Boolean {
    if (!hasStepSensor(ctx)) return false
    val cfg = parse(json) ?: return false
    val p = prefs(ctx)
    val wasOn = load(ctx)?.enabled == true
    val e = p.edit().putString(KEY_CONFIG, json)
    // Switching on starts observing from now, so the first alert comes a full afterMin later.
    if (cfg.enabled && !wasOn) e.putLong(KEY_OBSERVE_SINCE, System.currentTimeMillis()).putInt(KEY_EPISODE, 0)
    e.apply()
    if (!cfg.enabled) clearNotice(ctx)
    return true
  }

  /** getSittingState: JSON for the settings screen. */
  fun stateJson(ctx: Context): String {
    val now = System.currentTimeMillis()
    if (!hasStepSensor(ctx)) return JSONObject().put("available", false).toString()
    val cfg = load(ctx)
    val st = state(ctx, now)
    val next = if (cfg == null) 0L else nextCheckAt(cfg, st, windowStart(now, cfg.fromMin))
    return JSONObject()
      .put("available", true).put("enabled", cfg?.enabled == true)
      .put("running", ctx.getSharedPreferences(TrackerService.PREFS, Context.MODE_PRIVATE).getBoolean(TrackerService.KEY_RUNNING, false))
      .put("lastStepAt", st.lastWalkAt).put("nextCheckAt", next)
      .put("skippedUntil", if (st.skippedUntil > now) st.skippedUntil else 0L)
      .put("firedToday", st.firedToday).toString()
  }

  /* ---------- events ---------- */

  /** Called by TrackerService when the observing starts (service start). */
  fun observeNow(ctx: Context) { prefs(ctx).edit().putLong(KEY_OBSERVE_SINCE, System.currentTimeMillis()).apply() }

  /** Called by TrackerService for every step event that added `delta` >= 1 steps taken at `at`. */
  fun onSteps(ctx: Context, delta: Int, at: Long) {
    if (delta < 1) return
    val p = prefs(ctx)
    val when0 = minOf(at, System.currentTimeMillis())
    val (startAt, n) = burst(p.getLong(KEY_BURST_AT, 0L), p.getInt(KEY_BURST_STEPS, 0), when0, delta)
    val e = p.edit().putLong(KEY_BURST_AT, startAt).putInt(KEY_BURST_STEPS, n)
    if (isWalk(n)) e.putLong(KEY_LAST_WALK, maxOf(when0, p.getLong(KEY_LAST_WALK, 0L))).putInt(KEY_EPISODE, 0)
    e.apply()
  }

  /** "I am up" / "I walked": the sitting clock restarts now. */
  fun markWalked(ctx: Context) {
    prefs(ctx).edit().putLong(KEY_LAST_WALK, System.currentTimeMillis()).putInt(KEY_EPISODE, 0).remove(KEY_SNOOZE_UNTIL).apply()
    clearNotice(ctx)
  }

  /** "Skip until tomorrow". */
  fun skipToday(ctx: Context) {
    prefs(ctx).edit().putLong(KEY_SKIPPED_UNTIL, nextMidnight(System.currentTimeMillis())).apply()
    clearNotice(ctx)
  }

  /** Snooze: held until the snooze alarm rings at `at`, and repeats count from then. */
  fun snoozed(ctx: Context, at: Long) {
    prefs(ctx).edit().putLong(KEY_SNOOZE_UNTIL, at).putLong(KEY_LAST_FIRE, at).apply()
    clearNotice(ctx)
  }

  fun clearNotice(ctx: Context) {
    try { (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(NOTIF_ID) } catch (_: Exception) {}
  }

  /** The notification-mode id ends in ~n; its buttons are answered without touching a ringing alarm. */
  fun isNoticeId(taskId: String?): Boolean = taskId != null && taskId.startsWith("walk:sit-") && taskId.endsWith("~n")

  /** The service's heartbeat: fires an alert when due. Never throws. */
  fun tick(ctx: Context) {
    try {
      val cfg = load(ctx) ?: return
      if (!cfg.enabled || !hasActivityPermission(ctx)) return
      val now = System.currentTimeMillis()
      val ws = windowStart(now, cfg.fromMin)
      val st = state(ctx, now)
      if (!shouldFire(cfg, st, now, minuteOfDay(now), weekdayOf(ws), ws)) return
      fire(ctx, cfg, st, now)
    } catch (_: Exception) {}
  }

  private fun fire(ctx: Context, cfg: Config, st: State, now: Long) {
    prefs(ctx).edit()
      .putLong(KEY_LAST_FIRE, now).putInt(KEY_EPISODE, st.episodeFires + 1)
      .putString(KEY_FIRED_DAY, dayKey(now)).putInt(KEY_FIRED_TODAY, st.firedToday + 1).apply()
    val title = cfg.title.ifEmpty { "Time to move" }
    val body = cfg.body.ifEmpty { "You have been sitting for ${cfg.afterMin} minutes. Stand up and walk a little." }
    AlarmLog.add(ctx, "Sitting alert (${cfg.mode})")
    if (cfg.mode == "notification") postNotice(ctx, "walk:sit-$now~p1~s${cfg.snoozeMin}~n", title, body)
    else AlarmStore.schedule(ctx, "walk:sit-$now~p1~s${cfg.snoozeMin}", now + 1_000L, title, body)
  }

  /** The quiet kind: a normal notification with "I am up" and "Skip until tomorrow". */
  private fun postNotice(ctx: Context, taskId: String, title: String, body: String) {
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm.getNotificationChannel(CHANNEL) == null) {
      nm.createNotificationChannel(
        NotificationChannel(CHANNEL, "Sitting reminders", NotificationManager.IMPORTANCE_DEFAULT)
          .apply { description = "A nudge to stand up and walk after sitting for a while." }
      )
    }
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or
      (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)
    fun answer(action: String, code: Int): PendingIntent {
      val i = Intent(ctx, AlarmActionActivity::class.java).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        putExtra(AlarmRingingActivity.EXTRA_TASK_ID, taskId)
        putExtra(AlarmRingingActivity.EXTRA_TITLE, title)
        putExtra(AlarmRingingActivity.EXTRA_BODY, body)
        putExtra(AlarmRingingActivity.EXTRA_ACTION, action)
      }
      return PendingIntent.getActivity(ctx, 5100 + code, i, flags)
    }
    val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: Intent()
    @Suppress("DEPRECATION")
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(ctx, CHANNEL) else Notification.Builder(ctx)
    builder.setContentTitle(title).setContentText(body)
      .setSmallIcon(ctx.applicationInfo.icon)
      .setContentIntent(PendingIntent.getActivity(ctx, 5100, launch, flags))
      .addAction(0, "I am up", answer("DONE", 1))
      .addAction(0, "Skip until tomorrow", answer("SKIP", 2))
      .setAutoCancel(true)
    nm.notify(NOTIF_ID, builder.build())
  }
}
