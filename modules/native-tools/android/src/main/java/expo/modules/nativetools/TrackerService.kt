package expo.modules.nativetools

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.Manifest
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Telephony
import org.json.JSONArray
import org.json.JSONObject

/**
 * One long-lived service doing the job that must survive the app being
 * closed or swiped away: it holds a listener on TYPE_STEP_COUNTER for the whole
 * time it runs, so steps are recorded continuously instead of only while a
 * screen is open.
 *
 * It never reads SMS: automatic bank-message reading was removed (the app has no SMS permission).
 *
 * Everything is written to SharedPreferences. JS reads and drains it. The
 * service never touches the React context, so it works with no UI alive.
 */
class TrackerService : Service() {

  companion object {
    const val PREFS = "mpt_tracker"
    const val CHANNEL_ID = "mpt_tracking"
    const val NOTIF_ID = 4711

    const val KEY_STEP_COUNTER = "step_counter"      // latest raw sensor value
    const val KEY_STEP_BOOT = "step_boot"            // boot session identifier
    const val KEY_STEP_DAYS = "step_days"            // { "yyyy-MM-dd": steps }
    const val KEY_STEP_LAST = "step_last"            // counter at the previous event
    const val KEY_STEP_LAST_AT = "step_last_at"      // wall time (ms) of the last step in the previous event
    const val KEY_ALIVE_AT = "alive_at"              // wall time (ms) the service last ran (a heartbeat on every poll and step event)
    const val KEY_GAP_FROM = "gap_from"              // when the service last ran before it was started again after a long stop (0 = none)
    const val SENSOR_SILENT_MS = 3 * 60 * 60 * 1000L   // daytime with no step event for this long: listen again
    const val DEAD_GAP_MS = 20 * 60 * 1000L          // longer than this with no heartbeat, the service was not running
    const val KEY_STEP_HOURS = "step_hours"          // { "yyyy-MM-dd": { "H": steps } }, drained with step_days
    const val STEP_LATENCY_US = 60 * 1_000_000       // the sensor hands over its steps at least every minute (the Steps widget follows them)
    const val WIDGET_PUSH_MS = 20_000L                // the Steps widget is redrawn at most this often while the screen is on

    /**
     * When the steps of a sensor event were taken (wall-clock ms). A step counter event's timestamp is the time of
     * its last step (elapsed-realtime nanos), not when it reached the app. Some phones (Xiaomi / Poco among them)
     * hold a sleeping phone's steps and hand them over only when it wakes - the evening's walk arrived at 8 am and
     * was counted as the next day's. Anything implausible (in the future, before the previous event) is clamped.
     */
    fun stepWallTime(eventNanos: Long, previousAt: Long, now: Long = System.currentTimeMillis()): Long {
      val at = now - (SystemClock.elapsedRealtimeNanos() - eventNanos) / 1_000_000L
      return when {
        eventNanos <= 0L || at > now -> now
        previousAt > 0L && at < previousAt -> previousAt
        else -> at
      }
    }
    /**
     * Where a sensor event's steps go (wall-clock ms, steps). When the service was NOT running for a while (Xiaomi /
     * HyperOS, OnePlus / Oppo and other phones stop background services overnight) the first reading afterwards holds
     * every step walked since it stopped. Within one day they keep their own time. When that silent stretch crossed
     * midnight they are shared out by the waking hours (6 am to 11 pm) of each day in it - they used to all go on the
     * day it stopped, so the morning's walk landed on yesterday and today started from 0 when the app was opened.
     * The parts add up to `delta`; the last is at `stepAt`. Same rule as splitGap in src/stepCounter.js.
     */
    fun stepGapSplit(delta: Int, stepAt: Long, aliveAt: Long): List<Pair<Long, Int>> {
      val fmt = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US)
      if (delta <= 0 || aliveAt <= 0L || stepAt - aliveAt <= DEAD_GAP_MS ||
        fmt.format(java.util.Date(aliveAt)) == fmt.format(java.util.Date(stepAt))) return listOf(Pair(stepAt, delta))
      val cal = java.util.Calendar.getInstance().apply {
        timeInMillis = aliveAt
        set(java.util.Calendar.HOUR_OF_DAY, 0); set(java.util.Calendar.MINUTE, 0); set(java.util.Calendar.SECOND, 0); set(java.util.Calendar.MILLISECOND, 0)
      }
      val awake = ArrayList<Long>()
      val mids = ArrayList<Long>()
      while (cal.timeInMillis <= stepAt && awake.size < 60) {
        val day0 = cal.timeInMillis
        val from = maxOf(aliveAt, (cal.clone() as java.util.Calendar).apply { set(java.util.Calendar.HOUR_OF_DAY, AWAKE_FROM) }.timeInMillis)
        val to = minOf(stepAt, (cal.clone() as java.util.Calendar).apply { set(java.util.Calendar.HOUR_OF_DAY, AWAKE_TO) }.timeInMillis)
        awake.add(maxOf(0L, to - from))
        mids.add(if (to > from) (from + to) / 2 else day0 + 12 * 3600_000L)
        cal.add(java.util.Calendar.DAY_OF_MONTH, 1)
      }
      val total = awake.sum()
      if (total <= 0L) return listOf(Pair(stepAt, delta))
      val out = ArrayList<Pair<Long, Int>>()
      var given = 0
      for (i in awake.indices) {
        val last = i == awake.size - 1
        val share = if (last) delta - given else (delta.toLong() * awake[i] / total).toInt()
        given += share
        if (share > 0) out.add(Pair(if (last) stepAt else mids[i], share))
      }
      return if (out.isEmpty()) listOf(Pair(stepAt, delta)) else out
    }
    const val AWAKE_FROM = 6
    const val AWAKE_TO = 23
    const val KEY_SMS_QUEUE = "sms_queue"            // JSON array of bank messages the observer found while the app was closed
    const val KEY_SMS_LAST = "sms_last_ts"           // newest message already seen
    const val KEY_RUNNING = "running"
    const val KEY_WANTED = "wanted"               // the person has tracking switched on: set on start, cleared by an explicit stop or a start that could not run
    const val WATCHDOG_MS = 10 * 60 * 1000L       // how often the watchdog looks, even with the app and service gone
    const val MAINTENANCE_MS = 2 * 60 * 1000L         // heartbeat / step-sensor check 
    const val WATCHDOG_STALE_MS = 6 * 60 * 1000L  // no heartbeat for this long: the service is not really running

    /**
     * Books the next watchdog check (WatchdogReceiver). Android or the phone maker can stop a service behind the app's
     * back; this alarm survives that, finds the service gone or silent, and starts it again - so steps are still counted
     * with the app closed.
     */
    fun scheduleWatchdog(ctx: Context) {
      try {
        val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val pi = PendingIntent.getBroadcast(ctx, 4712, Intent(ctx, WatchdogReceiver::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val at = System.currentTimeMillis() + WATCHDOG_MS
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
        else am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
      } catch (_: Exception) {}
    }

    fun cancelWatchdog(ctx: Context) {
      try {
        val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        am.cancel(PendingIntent.getBroadcast(ctx, 4712, Intent(ctx, WatchdogReceiver::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
      } catch (_: Exception) {}
    }
    const val KEY_POLL_SECONDS = "poll_seconds"   // kept, so a restart (reboot, process killed) keeps the chosen interval

    const val ACTION_START = "mpt.START"
    const val ACTION_STOP = "mpt.STOP"
    const val ACTION_FLUSH = "mpt.FLUSH"       // the app is asking for the steps the sensor is still holding back

    var pollSeconds: Int = 15

    /*
     * Guards every read-add-write of the queues the app drains from another thread (step_days, sms_queue).
     * Without it a drain landing between the read and the write was written straight back: the steps it
     * took were handed over twice.
     */
    val LOCK = Any()
  }

  private lateinit var prefs: SharedPreferences
  private var sensorManager: SensorManager? = null
  private var stepSensor: Sensor? = null
  private var worker: HandlerThread? = null
  private var handler: Handler? = null
  private var observer: android.database.ContentObserver? = null
  @Volatile private var lastStepEventAt = 0L     // when the step listener last delivered an event (or was last registered)
  @Volatile private var lastWidgetPushAt = 0L    // when the Steps widget was last asked to redraw
  @Volatile private var stepsDirty = false         // steps arrived that the widget has not shown yet
  private var screenReceiver: android.content.BroadcastReceiver? = null

  private val stepListener = object : SensorEventListener {
    override fun onSensorChanged(event: SensorEvent) {
      val value = event.values.firstOrNull() ?: return
      lastStepEventAt = System.currentTimeMillis()
      val bootAt = System.currentTimeMillis() - SystemClock.elapsedRealtime()
      synchronized(LOCK) {
        val editor = prefs.edit()
          .putFloat(KEY_STEP_COUNTER, value)
          .putLong(KEY_STEP_BOOT, bootAt)

        /*
         * The day (and hour) credited is the one the steps were TAKEN in - the event's own time - not the moment
         * the event arrived: a phone that delivers a sleeping phone's steps late put last night's walk on today.
         * Accumulating here is also what splits a walk across midnight instead of landing it on whichever day
         * the app is next opened.
         */
        val stepAt = stepWallTime(event.timestamp, prefs.getLong(KEY_STEP_LAST_AT, 0L))
        val gapFrom = prefs.getLong(KEY_GAP_FROM, 0L)
        // Only after the service was started again following a long stop (gapFrom). A phone in Doze keeps the service
        // alive but pauses its timers, so a stale heartbeat on its own must never move a morning's steps to yesterday.
        val last = prefs.getFloat(KEY_STEP_LAST, -1f)
        if (last >= 0f && value >= last) {
          val delta = (value - last).toInt()
          // One event holds at most a few minutes of steps - except the first after a long stop, which holds all of
          // them (a whole day's walk is more than 10,000): that one may be as many as 4 a second could add up to.
          val most = if (gapFrom > 0L) minOf(200_000L, maxOf(10_000L, (stepAt - gapFrom) / 250L)).toInt() else 10000
          if (delta in 1..most) {
            val days = try { JSONObject(prefs.getString(KEY_STEP_DAYS, "{}") ?: "{}") } catch (_: Exception) { JSONObject() }
            val hours = try { JSONObject(prefs.getString(KEY_STEP_HOURS, "{}") ?: "{}") } catch (_: Exception) { JSONObject() }
            val parts = if (gapFrom > 0L) stepGapSplit(delta, stepAt, gapFrom) else listOf(Pair(stepAt, delta))
            for ((creditAt, n) in parts) {
              val date = java.util.Date(creditAt)
              val day = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(date)
              val hour = java.util.Calendar.getInstance().apply { time = date }.get(java.util.Calendar.HOUR_OF_DAY).toString()
              days.put(day, days.optInt(day, 0) + n)
              val forDay = hours.optJSONObject(day) ?: JSONObject()
              forDay.put(hour, forDay.optInt(hour, 0) + n)
              hours.put(day, forDay)
            }
            editor.putString(KEY_STEP_DAYS, days.toString())
            editor.putString(KEY_STEP_HOURS, hours.toString())
            // The sitting alert counts walking from the same event (a walk = 20+ steps inside a minute, see SittingAlert).
            try { SittingAlert.onSteps(this@TrackerService, delta, stepAt) } catch (_: Exception) {}
          }
        }
        editor.putFloat(KEY_STEP_LAST, value)
        editor.putLong(KEY_STEP_LAST_AT, stepAt)
        editor.putLong(KEY_ALIVE_AT, System.currentTimeMillis())
        editor.remove(KEY_GAP_FROM)          // the first reading after a restart has been credited
        editor.apply()
      }
      stepsDirty = true
      pushStepWidget(false)
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val savedPoll = prefs.getInt(KEY_POLL_SECONDS, 0)
    if (savedPoll in 5..600) pollSeconds = savedPoll
    createChannel()
    registerScreenReceiver()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      prefs.edit().putBoolean(KEY_WANTED, false).apply()     // an explicit stop: the watchdog must not bring it back
      cancelWatchdog(this)
      stopTracking()
      stopSelf()
      return START_NOT_STICKY
    }

    if (intent?.action == ACTION_FLUSH && worker != null) {
      // The sensor hands its steps over in batches (up to STEP_LATENCY_US late): ask for them now, so the app shows what the phone's own step counter shows.
      try { stepSensor?.let { sensorManager?.flush(stepListener) } } catch (_: Exception) {}
      return START_STICKY
    }

    // Started again while it is already running (the watchdog found it silent, or the app was swiped away): keep running.
    if (intent?.action == ACTION_START && worker != null) {
      startForegroundCompat()
      scheduleWatchdog(this)
      return START_STICKY
    }

    if (!startForegroundCompat()) {
      // Started with startForegroundService: Android kills the app if it stops without ever calling startForeground.
      enterAndLeaveForeground()
      // No type allowed (no permission yet): the watchdog would only flash the notification every run. The app asks for the tracker again when opened.
      prefs.edit().putBoolean(KEY_WANTED, false).apply()
      cancelWatchdog(this)
      stopSelf()
      return START_NOT_STICKY
    }
    prefs.edit().putBoolean(KEY_RUNNING, true).putBoolean(KEY_WANTED, true).apply()
    scheduleWatchdog(this)
    startTracking()

    // START_STICKY asks Android to bring the service back if it is killed.
    return START_STICKY
  }

  override fun onDestroy() {
    try { screenReceiver?.let { unregisterReceiver(it) } } catch (_: Exception) {}
    screenReceiver = null
    stopTracking()
    prefs.edit().putBoolean(KEY_RUNNING, false).apply()
    super.onDestroy()
  }

  /**
   * The Steps widget follows the steps as they are counted. The service already holds every step, so it asks the widget to redraw (the widget
   * reads the steps still waiting here, see peekSteps): at most every WIDGET_PUSH_MS while the screen is on, and not at all while it is off
   * (nobody is looking). When the screen turns on, the sensor is told to hand over what it has batched and the widget is redrawn at once.
   */
  private fun stepWidgetIds(): Pair<android.content.ComponentName, IntArray> {
    val cn = android.content.ComponentName(this, "$packageName.widget.StepsWidget")
    return cn to (try { android.appwidget.AppWidgetManager.getInstance(this).getAppWidgetIds(cn) } catch (_: Exception) { IntArray(0) })
  }

  private fun pushStepWidget(force: Boolean) {
    try {
      val now = System.currentTimeMillis()
      if (!force && now - lastWidgetPushAt < WIDGET_PUSH_MS) return
      val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
      if (pm != null && !pm.isInteractive) return                  // screen off: redrawn when it turns on
      val (cn, ids) = stepWidgetIds()
      if (ids.isEmpty()) { stepsDirty = false; return }
      sendBroadcast(Intent(android.appwidget.AppWidgetManager.ACTION_APPWIDGET_UPDATE).setComponent(cn).putExtra(android.appwidget.AppWidgetManager.EXTRA_APPWIDGET_IDS, ids))
      lastWidgetPushAt = now
      stepsDirty = false
    } catch (_: Exception) { /* a widget that cannot be asked is simply not redrawn */ }
  }

  private fun registerScreenReceiver() {
    if (screenReceiver != null) return
    val r = object : android.content.BroadcastReceiver() {
      override fun onReceive(context: Context?, intent: Intent?) {
        // Screen on / unlocked: get the batched steps now, then redraw the widget a moment later.
        try { stepSensor?.let { sensorManager?.flush(stepListener) } } catch (_: Exception) {}
        handler?.postDelayed({ pushStepWidget(true) }, 1500) ?: pushStepWidget(true)
      }
    }
    val f = android.content.IntentFilter().apply { addAction(Intent.ACTION_SCREEN_ON); addAction(Intent.ACTION_USER_PRESENT) }
    try {
      if (Build.VERSION.SDK_INT >= 33) registerReceiver(r, f, Context.RECEIVER_NOT_EXPORTED) else registerReceiver(r, f)
      screenReceiver = r
    } catch (_: Exception) { /* no screen events: the widget still redraws on its own schedule and when steps arrive with the screen on */ }
  }

  /** If the user swipes the app away, come straight back. */
  override fun onTaskRemoved(rootIntent: Intent?) {
    val restart = Intent(applicationContext, TrackerService::class.java).setAction(ACTION_START)
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(restart)
      else startService(restart)
    } catch (_: Exception) {}
    super.onTaskRemoved(rootIntent)
  }

  /* ---------- tracking ---------- */

  private fun startTracking() {
    if (worker != null) { handler?.post { collectSms() }; return }        // already running: the app was opened, look at the inbox once

    // Started again after a long stop: remember when it last ran, before the heartbeat below overwrites it, so the
    // first step reading (which holds everything walked meanwhile) is credited to the right day.
    val lastAlive = prefs.getLong(KEY_ALIVE_AT, 0L)
    if (lastAlive > 0L && System.currentTimeMillis() - lastAlive > DEAD_GAP_MS && prefs.getLong(KEY_GAP_FROM, 0L) == 0L) {
      prefs.edit().putLong(KEY_GAP_FROM, lastAlive).apply()
    }

    sensorManager = getSystemService(Context.SENSOR_SERVICE) as SensorManager
    // The wake-up kind where the phone has one: it may wake a sleeping phone to hand its steps over, so they are
    // not held back for hours (a Poco kept the evening's steps until the screen was turned on next morning).
    stepSensor = sensorManager?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER, true)
      ?: sensorManager?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)
    registerStepListener()
    SittingAlert.observeNow(this)         // a fresh start never fires the sitting alert at once

    worker = HandlerThread("mpt-tracker").apply { start() }
    handler = Handler(worker!!.looper)

    ensureSmsObserver()           // real time, but only while READ_SMS is granted (never in the Google Play build)
    handler?.post { collectSms() }
    handler?.post(pollRunnable)
  }

  /** Listens to the step counter (the wake-up kind where there is one). Safe to call again after unregistering. */
  private fun registerStepListener() {
    val sensor = stepSensor ?: return
    // SENSOR_DELAY_NORMAL is plenty; the counter is cumulative, not sampled. With a batching window the sensor
    // keeps each step's own time and delivers them together at least every few minutes.
    val ok = try { sensorManager?.registerListener(stepListener, sensor, SensorManager.SENSOR_DELAY_NORMAL, STEP_LATENCY_US) == true } catch (_: Exception) { false }
    if (!ok) try { sensorManager?.registerListener(stepListener, sensor, SensorManager.SENSOR_DELAY_NORMAL) } catch (_: Exception) {}
    lastStepEventAt = System.currentTimeMillis()
  }

  /**
   * Some phones (Xiaomi / HyperOS among them) quietly stop delivering step events to a listener while the service
   * itself keeps running. If daytime passes with no step event for hours, listen again; the new registration hands
   * over the counter's current value, so nothing is lost (what was walked meanwhile is credited by the usual rule).
   */
  private fun watchStepSensor() {
    if (stepSensor == null) return
    val now = System.currentTimeMillis()
    val hour = java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY)
    if (hour < 7 || hour >= 22) return
    if (lastStepEventAt == 0L) { lastStepEventAt = now; return }
    if (now - lastStepEventAt < SENSOR_SILENT_MS) return
    try { sensorManager?.unregisterListener(stepListener) } catch (_: Exception) {}
    registerStepListener()
  }

  /** The heartbeat and the step-sensor check, every 2 minutes (the watchdog calls the service dead after 6). */
  private val pollRunnable = object : Runnable {
    override fun run() {
      prefs.edit().putLong(KEY_ALIVE_AT, System.currentTimeMillis()).apply()   // heartbeat: the service is running
      ensureSmsObserver()      // SMS access granted (or taken away) since the last check; the inbox itself is read only on a change
      watchStepSensor()
      SittingAlert.tick(this@TrackerService)       // the sitting alert is checked on this 2-minute heartbeat (never throws)
      handler?.postDelayed(this, MAINTENANCE_MS)
    }
  }

  private fun stopTracking() {
    dropSmsObserver()
    try { sensorManager?.unregisterListener(stepListener) } catch (_: Exception) {}
    handler?.removeCallbacksAndMessages(null)
    worker?.quitSafely()
    worker = null
    handler = null
  }


  /* ---------- SMS (the downloaded app only) ---------- */

  /**
   * Watches the inbox only while READ_SMS is granted. Without it (always in the Google Play build, which never asks for the
   * permission) no observer is registered and the SMS content provider is never queried. No timer polling.
   */
  private fun ensureSmsObserver() {
    if (!SmsFilter.canRead(this)) { dropSmsObserver(); return }
    if (observer != null) return
    val h = handler ?: return
    val o = object : android.database.ContentObserver(h) {
      override fun onChange(selfChange: Boolean) {
        handler?.post { collectSms() }
      }
    }
    try {
      contentResolver.registerContentObserver(Telephony.Sms.CONTENT_URI, true, o)
      observer = o
    } catch (_: Exception) {}
  }

  private fun dropSmsObserver() {
    observer?.let { try { contentResolver.unregisterContentObserver(it) } catch (_: Exception) {} }
    observer = null
  }

  private fun collectSms() {
    if (!SmsFilter.canRead(this)) return
    val last = prefs.getLong(KEY_SMS_LAST, 0L)
    // The very first time only look back an hour, so history is not imported.
    val since = if (last > 0L) last else System.currentTimeMillis() - 60 * 60 * 1000L
    var newest = last
    val fresh = JSONArray()
    try {
      contentResolver.query(
        Telephony.Sms.Inbox.CONTENT_URI,
        arrayOf(Telephony.Sms._ID, Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE),
        "${Telephony.Sms.DATE} > ?",
        arrayOf(since.toString()),
        "${Telephony.Sms.DATE} DESC"
      )?.use { c ->
        val idIdx = c.getColumnIndexOrThrow(Telephony.Sms._ID)
        val addrIdx = c.getColumnIndexOrThrow(Telephony.Sms.ADDRESS)
        val bodyIdx = c.getColumnIndexOrThrow(Telephony.Sms.BODY)
        val dateIdx = c.getColumnIndexOrThrow(Telephony.Sms.DATE)
        while (c.moveToNext()) {
          val body = c.getString(bodyIdx) ?: continue
          val date = c.getLong(dateIdx)
          if (date > newest) newest = date
          // Loan offers, one-time codes and adverts are dropped here, before they reach the queue.
          if (!SmsFilter.isTransactional(body)) continue
          fresh.put(
            JSONObject()
              .put("id", c.getString(idIdx))
              .put("sender", c.getString(addrIdx) ?: "")
              .put("body", body)
              .put("receivedAt", date)
          )
        }
      }
    } catch (_: Exception) {
      return
    }
    // Read and written back under the lock, after the query: the app may have drained the queue meanwhile. Bounded at 300.
    synchronized(LOCK) {
      val existing = try { JSONArray(prefs.getString(KEY_SMS_QUEUE, "[]")) } catch (_: Exception) { JSONArray() }
      for (i in 0 until fresh.length()) existing.put(fresh.get(i))
      val trimmed = if (existing.length() > 300) {
        JSONArray().also { out -> for (i in existing.length() - 300 until existing.length()) out.put(existing.get(i)) }
      } else existing
      prefs.edit().putString(KEY_SMS_QUEUE, trimmed.toString()).putLong(KEY_SMS_LAST, newest).apply()
    }
  }

  /* ---------- foreground start ---------- */

  private fun hasPerm(p: String) = checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED

  /**
   * Starts in the foreground with only the types whose permissions are
   * granted. Android 14 throws if a declared type lacks its permission, and
   * Android 15 stops a dataSync service after 6 hours a day - which is why
   * this service no longer uses dataSync at all.
   */
  private fun startForegroundCompat(): Boolean {
    val n = buildNotification()
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      startForeground(NOTIF_ID, n)
      return true
    }
    var types = 0
    if (Build.VERSION.SDK_INT >= 34 && hasHealthPerm()) {
      types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH
    }
    return try {
      if (types == 0 && Build.VERSION.SDK_INT < 34) startForeground(NOTIF_ID, n) else startForeground(NOTIF_ID, n, types)
      true
    } catch (e: Exception) {
      false
    }
  }

  /*
   * The health type is used only with ACTIVITY_RECOGNITION granted: without it the step sensor delivers nothing. Android
   * would also accept HIGH_SAMPLING_RATE_SENSORS (install-time, so always granted), which would pick the health type
   * every time and leave the steps silently at zero.
   */
  private fun hasHealthPerm() = hasPerm(Manifest.permission.ACTIVITY_RECOGNITION)

  /**
   * For a start that cannot run (no type allowed): goes into the foreground for a moment and straight out again, so
   * Android does not kill the app for a startForegroundService that never called startForeground. A short service
   * needs no permission on Android 14+.
   */
  private fun enterAndLeaveForeground() {
    try {
      val n = buildNotification()
      if (Build.VERSION.SDK_INT >= 34) startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE)
      else startForeground(NOTIF_ID, n)
    } catch (_: Exception) {}
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(Service.STOP_FOREGROUND_REMOVE)
      else @Suppress("DEPRECATION") stopForeground(true)
    } catch (_: Exception) {}
  }

  /* ---------- notification text ---------- */

  private fun statusText(): Pair<String, String> =
    "Monthly Expenses is running" to "Counting steps and watching for bank messages"

  /* ---------- notification ---------- */

  private fun createChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    // Created again every time on purpose: for an existing channel Android only updates its name and description, so an
    // older build's description (which mentioned SMS capture) is replaced.
    val channel = NotificationChannel(
      CHANNEL_ID,
      "Background tracking",
      NotificationManager.IMPORTANCE_LOW      // silent, but always visible
    ).apply {
      description = if (SmsFilter.canRead(this@TrackerService)) "Keeps step counting and bank message capture running." else "Keeps step counting running."
      setShowBadge(false)
    }
    nm.createNotificationChannel(channel)
  }

  /** Notification.Builder(Context) is deprecated at API 26; minSdk here is 24. */
  @Suppress("DEPRECATION")
  private fun newBuilder(): Notification.Builder =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(this, CHANNEL_ID)
    else Notification.Builder(this)

  private fun buildNotification(): Notification {
    val launch = packageManager.getLaunchIntentForPackage(packageName) ?: Intent()
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or
      (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)
    val pending = PendingIntent.getActivity(this, 0, launch, flags)

    val (title, body) = statusText()

    val b = newBuilder()
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(Notification.BigTextStyle().bigText(body))
      .setSmallIcon(applicationInfo.icon)
      .setContentIntent(pending)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)                // no clock stamp that changes on every post
    return b.build()
  }
}
