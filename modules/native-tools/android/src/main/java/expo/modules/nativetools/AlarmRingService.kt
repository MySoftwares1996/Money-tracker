package expo.modules.nativetools

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.IntentFilter
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.Ringtone
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.view.View
import android.widget.RemoteViews

/**
 * Rings a task alarm for as long as it takes to answer it - looping alarm sound on the Alarm audio stream,
 * vibration, and an ongoing notification with Snooze / Done (and DAR / Reminder only) - whatever the phone is doing.
 *
 * The ringing used to live only in AlarmRingingActivity, which Android opens by itself only when the screen is
 * locked or off. With the phone unlocked and in use, Android shows a plain heads-up notification instead, so
 * the alarm sounded once and stopped. A foreground service has no such condition: AlarmReceiver starts it at the
 * alarm time (an exact alarm is allowed to), and it keeps ringing until Snooze / Done / Open is pressed, the
 * entry is completed in the app, or ten minutes pass (then it leaves a "Missed" notification).
 */
class AlarmRingService : Service() {
  companion object {
    const val CHANNEL_ID = "mpt_alarm_ringing"
    const val NOTIF_ID = 7701
    const val MAX_RING_MS = 10 * 60 * 1000L
    private val VIBRATE_PATTERN = longArrayOf(0, 600, 400, 600, 400, 900)

    const val ACTION_PAUSE = "expo.modules.nativetools.PAUSE_RING"
    const val ACTION_SILENCE = "expo.modules.nativetools.SILENCE_RING"
    // Android's own broadcast when a volume button changes a volume (not public API, but sent on every phone).
    private const val VOLUME_CHANGED = "android.media.VOLUME_CHANGED_ACTION"
    // The service raises the alarm volume itself when it starts ringing: volume changes this soon after are its own.
    private const val OWN_VOLUME_MS = 2500L

    /** True once a volume button silenced this ring: the screen stays, waiting for Snooze or Done, but makes no sound. */
    @Volatile var silenced = false

    /**
     * A volume button was pressed while the alarm rings, like a phone's own alarm clock: the sound and the vibration stop for
     * good, the alarm itself does not - its screen and notification stay until Snooze or Done is pressed.
     */
    fun silence(ctx: Context): Boolean {
      return try {
        ctx.startService(Intent(ctx, AlarmRingService::class.java).setAction(ACTION_SILENCE))
        true
      } catch (e: Exception) { false }
    }
    const val EXTRA_PAUSE_MS = "pauseMs"

    /**
     * Silences the ringing for `ms` (the sound and the vibration, not the alarm): the water alarm's "I'm drinking". The ring
     * starts again by itself when the time is up unless the alarm was answered; 0 brings it back at once.
     */
    fun pauseSound(ctx: Context, ms: Long): Boolean {
      return try {
        ctx.startService(Intent(ctx, AlarmRingService::class.java).setAction(ACTION_PAUSE).putExtra(EXTRA_PAUSE_MS, ms))
        true
      } catch (e: Exception) { false }
    }

    /** The task currently ringing, or null. AlarmRingingActivity checks it so the two never both play. */
    @Volatile var ringingTaskId: String? = null

    /** True only while the service's own sound is really playing; the ringing screen plays its own if it is not. */
    @Volatile var soundPlaying = false

    /** True if the service was asked to start (not that it has); false sends the caller to the plain notification. */
    fun start(ctx: Context, taskId: String, title: String, body: String): Boolean {
      return try {
        val i = Intent(ctx, AlarmRingService::class.java)
          .putExtra(AlarmRingingActivity.EXTRA_TASK_ID, taskId)
          .putExtra(AlarmRingingActivity.EXTRA_TITLE, title)
          .putExtra(AlarmRingingActivity.EXTRA_BODY, body)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) ctx.startForegroundService(i) else ctx.startService(i)
        true
      } catch (e: Exception) { false }
    }

    fun stop(ctx: Context) {
      try { ctx.stopService(Intent(ctx, AlarmRingService::class.java)) } catch (_: Exception) {}
    }

    /** Stops the ringing if it is for a task whose id starts with `prefix` (empty: whichever is ringing). */
    fun stopMatching(ctx: Context, prefix: String) {
      val id = ringingTaskId ?: return
      if (prefix.isEmpty() || id.startsWith(prefix)) stop(ctx)
    }
  }

  private var player: MediaPlayer? = null
  private var vibrator: Vibrator? = null
  private var backup: Ringtone? = null
  private var effectiveSound = "default"   // the sound this ring uses: the alarm's own, else the app-wide one
  private var clockAlarm = false           // an Alarms-screen alarm: the only kind the sound options apply to
  private var rampVolume = 1f              // the volume the gradual rise has reached (1 = full)
  private var volumeBefore = -1            // the alarm volume before it was raised to the floor (-1 = not raised)
  private var volumeRaisedTo = -1
  private var focus: AudioFocusRequest? = null
  private val handler = Handler(Looper.getMainLooper())
  private var title = ""
  private var body = ""
  private var paused = false               // the sound and vibration are held for a while ("I'm drinking")
  private var giveUpTask: Runnable? = null     // stops a ring nobody answers (AlarmStore.giveUpMinutes / MAX_RING_MS)
  private var giveUpAt = 0L
  private val resumeTask = Runnable { resumeRinging() }
  private var ringStartedAt = 0L
  private var volumeWatch: BroadcastReceiver? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_PAUSE) {
      if (ringingTaskId != null) pauseRinging(intent.getLongExtra(EXTRA_PAUSE_MS, 45_000L))
      return START_NOT_STICKY
    }
    if (intent?.action == ACTION_SILENCE) {
      if (ringingTaskId != null) silenceRinging("volume button on the alarm screen")
      return START_NOT_STICKY
    }
    val taskId = intent?.getStringExtra(AlarmRingingActivity.EXTRA_TASK_ID)
    if (taskId == null) {
      // Started with startForegroundService: Android kills the app if it stops without ever calling startForeground.
      // (While another alarm rings the service is already in the foreground and is left ringing.)
      if (ringingTaskId != null) return START_NOT_STICKY
      ensureChannel()
      enterAndLeaveForeground("")
      stopSelf()
      return START_NOT_STICKY
    }
    // Another alarm is already ringing: this one takes the ringing over, and the earlier one is left as a
    // notification of its own - it used to vanish, with Done and Snooze then only reaching the newer one.
    val previous = ringingTaskId
    if (previous != null && previous != taskId) postUnanswered(previous, title, body, "Also due")
    title = intent.getStringExtra(AlarmRingingActivity.EXTRA_TITLE) ?: "Task due"
    body = intent.getStringExtra(AlarmRingingActivity.EXTRA_BODY) ?: ""
    ringingTaskId = taskId
    clockAlarm = taskId.startsWith("alarm:") && !taskId.startsWith("alarm:med-")

    ensureChannel()
    try {
      val n = buildNotification(taskId)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
      } else {
        startForeground(NOTIF_ID, n)
      }
    } catch (e: Exception) {
      // Android would not let this run as a foreground service: fall back to the plain full-screen notification.
      AlarmLog.add(this, "Foreground service refused (${e.javaClass.simpleName}): plain full-screen notification used")
      ringingTaskId = null
      enterAndLeaveForeground(taskId)
      AlarmReceiver.postFallback(this, taskId, title, body)
      stopSelf()
      return START_NOT_STICKY
    }

    silenced = false
    paused = false
    ringStartedAt = System.currentTimeMillis()
    showRingingScreenNow(taskId)
    startRinging()
    watchVolumeButtons()
    handler.removeCallbacksAndMessages(null)
    // A locked phone at night can leave the player "started" yet silent (audio muted or not routed): check a moment
    // later that it is really playing, and ring with the system's own ringtone player as well if not.
    handler.postDelayed({ checkSound() }, 1500L)
    startRamp()
    val giveUpMs = if (clockAlarm) AlarmStore.giveUpMinutes(this) * 60_000L else MAX_RING_MS
    giveUpAt = System.currentTimeMillis() + giveUpMs
    giveUpTask = Runnable { giveUp(taskId) }.also { handler.postDelayed(it, giveUpMs) }
    return START_NOT_STICKY
  }

  /**
   * For a start that cannot ring: goes into the foreground for a moment (a short service on Android 14+, which needs
   * no permission) and straight out again, so Android does not kill the app for a startForegroundService that never
   * called startForeground.
   */
  private fun enterAndLeaveForeground(taskId: String) {
    try {
      @Suppress("DEPRECATION")
      val b = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(this, CHANNEL_ID) else Notification.Builder(this)
      val n = b.setContentTitle(title.ifEmpty { "Task due" }).setContentText(body.ifEmpty { taskId })
        .setSmallIcon(applicationInfo.icon).build()
      if (Build.VERSION.SDK_INT >= 34) startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE)
      else startForeground(NOTIF_ID, n)
    } catch (_: Exception) {}
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(Service.STOP_FOREGROUND_REMOVE)
      else @Suppress("DEPRECATION") stopForeground(true)
    } catch (_: Exception) {}
  }

  private fun piFlags(): Int = PendingIntent.FLAG_UPDATE_CURRENT or
    (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)

  private fun actionPendingIntent(taskId: String, action: String?, salt: Int): PendingIntent {
    val i = Intent(this, AlarmActionActivity::class.java).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      putExtra(AlarmRingingActivity.EXTRA_TASK_ID, taskId)
      putExtra(AlarmRingingActivity.EXTRA_TITLE, title)
      putExtra(AlarmRingingActivity.EXTRA_BODY, body)
      if (action != null) putExtra(AlarmRingingActivity.EXTRA_ACTION, action)
    }
    return PendingIntent.getActivity(this, taskId.hashCode() xor salt, i, piFlags())
  }

  /**
   * Opens the full-screen alarm straight away, over whatever the phone is showing (an app in use, the home screen, the lock screen).
   * A full-screen notification alone is only a small pop-up while the phone is in use; Android lets an app start its own screen from the
   * background when the person has switched on "Display over other apps" for it (Settings > Full-screen alarms). Without it nothing
   * is lost: the full-screen notification below still does its part on a locked phone.
   */
  private fun showRingingScreenNow(taskId: String) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) return
      startActivity(Intent(this, AlarmRingingActivity::class.java).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        putExtra(AlarmRingingActivity.EXTRA_TASK_ID, taskId)
        putExtra(AlarmRingingActivity.EXTRA_TITLE, title)
        putExtra(AlarmRingingActivity.EXTRA_BODY, body)
      })
    } catch (e: Exception) {
      AlarmLog.add(this, "Opening the alarm screen directly failed (${e.javaClass.simpleName})")
    }
  }

  private fun buildNotification(taskId: String): Notification {
    val ringing = Intent(this, AlarmRingingActivity::class.java).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      putExtra(AlarmRingingActivity.EXTRA_TASK_ID, taskId)
      putExtra(AlarmRingingActivity.EXTRA_TITLE, title)
      putExtra(AlarmRingingActivity.EXTRA_BODY, body)
    }
    val fullScreen = PendingIntent.getActivity(this, taskId.hashCode(), ringing, piFlags())
    @Suppress("DEPRECATION")
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(this, CHANNEL_ID) else Notification.Builder(this)
    builder
      .setContentTitle(title)
      .setContentText(body.ifEmpty { "Task due now" })
      .setSmallIcon(applicationInfo.icon)
      .setCategory(Notification.CATEGORY_ALARM)
      .setPriority(Notification.PRIORITY_MAX)
      .setOngoing(true)
      .setFullScreenIntent(fullScreen, true)
      .setContentIntent(fullScreen)
    // A Working Dashboard task also gets DAR (done, and in the Daily Activity Report); it and a to-do can be turned
    // into a plain reminder (Reminder only): the ringing stops and it reminds by notification from then on.
    val isWd = taskId.startsWith("wd:")
    val isWalk = taskId.startsWith("walk:")
    val canRemind = isWd || taskId.startsWith("todo:") || isWalk
    // The snooze length the alarm was booked with (~s<minutes> on its id: 10 for a medicine, the alarm's own choice
    // for the alarm clock), 15 when it does not say - the same rule AlarmActions snoozes by.
    val snoozeLabel = "Snooze ${AlarmActions.minutesOf(taskId)}m"
    // With a wake-up challenge (maths / shake) Done opens the ringing screen, where the challenge is, not a silent answer.
    val doneNeedsScreen = (clockAlarm || (taskId.startsWith("alarm:med-") && AlarmStore.challengeMedicine(this))) && AlarmStore.challenge(this) != "none" && !taskId.contains("~wc")
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      // Android's own action row stops at three buttons, so the buttons are drawn in a layout of their own.
      val small = RemoteViews(packageName, R.layout.alarm_notification_small)
      small.setTextViewText(R.id.alarm_title, title)
      small.setTextViewText(R.id.alarm_body, body.ifEmpty { "Task due now" })
      val withButtons = withButtons@{ compact: Boolean ->
        val v = RemoteViews(packageName, R.layout.alarm_notification_big)
        v.setTextViewText(R.id.alarm_title, title)
        v.setTextViewText(R.id.alarm_body, body.ifEmpty { "Task due now" })
        // The heads-up banner is short: one line of title and the buttons.
        if (compact) { v.setInt(R.id.alarm_title, "setMaxLines", 1); v.setViewVisibility(R.id.alarm_body, View.GONE) }
        if (AlarmActions.isWaterAlarm(taskId)) {
          // Water: how much was drunk, or skip it, or snooze - five buttons in the order the person reads them.
          val slots = listOf(R.id.alarm_btn_snooze to ("+250" to "ADD250"), R.id.alarm_btn_done to ("+500" to "ADD500"),
            R.id.alarm_btn_dar to ("+750" to "ADD750"), R.id.alarm_btn_remind to ("Skip" to "SKIP"), R.id.alarm_btn_extra to ("Snooze" to "SNOOZE"))
          slots.forEachIndexed { n, (id, st) ->
            v.setViewVisibility(id, View.VISIBLE)
            v.setTextViewText(id, st.first)
            v.setOnClickPendingIntent(id, actionPendingIntent(taskId, st.second, 41 + n))
          }
          return@withButtons v
        }
        v.setTextViewText(R.id.alarm_btn_snooze, snoozeLabel)
        v.setOnClickPendingIntent(R.id.alarm_btn_snooze, actionPendingIntent(taskId, "SNOOZE", 13))
        v.setOnClickPendingIntent(R.id.alarm_btn_done, if (doneNeedsScreen) fullScreen else actionPendingIntent(taskId, "DONE", 17))
        if (isWalk) v.setTextViewText(R.id.alarm_btn_done, walkDoneLabel(taskId))
        if (isWd) v.setOnClickPendingIntent(R.id.alarm_btn_dar, actionPendingIntent(taskId, "DAR", 23))
        else v.setViewVisibility(R.id.alarm_btn_dar, View.GONE)
        if (isWalk) { v.setTextViewText(R.id.alarm_btn_remind, "Skip"); v.setOnClickPendingIntent(R.id.alarm_btn_remind, actionPendingIntent(taskId, "SKIP", 29)) }
        else if (canRemind) v.setOnClickPendingIntent(R.id.alarm_btn_remind, actionPendingIntent(taskId, "REMIND", 19))
        else v.setViewVisibility(R.id.alarm_btn_remind, View.GONE)
        v
      }
      builder
        .setStyle(Notification.DecoratedCustomViewStyle())
        .setCustomContentView(small)
        .setCustomBigContentView(withButtons(false))
        .setCustomHeadsUpContentView(withButtons(true))
    } else {
      builder
        .addAction(0, snoozeLabel, actionPendingIntent(taskId, "SNOOZE", 13))
        .addAction(0, if (isWalk) walkDoneLabel(taskId) else "Done", if (doneNeedsScreen) fullScreen else actionPendingIntent(taskId, "DONE", 17))
      if (isWalk) builder.addAction(0, "Skip", actionPendingIntent(taskId, "SKIP", 29))
      else if (isWd) builder.addAction(0, "DAR", actionPendingIntent(taskId, "DAR", 23))
      else if (canRemind) builder.addAction(0, "Reminder only", actionPendingIntent(taskId, "REMIND", 19))
    }
    return builder.build()
  }

  /** The Done button's words on a walk: id ("I am up" for the sitting alert, "I walked" for a timed reminder). */
  private fun walkDoneLabel(taskId: String): String = if (taskId.startsWith("walk:sit-")) "I am up" else "I walked"

  private fun ensureChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (nm.getNotificationChannel(CHANNEL_ID) != null) return
    nm.createNotificationChannel(
      NotificationChannel(CHANNEL_ID, "Ringing task alarms", NotificationManager.IMPORTANCE_HIGH).apply {
        description = "Shown while a task alarm is ringing. The sound itself is played by the alarm, not this channel."
        setSound(null, null)
        enableVibration(false)
      }
    )
  }

  /** Candidate sounds, best first: the app's choice (the bundled Bell by default), then the phone's alarm, ringtone and notification sounds. */
  private fun soundSources(sound: String): List<() -> MediaPlayer> {
    val list = mutableListOf<() -> MediaPlayer>()
    // "default" is the app's own gentle Calm (1.2.2, the owner's choice for alarms too; it was the Bell); "system" asks for the
    // phone's own sounds straight away (the list below).
    val name = if (sound == "default") "calm" else sound
    val rawId = if (name == "system") 0 else resources.getIdentifier(name, "raw", packageName)
    if (rawId != 0) list.add {
      MediaPlayer().also { mp -> resources.openRawResourceFd(rawId).use { fd -> mp.setDataSource(fd.fileDescriptor, fd.startOffset, fd.length) } }
    }
    for (type in intArrayOf(RingtoneManager.TYPE_ALARM, RingtoneManager.TYPE_RINGTONE, RingtoneManager.TYPE_NOTIFICATION)) {
      val uri = RingtoneManager.getDefaultUri(type) ?: continue
      list.add { MediaPlayer().also { mp -> mp.setDataSource(this, uri) } }
    }
    return list
  }

  /** Raises the alarm volume to the floor chosen in the app, never lowers it. */
  private fun raiseVolumeToFloor() {
    val pct = (ringingTaskId?.let { AlarmActions.volumeOf(it) }) ?: AlarmStore.minVolumePct(this)
    if (pct <= 0 || volumeBefore >= 0) return
    try {
      val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
      val max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM)
      val want = Math.ceil(max * pct / 100.0).toInt().coerceIn(1, max)
      val now = am.getStreamVolume(AudioManager.STREAM_ALARM)
      if (now < want) {
        am.setStreamVolume(AudioManager.STREAM_ALARM, want, 0)
        volumeBefore = now
        volumeRaisedTo = want
        AlarmLog.add(this, "Alarm volume raised to $want of $max")
      }
    } catch (e: Exception) { AlarmLog.add(this, "Could not raise the alarm volume: ${e.javaClass.simpleName}") }
  }

  /** Puts the volume of whatever is playing (the player, or the backup ringtone) at v. */
  private fun setSoundVolume(v: Float) {
    rampVolume = v
    try { player?.setVolume(v, v) } catch (_: Exception) {}
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) { try { backup?.volume = v } catch (_: Exception) {} }
  }

  /** Starts quiet and rises to full over the chosen seconds (set in the app); full at once when 0. Alarms-screen alarms only. */
  private fun startRamp() {
    val secs = AlarmStore.rampSeconds(this)
    if (!clockAlarm || secs <= 0) { setSoundVolume(1f); return }     // also puts back the volume of an earlier alarm's rise
    var step = 0
    val tick = object : Runnable {
      override fun run() {
        step++
        val v = (0.15f + 0.85f * step / secs).coerceAtMost(1f)
        setSoundVolume(v)
        if (v < 1f) handler.postDelayed(this, 1000L)
      }
    }
    setSoundVolume(0.15f)
    handler.postDelayed(tick, 1000L)
  }

  private fun alarmAttrs(): AudioAttributes = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_ALARM)
    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
    .build()

  /** Takes the audio focus the way an alarm clock does, so nothing else (media, a muted routing) keeps it quiet. */
  private fun requestAlarmFocus() {
    if (focus != null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    try {
      val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
      val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
        .setAudioAttributes(alarmAttrs()).setAcceptsDelayedFocusGain(false).setOnAudioFocusChangeListener { }.build()
      val got = am.requestAudioFocus(req)
      if (got != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) AlarmLog.add(this, "Audio focus not granted ($got)")
      focus = req
    } catch (_: Exception) {}
  }

  /**
   * A volume button silences the ring (sound and vibration) until the alarm is answered; nothing brings it back. The screen
   * and the notification with Snooze / Done stay.
   */
  private fun silenceRinging(why: String) {
    if (silenced) return
    silenced = true
    handler.removeCallbacks(resumeTask)
    paused = true
    try { player?.pause() } catch (_: Exception) {}
    try { backup?.stop() } catch (_: Exception) {}
    backup = null
    soundPlaying = false
    try { vibrator?.cancel() } catch (_: Exception) {}
    vibrator = null
    AlarmLog.add(this, "Ring silenced ($why); waiting for Snooze or Done")
  }

  /**
   * Volume buttons pressed while the alarm rings with the phone in use (no alarm screen in front to catch them): Android
   * changes a volume and says so. Changes in the first moments are the service's own (it raises the alarm volume).
   */
  private fun watchVolumeButtons() {
    if (volumeWatch != null) return
    val r = object : BroadcastReceiver() {
      override fun onReceive(context: Context?, intent: Intent?) {
        if (ringingTaskId == null || System.currentTimeMillis() - ringStartedAt < OWN_VOLUME_MS) return
        silenceRinging("volume button")
      }
    }
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) registerReceiver(r, IntentFilter(VOLUME_CHANGED), Context.RECEIVER_EXPORTED)
      else @Suppress("UnspecifiedRegisterReceiverFlag") registerReceiver(r, IntentFilter(VOLUME_CHANGED))
      volumeWatch = r
    } catch (_: Exception) { /* the alarm screen still catches the buttons itself */ }
  }

  /** Holds the sound and vibration for `ms`; the alarm itself keeps waiting for its answer, and rings again after. */
  private fun pauseRinging(ms: Long) {
    handler.removeCallbacks(resumeTask)
    if (ms <= 0L) { resumeRinging(); return }
    paused = true
    try { player?.pause() } catch (_: Exception) {}
    try { backup?.stop() } catch (_: Exception) {}
    backup = null
    try { vibrator?.cancel() } catch (_: Exception) {}
    vibrator = null
    handler.postDelayed(resumeTask, ms)
    // A long drinking pause (up to 5 minutes) must not run into the give-up time: keep at least 2 minutes of ringing after it.
    val needAt = System.currentTimeMillis() + ms + 120_000L
    val gt = giveUpTask
    if (gt != null && giveUpAt < needAt) { handler.removeCallbacks(gt); giveUpAt = needAt; handler.postDelayed(gt, ms + 120_000L) }
    AlarmLog.add(this, "Ringing held for ${ms / 1000} s (drinking)")
  }

  private fun resumeRinging() {
    handler.removeCallbacks(resumeTask)
    if (!paused || silenced) return
    paused = false
    if (ringingTaskId == null) return
    try { player?.start() } catch (_: Exception) { try { player?.release() } catch (_: Exception) {}; player = null }
    startRinging()                      // a new player if the old one is gone, and the vibration again
    handler.postDelayed({ checkSound() }, 1500L)
    AlarmLog.add(this, "Ringing again after the pause")
  }

  private fun checkSound() {
    if (paused) return
    if (ringingTaskId == null || effectiveSound == "silent") return
    val mp = player
    val ok = try { mp != null && mp.isPlaying } catch (_: Exception) { false }
    if (ok) return
    if (backup != null) return
    AlarmLog.add(this, "Player was not really playing: backup ringtone started")
    try {
      val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM) ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
      val r = RingtoneManager.getRingtone(this, uri) ?: return
      r.audioAttributes = alarmAttrs()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) r.isLooping = true
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) r.volume = rampVolume
      r.play()
      backup = r
      soundPlaying = true
    } catch (_: Exception) {}
  }

  private fun startRinging() {
    // A walk: reminder may carry its own ringtone (~t<sound>) like an alarm; without one it uses the app-wide sound.
    val walkSound = if (ringingTaskId?.startsWith("walk:") == true) ringingTaskId?.let { AlarmActions.soundOf(it) } else null
    val ownSound = walkSound ?: (if (clockAlarm) ringingTaskId?.let { AlarmActions.soundOf(it) } ?: AlarmStore.clockSound(this) else AlarmStore.sound(this))
    // The phone's own switch wins: on Vibrate there is no sound, on Silent no sound and no vibration.
    val sound = if (RingerMode.soundAllowed(this)) ownSound else "silent"
    effectiveSound = sound
    if (sound == "silent") AlarmLog.add(this, if (ownSound != "silent") "Phone is on ${RingerMode.of(this)}: no sound" else "Sound is set to Silent in the app")
    if (sound != "silent") { if (clockAlarm) raiseVolumeToFloor(); requestAlarmFocus() }
    if (player == null && sound != "silent") {
      for (make in soundSources(sound)) {
        var created: MediaPlayer? = null
        try {
          val mp = make()
          created = mp
          mp.setAudioAttributes(
            AudioAttributes.Builder()
              .setUsage(AudioAttributes.USAGE_ALARM) // The phone's own alarm stream and Do Not Disturb rules; Silent and Vibrate are checked above.
              .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
              .build()
          )
          // The wake lock is a nicety: a phone that refuses it must still ring.
          try { mp.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK) } catch (_: Exception) {}
          mp.isLooping = true
          mp.setOnErrorListener { m, _, _ ->
            // The player died mid-ring (media server restarted, e.g. after a night in Doze): ring again from scratch.
            try { m.release() } catch (_: Exception) {}
            AlarmLog.add(this, "Player error, restarting the sound")
            if (player === m) { player = null; soundPlaying = false; startRinging() }
            true
          }
          mp.prepare()
          mp.start()
          player = mp
          soundPlaying = true
          AlarmLog.add(this, "Sound playing ($sound)")
          break
        } catch (e: Exception) {
          try { created?.release() } catch (_: Exception) {}
          AlarmLog.add(this, "Sound source failed: ${e.javaClass.simpleName} ${e.message ?: ""}")
          player = null    // try the next sound; with none readable the vibration still runs
        }
      }
    }
    if (vibrator == null && RingerMode.vibrationAllowed(this)) {
      vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
      } else {
        @Suppress("DEPRECATION")
        getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        vibrator?.vibrate(VibrationEffect.createWaveform(VIBRATE_PATTERN, 0))
      } else {
        @Suppress("DEPRECATION")
        vibrator?.vibrate(VIBRATE_PATTERN, 0)
      }
    }
  }

  /** Ten minutes unanswered: stop the noise and leave an ordinary "Missed" notification to tap. */
  private fun giveUp(taskId: String) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(Service.STOP_FOREGROUND_REMOVE)
      else @Suppress("DEPRECATION") stopForeground(true)
    } catch (_: Exception) {}
    AlarmLog.add(this, "Not answered, gave up ringing")
    AlarmHistory.add(this, taskId, "missed", title)
    // Once more, a few minutes later (a setting), when switched on (the extra ring carries ~rr so it is not repeated again).
    if (clockAlarm && AlarmStore.reRing(this) && !taskId.contains("~rr")) {
      try { AlarmStore.schedule(this, "$taskId~rr", System.currentTimeMillis() + AlarmStore.reRingMinutes(this) * 60_000L, title, body) } catch (_: Exception) {}
    }
    postUnanswered(taskId, title, body, "Missed")
    stopSelf()
  }

  /** An ordinary notification for an alarm that is no longer ringing; tapping it opens the app on that task. */
  private fun postUnanswered(taskId: String, label: String, text: String, prefix: String) {
    try {
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val open = (packageManager.getLaunchIntentForPackage(packageName) ?: Intent()).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        putExtra(AlarmRingingActivity.EXTRA_TASK_ID, taskId)
      }
      val pi = PendingIntent.getActivity(this, taskId.hashCode() xor 19, open, piFlags())
      @Suppress("DEPRECATION")
      val b = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(this, CHANNEL_ID) else Notification.Builder(this)
      nm.notify(
        taskId.hashCode(),
        b.setContentTitle("$prefix: $label").setContentText(text.ifEmpty { "Not answered" })
          .setSmallIcon(applicationInfo.icon).setAutoCancel(true).setContentIntent(pi).build()
      )
    } catch (_: Exception) {}
  }

  override fun onDestroy() {
    handler.removeCallbacksAndMessages(null)
    try { volumeWatch?.let { unregisterReceiver(it) } } catch (_: Exception) {}
    volumeWatch = null
    silenced = false
    player?.let {
      try { if (it.isPlaying) it.stop() } catch (_: Exception) {}
      it.release()
    }
    player = null
    try { backup?.stop() } catch (_: Exception) {}
    backup = null
    try {
      focus?.let { (getSystemService(Context.AUDIO_SERVICE) as AudioManager).abandonAudioFocusRequest(it) }
    } catch (_: Exception) {}
    focus = null
    // The alarm volume goes back to what it was, unless the person has changed it since.
    if (volumeBefore >= 0) {
      try {
        val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
        if (am.getStreamVolume(AudioManager.STREAM_ALARM) == volumeRaisedTo) am.setStreamVolume(AudioManager.STREAM_ALARM, volumeBefore, 0)
      } catch (_: Exception) {}
    }
    volumeBefore = -1
    soundPlaying = false
    vibrator?.cancel()
    vibrator = null
    ringingTaskId = null
    super.onDestroy()
  }
}
