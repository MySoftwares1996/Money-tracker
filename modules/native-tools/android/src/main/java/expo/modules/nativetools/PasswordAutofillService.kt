package expo.modules.nativetools

import android.app.PendingIntent
import android.app.assist.AssistStructure
import android.content.Intent
import android.os.Build
import android.os.CancellationSignal
import android.service.autofill.AutofillService
import android.service.autofill.Dataset
import android.service.autofill.FillCallback
import android.service.autofill.FillRequest
import android.service.autofill.FillResponse
import android.service.autofill.SaveCallback
import android.service.autofill.SaveRequest
import android.text.InputType
import android.view.View
import android.view.autofill.AutofillId
import android.widget.RemoteViews

/**
 * Lets Chrome and other apps fill a saved login: the user name and password boxes of a page or app that matches a saved login are offered
 * as "Monthly Expenses: <login>"; tapping one asks for the phone's own lock (AutofillUnlockActivity) and only then fills.
 * It never offers anything for a site that is not saved, and it does not save new logins (the app's Password Manager does that).
 */
class PasswordAutofillService : AutofillService() {

  /** What one screen asked to fill: the user name box, the password box, and where they are (a web site or an app). */
  class Fields {
    var userId: AutofillId? = null
    var passId: AutofillId? = null
    var domain: String = ""
    var pkg: String = ""
    var lastText: AutofillId? = null
  }

  override fun onFillRequest(request: FillRequest, cancellationSignal: CancellationSignal, callback: FillCallback) {
    val structure = request.fillContexts.lastOrNull()?.structure
    if (structure == null) { callback.onSuccess(null); return }
    val f = Fields()
    f.pkg = structure.activityComponent?.packageName ?: ""
    for (i in 0 until structure.windowNodeCount) walk(structure.getWindowNodeAt(i).rootViewNode, f)
    val pass = f.passId
    if (pass == null || f.pkg == packageName) { callback.onSuccess(null); return }
    val user = f.userId ?: f.lastText
    val matches = AutofillStore.load(this).filter { matches(it, f.domain, f.pkg) }.take(5)
    if (matches.isEmpty()) { callback.onSuccess(null); return }
    val ids = ArrayList<AutofillId>()
    if (user != null) ids.add(user)
    ids.add(pass)
    val response = FillResponse.Builder()
    matches.forEachIndexed { n, login ->
      val view = RemoteViews(packageName, android.R.layout.simple_list_item_1)
      view.setTextViewText(android.R.id.text1, "🔒 Monthly Expenses: " + login.name + (if (login.user.isNotEmpty()) " · " + login.user else ""))
      val intent = Intent(this, AutofillUnlockActivity::class.java)
        .putExtra(AutofillUnlockActivity.EXTRA_LOGIN, login.id)
        .putExtra(AutofillUnlockActivity.EXTRA_USER_ID, user)
        .putExtra(AutofillUnlockActivity.EXTRA_PASS_ID, pass)
      val flags = PendingIntent.FLAG_CANCEL_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
      val sender = PendingIntent.getActivity(this, 5000 + n, intent, flags).intentSender
      val ds = Dataset.Builder(view)
      for (id in ids) ds.setValue(id, null)
      ds.setAuthentication(sender)
      response.addDataset(ds.build())
    }
    callback.onSuccess(response.build())
  }

  override fun onSaveRequest(request: SaveRequest, callback: SaveCallback) {
    callback.onSuccess()
  }

  private fun walk(node: AssistStructure.ViewNode, f: Fields) {
    val web = node.webDomain
    if (!web.isNullOrEmpty() && f.domain.isEmpty()) f.domain = web
    val id = node.autofillId
    if (id != null) {
      val hints = node.autofillHints?.joinToString(" ")?.lowercase() ?: ""
      val type = node.inputType
      val variation = type and InputType.TYPE_MASK_VARIATION
      val isText = (type and InputType.TYPE_MASK_CLASS) == InputType.TYPE_CLASS_TEXT
      val isPassword = hints.contains("password") ||
        (isText && (variation == InputType.TYPE_TEXT_VARIATION_PASSWORD || variation == InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD || variation == InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD)) ||
        node.htmlInfo?.attributes?.any { it.first == "type" && it.second.equals("password", true) } == true
      if (node.autofillType == View.AUTOFILL_TYPE_TEXT) {
        if (isPassword) { if (f.passId == null) f.passId = id }
        else if (f.passId == null) {
          if (hints.contains("username") || hints.contains("email")) f.userId = id
          f.lastText = id
        }
      }
    }
    for (i in 0 until node.childCount) walk(node.getChildAt(i), f)
  }

  private fun bare(h: String): String = h.lowercase().removePrefix("www.")

  /** A saved login belongs to this screen: same web site (or a sub-site of it), or an app whose name carries the login's name. */
  private fun matches(l: AutofillLogin, domain: String, pkg: String): Boolean {
    val host = bare(l.host)
    if (domain.isNotEmpty()) {
      val d = bare(domain)
      return host.isNotEmpty() && (d == host || d.endsWith(".$host"))
    }
    val token = l.name.lowercase().filter { it.isLetterOrDigit() }
    return token.length >= 4 && pkg.lowercase().contains(token)
  }
}
