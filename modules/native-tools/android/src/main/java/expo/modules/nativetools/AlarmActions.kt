package expo.modules.nativetools

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Snooze and Done on an alarm-clock alarm, answered right here: the phone books the snooze itself and notes the
 * Done for the app to pick up the next time it opens, so pressing a button never launches the app.
 * Handles the alarm clock's alarms (ids starting "alarm:") and to-do alarms ("todo:"); anything else (Working Dashboard
 * alerts) still hands its answer to the app.
 */
object AlarmActions {
  /** The Repeat answers the alarm screen gives (see src/ringActions.js). */
  const val REPEAT_PATTERN = "REPEAT(N|D|W|K[0-6]|M\\d{1,2}|S[0-6]{1,7})"

  private const val PREFS = "mpt_alarm_actions"
  private const val KEY = "pending"
  const val SNOOZE_MINUTES = 15L          // used when an alarm does not carry its own length (~s<minutes> on its id)

  fun minutesOf(taskId: String): Long {
    val m = Regex("~s(\\d{1,3})").find(taskId) ?: return SNOOZE_MINUTES
    return m.groupValues[1].toLong().coerceIn(1L, 180L)     // a to-do may snooze for up to 3 hours
  }

  const val MOVE_MAX_DAYS = 366L          // "Move…" books at most this far ahead

  /** The ringing screen's "Move…" (pick another date and time) is offered for to-dos, notes, calendar events and walking reminders (not the sitting alert). */
  fun canMove(taskId: String?): Boolean {
    val id = taskId ?: return false
    // Every alarm-clock, medicine and water alarm too ("alarm:"); a timer that ended has nothing to move.
    return id.startsWith("todo:") || id.startsWith("note:") || id.startsWith("event:") || (id.startsWith("walk:") && !id.startsWith("walk:sit-"))
      || (id.startsWith("alarm:") && !id.startsWith("alarm:med-timer-") && !id.contains("~wc"))
  }

  /** The ringing screen's "Snooze…" (a list of lengths) is answered here for alarm-clock, medicine, water, to-do and walking alarms. */
  fun canSnoozeHere(taskId: String?): Boolean {
    val id = taskId ?: return false
    return id.startsWith("alarm:") || id.startsWith("todo:") || id.startsWith("walk:")
  }

  // The length of the snooze chosen from "Snooze…" (SNOOZE<minutes>) for the answer being handled; null = the alarm's own length.
  private var snoozeWait: Long? = null
  private fun waitMins(own: Long): Long = snoozeWait ?: own
  // The exact time chosen with "Pick date and time…" (SNOOZEAT<epoch ms>) for the answer being handled; null = now + the length.
  private var snoozeAt: Long? = null
  /** When the snooze being booked rings again: the exact time picked, else now plus the length. */
  private fun snoozeTime(own: Long): Long = snoozeAt ?: (System.currentTimeMillis() + waitMins(own) * 60_000L)

  /** The time (epoch ms) in a "SNOOZEAT<epochMillis>" answer, or null when it is not one, is not in the future or is more than MOVE_MAX_DAYS ahead. */
  fun snoozeAtOf(action: String?, now: Long = System.currentTimeMillis()): Long? {
    val m = Regex("SNOOZEAT(\\d{10,15})").matchEntire(action ?: "") ?: return null
    val at = m.groupValues[1].toLongOrNull() ?: return null
    return if (at > now && at <= now + MOVE_MAX_DAYS * 86_400_000L) at else null
  }

  /** The time (epoch ms) in a "MOVE<epochMillis>" answer, or null when it is not one, is not in the future or is more than MOVE_MAX_DAYS ahead. */
  fun moveTimeOf(action: String?): Long? {
    val m = Regex("MOVE(\\d{10,15})").matchEntire(action ?: "") ?: return null
    val at = m.groupValues[1].toLongOrNull() ?: return null
    val now = System.currentTimeMillis()
    return if (at > now && at <= now + MOVE_MAX_DAYS * 86_400_000L) at else null
  }

  /** The water tool's alarms ("alarm:med-water-<ms>:glass..."): they borrow the medicine alarm's shape but answer with an amount. */
  fun isWaterAlarm(taskId: String?): Boolean = taskId?.startsWith("alarm:med-water-") == true

  /**
   * The symbol in the middle of the ringing screen: the tool the alarm belongs to (its id says which), so a glance tells a
   * water alarm from a medicine, a timer, a to-do or a note. A title that names a tool is the fallback for ids without a prefix.
   */
  fun symbolFor(taskId: String?, title: String?): String {
    val id = taskId ?: ""
    return when {
      id.startsWith("alarm:med-water-") -> "\uD83D\uDCA7"            // water drop
      id.startsWith("alarm:med-timer-") -> "\u231B"                    // hourglass
      id.startsWith("alarm:med-") -> "\uD83D\uDC8A"                   // pill
      id.startsWith("alarm:") -> "\u23F0"                              // alarm clock
      id.startsWith("todo:") -> "\u2705"                               // check mark
      id.startsWith("note:") -> "\uD83D\uDCDD"                        // memo
      id.startsWith("event:") -> "\uD83D\uDCC5"                       // calendar
      id.startsWith("wd:") -> "\uD83D\uDCCB"                          // clipboard
      id.startsWith("steps:") || id.startsWith("walk:") -> "\uD83D\uDEB6"   // walking
      id.startsWith("milk:") || id.startsWith("delivery:") -> "\uD83E\uDD5B" // glass of milk
      id.startsWith("bill:") -> "\uD83E\uDDFE"                        // receipt
      else -> when {
        (title ?: "").contains("water", true) -> "\uD83D\uDCA7"
        (title ?: "").contains("steps", true) || (title ?: "").contains("walk", true) -> "\uD83D\uDEB6"
        (title ?: "").contains("milk", true) -> "\uD83E\uDD5B"
        else -> "\u23F0"
      }
    }
  }

  /**
   * The soft tint at the top of the ringing screen: one per tool, so the tool reads at a glance. Null for an id with no
   * known tool, where the screen falls back to the priority wash.
   */
  fun tintFor(taskId: String?): String? {
    val id = taskId ?: ""
    return when {
      id.startsWith("alarm:med-water-") -> "#DCEBFF"                 // water
      id.startsWith("alarm:med-timer-") -> "#EAE3FF"                 // timer
      id.startsWith("alarm:med-") -> "#DDF6EE"                       // medicine
      id.startsWith("alarm:") -> "#EAE3FF"                           // alarm
      id.startsWith("todo:") -> "#FFEBCB"
      id.startsWith("note:") -> "#FFF2C9"
      id.startsWith("event:") -> "#E4F0FF"                           // calendar event
      id.startsWith("steps:") || id.startsWith("walk:") -> "#E4F0FF" // walking / steps
      id.startsWith("milk:") || id.startsWith("delivery:") -> "#FFF6E8"
      id.startsWith("wd:") -> "#EAE3FF"
      else -> null
    }
  }

  /** The ~t<sound> and ~v<volume> an alarm carries on its id (its own sound and volume floor), kept when it is snoozed. */
  fun tokensOf(taskId: String): String = Regex("~[tv][A-Za-z0-9]+").findAll(taskId).joinToString("") { it.value }

  /** The sound an alarm asks for on its id, or null (use the app-wide one). */
  fun soundOf(taskId: String): String? = Regex("~t([A-Za-z0-9]+)").find(taskId)?.groupValues?.get(1)

  /** The alarm-volume floor in percent an alarm asks for on its id, or null (use the app-wide one). */
  fun volumeOf(taskId: String): Int? = Regex("~v(\\d{1,3})").find(taskId)?.groupValues?.get(1)?.toIntOrNull()?.coerceIn(0, 100)

  /** A to-do's ring-again or snooze alarm ("todo:<id>:again-*", "snz*", "snooze-*"), never its due-time ones. */
  fun isTodoNag(id: String, todoId: String): Boolean {
    val prefix = "todo:$todoId:"
    if (!id.startsWith(prefix)) return false
    val key = id.substring(prefix.length)
    return key.startsWith("again-") || key.startsWith("snz") || key.startsWith("snooze-")
  }

  /** True when the answer was dealt with here and the app need not open. */
  fun handle(ctx: Context, taskId: String?, actionIn: String?, title: String, body: String): Boolean {
    if (taskId == null) return false
    // "Snooze…": SNOOZE<minutes> is a snooze of that length (1 minute to a day); a plain SNOOZE uses the alarm's own length.
    // "Pick date and time…": SNOOZEAT<epoch ms> rings again at exactly that time (up to a year ahead); a time not in the future is left to the app.
    val chosen = Regex("SNOOZE(\\d{1,4})").matchEntire(actionIn ?: "")?.groupValues?.get(1)?.toLongOrNull()
    val exact = snoozeAtOf(actionIn)
    snoozeAt = exact
    snoozeWait = if (exact != null) ((exact - System.currentTimeMillis() + 59_999L) / 60_000L).coerceAtLeast(1L) else chosen?.coerceIn(1L, 1440L)
    // "To notification" (NOTIFY) on a to-do is its "Reminder only" answer (REMIND, handled below). On an alarm-clock alarm it is left to the
    // app, which opens (the alarm then comes as a notification, src/alarmCore.js), so there is no gap with neither a ring nor a notice.
    val action: String? = if (chosen != null || exact != null) "SNOOZE" else if (actionIn == "NOTIFY" && taskId.startsWith("todo:")) "REMIND" else actionIn
    // "Repeat" (REPEAT<code>): noted for the app, which sets how the alarm or to-do repeats the next time it opens; the screen closes.
    // N never, D every day, W weekdays, K<0-6> every week on that weekday, M<1-31> every month on that day, S<0-6 digits> chosen weekdays.
    if (Regex(REPEAT_PATTERN).matches(action ?: "") && (taskId.startsWith("alarm:") || taskId.startsWith("todo:"))) {
      record(ctx, taskId, action!!)
      return true
    }
    // A water alarm's own answers: add 250 / 500 / 750 ml (ADD<ml>), or SKIP. Noted for the app, which adds the drink; the app is not opened.
    if (isWaterAlarm(taskId) && (Regex("ADD\\d{2,4}").matches(action ?: "") || action == "SKIP")) {
      record(ctx, taskId, action!!)
      return true
    }
    // A to-do's "Stop... (days / minutes)": STOP<minutes>. Every alarm of that to-do is cancelled here (the one that rang, its
    // ring-again alarms and its later occurrences); the app applies the stop (and books the to-do again when it ends) the
    // next time it opens, from the note record() makes.
    if (taskId.startsWith("todo:") && Regex("STOP\\d{1,9}").matches(action ?: "")) {
      val todoId = taskId.removePrefix("todo:").substringBeforeLast(":")
      if (todoId.isEmpty()) return false
      for (id in AlarmStore.ids(ctx)) if (id.startsWith("todo:$todoId:")) AlarmStore.cancel(ctx, id)
      record(ctx, taskId, action!!)
      return true
    }
    // "Move…": MOVE<epoch ms>. The alarm that rang is replaced by one new alarm at the chosen time (same title, text, priority,
    // sound and snooze length), and the move is noted for the app (a to-do's reminder time is changed there). A time that is not valid is left to the app.
    val moveAt = moveTimeOf(action)
    if (moveAt != null && canMove(taskId)) {
      val sfx = if (taskId.indexOf('~') >= 0) taskId.substring(taskId.indexOf('~')) else ""
      if (taskId.startsWith("todo:")) {
        val todoId = taskId.removePrefix("todo:").substringBeforeLast(":")
        if (todoId.isEmpty()) return false
        for (id in AlarmStore.ids(ctx)) if (id == taskId || isTodoNag(id, todoId)) AlarmStore.cancel(ctx, id)
        AlarmStore.schedule(ctx, "todo:$todoId:snz$moveAt$sfx", moveAt, title, body)
      } else {
        // note:<id>:<ms>, event:<id>:<ms>, walk:<reminderId>:<ms>: the same alarm again, as "<kind>:<id>:snooze-<ms>"
        val parts = taskId.split(":")
        val owner = parts.getOrNull(1) ?: return false
        if (owner.isEmpty()) return false
        AlarmStore.cancel(ctx, taskId)
        AlarmStore.schedule(ctx, "${parts[0]}:$owner:snooze-$moveAt$sfx", moveAt, title, body)
      }
      record(ctx, taskId, "MOVE$moveAt")
      return true
    }
    // Walking reminders ("walk:<reminderId>:<ms>~p1~s<min>") and the sitting alert ("walk:sit-<ms>~p1~s<min>"): answered here too.
    if (taskId.startsWith("walk:")) return handleWalk(ctx, taskId, action, title, body)
    if (action != "SNOOZE" && action != "DONE" && action != "REMIND") return false
    if (taskId.startsWith("alarm:")) {
      if (action == "REMIND") return false
      if (action == "SNOOZE") {
        val alarmId = taskId.split(":").getOrNull(1) ?: return false
        val mins = minutesOf(taskId)
        val waited = waitMins(mins)
        val at = snoozeTime(mins)
        val priority = Regex("~p[0-3]").find(taskId)?.value ?: ""
        val note = if (body.contains("\n\n")) body.substringBefore("\n\n") + "\n\n" else ""
        AlarmStore.schedule(ctx, "alarm:$alarmId:snooze-$at$priority~s$mins${tokensOf(taskId)}", at, title, note + "Snoozed $waited min")
        AlarmHistory.add(ctx, taskId, "snoozed", title)
        return true
      }
      AlarmHistory.add(ctx, taskId, if (taskId.contains("~wc")) "wake-check" else "done", title)
      // "Are you up?": rings once more three minutes after Done, unless the app is opened first (opening it re-books the
      // alarms and drops this one) or this already was that check.
      if (AlarmStore.wakeCheck(ctx) && AlarmHistory.counts(taskId) && !taskId.contains("~wc")) {
        val alarmId = taskId.split(":").getOrNull(1)
        if (alarmId != null) {
          val at = System.currentTimeMillis() + 3 * 60_000L
          val priority = Regex("~p[0-3]").find(taskId)?.value ?: ""
          AlarmStore.schedule(ctx, "alarm:$alarmId:wake-$at$priority~s${minutesOf(taskId)}${tokensOf(taskId)}~wc", at, title, "Wake-up check: press Done to show you are up.")
        }
      }
      record(ctx, taskId, action)
      return true
    }
    if (taskId.startsWith("todo:")) {
      // A to-do's alarm: the same answers, handled here. The to-do itself (done, reminder only) is updated by the
      // app the next time it opens; meanwhile the ring-again and snooze alarms of this to-do (and the one that just
      // rang) are cancelled so it stays quiet. A repeating to-do's next occurrences ("at-<ms>") are kept, like the
      // app's cancelNags (src/todoNotify.js).
      val todoId = taskId.removePrefix("todo:").substringBeforeLast(":")
      if (todoId.isEmpty()) return false
      for (id in AlarmStore.ids(ctx)) if (id == taskId || isTodoNag(id, todoId)) AlarmStore.cancel(ctx, id)
      if (action == "SNOOZE") {
        // The to-do's own "Snooze for" (~s<minutes> on its id), kept on the snooze alarm so its next Snooze is as long.
        val mins = minutesOf(taskId)
        val at = snoozeTime(mins)
        val sfx = if (Regex("~s\\d{1,3}").containsMatchIn(taskId)) "~s$mins" else ""
        AlarmStore.schedule(ctx, "todo:$todoId:snz$at$sfx", at, title, body)
      }
      record(ctx, taskId, action)
      return true
    }
    return false
  }

  /**
   * Done ("I walked" / "I am up"), Snooze and Skip on a walk: id, with the app closed.
   *  - sitting alert (walk:sit-...): Done restarts the sitting clock, Skip holds the alert until tomorrow, Snooze books the
   *    same kind of full-screen alarm again after ~s<minutes>.
   *  - timed reminder (walk:<reminderId>:...): Snooze books "walk:<reminderId>:snz<ms>~p1~s<min>"; Done and Skip cancel the
   *    snoozes of that reminder and are noted (DONE / SKIP) for the app, which books the next occurrence when it opens.
   * Any other action (a plain "Open app") returns false so the app opens.
   */
  private fun handleWalk(ctx: Context, taskId: String, action: String?, title: String, body: String): Boolean {
    if (action != "SNOOZE" && action != "DONE" && action != "SKIP") return false
    val mins = minutesOf(taskId)
    val at = snoozeTime(mins)
    val priority = Regex("~p[0-3]").find(taskId)?.value ?: "~p1"
    if (taskId.startsWith("walk:sit-")) {
      when (action) {
        "DONE" -> SittingAlert.markWalked(ctx)
        "SKIP" -> SittingAlert.skipToday(ctx)
        else -> {
          AlarmStore.schedule(ctx, "walk:sit-$at$priority~s$mins${tokensOf(taskId)}", at, title, body)
          SittingAlert.snoozed(ctx, at)
        }
      }
      return true
    }
    val reminderId = taskId.removePrefix("walk:").substringBefore(":")
    if (reminderId.isEmpty()) return false
    if (action == "SNOOZE") {
      AlarmStore.schedule(ctx, "walk:$reminderId:snz$at$priority~s$mins${tokensOf(taskId)}", at, title, body)
    } else {
      for (id in AlarmStore.ids(ctx)) if (id.startsWith("walk:$reminderId:snz")) AlarmStore.cancel(ctx, id)
      record(ctx, taskId, action)
    }
    return true
  }

  private fun record(ctx: Context, taskId: String, action: String) {
    val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val list = try { JSONArray(p.getString(KEY, "[]")) } catch (_: Exception) { JSONArray() }
    list.put(JSONObject().put("taskId", taskId).put("action", action).put("at", System.currentTimeMillis()))
    p.edit().putString(KEY, list.toString()).apply()
  }

  /** The answers noted while the app was closed (oldest first), as JSON; empties the list. */
  fun drain(ctx: Context): String {
    val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val raw = p.getString(KEY, "[]") ?: "[]"
    p.edit().remove(KEY).apply()
    return raw
  }
}
