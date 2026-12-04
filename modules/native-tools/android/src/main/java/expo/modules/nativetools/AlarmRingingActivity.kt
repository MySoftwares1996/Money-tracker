package expo.modules.nativetools

import org.json.JSONArray
import android.app.NotificationManager
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.drawable.GradientDrawable
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.Bundle
import android.os.CountDownTimer
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.widget.Toast
import android.view.WindowManager
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView

/**
 * One alarm on the ringing screen: the stack keeps one per alarm that came in while the screen was up, the front one
 * first. `ignored` / `firstDueAt` come from the optional intent extras EXTRA_IGNORED / EXTRA_FIRST_DUE (0 when not given).
 */
data class RingingAlarm(
  val taskId: String?,
  val title: String,
  val body: String,
  val startedAt: Long,
  val ignored: Int = 0,
  val firstDueAt: Long = 0L,
)

/**
 * The ring around the tool's symbol on the ringing screen: it fills clockwise with the time the alarm has been ringing
 * (a full circle at AlarmRingingActivity.RING_FULL_MS) and turns from blue to red as it nears full (on the white screen).
 */
class AlarmRingProgressView(context: Context) : View(context) {
  var progress = 0f
    set(value) { field = value.coerceIn(0f, 1f); invalidate() }

  private val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; color = Color.parseColor("#E5E5EA") }
  private val arcPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
  private val discPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL; color = Color.parseColor("#F2F2F7") }
  private val box = RectF()

  /** iOS blue (#007AFF) until 60 % full, then towards iOS red (#FF3B30) at full: visible on the white screen. */
  fun arcColor(p: Float): Int {
    val t = ((p - 0.6f) / 0.4f).coerceIn(0f, 1f)
    return Color.rgb((0f + 255f * t).toInt(), (122f + (59f - 122f) * t).toInt(), (255f + (48f - 255f) * t).toInt())
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val size = minOf(width, height).toFloat()
    if (size <= 0f) return
    val stroke = size * 0.055f
    val half = stroke / 2f
    val left = (width - size) / 2f
    val top = (height - size) / 2f
    box.set(left + half, top + half, left + size - half, top + size - half)
    canvas.drawCircle(width / 2f, height / 2f, size / 2f - stroke * 1.8f, discPaint)
    trackPaint.strokeWidth = stroke
    arcPaint.strokeWidth = stroke
    canvas.drawOval(box, trackPaint)
    if (progress > 0f) {
      arcPaint.color = arcColor(progress)
      canvas.drawArc(box, -90f, 360f * progress, false, arcPaint)
    }
  }
}

/**
 * Rings a task alarm over the lock screen, on the system Alarm audio stream,
 * independently of whether the React Native JS layer has started yet - a
 * cold JS start can take a couple of seconds, too slow for the first instant
 * of an alarm. AlarmReceiver launches this through a full-screen-intent
 * notification, which is the one Android-sanctioned way to bring an Activity
 * to the foreground from the background: the OS promotes it straight to
 * here, full screen, when the device is locked or asleep.
 *
 * Every button below only stops the native ringing and hands off to
 * MainActivity with the chosen action as an intent extra - the real
 * Done/Ack/Snooze/recurrence logic stays in one place, the existing JS task
 * store (src/notify.js, src/TaskAlarmOverlay.js), instead of being
 * duplicated here in Kotlin. A plain "Open" tap does the same with no action,
 * which src/TaskAlarmOverlay.js treats as "show the ringing sheet".
 *
 * The look is iOS-style: the whole screen is white (iOS light) with black text, a ring fills while it
 * rings, two big round answers (Snooze 💤, Done ✓) and round symbol buttons under them, four to a row, for every other answer
 * (Snooze…, Snooze to date, To notification, Repeat, Skip, Move, Stop…, Stop sound, Open app): everything is on the screen, nothing is
 * hidden behind a gesture or a list. "Snooze…" opens an iOS-style action sheet (presets and "Pick date and time…", a wheel picker,
 * SNOOZEAT<epoch ms>); "To notification" asks first (NOTIFY); "Repeat" opens a sheet (REPEAT<code>, see src/ringActions.js).
 * Several alarms at once are kept in `ringing` (front first) and shown as a small stack.
 */
class AlarmRingingActivity : Activity() {
  private var mediaPlayer: MediaPlayer? = null
  private var vibrator: Vibrator? = null
  private val handler = android.os.Handler(android.os.Looper.getMainLooper())
  private var drinkingUntil = 0L          // while the water alarm is held for "I'm drinking": when the ring comes back
  private var drinkTimer: CountDownTimer? = null
  private var countdownView: TextView? = null
  private var ringView: AlarmRingProgressView? = null     // the call-style screen's ring (null on the water screen)
  private var ringingText: TextView? = null               // "Ringing 1:35" inside it
  private var openDialog: android.app.Dialog? = null      // a list or picker for the front alarm; closed when the front alarm changes

  /** Every second: the ring and "Ringing m:ss" follow how long the front alarm has rung. */
  private val tick = object : Runnable {
    override fun run() {
      updateRing()
      if (!isFinishing) handler.postDelayed(this, 1000L)
    }
  }

  /** One round symbol button under the two big answers: the symbol, a short caption under it, the full words for TalkBack, what it does. */
  private class SymbolAnswer(val symbol: String, val caption: String, val description: String, val danger: Boolean, val act: () -> Unit)

  companion object {
    /** Round symbol buttons in a row. */
    const val COLUMNS = 4
    /** The ring is a full circle after this long ringing. */
    const val RING_FULL_MS = 5 * 60_000L
    /** The white iOS light look of the ringing screen: every colour of it is here (background, texts, answers, sheets). */
    val ALARM_BG: Int = Color.parseColor("#FFFFFF")
    val ALARM_INK: Int = Color.parseColor("#000000")       // clock, title, row labels on sheets
    val ALARM_SECOND: Int = Color.parseColor("#3C3C43")    // secondary lines
    val ALARM_ORANGE: Int = Color.parseColor("#FF9500")    // Snooze
    val ALARM_GREEN: Int = Color.parseColor("#34C759")     // Done
    val LIST_FILL: Int = Color.parseColor("#F2F2F7")       // the round symbol buttons under the two answers
    val DANGER_FILL: Int = Color.parseColor("#FFE5E3")     // Stop sound's round button
    val GROUP_FILL: Int = Color.parseColor("#F9F9F9")      // the action sheet's group
    val SHEET_FILL: Int = Color.parseColor("#F2F2F7")      // rows on the white sheets
    val SHEET_BG: Int = Color.parseColor("#FFFFFF")
    val CANCEL_FILL: Int = Color.parseColor("#FFFFFF")
    val IOS_BLUE: Int = Color.parseColor("#007AFF")
    val HAIRLINE: Int = Color.parseColor("#D1D1D6")
    val WHEEL_GREY: Int = Color.parseColor("#8A8A8E")
    /** An alarm left on the stack this long (the screen was closed some other way) is dropped. */
    private const val STALE_MS = 2 * 3_600_000L
    /** Optional: how many times this alarm already rang unanswered, and when it first rang (epoch ms). */
    const val EXTRA_IGNORED = "ignoredCount"
    const val EXTRA_FIRST_DUE = "firstDueAt"
    /** The alarms on this screen, the front one first. Answering one removes it; the screen closes when none are left. */
    val ringing = ArrayList<RingingAlarm>()
    const val DRINK_PAUSE_MS = 45_000L
    /** How long "I'm drinking" holds the ring: the person picks one; the last one picked is remembered. */
    val DRINK_CHOICES_S = intArrayOf(30, 45, 60, 120, 300)
    private const val DRINK_PREFS = "water_alarm"
    private const val DRINK_KEY = "drink_pause_s"
    const val EXTRA_TASK_ID = "taskId"
    const val EXTRA_TITLE = "title"
    const val EXTRA_BODY = "body"
    const val EXTRA_ACTION = "alarmAction"
    private val VIBRATE_PATTERN = longArrayOf(0, 600, 400, 600, 400, 900)
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(
        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
          WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
          WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
      )
    }
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    lightBars()
    showAlarm()
  }

  /** White status and navigation bars with dark icons, to match the white ringing screen. */
  @Suppress("DEPRECATION")
  private fun lightBars() {
    try {
      window.statusBarColor = ALARM_BG
      window.navigationBarColor = ALARM_BG
      var flags = window.decorView.systemUiVisibility
      flags = flags or View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) flags = flags or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
      window.decorView.systemUiVisibility = flags
    } catch (_: Throwable) {}
  }

  /**
   * Shows the alarm the current intent is for. Called again from onNewIntent: this activity is singleInstance, so a
   * second alarm arriving while it is open comes here instead of a new screen, and the screen (and the wd: hand-over)
   * must follow it - the old layout used to stay up while Done answered the newer alarm.
   */
  private fun showAlarm() {
    // A Working Dashboard alert shows the app's own Past Due Alert screen (Snooze / Move / Mark done...) instead of
    // this plain one. The ringing service keeps sounding until an answer is given there.
    if (intent.getStringExtra(EXTRA_TASK_ID)?.startsWith("wd:") == true && AlarmRingService.ringingTaskId != null) {
      val open = (packageManager.getLaunchIntentForPackage(packageName) ?: Intent()).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        putExtra(EXTRA_TASK_ID, intent.getStringExtra(EXTRA_TASK_ID))
      }
      try { startActivity(open) } catch (_: Exception) {}
      // Other alarms still waiting on this screen stay; it closes only when it has none.
      if (ringing.isEmpty()) { finish(); return }
    } else {
      track(intent)
    }

    closeDialog()
    setContentView(buildLayout())
    // The ringing service plays the sound; this screen only plays it itself if the service could not start.
    // Not at once: the service may be a moment behind this screen, and both playing would sound doubled.
    handler.removeCallbacksAndMessages(null)
    handler.postDelayed({
      if (!isFinishing && !AlarmRingService.soundPlaying && !AlarmRingService.silenced && mediaPlayer == null) startAlarmAudioAndVibration()
    }, 900L)
    handler.post(tick)
  }

  /** The alarm an intent is for. The title is kept as sent ("" when none), the same as AlarmActions.handle was given before. */
  private fun cardFrom(i: Intent): RingingAlarm = RingingAlarm(
    i.getStringExtra(EXTRA_TASK_ID),
    i.getStringExtra(EXTRA_TITLE) ?: "",
    i.getStringExtra(EXTRA_BODY) ?: "",
    System.currentTimeMillis(),
    i.getIntExtra(EXTRA_IGNORED, 0),
    i.getLongExtra(EXTRA_FIRST_DUE, 0L),
  )

  /** Puts the intent's alarm at the front of the stack (an alarm already on it keeps the time it started ringing). */
  private fun track(i: Intent) {
    val now = System.currentTimeMillis()
    ringing.removeAll { now - it.startedAt > STALE_MS }
    val c = cardFrom(i)
    val old = ringing.firstOrNull { it.taskId == c.taskId }
    if (old != null) ringing.remove(old)
    ringing.add(0, old?.copy(title = c.title, body = c.body) ?: c)
  }

  /** The alarm on the front card (the intent's own when the stack is empty). */
  private fun currentCard(): RingingAlarm = ringing.firstOrNull() ?: cardFrom(intent)

  /** Shows the front card again, after an answer took the previous one off or a back card was tapped. */
  private fun showFront() {
    closeDialog()
    setContentView(buildLayout())
    handler.removeCallbacks(tick)
    handler.post(tick)
  }

  /** A back card was tapped: it comes to the front. */
  private fun bringToFront(c: RingingAlarm) {
    if (!ringing.remove(c)) return
    ringing.add(0, c)
    showFront()
  }

  private fun closeDialog() {
    try { openDialog?.dismiss() } catch (_: Exception) {}
    openDialog = null
  }

  private fun updateRing() {
    val c = ringing.firstOrNull() ?: return
    val ms = (System.currentTimeMillis() - c.startedAt).coerceAtLeast(0L)
    ringView?.progress = ms.toFloat() / RING_FULL_MS.toFloat()
    ringingText?.text = w("Ringing {t}", "t" to minSec(ms))
  }

  /** "1:35". */
  private fun minSec(ms: Long): String {
    val s = ms / 1000L
    return String.format(java.util.Locale.US, "%d:%02d", s / 60L, s % 60L)
  }

  /**
   * Volume up / down / mute while the alarm rings: the sound and the vibration stop (like a phone's own alarm clock), and the
   * screen stays until Snooze or Done is pressed. The button does not change the volume.
   */
  override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
    if (isVolumeKey(keyCode)) { silenceRing(); return true }
    return super.onKeyDown(keyCode, event)
  }

  override fun onKeyUp(keyCode: Int, event: KeyEvent?): Boolean {
    if (isVolumeKey(keyCode)) return true
    return super.onKeyUp(keyCode, event)
  }

  private fun isVolumeKey(keyCode: Int) =
    keyCode == KeyEvent.KEYCODE_VOLUME_UP || keyCode == KeyEvent.KEYCODE_VOLUME_DOWN || keyCode == KeyEvent.KEYCODE_VOLUME_MUTE

  private var silencedHere = false
  /** A word on this screen in the app's language (AlarmWords). */
  private fun w(en: String, vararg values: Pair<String, Any>): String = AlarmWords.say(this, en, *values)
  private fun silenceRing() {
    if (silencedHere) return
    silencedHere = true
    AlarmRingService.silence(this)
    stopAlarmAudioAndVibration()
    try { Toast.makeText(this, w("Alarm sound off. Tap Snooze or Done."), Toast.LENGTH_LONG).show() } catch (_: Exception) {}
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    silencedHere = false               // a new alarm on this screen can be silenced again
    setIntent(intent)
    showAlarm()
  }

  /**
   * The priority an alarm was set with: the booked id ends with ~p0 (low) .. ~p3 (critical); 1 (normal) when it does
   * not say. It chooses the colour of the whole screen, so how urgent it is can be read at a glance.
   */
  private fun priorityOf(taskId: String?): Int {
    val m = Regex("~p([0-3])").find(taskId ?: "") ?: return 1
    return m.groupValues[1].toInt()
  }

  /** The snooze length the alarm was set with (the ~s<minutes> on its id), read the same way as the Snooze button books it. */
  private fun snoozeMinutesOf(taskId: String?): Int = AlarmActions.minutesOf(taskId ?: "").toInt()

  /** dp to pixels. */
  private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

  /** A rounded button: filled (`fill`) or outlined, text colour `fg`. */
  private fun pill(label: String, fill: Int?, fg: Int, onClick: () -> Unit): Button = Button(this).apply {
    text = label
    isAllCaps = false
    textSize = 17f
    setTypeface(typeface, android.graphics.Typeface.BOLD)
    setTextColor(fg)
    stateListAnimator = null
    background = GradientDrawable().apply {
      cornerRadius = dp(30).toFloat()
      if (fill != null) setColor(fill) else { setColor(Color.TRANSPARENT); setStroke(dp(1), Color.parseColor("#C9CBE0")) }
    }
    layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(58)).apply { topMargin = dp(10) }
    setOnClickListener { onClick() }
  }

  /** Built in code rather than from an XML layout resource, so this stays one self-contained file. Shows the front alarm. */
  private fun buildLayout(): View {
    val card = currentCard()
    ringView = null
    ringingText = null
    val taskId = card.taskId
    if (AlarmActions.isWaterAlarm(taskId)) {
      return buildWaterLayout(card)
    }
    // The call-style screen sits in a scroll view that fills the screen: on a tall phone it looks the same as before (the ring takes
    // the spare height), on a short one the round buttons below the ring can still all be reached by scrolling.
    val root = buildCallLayout(card)
    return android.widget.ScrollView(this).apply {
      isFillViewport = true
      isVerticalScrollBarEnabled = false
      setBackgroundColor(ALARM_BG)
      addView(root, android.view.ViewGroup.LayoutParams(android.view.ViewGroup.LayoutParams.MATCH_PARENT, android.view.ViewGroup.LayoutParams.WRAP_CONTENT))
    }
  }

  /** The water alarm: its own look and answers (the amounts, "I'm drinking", Skip, Snooze), unchanged by the call-style redesign. */
  private fun buildWaterLayout(card: RingingAlarm): LinearLayout {
    val title = card.title.ifEmpty { w("Task due") }
    val body = card.body
    val taskId = card.taskId
    val priority = priorityOf(taskId)
    // The wash at the top says how urgent it is at a glance; the page below it is always white.
    // The tint says which tool the alarm belongs to (AlarmActions.tintFor); a critical one stays red, and an id with
    // no known tool falls back to the priority wash.
    val priorityWash = when (priority) {
      0 -> "#DDF6EE"
      2 -> "#FFEBCB"
      3 -> "#FFD9D9"
      else -> "#EAE3FF"
    }
    val wash = if (priority == 3) priorityWash else (AlarmActions.tintFor(taskId) ?: priorityWash)
    val badge = when (priority) {
      0 -> "LOW PRIORITY"
      2 -> "HIGH PRIORITY"
      3 -> "CRITICAL"
      else -> ""
    }
    val ink = Color.parseColor("#17142B")
    val soft = Color.parseColor("#6E6A85")

    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(Color.parseColor(wash), Color.parseColor("#F7F8FC"), Color.parseColor("#F7F8FC")))
      gravity = Gravity.CENTER_HORIZONTAL
      setPadding(dp(24), dp(56), dp(24), dp(28))
    }
    stackHeader(false)?.let { root.addView(it) }
    val now = java.util.Date()
    root.addView(TextView(this).apply {
      text = java.text.SimpleDateFormat("EEEE, d MMMM", AlarmWords.locale(this@AlarmRingingActivity)).format(now)
      setTextColor(soft); textSize = 14f; gravity = Gravity.CENTER
    })
    root.addView(TextView(this).apply {
      text = java.text.SimpleDateFormat("h:mm", java.util.Locale.getDefault()).format(now)
      setTextColor(ink); textSize = 76f; gravity = Gravity.CENTER
      setTypeface(typeface, android.graphics.Typeface.BOLD)
      includeFontPadding = false
      setPadding(0, dp(6), 0, dp(4))
    })
    if (badge.isNotEmpty()) {
      root.addView(TextView(this).apply {
        text = badge; setTextColor(ink); textSize = 12f; letterSpacing = 0.15f; gravity = Gravity.CENTER; setPadding(0, 0, 0, dp(6))
      })
    }
    root.addView(TextView(this).apply {
      text = title; setTextColor(ink); textSize = 22f; gravity = Gravity.CENTER
      setTypeface(typeface, android.graphics.Typeface.BOLD)
    })
    root.addView(TextView(this).apply {
      text = body; setTextColor(soft); textSize = 16f; gravity = Gravity.CENTER; setPadding(0, dp(8), 0, 0)
    })
    // The bell: a violet-to-teal circle in the middle of the free space.
    root.addView(LinearLayout(this).apply {
      gravity = Gravity.CENTER
      layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f)
      addView(TextView(this@AlarmRingingActivity).apply {
        text = AlarmActions.symbolFor(taskId, title); textSize = 44f; gravity = Gravity.CENTER
        background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(Color.parseColor("#8B6BFF"), Color.parseColor("#35E0C2"))).apply { shape = GradientDrawable.OVAL }
        layoutParams = LinearLayout.LayoutParams(dp(110), dp(110))
      })
    })
    val drinking = drinkingUntil > System.currentTimeMillis()
    if (drinking) {
      // Held for "I'm drinking": a countdown, then say how much. If nothing is entered the ring comes back by itself.
      val left = ((drinkingUntil - System.currentTimeMillis()) / 1000L).coerceAtLeast(0L)
      val cd = TextView(this).apply {
        text = countdownText(left * 1000L); setTextColor(ink); textSize = 22f; gravity = Gravity.CENTER
        setTypeface(typeface, android.graphics.Typeface.BOLD); setPadding(0, dp(8), 0, dp(2))
      }
      countdownView = cd
      root.addView(cd)
      root.addView(TextView(this).apply { text = w("How much did you drink? The alarm rings again when the time is up."); setTextColor(soft); textSize = 14f; gravity = Gravity.CENTER; setPadding(0, 0, 0, dp(6)) })
    } else {
      // "I'm drinking": the person picks how long the ring stays quiet; the last choice is remembered and shown first.
      val last = drinkPauseSeconds()
      root.addView(TextView(this).apply {
        text = w("I'm drinking · keep quiet for"); setTextColor(ink); textSize = 16f; gravity = Gravity.CENTER
        setTypeface(typeface, android.graphics.Typeface.BOLD); setPadding(0, dp(8), 0, 0)
      })
      root.addView(LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        for (sec in DRINK_CHOICES_S) {
          val on = sec == last
          addView(pill(drinkLabel(sec), if (on) Color.parseColor("#4B33C8") else null, if (on) Color.WHITE else ink) { startDrinking(sec) }.apply {
            textSize = 14f
            layoutParams = LinearLayout.LayoutParams(0, dp(50), 1f).apply { topMargin = dp(8); marginStart = dp(3); marginEnd = dp(3) }
          })
        }
      })
    }
    // Water: say how much was drunk, or skip it. (Snooze rings again later.)
    root.addView(LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      for (ml in intArrayOf(250, 500, 750)) {
        addView(pill("+$ml", ink, Color.WHITE) { finishWithAction("ADD$ml") }.apply {
          layoutParams = LinearLayout.LayoutParams(0, dp(58), 1f).apply { topMargin = dp(10); marginStart = dp(4); marginEnd = dp(4) }
        })
      }
    })
    if (drinking) {
      root.addView(pill(w("Other amount…"), null, ink) { askAmount() })
      root.addView(pill(w("Ring again now"), null, soft) { endDrinking() })
    } else {
      root.addView(pill(w("Skip"), null, ink) { finishWithAction("SKIP") })
      root.addView(pill(w("Snooze {n} minutes", "n" to snoozeMinutesOf(taskId)), null, soft) { finishWithAction("SNOOZE") })
    }
    return root
  }

  /**
   * The screen's two colours (top, bottom), by the tool the alarm belongs to: water blue, medicine green, to-do / note
   * violet, bill / milk amber, walk teal, event red, the alarm clock (and anything else) indigo. A critical
   * alarm (~p3) is always red. An id with no known tool goes by its symbol (AlarmActions.symbolFor).
   */
  private fun toolColors(taskId: String?, title: String): IntArray {
    val id = taskId ?: ""
    val hex: Array<String> = when {
      priorityOf(taskId) == 3 -> arrayOf("#E5484D", "#7F1D1D")                                  // critical
      id.startsWith("alarm:med-water-") -> arrayOf("#0EA5E9", "#0369A1")                         // water
      id.startsWith("alarm:med-timer-") -> arrayOf("#4F46E5", "#1E1B6B")                         // timer
      id.startsWith("alarm:med-") -> arrayOf("#16A34A", "#14532D")                               // medicine
      id.startsWith("alarm:") -> arrayOf("#4F46E5", "#1E1B6B")                                   // alarm clock
      id.startsWith("todo:") || id.startsWith("note:") || id.startsWith("wd:") -> arrayOf("#6D4FE0", "#2A1A78")
      id.startsWith("bill:") || id.startsWith("milk:") || id.startsWith("delivery:") -> arrayOf("#F59E0B", "#B45309")
      id.startsWith("walk:") || id.startsWith("steps:") -> arrayOf("#14B8A6", "#115E59")         // walk
      id.startsWith("event:") -> arrayOf("#F43F5E", "#9F1239")                                   // calendar event
      else -> when (AlarmActions.symbolFor(taskId, title)) {
        "\uD83D\uDCA7" -> arrayOf("#0EA5E9", "#0369A1")
        "\uD83D\uDEB6" -> arrayOf("#14B8A6", "#115E59")
        "\uD83E\uDD5B" -> arrayOf("#F59E0B", "#B45309")
        else -> arrayOf("#4F46E5", "#1E1B6B")
      }
    }
    return intArrayOf(Color.parseColor(hex[0]), Color.parseColor(hex[1]))
  }

  /** The tool's name for the small line at the top ("To-Do", "Water"...), in English: shown through w(). */
  private fun toolName(taskId: String?): String {
    val id = taskId ?: ""
    return when {
      id.startsWith("alarm:med-water-") -> "Water"
      id.startsWith("alarm:med-timer-") -> "Timer"
      id.startsWith("alarm:med-") -> "Medicine"
      id.startsWith("alarm:") -> "Alarm"
      id.startsWith("todo:") -> "To-Do"
      id.startsWith("note:") -> "Note"
      id.startsWith("event:") -> "Event"
      id.startsWith("wd:") -> "Work"
      id.startsWith("walk:sit-") -> "Sitting"
      id.startsWith("walk:") || id.startsWith("steps:") -> "Walk"
      id.startsWith("milk:") || id.startsWith("delivery:") -> "Milk"
      id.startsWith("bill:") -> "Bills"
      else -> "Reminder"
    }
  }

  /**
   * "Ignored N times · M min missed": how often this alarm already rang unanswered. From the intent's EXTRA_IGNORED /
   * EXTRA_FIRST_DUE when the sender gave them, else from AlarmHistory (Alarms-screen alarms only): the "missed" rings of
   * the same alarm in the last three hours since it was last done or snoozed. Null when there is nothing to say.
   */
  private fun ignoredLine(c: RingingAlarm): String? {
    val now = System.currentTimeMillis()
    var n = 0
    var firstAt = 0L
    if (c.ignored > 0 && c.firstDueAt > 0L) {
      n = c.ignored
      firstAt = c.firstDueAt
    } else {
      val id = c.taskId ?: return null
      if (!AlarmHistory.counts(id)) return null
      val alarmId = id.split(":").getOrNull(1) ?: return null
      val list = try { org.json.JSONArray(AlarmHistory.get(this)) } catch (_: Exception) { return null }
      for (i in list.length() - 1 downTo 0) {
        val o = list.optJSONObject(i) ?: continue
        if (o.optString("alarmId") != alarmId) continue
        val at = o.optLong("at", 0L)
        if (now - at > 3 * 3_600_000L) break
        val outcome = o.optString("outcome")
        if (outcome == "done" || outcome == "snoozed" || outcome == "wake-check") break
        if (outcome == "missed") { n++; firstAt = at - AlarmStore.giveUpMinutes(this) * 60_000L }
      }
    }
    if (n <= 0 || firstAt <= 0L) return null
    val mins = ((now - firstAt) / 60_000L).coerceAtLeast(1L)
    return if (n == 1) w("Ignored once · {m} min missed", "m" to mins) else w("Ignored {n} times · {m} min missed", "n" to n, "m" to mins)
  }

  /**
   * The round symbol buttons under the two big answers that apply to this alarm (everything is on the screen, nothing is hidden in a list):
   * Snooze… (preset times), Snooze to date (the date and time wheels), To notification and Repeat (alarm-clock alarms and to-dos), Skip
   * (walking reminders), Move, Stop… (a to-do), Stop sound and Open app.
   */
  private fun symbolAnswers(taskId: String?): List<SymbolAnswer> {
    val isWalk = taskId?.startsWith("walk:") == true
    val isSit = taskId?.startsWith("walk:sit-") == true
    val isTodo = taskId?.startsWith("todo:") == true
    val isClock = taskId?.startsWith("alarm:") == true && !taskId.startsWith("alarm:med-") && !taskId.startsWith("alarm:test-") && !taskId.contains("~wc")
    val out = ArrayList<SymbolAnswer>()
    if (AlarmActions.canSnoozeHere(taskId)) {
      out.add(SymbolAnswer("\u23F1", w("Snooze…"), w("Snooze…"), false) { askSnooze() })
      out.add(SymbolAnswer("\uD83D\uDCC5", w("Snooze to date"), w("Snooze to date"), false) { askSnoozeAt() })
    }
    if (isClock || isTodo) {
      out.add(SymbolAnswer("\uD83D\uDD14", w("To notification"), w("Change to notification"), false) { askNotify() })
      out.add(SymbolAnswer("\uD83D\uDD01", w("Repeat"), w("Repeat"), false) { askRepeat(isTodo) })
    }
    if (isWalk) out.add(SymbolAnswer("\u23ED", w(if (isSit) "Skip until tomorrow" else "Skip today"), w(if (isSit) "Skip until tomorrow" else "Skip today's reminder"), false) { finishWithAction("SKIP") })
    if (AlarmActions.canMove(taskId)) out.add(SymbolAnswer("\u27A1", w("Move"), w("Move to another day"), false) { askMove() })
    if (isTodo) out.add(SymbolAnswer("\u23F9", w("Stop"), w("Stop… (days / minutes)"), false) { askStop() })
    out.add(SymbolAnswer("\uD83D\uDD15", w("Stop sound"), w("Stop sound"), true) { silenceRing() })
    out.add(SymbolAnswer("\uD83D\uDCD6", w("Open app"), w("Open app"), false) { finishWithAction(null) })
    return out
  }

  /** One thin separator line (a hairline). */
  private fun hairline(color: Int): View = View(this).apply {
    setBackgroundColor(color)
    layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 1)
  }

  /** How many rows of four the symbol buttons take. */
  private fun gridRows(count: Int): Int = (count + COLUMNS - 1) / COLUMNS

  /**
   * The round symbol buttons, four to a row: a 62 dp light-grey circle with the symbol (26 sp), a short 11.5 sp caption under it
   * (Stop sound has a red tint). Empty cells keep the columns the same width, so the last row lines up.
   */
  private fun symbolGrid(items: List<SymbolAnswer>): LinearLayout = LinearLayout(this).apply {
    orientation = LinearLayout.VERTICAL
    layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(10) }
    var i = 0
    while (i < items.size) {
      val row = LinearLayout(this@AlarmRingingActivity).apply {
        orientation = LinearLayout.HORIZONTAL
        layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(8) }
      }
      for (c in 0 until COLUMNS) {
        val a = items.getOrNull(i + c)
        if (a == null) {
          row.addView(View(this@AlarmRingingActivity).apply { layoutParams = LinearLayout.LayoutParams(0, dp(1), 1f) })
          continue
        }
        row.addView(LinearLayout(this@AlarmRingingActivity).apply {
          orientation = LinearLayout.VERTICAL
          gravity = Gravity.CENTER_HORIZONTAL
          isClickable = true
          contentDescription = a.description
          setOnClickListener { a.act() }
          layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
          addView(TextView(this@AlarmRingingActivity).apply {
            text = a.symbol; textSize = 26f; gravity = Gravity.CENTER
            background = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(if (a.danger) DANGER_FILL else LIST_FILL) }
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            layoutParams = LinearLayout.LayoutParams(dp(62), dp(62))
          })
          addView(TextView(this@AlarmRingingActivity).apply {
            text = a.caption; textSize = 11.5f; setTextColor(if (a.danger) Color.parseColor("#C0392B") else ALARM_SECOND); gravity = Gravity.CENTER
            maxLines = 2; ellipsize = android.text.TextUtils.TruncateAt.END
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            setPadding(dp(2), dp(4), dp(2), 0)
          })
        })
      }
      addView(row)
      i += COLUMNS
    }
  }

  /**
   * A big round answer: a 92 dp circle on `fill` with a white symbol (40 sp) and its caption (13 sp bold) under it. Used for the two
   * answers Snooze (💤, orange) and Done (✓, green). The whole cell is the button.
   */
  private fun bigCircle(symbol: String, caption: String, fill: Int, onClick: () -> Unit): LinearLayout = LinearLayout(this).apply {
    orientation = LinearLayout.VERTICAL
    gravity = Gravity.CENTER_HORIZONTAL
    isClickable = true
    contentDescription = caption
    setOnClickListener { onClick() }
    layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
    addView(TextView(this@AlarmRingingActivity).apply {
      text = symbol; textSize = 40f; setTextColor(Color.WHITE); gravity = Gravity.CENTER
      background = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(fill) }
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
      layoutParams = LinearLayout.LayoutParams(dp(92), dp(92))
    })
    addView(TextView(this@AlarmRingingActivity).apply {
      text = caption; textSize = 13f; setTextColor(ALARM_INK); gravity = Gravity.CENTER; maxLines = 2
      setTypeface(typeface, android.graphics.Typeface.BOLD)
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
      setPadding(dp(4), dp(6), dp(4), 0)
    })
  }

  /**
   * Several alarms at once: a pill "N alarms ringing" and up to two faded cards for the alarms behind the front one (their
   * tool's colour stripe, symbol, title and the time they came in). A tap on one brings it to the front. Null for one alarm.
   */
  private fun stackHeader(onDark: Boolean): LinearLayout? {
    if (ringing.size < 2) return null
    val ink = Color.parseColor("#17142B")
    val box = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(10) }
    }
    box.addView(TextView(this).apply {
      text = w("{n} alarms ringing", "n" to ringing.size); textSize = 13.5f; gravity = Gravity.CENTER
      setTypeface(typeface, android.graphics.Typeface.BOLD)
      setTextColor(if (onDark) ALARM_INK else Color.WHITE)
      setPadding(dp(14), dp(6), dp(14), dp(6))
      background = GradientDrawable().apply { cornerRadius = dp(16).toFloat(); setColor(if (onDark) LIST_FILL else ink) }
      layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(8) }
    })
    val fmt = java.text.SimpleDateFormat("h:mm", java.util.Locale.getDefault())
    // The furthest card first, narrowest and most faded, so the cards read as a stack behind the front one.
    for (depth in minOf(2, ringing.size - 1) downTo 1) {
      val c = ringing[depth]
      val stripe = toolColors(c.taskId, c.title)[0]
      box.addView(LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        alpha = if (depth == 2) 0.6f else 0.85f
        background = GradientDrawable().apply { cornerRadius = dp(14).toFloat(); setColor(Color.WHITE) }
        layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(44)).apply {
          marginStart = dp(12 * depth); marginEnd = dp(12 * depth); topMargin = dp(4)
        }
        isClickable = true
        setOnClickListener { bringToFront(c) }
        addView(View(this@AlarmRingingActivity).apply {
          background = GradientDrawable().apply { cornerRadius = dp(3).toFloat(); setColor(stripe) }
          layoutParams = LinearLayout.LayoutParams(dp(5), LinearLayout.LayoutParams.MATCH_PARENT).apply { topMargin = dp(8); bottomMargin = dp(8); marginStart = dp(8) }
        })
        addView(TextView(this@AlarmRingingActivity).apply {
          text = AlarmActions.symbolFor(c.taskId, c.title) + "  " + c.title.ifEmpty { w("Task due") } + " · " + fmt.format(java.util.Date(c.startedAt))
          textSize = 14f; setTextColor(ink); maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END
          layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = dp(10); marginEnd = dp(12) }
        })
      })
    }
    return box
  }

  /**
   * Every alarm but water: call-style. The whole screen white (iOS light), black text; a small line with the tool's
   * symbol and name, the time, the title; the ring around the symbol with "Ringing m:ss"; two big round answers (Snooze
   * for this alarm's own length; Done / "I walked" / "I am up") and round symbol buttons with the rest (Snooze…, Snooze to date, To notification, Repeat, Move, Stop sound, Open app).
   */
  private fun buildCallLayout(card: RingingAlarm): LinearLayout {
    val title = card.title.ifEmpty { w("Task due") }
    val body = card.body
    val taskId = card.taskId
    val priority = priorityOf(taskId)
    val isWalk = taskId?.startsWith("walk:") == true
    val isSit = taskId?.startsWith("walk:sit-") == true
    val stacked = ringing.size > 1
    val faint = ALARM_SECOND           // secondary lines on the white screen
    val symbol = AlarmActions.symbolFor(taskId, title)
    val rows = symbolAnswers(taskId)

    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setBackgroundColor(ALARM_BG)
      gravity = Gravity.CENTER_HORIZONTAL
      setPadding(dp(20), dp(if (stacked) 28 else 44), dp(20), dp(22))
    }
    stackHeader(true)?.let { root.addView(it) }

    // "✅ To-Do · Alarm" (an alarm-clock alarm says "⏰ Alarm" once), with the priority when it is not normal.
    val tool = toolName(taskId)
    var top = symbol + " " + (if (tool == "Alarm") w("Alarm") else w(tool) + " · " + w("Alarm"))
    when (priority) {
      0 -> top += " · " + w("Low priority")
      2 -> top += " · " + w("High priority")
      3 -> top += " · " + w("Critical")
    }
    root.addView(TextView(this).apply { text = top; setTextColor(faint); textSize = 13.5f; gravity = Gravity.CENTER })
    root.addView(TextView(this).apply {
      text = java.text.SimpleDateFormat("h:mm", java.util.Locale.getDefault()).format(java.util.Date())
      setTextColor(ALARM_INK); textSize = if (stacked) 50f else 66f; gravity = Gravity.CENTER
      typeface = android.graphics.Typeface.create("sans-serif-thin", android.graphics.Typeface.NORMAL)
      includeFontPadding = false
      setPadding(0, dp(4), 0, dp(2))
    })
    root.addView(TextView(this).apply {
      text = title; setTextColor(ALARM_INK); textSize = 23f; gravity = Gravity.CENTER
      setTypeface(typeface, android.graphics.Typeface.BOLD)
    })
    if (body.isNotEmpty()) root.addView(TextView(this).apply {
      text = body; setTextColor(faint); textSize = 14.5f; gravity = Gravity.CENTER; maxLines = 3
      ellipsize = android.text.TextUtils.TruncateAt.END; setPadding(0, dp(4), 0, 0)
    })

    // The ring around the symbol: fills with the time it has rung (full at five minutes), "Ringing m:ss" under the symbol.
    // The ring takes what the screen has left after the clock, the two answers and the list (so the list never runs off the bottom).
    val screenDp = resources.displayMetrics.heightPixels / resources.displayMetrics.density
    // Below the ring: the two big circles (about 126 dp with their captions) and the symbol grid (about 104 dp a row of four).
    val reserved = (if (stacked) 255f else 215f) + 126f + gridRows(rows.size) * 104f
    val ringSize = dp((screenDp - reserved).toInt().coerceIn(84, if (stacked) 130 else 170))
    val ring = AlarmRingProgressView(this).apply { layoutParams = FrameLayout.LayoutParams(ringSize, ringSize, Gravity.CENTER) }
    val ringingLabel = TextView(this).apply {
      setTextColor(ALARM_INK); textSize = 15f; gravity = Gravity.CENTER
      setTypeface(typeface, android.graphics.Typeface.BOLD)
      setPadding(0, dp(6), 0, 0)
    }
    ringView = ring
    ringingText = ringingLabel
    root.addView(LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f)
      addView(FrameLayout(this@AlarmRingingActivity).apply {
        layoutParams = LinearLayout.LayoutParams(ringSize, ringSize)
        addView(ring)
        addView(LinearLayout(this@AlarmRingingActivity).apply {
          orientation = LinearLayout.VERTICAL
          gravity = Gravity.CENTER_HORIZONTAL
          layoutParams = FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER)
          addView(TextView(this@AlarmRingingActivity).apply {
            text = AlarmActions.symbolFor(taskId, title); textSize = if (stacked) 40f else 50f; gravity = Gravity.CENTER
          })
          addView(ringingLabel)
        })
      })
      val ignored = ignoredLine(card)
      if (ignored != null) addView(TextView(this@AlarmRingingActivity).apply {
        text = ignored; setTextColor(faint); textSize = 13f; gravity = Gravity.CENTER; setPadding(0, dp(14), 0, 0)
      })
    })
    updateRing()

    // The two big round answers: Snooze (orange, 💤) and Done (green, ✓), then the round symbol buttons for everything else.
    val mins = snoozeMinutesOf(taskId)
    val doneWord = w(if (isSit) "I am up" else if (isWalk) "I walked" else "Done")
    root.addView(LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER
      layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(8) }
      addView(bigCircle("\uD83D\uDCA4", w("Snooze") + " " + w("{n} min", "n" to mins), ALARM_ORANGE) { finishWithAction("SNOOZE") })
      addView(bigCircle("\u2713", doneWord, ALARM_GREEN) { onDonePressed() })
    })
    root.addView(symbolGrid(rows))
    return root
  }

  /** The drinking time picked last (45 seconds until one is picked), kept on the phone for the next water alarm. */
  private fun drinkPauseSeconds(): Int {
    val s = getSharedPreferences(DRINK_PREFS, MODE_PRIVATE).getInt(DRINK_KEY, (DRINK_PAUSE_MS / 1000L).toInt())
    return if (s in DRINK_CHOICES_S) s else (DRINK_PAUSE_MS / 1000L).toInt()
  }

  /** "30 s", "1 min", "2 min". */
  private fun drinkLabel(sec: Int): String = if (sec < 60) w("{n} s", "n" to sec) else w("{n} min", "n" to sec / 60)

  /** "1:45" for a countdown of a minute or more, "23s" under a minute. */
  private fun countdownText(msLeft: Long): String {
    val s = ((msLeft + 500L) / 1000L).coerceAtLeast(0L)
    return if (s >= 60L) w("Drinking… {m}:{s}", "m" to s / 60, "s" to String.format(java.util.Locale.US, "%02d", s % 60)) else w("Drinking… {n}s", "n" to s)
  }

  /**
   * "I'm drinking": the ring is held for the time picked (30 s to 5 min) and the screen counts down; the ring returns by
   * itself unless an amount is entered. The choice is remembered for the next water alarm.
   */
  private fun startDrinking(seconds: Int = drinkPauseSeconds()) {
    val pauseMs = seconds * 1000L
    getSharedPreferences(DRINK_PREFS, MODE_PRIVATE).edit().putInt(DRINK_KEY, seconds).apply()
    val own = mediaPlayer != null
    stopAlarmAudioAndVibration()          // this screen's own sound, if the service could not ring
    AlarmRingService.pauseSound(this, pauseMs)
    drinkingUntil = System.currentTimeMillis() + pauseMs
    setContentView(buildLayout())
    drinkTimer?.cancel()
    drinkTimer = object : CountDownTimer(pauseMs, 1000L) {
      override fun onTick(msLeft: Long) { countdownView?.text = countdownText(msLeft) }
      override fun onFinish() { drinkingUntil = 0L; setContentView(buildLayout()); if (own && !silencedHere) startAlarmAudioAndVibration() }
    }.start()
  }

  /** Ends the quiet time at once: the alarm rings again now. */
  private fun endDrinking() {
    drinkTimer?.cancel()
    drinkingUntil = 0L
    AlarmRingService.pauseSound(this, 0L)
    setContentView(buildLayout())
  }

  /** Any other amount, typed in millilitres. */
  private fun askAmount() {
    val input = EditText(this).apply { inputType = android.text.InputType.TYPE_CLASS_NUMBER; hint = w("ml, for example 330"); setPadding(dp(24), dp(12), dp(24), dp(12)) }
    android.app.AlertDialog.Builder(this)
      .setTitle(w("How much did you drink?"))
      .setView(input)
      .setPositiveButton(w("Add")) { _, _ ->
        val ml = input.text.toString().toIntOrNull() ?: 0
        if (ml in 10..5000) finishWithAction("ADD$ml")
      }
      .setNegativeButton(w("Cancel"), null)
      .show().also { openDialog = it }
  }

  /**
   * "Stop… (days / minutes)" on a to-do's alarm: two number fields and quick buttons; the answer is STOP<minutes> (the to-do's
   * alarms and reminders stay off for that long). "Until I turn it on" is STOP999999, which the app reads as no end.
   */
  private fun askStop() {
    fun field(hint: String, start: String) = EditText(this).apply {
      inputType = android.text.InputType.TYPE_CLASS_NUMBER; this.hint = hint; setText(start); setSelectAllOnFocus(true)
      layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(8) }
    }
    val days = field(w("Days"), "1")
    val minutes = field(w("Minutes"), "0")
    val summary = TextView(this).apply { textSize = 14f; setPadding(0, dp(10), 0, 0) }
    fun total(): Long = ((days.text.toString().toLongOrNull() ?: 0L).coerceIn(0L, 365L) * 1440L + (minutes.text.toString().toLongOrNull() ?: 0L).coerceIn(0L, 525_600L)).coerceAtMost(525_600L)
    fun refresh() {
      val m = total()
      summary.text = if (m <= 0L) w("Choose how long.") else w("Stops for {d} day(s) {h} h {m} min, then starts again by itself.", "d" to m / 1440, "h" to (m % 1440) / 60, "m" to m % 60)
    }
    val watcher = object : android.text.TextWatcher {
      override fun afterTextChanged(s: android.text.Editable?) { refresh() }
      override fun beforeTextChanged(s: CharSequence?, st: Int, c: Int, a: Int) {}
      override fun onTextChanged(s: CharSequence?, st: Int, b: Int, c: Int) {}
    }
    days.addTextChangedListener(watcher); minutes.addTextChangedListener(watcher)
    fun quick(label: String, d: Int, m: Int) = Button(this).apply {
      text = label; isAllCaps = false; textSize = 12f
      layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
      setOnClickListener { days.setText(d.toString()); minutes.setText(m.toString()) }
    }
    val dialog = android.app.AlertDialog.Builder(this)
    val box = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(8), dp(20), 0)
      addView(LinearLayout(this@AlarmRingingActivity).apply { orientation = LinearLayout.HORIZONTAL; addView(days); addView(minutes) })
      addView(LinearLayout(this@AlarmRingingActivity).apply {
        orientation = LinearLayout.HORIZONTAL
        addView(quick(w("1 hour"), 0, 60)); addView(quick(w("1 day"), 1, 0)); addView(quick(w("3 days"), 3, 0)); addView(quick(w("1 week"), 7, 0))
      })
      addView(summary)
    }
    refresh()
    dialog.setTitle(w("Stop this to-do"))
      .setView(box)
      .setPositiveButton(w("Stop")) { _, _ ->
        val m = total()
        if (m > 0L) finishWithAction("STOP$m")
      }
      .setNeutralButton(w("Until I turn it on")) { _, _ -> finishWithAction("STOP999999") }
      .setNegativeButton(w("Cancel"), null)
      .show().also { openDialog = it }
  }

  /**
   * "Move…" on a to-do, note, event or walking alarm: Android's date picker, then its time picker (starting one hour from now,
   * rounded to 5 minutes, in the phone's 12 / 24-hour setting). The answer is MOVE<epoch ms>, which AlarmActions books as one new
   * alarm. A time that is not in the future is refused with a message and the time picker opens again; a year and a day is the limit.
   */
  /** A light iOS-style dialog at the bottom of the screen (transparent window, the content inside with a small margin). */
  private fun bottomSheetDialog(content: View): android.app.Dialog {
    val d = android.app.Dialog(this, android.R.style.Theme_Translucent_NoTitleBar)
    d.setContentView(content)
    d.window?.apply {
      setGravity(Gravity.BOTTOM)
      setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT)
      setBackgroundDrawable(android.graphics.drawable.ColorDrawable(Color.TRANSPARENT))
      addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
      setDimAmount(0.4f)
    }
    d.setCanceledOnTouchOutside(true)
    return d
  }

  /** One centred blue row of an iOS action sheet. */
  private fun sheetRow(label: String, bold: Boolean, onClick: () -> Unit): TextView = TextView(this).apply {
    text = label; textSize = 20f; setTextColor(IOS_BLUE); gravity = Gravity.CENTER
    if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD)
    setPadding(dp(12), dp(14), dp(12), dp(14))
    isClickable = true
    contentDescription = label
    setOnClickListener { onClick() }
    layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
  }

  /**
   * "Snooze…": an iOS-style light action sheet (rounded group with the title, a blue centred row for each length, a separate
   * Cancel). The last row, "Pick date and time…", opens the wheel picker (askSnoozeAt). A length answers SNOOZE<minutes>,
   * booked by the phone itself like the plain Snooze.
   */
  private fun askSnooze() {
    val now = java.util.Calendar.getInstance()
    val options = ArrayList<Pair<String, Long>>()
    for (m in longArrayOf(5, 10, 15, 30)) options.add(w("{n} minutes", "n" to m) to m)
    for (h in longArrayOf(1, 2, 3)) options.add(w(if (h == 1L) "1 hour" else "{n} hours", "n" to h) to h * 60)
    fun minutesTo(hour: Int, addDays: Int): Long {
      val t = (now.clone() as java.util.Calendar).apply { add(java.util.Calendar.DAY_OF_MONTH, addDays); set(java.util.Calendar.HOUR_OF_DAY, hour); set(java.util.Calendar.MINUTE, 0); set(java.util.Calendar.SECOND, 0); set(java.util.Calendar.MILLISECOND, 0) }
      return (t.timeInMillis - now.timeInMillis + 59_999L) / 60_000L
    }
    val evening = minutesTo(18, 0)
    if (evening in 181..1440) options.add(w("This evening (6 pm)") to evening)
    val morning = minutesTo(8, 1)
    if (morning in 61..1440) options.add(w("Tomorrow morning (8 am)") to morning)
    closeDialog()
    var dlg: android.app.Dialog? = null
    val group = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      background = GradientDrawable().apply { cornerRadius = dp(14).toFloat(); setColor(GROUP_FILL) }
    }
    group.addView(TextView(this).apply {
      text = w("Snooze for…"); textSize = 13f; setTextColor(WHEEL_GREY); gravity = Gravity.CENTER
      setTypeface(typeface, android.graphics.Typeface.BOLD)
      setPadding(dp(12), dp(12), dp(12), dp(12))
    })
    for ((label, m) in options) {
      group.addView(hairline(HAIRLINE))
      group.addView(sheetRow(label, false) { dlg?.dismiss(); finishWithAction("SNOOZE$m") })
    }
    group.addView(hairline(HAIRLINE))
    group.addView(sheetRow(w("Pick date and time…"), true) { dlg?.dismiss(); askSnoozeAt() })
    val outer = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(10), dp(10), dp(10), dp(14))
    }
    outer.addView(android.widget.ScrollView(this).apply {
      isVerticalScrollBarEnabled = false
      addView(group)
      layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
    })
    outer.addView(sheetRow(w("Cancel"), true) { dlg?.dismiss() }.apply {
      background = GradientDrawable().apply { cornerRadius = dp(14).toFloat(); setColor(CANCEL_FILL) }
      layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(8) }
    })
    dlg = bottomSheetDialog(outer)
    openDialog = dlg
    dlg?.show()
  }

  /** The shared look of the small iOS sheets below: a rounded group, a separate Cancel-style row, in a bottom-anchored dialog. */
  private fun showSheet(group: LinearLayout, cancelLabel: String) {
    var dlg: android.app.Dialog? = null
    val outer = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(10), dp(10), dp(10), dp(14))
    }
    outer.addView(android.widget.ScrollView(this).apply {
      isVerticalScrollBarEnabled = false
      addView(group)
      layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
    })
    outer.addView(sheetRow(cancelLabel, true) { dlg?.dismiss() }.apply {
      background = GradientDrawable().apply { cornerRadius = dp(14).toFloat(); setColor(CANCEL_FILL) }
      layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(8) }
    })
    dlg = bottomSheetDialog(outer)
    openDialog = dlg
    dlg?.show()
    // The rows dismiss through the same dialog.
    sheetDismiss = { dlg?.dismiss() }
  }

  /** Closes the sheet showSheet last opened (set by showSheet). */
  private var sheetDismiss: (() -> Unit)? = null

  /** A rounded light group with a small grey heading line (and optionally a second, smaller line). */
  private fun sheetGroup(heading: String, detail: String? = null): LinearLayout {
    val group = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      background = GradientDrawable().apply { cornerRadius = dp(14).toFloat(); setColor(GROUP_FILL) }
    }
    group.addView(TextView(this).apply {
      text = if (detail == null) heading else heading + "\n" + detail
      textSize = 13f; setTextColor(WHEEL_GREY); gravity = Gravity.CENTER
      if (detail == null) setTypeface(typeface, android.graphics.Typeface.BOLD)
      setPadding(dp(16), dp(12), dp(16), dp(12))
    })
    return group
  }

  /**
   * "To notification": asks first (Change "<title>" to a notification? It will no longer ring...). Yes answers NOTIFY: a to-do becomes
   * "reminder only" on the phone; an alarm-clock alarm opens the app, which sets it to come as a notification from now on.
   */
  private fun askNotify() {
    closeDialog()
    val name = currentCard().title.ifEmpty { w("Task due") }
    val group = sheetGroup(
      w("Change “{t}” to a notification?", "t" to name),
      w("It will no longer ring. You get a normal notification at the same time, and it keeps repeating the same way."),
    )
    group.addView(hairline(HAIRLINE))
    group.addView(sheetRow(w("Change to notification"), true) { sheetDismiss?.invoke(); finishWithAction("NOTIFY") })
    showSheet(group, w("Keep as alarm"))
  }

  /**
   * "Repeat": an iOS action sheet: Never, Every day, Weekdays (Mon to Fri), Every week (on this weekday), then for a to-do Every month
   * (on this day of the month) and for an alarm-clock alarm "Choose days…" (askRepeatDays). The answer is REPEAT<code> (src/ringActions.js).
   */
  private fun askRepeat(isTodo: Boolean) {
    closeDialog()
    val cal = java.util.Calendar.getInstance()
    val weekday = cal.get(java.util.Calendar.DAY_OF_WEEK) - 1          // 0 Sunday .. 6 Saturday
    val dayName = java.text.SimpleDateFormat("EEEE", AlarmWords.locale(this)).format(cal.time)
    val dom = cal.get(java.util.Calendar.DAY_OF_MONTH)
    val group = sheetGroup(w(if (isTodo) "Repeat this to-do" else "Repeat this alarm"))
    fun add(label: String, bold: Boolean, onClick: () -> Unit) {
      group.addView(hairline(HAIRLINE))
      group.addView(sheetRow(label, bold) { sheetDismiss?.invoke(); onClick() })
    }
    add(w("Never"), false) { finishWithAction("REPEATN") }
    add(w("Every day"), false) { finishWithAction("REPEATD") }
    add(w("Weekdays (Mon to Fri)"), false) { finishWithAction("REPEATW") }
    add(w("Every week on {d}", "d" to dayName), false) { finishWithAction("REPEATK$weekday") }
    if (isTodo) add(w("Every month on day {n}", "n" to dom), false) { finishWithAction("REPEATM$dom") }
    else add(w("Choose days…"), true) { askRepeatDays() }
    showSheet(group, w("Cancel"))
  }

  /** "Choose days…": the seven weekdays as rows to tick (Monday first), then Done. At least one day; the answer is REPEATS<digits> (0 Sunday). */
  private fun askRepeatDays() {
    closeDialog()
    val locale = AlarmWords.locale(this)
    val names = Array(7) { i ->
      java.text.SimpleDateFormat("EEEE", locale).format(java.util.Calendar.getInstance().apply { set(java.util.Calendar.DAY_OF_WEEK, i + 1) }.time)
    }
    val on = BooleanArray(7)
    val group = sheetGroup(w("Choose days…"))
    for (d in intArrayOf(1, 2, 3, 4, 5, 6, 0)) {
      group.addView(hairline(HAIRLINE))
      val row = sheetRow(names[d], false) {}
      row.setOnClickListener { on[d] = !on[d]; row.text = (if (on[d]) "\u2713  " else "") + names[d] }
      group.addView(row)
    }
    group.addView(hairline(HAIRLINE))
    group.addView(sheetRow(w("Done"), true) {
      val digits = (0..6).filter { on[it] }.joinToString("")
      if (digits.isEmpty()) android.widget.Toast.makeText(this, w("Choose at least one day."), android.widget.Toast.LENGTH_SHORT).show()
      else { sheetDismiss?.invoke(); finishWithAction("REPEATS$digits") }
    })
    showSheet(group, w("Cancel"))
  }

  /** Black selected text on the iOS-style light wheels (the platform's own colour calls where there are any; a missing hook is ignored). */
  private fun lightWheel(p: android.widget.NumberPicker) {
    p.descendantFocusability = android.view.ViewGroup.FOCUS_BLOCK_DESCENDANTS
    try { if (Build.VERSION.SDK_INT >= 29) p.setTextColor(ALARM_INK) } catch (_: Throwable) {}
    try {
      for (i in 0 until p.childCount) { val c = p.getChildAt(i); if (c is EditText) c.setTextColor(ALARM_INK) }
    } catch (_: Throwable) {}
    try {
      val f = android.widget.NumberPicker::class.java.getDeclaredField("mSelectionDivider")
      f.isAccessible = true
      f.set(p, android.graphics.drawable.ColorDrawable(HAIRLINE))
    } catch (_: Throwable) {}
  }

  /**
   * "Pick date and time…": an iOS-style light bottom sheet "Snooze until" with wheels for the day (today and the next 365 days),
   * the hour, the minute and am / pm (24-hour when the phone is set so), a live "Rings again" line and the quick choices
   * +1 day, Next Monday and Evening. Snooze answers SNOOZEAT<epoch ms> (AlarmActions books the alarm at exactly that time);
   * a time that is not in the future is refused with a message.
   */
  private fun askSnoozeAt() {
    closeDialog()
    val locale = AlarmWords.locale(this)
    val is24 = android.text.format.DateFormat.is24HourFormat(this)
    val dayStart = java.util.Calendar.getInstance().apply {
      set(java.util.Calendar.HOUR_OF_DAY, 0); set(java.util.Calendar.MINUTE, 0); set(java.util.Calendar.SECOND, 0); set(java.util.Calendar.MILLISECOND, 0)
    }
    val dayFmt = java.text.SimpleDateFormat("EEE d MMM", locale)
    val days = Array(366) { i -> dayFmt.format((dayStart.clone() as java.util.Calendar).apply { add(java.util.Calendar.DAY_OF_YEAR, i) }.time) }
    val dayPicker = android.widget.NumberPicker(this).apply { minValue = 0; maxValue = 365; displayedValues = days; wrapSelectorWheel = false }
    val hourPicker = android.widget.NumberPicker(this).apply { if (is24) { minValue = 0; maxValue = 23 } else { minValue = 1; maxValue = 12 } }
    val minutePicker = android.widget.NumberPicker(this).apply { minValue = 0; maxValue = 59; setFormatter { v -> String.format(java.util.Locale.US, "%02d", v) } }
    val ampmPicker = android.widget.NumberPicker(this).apply { minValue = 0; maxValue = 1; displayedValues = arrayOf("am", "pm") }
    val wheels = if (is24) listOf(dayPicker, hourPicker, minutePicker) else listOf(dayPicker, hourPicker, minutePicker, ampmPicker)
    wheels.forEach { lightWheel(it) }

    fun chosen(): Long {
      val c = (dayStart.clone() as java.util.Calendar).apply { add(java.util.Calendar.DAY_OF_YEAR, dayPicker.value) }
      val h = if (is24) hourPicker.value else (hourPicker.value % 12) + (if (ampmPicker.value == 1) 12 else 0)
      c.set(java.util.Calendar.HOUR_OF_DAY, h); c.set(java.util.Calendar.MINUTE, minutePicker.value)
      return c.timeInMillis
    }
    val ringsText = TextView(this).apply { textSize = 16f; setTextColor(IOS_BLUE); gravity = Gravity.END }
    val whenFmt = java.text.SimpleDateFormat(if (is24) "EEE, d MMM \u00B7 HH:mm" else "EEE, d MMM \u00B7 h:mm a", locale)
    fun refresh() { ringsText.text = whenFmt.format(java.util.Date(chosen())) }
    fun setFrom(ms: Long) {
      val c = java.util.Calendar.getInstance().apply { timeInMillis = ms }
      val d = Math.round((c.timeInMillis - dayStart.timeInMillis) / 86_400_000.0).toInt().coerceIn(0, 365)
      dayPicker.value = d
      val h = c.get(java.util.Calendar.HOUR_OF_DAY)
      if (is24) hourPicker.value = h else { hourPicker.value = if (h % 12 == 0) 12 else h % 12; ampmPicker.value = if (h >= 12) 1 else 0 }
      minutePicker.value = c.get(java.util.Calendar.MINUTE)
      refresh()
    }
    val start = java.util.Calendar.getInstance().apply {
      add(java.util.Calendar.HOUR_OF_DAY, 1)
      val m = get(java.util.Calendar.MINUTE)
      set(java.util.Calendar.SECOND, 0); set(java.util.Calendar.MILLISECOND, 0)
      set(java.util.Calendar.MINUTE, 0)
      add(java.util.Calendar.MINUTE, ((m + 4) / 5) * 5)
    }
    setFrom(start.timeInMillis)
    val onChange = android.widget.NumberPicker.OnValueChangeListener { _, _, _ -> refresh() }
    wheels.forEach { it.setOnValueChangedListener(onChange) }

    var dlg: android.app.Dialog? = null
    val sheet = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      background = GradientDrawable().apply { cornerRadii = floatArrayOf(dp(22).toFloat(), dp(22).toFloat(), dp(22).toFloat(), dp(22).toFloat(), 0f, 0f, 0f, 0f); setColor(SHEET_BG) }
      setPadding(dp(16), dp(14), dp(16), dp(22))
    }
    fun blueText(label: String, bold: Boolean, onClick: () -> Unit) = TextView(this).apply {
      text = label; textSize = 17f; setTextColor(IOS_BLUE)
      if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD)
      setPadding(dp(4), dp(6), dp(4), dp(6)); isClickable = true; contentDescription = label
      setOnClickListener { onClick() }
    }
    sheet.addView(LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      addView(blueText(w("Cancel"), false) { dlg?.dismiss() })
      addView(TextView(this@AlarmRingingActivity).apply {
        text = w("Snooze until"); textSize = 17f; setTextColor(ALARM_INK); gravity = Gravity.CENTER
        setTypeface(typeface, android.graphics.Typeface.BOLD)
        layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
      })
      addView(blueText(w("Snooze"), true) {
        val at = chosen()
        val now = System.currentTimeMillis()
        if (AlarmActions.snoozeAtOf("SNOOZEAT$at", now) == null) {
          try { Toast.makeText(this@AlarmRingingActivity, w(if (at <= now) "Pick a time in the future" else "Pick a time within a year"), Toast.LENGTH_LONG).show() } catch (_: Exception) {}
        } else {
          dlg?.dismiss()
          finishWithAction("SNOOZEAT$at")
        }
      })
    })
    sheet.addView(LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      background = GradientDrawable().apply { cornerRadius = dp(12).toFloat(); setColor(SHEET_FILL) }
      setPadding(dp(14), dp(12), dp(14), dp(12))
      layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(8) }
      addView(TextView(this@AlarmRingingActivity).apply { text = w("Rings again"); textSize = 16f; setTextColor(ALARM_INK) })
      ringsText.layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
      addView(ringsText)
    })
    sheet.addView(LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER
      background = GradientDrawable().apply { cornerRadius = dp(14).toFloat(); setColor(SHEET_FILL) }
      layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(170)).apply { topMargin = dp(8) }
      wheels.forEachIndexed { i, p ->
        p.layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, if (i == 0) 2.2f else 1f)
        addView(p)
      }
    })
    sheet.addView(LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER
      layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(10) }
      fun quickPick(label: String, pick: () -> Long) = TextView(this@AlarmRingingActivity).apply {
        text = label; textSize = 15f; setTextColor(IOS_BLUE); gravity = Gravity.CENTER
        background = GradientDrawable().apply { cornerRadius = dp(12).toFloat(); setColor(SHEET_FILL) }
        setPadding(dp(6), dp(12), dp(6), dp(12)); isClickable = true; contentDescription = label
        setOnClickListener { setFrom(pick()) }
        layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = dp(4); marginEnd = dp(4) }
      }
      addView(quickPick(w("+1 day")) { (java.util.Calendar.getInstance().apply { timeInMillis = chosen(); add(java.util.Calendar.DAY_OF_YEAR, 1) }).timeInMillis })
      addView(quickPick(w("Next Monday")) {
        val c = java.util.Calendar.getInstance().apply { timeInMillis = chosen(); add(java.util.Calendar.DAY_OF_YEAR, 1) }
        while (c.get(java.util.Calendar.DAY_OF_WEEK) != java.util.Calendar.MONDAY) c.add(java.util.Calendar.DAY_OF_YEAR, 1)
        c.timeInMillis
      })
      addView(quickPick(w("Evening")) {
        val c = java.util.Calendar.getInstance().apply { set(java.util.Calendar.HOUR_OF_DAY, 18); set(java.util.Calendar.MINUTE, 0); set(java.util.Calendar.SECOND, 0); set(java.util.Calendar.MILLISECOND, 0) }
        if (c.timeInMillis <= System.currentTimeMillis()) c.add(java.util.Calendar.DAY_OF_YEAR, 1)
        c.timeInMillis
      })
    })
    dlg = bottomSheetDialog(sheet)
    openDialog = dlg
    dlg?.show()
  }

  private fun askMove() {
    val start = java.util.Calendar.getInstance().apply {
      add(java.util.Calendar.HOUR_OF_DAY, 1)
      val m = get(java.util.Calendar.MINUTE)
      set(java.util.Calendar.MINUTE, 0); set(java.util.Calendar.SECOND, 0); set(java.util.Calendar.MILLISECOND, 0)
      add(java.util.Calendar.MINUTE, ((m + 2) / 5) * 5)
    }
    val now = System.currentTimeMillis()
    val dateDialog = android.app.DatePickerDialog(this, { _, y, mo, d -> pickMoveTime(y, mo, d, start.get(java.util.Calendar.HOUR_OF_DAY), start.get(java.util.Calendar.MINUTE)) },
      start.get(java.util.Calendar.YEAR), start.get(java.util.Calendar.MONTH), start.get(java.util.Calendar.DAY_OF_MONTH))
    dateDialog.datePicker.minDate = now - 1000L
    dateDialog.datePicker.maxDate = now + AlarmActions.MOVE_MAX_DAYS * 86_400_000L
    openDialog = dateDialog
    dateDialog.show()
  }

  private fun pickMoveTime(y: Int, mo: Int, d: Int, hour: Int, minute: Int) {
    android.app.TimePickerDialog(this, { _, h, mi ->
      val chosen = java.util.Calendar.getInstance().apply { set(y, mo, d, h, mi, 0); set(java.util.Calendar.MILLISECOND, 0) }.timeInMillis
      val now = System.currentTimeMillis()
      if (chosen <= now) {
        try { Toast.makeText(this, w("Pick a time in the future"), Toast.LENGTH_LONG).show() } catch (_: Exception) {}
        pickMoveTime(y, mo, d, h, mi)
      } else if (chosen > now + AlarmActions.MOVE_MAX_DAYS * 86_400_000L) {
        try { Toast.makeText(this, w("Pick a time within a year"), Toast.LENGTH_LONG).show() } catch (_: Exception) {}
        askMove()
      } else {
        finishWithAction("MOVE$chosen")
      }
    }, hour, minute, android.text.format.DateFormat.is24HourFormat(this)).also { openDialog = it }.show()
  }

  /** Done: after the wake-up challenge (maths / shake) when one is switched on for an Alarms-screen alarm. */
  private fun onDonePressed() {
    val card = currentCard()
    val id = card.taskId
    val kind = AlarmStore.challenge(this)
    val medicine = id?.startsWith("alarm:med-") == true && AlarmStore.challengeMedicine(this)
    val needed = kind != "none" && (AlarmHistory.counts(id) || medicine) && id?.contains("~wc") != true
    if (needed && AlarmChallenge.run(this, kind) { finishWithAction("DONE", card) }) return      // the challenge is on screen; Done follows it
    finishWithAction("DONE", card)
  }

  private fun startAlarmAudioAndVibration() {
    AlarmLog.add(this, "Ringing screen played its own sound (the service had none)")
    val alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
      ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)

    try {
      if (!RingerMode.soundAllowed(this)) throw IllegalStateException("phone is on vibrate or silent")
      mediaPlayer = MediaPlayer().apply {
        setDataSource(this@AlarmRingingActivity, alarmUri)
        setAudioAttributes(
          AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM) // The phone's own alarm sound and rules: Do Not Disturb decides, and the ringer switch is checked above.
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()
        )
        isLooping = true
        prepare()
        start()
      }
    } catch (e: Exception) {
      // A missing/unreadable default alarm sound should never crash this
      // screen - the vibration is still there, and the JS side (src/alarm.js)
      // takes over ringing within a second or two of the app opening.
    }

    if (!RingerMode.vibrationAllowed(this)) return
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

  private fun stopAlarmAudioAndVibration() {
    mediaPlayer?.apply {
      try { if (isPlaying) stop() } catch (_: Exception) {}
      release()
    }
    mediaPlayer = null
    vibrator?.cancel()
  }

  /**
   * Stops native ringing, then hands off to MainActivity with the chosen
   * action (or none, for a plain "open"). Resolved by package name, like the
   * rest of this module's own notifications (TrackerService, NativeToolsModule),
   * rather than a compile-time reference to a class in the app's own package.
   *
   * The answer is for `card` (the front card when not given): its own taskId, title and body. It is taken off the stack;
   * the next alarm comes to the front, and the screen closes only when none are left. The ringing service is stopped
   * unless it is ringing another alarm still on the stack.
   */
  private fun finishWithAction(action: String?, card: RingingAlarm? = null) {
    val c = card ?: currentCard()
    val wasStack = ringing.size > 1
    stopAlarmAudioAndVibration()
    ringing.removeAll { it.taskId == c.taskId }
    val serviceId = AlarmRingService.ringingTaskId
    if (serviceId == null || ringing.none { it.taskId == serviceId }) AlarmRingService.stop(this)
    val taskId = c.taskId
    // An alarm answered from the stack may have its own "Also due" notification (keyed by its id): it is answered now.
    if (wasStack && taskId != null) {
      try { (getSystemService(Context.NOTIFICATION_SERVICE) as android.app.NotificationManager).cancel(taskId.hashCode()) } catch (_: Exception) {}
    }
    // An alarm-clock alarm's Snooze / Done is answered here: the app is not opened.
    if (AlarmActions.handle(this, taskId, action, c.title, c.body)) {
      nextOrFinish()
      return
    }
    val open = (packageManager.getLaunchIntentForPackage(packageName) ?: Intent()).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      putExtra(EXTRA_TASK_ID, taskId)
      if (action != null) putExtra(EXTRA_ACTION, action)
    }
    try { startActivity(open) } catch (_: Exception) {}
    nextOrFinish()
  }

  /** After an answer: the next alarm on the stack comes to the front, or the screen closes when there is none. */
  private fun nextOrFinish() {
    if (ringing.isEmpty()) {
      finish()
      return
    }
    silencedHere = false
    showFront()
  }

  override fun onDestroy() {
    drinkTimer?.cancel()
    handler.removeCallbacksAndMessages(null)
    closeDialog()
    // Closed for good (an answer, or Back): nothing is left waiting on this screen. A rotation keeps the stack.
    if (isFinishing) ringing.clear()
    super.onDestroy()
    stopAlarmAudioAndVibration()
  }
}
