package expo.modules.nativetools

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * The app-update download in the status bar: an ongoing notification with a progress bar, the percentage and the
 * time left (the text comes from the app). Quiet - no sound, no vibration - and updated in place.
 */
object UpdateProgress {
  private const val CHANNEL = "mpt_update_progress"
  private const val ID = 7710

  fun show(ctx: Context, title: String, percent: Int, text: String, indeterminate: Boolean) {
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm.getNotificationChannel(CHANNEL) == null) {
      nm.createNotificationChannel(
        NotificationChannel(CHANNEL, "App update progress", NotificationManager.IMPORTANCE_LOW).apply {
          description = "Shows how far the app update has downloaded and the time left."
          setShowBadge(false)
        }
      )
    }
    val open = (ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: Intent()).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    }
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)
    val pi = PendingIntent.getActivity(ctx, ID, open, flags)
    @Suppress("DEPRECATION")
    val b = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(ctx, CHANNEL) else Notification.Builder(ctx)
    b.setContentTitle(if (percent in 1..99 && !indeterminate) "$title · $percent%" else title)
      .setContentText(text)
      .setSmallIcon(if (percent >= 100) android.R.drawable.stat_sys_download_done else android.R.drawable.stat_sys_download)
      .setOngoing(percent < 100)          // the finished notice can be swiped away
      .setAutoCancel(true)
      .setOnlyAlertOnce(true)
      .setContentIntent(pi)
    if (percent < 100) b.setProgress(100, percent.coerceIn(0, 100), indeterminate)       // a finished download shows no bar
    nm.notify(ID, b.build())
  }

  fun clear(ctx: Context) {
    (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(ID)
  }
}
