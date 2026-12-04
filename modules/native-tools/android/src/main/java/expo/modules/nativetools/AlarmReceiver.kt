package expo.modules.nativetools

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * Fires from AlarmManager at a task's exact due time, independently of the
 * app's process - this receiver runs even if the app was force-closed.
 *
 * A full-screen-intent notification is the one Android-sanctioned way left to
 * launch an Activity from the background: when the screen is off or locked,
 * the OS promotes it straight to AlarmRingingActivity, full screen. If the
 * user is actively using the phone, Android deliberately downgrades it to a
 * heads-up notification instead - full-screen intents are never allowed to
 * hijack the screen while someone is typing or navigating - which is why
 * this notification also carries its own title, text and a Done action
 * button, not just the full-screen intent: in that case the user has to tap
 * it themselves to reach AlarmRingingActivity.
 */
class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val taskId = intent.getStringExtra(AlarmRingingActivity.EXTRA_TASK_ID) ?: return
    val title = intent.getStringExtra(AlarmRingingActivity.EXTRA_TITLE) ?: "Task due"
    val body = intent.getStringExtra(AlarmRingingActivity.EXTRA_BODY) ?: ""
    AlarmStore.forget(context, taskId)        // rung: nothing to restore after a reboot
    AlarmLog.add(context, "Fired: $taskId")
    AlarmHistory.add(context, taskId, "rang", title)

    // A Working Dashboard alarm while the web app is in use: the web app rings at the desk, so the phone only
    // shows a quiet notification. Outside that window (or when unknown) it rings as usual.
    if (taskId.startsWith("wd:") && AlarmStore.webInUse(context)) {
      postQuiet(context, taskId, title, body)
      return
    }

    // "walk:" ids (walking reminders, the sitting alert) are ordinary full-screen reminders: no special case here.
    // Ring through a foreground service, which keeps going with the phone unlocked and in use. Only if Android
    // refuses to start it does this fall back to the one-shot full-screen notification below.
    if (AlarmRingService.start(context, taskId, title, body)) return
    AlarmLog.add(context, "Ringing service would not start: plain full-screen notification used")
    postFallback(context, taskId, title, body)
  }

  companion object {
    private const val CHANNEL_ID = "mpt_full_screen_alarms"
    private const val QUIET_CHANNEL_ID = "mpt_wd_quiet"

    /** The plain full-screen-intent notification: rings via AlarmRingingActivity when locked, a banner otherwise. */
    fun postFallback(context: Context, taskId: String, title: String, body: String) {
      AlarmReceiver().fallback(context, taskId, title, body)
    }

    /** Rings an alarm now, the way its own time would have (used for one missed while the phone was off). */
    fun ringNow(context: Context, taskId: String, title: String, body: String) {
      AlarmStore.forget(context, taskId)
      AlarmLog.add(context, "Fired late (the phone was off): $taskId")
      AlarmHistory.add(context, taskId, "rang", title)
      if (AlarmRingService.start(context, taskId, title, body)) return
      postFallback(context, taskId, title, body)
    }

    /** An alarm whose time passed with the phone off: an ordinary notification, tapping it opens the app. */
    fun postMissed(context: Context, taskId: String, title: String, body: String) {
      try { AlarmReceiver().missed(context, taskId, title, body) } catch (_: Exception) {}
    }
  }

  private fun fallback(context: Context, taskId: String, title: String, body: String) {

    val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    ensureChannel(nm)

    val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or
      (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)

    val fullScreenIntent = Intent(context, AlarmRingingActivity::class.java).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      putExtra(AlarmRingingActivity.EXTRA_TASK_ID, taskId)
      putExtra(AlarmRingingActivity.EXTRA_TITLE, title)
      putExtra(AlarmRingingActivity.EXTRA_BODY, body)
    }
    val fullScreenPendingIntent = PendingIntent.getActivity(context, taskId.hashCode(), fullScreenIntent, piFlags)

    // Done is answered by the silent handler (AlarmActionActivity): pressing it does not open the app.
    val doneIntent = Intent(context, AlarmActionActivity::class.java).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      putExtra(AlarmRingingActivity.EXTRA_TASK_ID, taskId)
      putExtra(AlarmRingingActivity.EXTRA_TITLE, title)
      putExtra(AlarmRingingActivity.EXTRA_BODY, body)
      putExtra(AlarmRingingActivity.EXTRA_ACTION, "DONE")
    }
    // A distinct request code from the full-screen one above, or FLAG_UPDATE_CURRENT would overwrite it.
    val donePendingIntent = PendingIntent.getActivity(context, taskId.hashCode() xor 1, doneIntent, piFlags)

    val builder = newNotificationBuilder(context)
      .setContentTitle(title)
      .setContentText(body.ifEmpty { "Task due now" })
      .setSmallIcon(context.applicationInfo.icon)
      .setCategory(Notification.CATEGORY_ALARM)
      .setPriority(Notification.PRIORITY_MAX)
      .setFullScreenIntent(fullScreenPendingIntent, true)
      .setContentIntent(fullScreenPendingIntent)
      .addAction(0, "Done", donePendingIntent)
      .setAutoCancel(true)

    nm.notify(taskId.hashCode(), builder.build())
  }

  private fun missed(context: Context, taskId: String, title: String, body: String) {
    val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    ensureChannel(nm)
    val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or
      (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)
    val open = (context.packageManager.getLaunchIntentForPackage(context.packageName) ?: Intent()).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    }
    val pi = PendingIntent.getActivity(context, taskId.hashCode() xor 3, open, piFlags)
    nm.notify(
      taskId.hashCode(),
      newNotificationBuilder(context)
        .setContentTitle("Missed: $title")
        .setContentText(body.ifEmpty { "The phone was off at the time" })
        .setSmallIcon(context.applicationInfo.icon)
        .setContentIntent(pi).setAutoCancel(true).build()
    )
  }

  /** A plain notification (no ringing, no full screen); tapping it opens the app. */
  private fun postQuiet(context: Context, taskId: String, title: String, body: String) {
    val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm.getNotificationChannel(QUIET_CHANNEL_ID) == null) {
      nm.createNotificationChannel(
        NotificationChannel(QUIET_CHANNEL_ID, "Task alerts while the web app is in use", NotificationManager.IMPORTANCE_DEFAULT).apply {
          description = "Working Dashboard alerts shown quietly because the web app is open and in use."
        }
      )
    }
    val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or
      (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)
    val open = (context.packageManager.getLaunchIntentForPackage(context.packageName) ?: Intent()).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    }
    val openPi = PendingIntent.getActivity(context, taskId.hashCode() xor 2, open, piFlags)
    @Suppress("DEPRECATION")
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(context, QUIET_CHANNEL_ID) else Notification.Builder(context)
    builder
      .setContentTitle(title)
      .setContentText(if (body.isEmpty()) "Due now - the web app is in use, so the phone did not ring." else body)
      .setSmallIcon(context.applicationInfo.icon)
      .setContentIntent(openPi)
      .setAutoCancel(true)
    nm.notify(taskId.hashCode(), builder.build())
  }

  private fun ensureChannel(nm: NotificationManager) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    if (nm.getNotificationChannel(CHANNEL_ID) != null) return
    nm.createNotificationChannel(
      NotificationChannel(CHANNEL_ID, "Task alarms (full screen)", NotificationManager.IMPORTANCE_HIGH).apply {
        description = "Task reminders that ring over the lock screen, on the Alarm volume."
        enableVibration(true)
      }
    )
  }

  /** Notification.Builder(Context) is deprecated at API 26; minSdk here is 24. */
  @Suppress("DEPRECATION")
  private fun newNotificationBuilder(ctx: Context): Notification.Builder =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(ctx, CHANNEL_ID)
    else Notification.Builder(ctx)
}
