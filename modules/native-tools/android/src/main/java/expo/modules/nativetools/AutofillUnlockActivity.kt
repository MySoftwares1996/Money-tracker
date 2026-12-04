package expo.modules.nativetools

import android.app.Activity
import android.app.KeyguardManager
import android.content.Intent
import android.os.Bundle
import android.view.autofill.AutofillId
import android.view.autofill.AutofillManager
import android.view.autofill.AutofillValue
import android.service.autofill.Dataset
import android.widget.RemoteViews

/**
 * Opens from the autofill suggestion: asks for the phone's own lock (PIN, pattern, fingerprint), then hands the chosen login back to
 * Android, which fills the boxes. No lock set on the phone, or the lock is cancelled: nothing is filled.
 */
class AutofillUnlockActivity : Activity() {

  companion object {
    const val EXTRA_LOGIN = "mpt_login"
    const val EXTRA_USER_ID = "mpt_user_id"
    const val EXTRA_PASS_ID = "mpt_pass_id"
    private const val ASK = 5101
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val km = getSystemService(KEYGUARD_SERVICE) as KeyguardManager
    val ask = if (km.isDeviceSecure) km.createConfirmDeviceCredentialIntent("Monthly Expenses", "Unlock to fill your saved login") else null
    if (ask == null) { setResult(RESULT_CANCELED); finish(); return }
    @Suppress("DEPRECATION")
    startActivityForResult(ask, ASK)
  }

  @Suppress("DEPRECATION")
  override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    super.onActivityResult(requestCode, resultCode, data)
    if (requestCode != ASK || resultCode != RESULT_OK) { setResult(RESULT_CANCELED); finish(); return }
    val login = AutofillStore.find(this, intent.getStringExtra(EXTRA_LOGIN) ?: "")
    val userId = intent.getParcelableExtra<AutofillId>(EXTRA_USER_ID)
    val passId = intent.getParcelableExtra<AutofillId>(EXTRA_PASS_ID)
    if (login == null || passId == null) { setResult(RESULT_CANCELED); finish(); return }
    val view = RemoteViews(packageName, android.R.layout.simple_list_item_1)
    view.setTextViewText(android.R.id.text1, login.name)
    val ds = Dataset.Builder(view)
    if (userId != null) ds.setValue(userId, AutofillValue.forText(login.user))
    ds.setValue(passId, AutofillValue.forText(login.pass))
    setResult(RESULT_OK, Intent().putExtra(AutofillManager.EXTRA_AUTHENTICATION_RESULT, ds.build()))
    finish()
  }
}
