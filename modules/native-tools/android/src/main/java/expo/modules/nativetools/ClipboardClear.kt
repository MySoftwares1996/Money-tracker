package expo.modules.nativetools

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.os.Build
import java.security.MessageDigest

/**
 * Clears a copied secret (password, card number) after a delay, even with the app in the background or killed.
 *
 * What is stored: when the clear is due and a SHA-256 of the copied text, never the text. Android 10+ blocks background
 * clipboard reads, so the receiver cannot check that the clipboard still holds our text; it just overwrites it.
 *
 * Trade-off: to avoid wiping something the user copied AFTER us, an in-process OnPrimaryClipChangedListener cancels the
 * pending clear when the clip changes. That works only while the process lives. If the process was killed the alarm still
 * fires and clears the clipboard unconditionally, which may erase a later copy; leaving a secret on the clipboard is judged worse.
 */
object ClipboardClear {
  const val PREFS = "mpt_clipboard_clear"
  const val KEY_DUE_AT = "due_at"
  const val KEY_SET_AT = "set_at"
  const val KEY_HASH = "sha256"
  private const val REQUEST_CODE = 4731

  private var listener: ClipboardManager.OnPrimaryClipChangedListener? = null
  // True while this app itself writes the clipboard, so the listener ignores that change.
  @Volatile private var selfChange = false

  private fun prefs(ctx: Context): SharedPreferences = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun clipboard(ctx: Context): ClipboardManager = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager

  fun sha256Hex(text: String): String =
    MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }

  private fun pending(ctx: Context): PendingIntent {
    val intent = Intent(ctx, ClipboardClearReceiver::class.java)
    return PendingIntent.getBroadcast(ctx, REQUEST_CODE, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  /** Puts the clip (built by the module, flagged IS_SENSITIVE) on the clipboard; with clearAfterMs > 0 also schedules the clear. */
  fun copy(ctx: Context, text: String, clip: ClipData, clearAfterMs: Int) {
    val cm = clipboard(ctx)
    if (clearAfterMs > 0) {
      cancel(ctx)                                  // a newer copy replaces an older pending clear
      watch(ctx)
    }
    selfChange = true
    cm.setPrimaryClip(clip)
    if (clearAfterMs > 0) schedule(ctx, text, clearAfterMs.toLong())
  }

  private fun schedule(ctx: Context, text: String, afterMs: Long) {
    val now = System.currentTimeMillis()
    val due = now + afterMs
    prefs(ctx).edit().putLong(KEY_SET_AT, now).putLong(KEY_DUE_AT, due).putString(KEY_HASH, sha256Hex(text)).apply()
    try {
      val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      // Inexact alarms need no exact-alarm permission; allow-while-idle still fires in Doze.
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, due, pending(ctx))
      else am.set(AlarmManager.RTC_WAKEUP, due, pending(ctx))
    } catch (_: Exception) { }
  }

  /** Cancels the pending clear and forgets the record. True always (nothing pending is also fine). */
  fun cancel(ctx: Context): Boolean {
    try { (ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(pending(ctx)) } catch (_: Exception) { }
    prefs(ctx).edit().clear().apply()
    unwatch(ctx)
    return true
  }

  /** In-process only: the clip changed because someone else copied, so our clear must not wipe it. */
  private fun watch(ctx: Context) {
    unwatch(ctx)
    val app = ctx.applicationContext
    val l = ClipboardManager.OnPrimaryClipChangedListener {
      if (selfChange) { selfChange = false; return@OnPrimaryClipChangedListener }
      cancel(app)
    }
    listener = l
    try { clipboard(app).addPrimaryClipChangedListener(l) } catch (_: Exception) { listener = null }
  }

  private fun unwatch(ctx: Context) {
    val l = listener ?: return
    listener = null
    try { clipboard(ctx.applicationContext).removePrimaryClipChangedListener(l) } catch (_: Exception) { }
  }

  /** Called by the receiver. Overwrites the clipboard; never reads it. */
  fun clearNow(ctx: Context) {
    val p = prefs(ctx)
    if (p.getLong(KEY_DUE_AT, 0L) <= 0L) return    // cancelled in the meantime
    val cm = clipboard(ctx)
    selfChange = true
    try {
      cm.setPrimaryClip(ClipData.newPlainText("", ""))
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) cm.clearPrimaryClip()
    } catch (_: Exception) { }
    selfChange = false
    p.edit().clear().apply()
    unwatch(ctx)
  }
}

/** Fired by the AlarmManager when a copied secret is due to be cleared. Not exported. */
class ClipboardClearReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    ClipboardClear.clearNow(context)
  }
}
