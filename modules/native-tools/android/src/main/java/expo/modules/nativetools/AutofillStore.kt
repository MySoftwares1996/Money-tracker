package expo.modules.nativetools

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** One saved login as the autofill service sees it. `host` is the saved site (no scheme, no www), may be empty. */
data class AutofillLogin(val id: String, val name: String, val user: String, val pass: String, val host: String)

/**
 * The second, encrypted copy of the saved logins that the Android Autofill service reads (the app's own vault stays the main copy).
 * The text is sealed with an AES-256-GCM key that lives in the Android Keystore and never leaves it; nothing is stored in plain text.
 * The service hands a login to another app only after the phone's own lock (PIN, pattern, fingerprint) passes: AutofillUnlockActivity.
 */
object AutofillStore {
  private const val ALIAS = "mpt_autofill_key_v1"
  private const val PREFS = "mpt_autofill"
  private const val KEY_DATA = "data"
  private const val KEY_IV = "iv"

  private fun key(): SecretKey {
    val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    (ks.getKey(ALIAS, null) as? SecretKey)?.let { return it }
    val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
    gen.init(
      KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .build()
    )
    return gen.generateKey()
  }

  /** Replaces the stored copy with these logins (a JSON array of { id, name, user, pass, host }). */
  fun save(ctx: Context, json: String) {
    val c = Cipher.getInstance("AES/GCM/NoPadding")
    c.init(Cipher.ENCRYPT_MODE, key())
    val sealed = c.doFinal(json.toByteArray(Charsets.UTF_8))
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
      .putString(KEY_DATA, Base64.encodeToString(sealed, Base64.NO_WRAP))
      .putString(KEY_IV, Base64.encodeToString(c.iv, Base64.NO_WRAP))
      .apply()
  }

  fun clear(ctx: Context) {
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
  }

  fun count(ctx: Context): Int = load(ctx).size

  /** The stored logins; empty when nothing is stored or the key is gone (a restored phone). */
  fun load(ctx: Context): List<AutofillLogin> {
    val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val data = p.getString(KEY_DATA, null) ?: return emptyList()
    val iv = p.getString(KEY_IV, null) ?: return emptyList()
    return try {
      val c = Cipher.getInstance("AES/GCM/NoPadding")
      c.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)))
      val arr = JSONArray(String(c.doFinal(Base64.decode(data, Base64.NO_WRAP)), Charsets.UTF_8))
      (0 until arr.length()).map { i ->
        val o: JSONObject = arr.getJSONObject(i)
        AutofillLogin(o.optString("id"), o.optString("name"), o.optString("user"), o.optString("pass"), o.optString("host"))
      }
    } catch (e: Exception) {
      emptyList()
    }
  }

  fun find(ctx: Context, id: String): AutofillLogin? = load(ctx).firstOrNull { it.id == id }
}
