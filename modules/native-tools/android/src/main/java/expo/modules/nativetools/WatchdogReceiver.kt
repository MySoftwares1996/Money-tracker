package expo.modules.nativetools

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * The tracker's watchdog. It wakes every few minutes even if the app and the tracker service have been stopped by Android or
 * by the phone maker's battery manager. If the person still wants tracking (it was never explicitly stopped) and the service
 * is gone or has not run for a few minutes, it is started again, so steps keep being counted with the app closed.
 */
class WatchdogReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    val prefs = context.getSharedPreferences(TrackerService.PREFS, Context.MODE_PRIVATE)
    if (!prefs.getBoolean(TrackerService.KEY_WANTED, false)) return
    TrackerService.scheduleWatchdog(context)                     // the next check
    val alive = prefs.getLong(TrackerService.KEY_ALIVE_AT, 0L)
    val silent = System.currentTimeMillis() - alive > TrackerService.WATCHDOG_STALE_MS
    if (prefs.getBoolean(TrackerService.KEY_RUNNING, false) && !silent) return
    val start = Intent(context, TrackerService::class.java).setAction(TrackerService.ACTION_START)
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(start)
      else context.startService(start)
    } catch (_: Exception) {}
  }
}
