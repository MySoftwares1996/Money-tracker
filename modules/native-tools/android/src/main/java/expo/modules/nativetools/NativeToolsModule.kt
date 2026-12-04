package expo.modules.nativetools

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.content.ActivityNotFoundException
import android.app.Activity
import android.speech.RecognizerIntent
import android.content.Intent
import android.net.Uri
import android.os.PowerManager
import android.provider.DocumentsContract
import android.provider.Settings
import android.provider.Telephony
import android.content.SharedPreferences
import android.app.NotificationManager
import android.os.Build
import android.graphics.BitmapFactory
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.AuthorizationResult
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.api.Scope
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import org.json.JSONArray
import org.json.JSONObject
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Pieces of Android that Expo does not expose.
 *
 *  getStepCounter()       - reads TYPE_STEP_COUNTER, the hardware counter that
 *                           keeps running with the app closed and even killed.
 *                           The value is cumulative since the last reboot, so
 *                           JS stores a baseline and banks the difference.
 */
class NativeToolsModule : Module() {

  companion object {
    private const val SPEECH_REQUEST = 4721
    private const val DRIVE_REQUEST = 4722
    // The backup's own hidden folder in the person's Google Drive ("app data"): the app sees only what it put there.
    private const val DRIVE_APPDATA = "https://www.googleapis.com/auth/drive.appdata"
  }

  // The voice entry waiting for the speech recogniser's answer (one at a time).
  private var speechPromise: Promise? = null
  private var drivePromise: Promise? = null
  // Whether the window should carry FLAG_SECURE; re-applied whenever the activity returns to the foreground.
  @Volatile private var secureWanted = false

  private fun applySecure(activity: Activity) {
    try {
      if (secureWanted) activity.window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
      else activity.window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
    } catch (_: Exception) { }
  }

  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("No app context")

  private fun has(permission: String): Boolean =
    context.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED

  /** The permissions this build lists in its manifest (the Play build leaves some out). */
  private fun requestedPermissions(): List<String> = try {
    @Suppress("DEPRECATION")
    context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions?.toList() ?: emptyList()
  } catch (e: Exception) { emptyList() }

  private val prefs: SharedPreferences
    get() = context.getSharedPreferences(TrackerService.PREFS, Context.MODE_PRIVATE)

  /** The Google account behind an authorization result, or null when this library cannot say (called by name). */
  private fun accountOf(result: Any): android.accounts.Account? = try {
    val signIn = result.javaClass.getMethod("toGoogleSignInAccount").invoke(result)
    signIn?.javaClass?.getMethod("getAccount")?.invoke(signIn) as? android.accounts.Account
  } catch (_: Throwable) { null }

  /** AuthorizationClient.revokeAccess(RevokeAccessRequest), called by name: see driveReset. */
  private fun revokeDriveAccess(client: Any, account: android.accounts.Account?, scopes: List<Scope>, promise: Promise) {
    try {
      val base = "com.google.android.gms.auth.api.identity"
      val requestClass = Class.forName("$base.RevokeAccessRequest")
      val builderClass = Class.forName("$base.RevokeAccessRequest\$Builder")
      val builder = requestClass.getMethod("builder").invoke(null)
      builderClass.getMethod("setScopes", List::class.java).invoke(builder, scopes)
      if (account != null) builderClass.getMethod("setAccount", android.accounts.Account::class.java).invoke(builder, account)
      val request = builderClass.getMethod("build").invoke(builder)
      val task = Class.forName("$base.AuthorizationClient").getMethod("revokeAccess", requestClass).invoke(client, request)
      val taskClass = Class.forName("com.google.android.gms.tasks.Task")
      val onOk = Class.forName("com.google.android.gms.tasks.OnSuccessListener")
      val onFail = Class.forName("com.google.android.gms.tasks.OnFailureListener")
      val okProxy = java.lang.reflect.Proxy.newProxyInstance(onOk.classLoader, arrayOf(onOk)) { _, _, _ -> promise.resolve(true); null }
      val failProxy = java.lang.reflect.Proxy.newProxyInstance(onFail.classLoader, arrayOf(onFail)) { _, _, args ->
        promise.reject("E_DRIVE_RESET", (args?.getOrNull(0) as? Exception)?.message ?: "Google refused to reset Drive access", args?.getOrNull(0) as? Exception); null
      }
      taskClass.getMethod("addOnSuccessListener", onOk).invoke(task, okProxy)
      taskClass.getMethod("addOnFailureListener", onFail).invoke(task, failProxy)
    } catch (e: Throwable) {
      promise.reject("E_DRIVE_RESET", e.message ?: "This Google library cannot reset Drive access", e)
    }
  }

  override fun definition() = ModuleDefinition {
    Name("NativeTools")

    /**
     * Voice entry: opens the phone's speech recogniser (Google's "Speak now" dialog) and resolves with what was
     * heard, or "" when nothing was said or it was cancelled. Rejects when the phone has no recogniser.
     */
    AsyncFunction("listenSpeech") { prompt: String, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("E_NO_ACTIVITY", "The app is not in front", null)
        return@AsyncFunction
      }
      speechPromise?.resolve("")
      val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN")
        .putExtra(RecognizerIntent.EXTRA_PROMPT, prompt)
        .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
      try {
        speechPromise = promise
        activity.startActivityForResult(intent, SPEECH_REQUEST)
      } catch (e: ActivityNotFoundException) {
        speechPromise = null
        promise.reject("E_NO_SPEECH", "This phone has no speech recogniser", e)
      }
    }

    /**
     * Google Drive for the backup (like WhatsApp): asks Google for access to the app's own hidden folder in the person's Drive
     * and resolves with a short-lived access token (JSON { token }). The first time Google shows its account and permission
     * screen (only when `interactive`; otherwise rejects with E_DRIVE_CONSENT so a background backup never shows a screen).
     * Later calls give a new token without asking. Rejects E_DRIVE when Google refuses (no Google account, not set up).
     */
    AsyncFunction("driveAuthorize") { interactive: Boolean, promise: Promise ->
      val activity = appContext.currentActivity
      val request = AuthorizationRequest.builder().setRequestedScopes(listOf(Scope(DRIVE_APPDATA))).build()
      val client = if (activity != null) Identity.getAuthorizationClient(activity) else Identity.getAuthorizationClient(context)
      try {
        client.authorize(request)
          .addOnSuccessListener { result: AuthorizationResult ->
            val token = result.getAccessToken()
            if (!result.hasResolution() && token != null) {
              promise.resolve(JSONObject().put("token", token).toString())
              return@addOnSuccessListener
            }
            val pending = result.getPendingIntent()
            if (!interactive || activity == null || pending == null) {
              promise.reject("E_DRIVE_CONSENT", "Google Drive needs to be connected again", null)
              return@addOnSuccessListener
            }
            try {
              drivePromise?.reject("E_DRIVE_CANCELLED", "Another Google Drive request replaced this one", null)
              drivePromise = promise
              activity.startIntentSenderForResult(pending.intentSender, DRIVE_REQUEST, null, 0, 0, 0)
            } catch (e: Exception) {
              drivePromise = null
              promise.reject("E_DRIVE", e.message ?: "Could not open Google's sign-in", e)
            }
          }
          .addOnFailureListener { e -> promise.reject("E_DRIVE", e.message ?: "Google refused access to Drive", e) }
      } catch (e: Exception) {
        promise.reject("E_DRIVE", e.message ?: "Google sign-in is not available on this phone", e)
      }
    }

    /**
     * Throws away the app's Google Drive access, so the next driveAuthorize (interactive) asks Google for a brand-new token. Used when Drive
     * answers 401 for the token Google keeps handing out: Google's own cache can hold on to a token Drive no longer accepts. The calls are made
     * by name, so a Google library without them (or with other signatures) fails here with E_DRIVE_RESET instead of breaking the build.
     */
    // ---- Backup into a folder the person picked (a folder on the phone or in Google Drive), through Android's own document calls -----------------
    // The same calls a plain Android app makes (DocumentsContract on the picked tree): they work with the Google Drive provider, which Expo's
    // file-system SAF helpers do not. The folder is chosen with the system folder picker (expo-file-system); these keep access to it and write there.

    /** Keeps the app's access to the picked folder across restarts (read and write). True when held. */
    AsyncFunction("treePersist") { treeUri: String ->
      val tree = Uri.parse(treeUri)
      try {
        context.contentResolver.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
      } catch (_: Exception) { /* already held, or the provider does not offer it: the grant of this session still works */ }
      true
    }

    /** Creates a file in the folder and writes `text` (UTF-8) into it; returns the new file's address. */
    AsyncFunction("treeCreateFile") { treeUri: String, name: String, mime: String, text: String ->
      val resolver = context.contentResolver
      val tree = Uri.parse(treeUri)
      val parent = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
      val doc = DocumentsContract.createDocument(resolver, parent, mime, name) ?: throw Exception("The folder would not create the file")
      val out = resolver.openOutputStream(doc, "wt") ?: throw Exception("The new file could not be opened for writing")
      out.use { it.write(text.toByteArray(Charsets.UTF_8)) }
      doc.toString()
    }

    /** Writes `text` over a file that already exists (its address from treeList or treeCreateFile). */
    AsyncFunction("treeWriteFile") { docUri: String, text: String ->
      val out = context.contentResolver.openOutputStream(Uri.parse(docUri), "wt") ?: throw Exception("The file could not be opened for writing")
      out.use { it.write(text.toByteArray(Charsets.UTF_8)) }
      true
    }

    /** The text of a file in the folder (UTF-8). */
    AsyncFunction("treeReadFile") { docUri: String ->
      val input = context.contentResolver.openInputStream(Uri.parse(docUri)) ?: throw Exception("The file could not be opened for reading")
      input.use { String(it.readBytes(), Charsets.UTF_8) }
    }

    /** The files and folders directly in the picked folder, as JSON: [{ uri, name, size, modified, mime }]. */
    AsyncFunction("treeList") { treeUri: String ->
      val tree = Uri.parse(treeUri)
      val children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
      val out = JSONArray()
      val cols = arrayOf(
        DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME,
        DocumentsContract.Document.COLUMN_SIZE, DocumentsContract.Document.COLUMN_LAST_MODIFIED, DocumentsContract.Document.COLUMN_MIME_TYPE,
      )
      val cursor = context.contentResolver.query(children, cols, null, null, null) ?: throw Exception("The folder could not be listed")
      cursor.use { c ->
        while (c.moveToNext()) {
          out.put(
            JSONObject()
              .put("uri", DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0)).toString())
              .put("name", c.getString(1) ?: "")
              .put("size", if (c.isNull(2)) 0L else c.getLong(2))
              .put("modified", if (c.isNull(3)) 0L else c.getLong(3))
              .put("mime", c.getString(4) ?: "")
          )
        }
      }
      out.toString()
    }

    /** Deletes a file in the folder. True when it is gone. */
    AsyncFunction("treeDelete") { docUri: String ->
      DocumentsContract.deleteDocument(context.contentResolver, Uri.parse(docUri))
    }

    AsyncFunction("driveReset") { promise: Promise ->
      val scopes = listOf(Scope(DRIVE_APPDATA))
      try {
        val activity = appContext.currentActivity
        val client = if (activity != null) Identity.getAuthorizationClient(activity) else Identity.getAuthorizationClient(context)
        val request = AuthorizationRequest.builder().setRequestedScopes(scopes).build()
        client.authorize(request)
          .addOnSuccessListener { result: AuthorizationResult -> revokeDriveAccess(client, accountOf(result), scopes, promise) }
          .addOnFailureListener { revokeDriveAccess(client, null, scopes, promise) }
      } catch (e: Throwable) {
        promise.reject("E_DRIVE_RESET", e.message ?: "Could not reset Google Drive access", e)
      }
    }

    OnActivityResult { activity, payload ->
      if (payload.requestCode == DRIVE_REQUEST) {
        val p = drivePromise ?: return@OnActivityResult
        drivePromise = null
        if (payload.resultCode != Activity.RESULT_OK) {
          p.reject("E_DRIVE_CANCELLED", "Google Drive was not connected", null)
          return@OnActivityResult
        }
        try {
          val result = Identity.getAuthorizationClient(activity).getAuthorizationResultFromIntent(payload.data)
          val token = result.getAccessToken()
          if (token != null) p.resolve(JSONObject().put("token", token).toString())
          else p.reject("E_DRIVE", "Google gave no access to Drive", null)
        } catch (e: Exception) {
          p.reject("E_DRIVE", e.message ?: "Google refused access to Drive", e)
        }
        return@OnActivityResult
      }
      if (payload.requestCode != SPEECH_REQUEST) return@OnActivityResult
      val p = speechPromise ?: return@OnActivityResult
      speechPromise = null
      val heard = if (payload.resultCode == Activity.RESULT_OK)
        payload.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull() else null
      p.resolve(heard ?: "")
    }

    /* ---------- text recognition ---------- */

    /**
     * Reads the text in an image (a screenshot from the user's photo picker),
     * entirely on the phone. Returns JSON: { width, height, lines: [{ t, l, tp, r, b }] },
     * one entry per recognised line with its bounding box, so JS can rebuild
     * table rows from where each piece of text sits.
     */
    AsyncFunction("recognizeText") { uri: String, promise: Promise ->
      try {
        val bitmap = context.contentResolver.openInputStream(Uri.parse(uri))?.use { BitmapFactory.decodeStream(it) }
        if (bitmap == null) {
          promise.reject("E_OCR", "That image could not be opened", null)
          return@AsyncFunction
        }
        val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
        recognizer.process(InputImage.fromBitmap(bitmap, 0))
          .addOnSuccessListener { result ->
            val lines = JSONArray()
            for (block in result.textBlocks) {
              for (line in block.lines) {
                val b = line.boundingBox ?: continue
                lines.put(
                  JSONObject()
                    .put("t", line.text)
                    .put("l", b.left).put("tp", b.top).put("r", b.right).put("b", b.bottom)
                )
              }
            }
            promise.resolve(JSONObject().put("width", bitmap.width).put("height", bitmap.height).put("lines", lines).toString())
            recognizer.close()
          }
          .addOnFailureListener { e ->
            recognizer.close()
            promise.reject("E_OCR", e.message ?: "Text recognition failed", e)
          }
      } catch (e: Exception) {
        promise.reject("E_OCR", e.message ?: "Text recognition failed", e)
      }
    }

    /** Copies text marked as sensitive, so the keyboard's clipboard history and the copy preview do not show it (Android 13+). */
    /**
     * Where this copy of the app came from: { installer, selfUpdate }. installer is the store's package
     * ("com.android.vending" for Google Play) or ""; selfUpdate is whether this build may install an APK itself
     * (the Play build leaves that permission out, and the app then never offers its own downloads).
     */
    /**
     * Dynamic Color (Android 12+): the phone's wallpaper palette as tones, { "accent1_600": "#RRGGBB", ... }, for the app's
     * Material 3 scheme (src/materialCore.js). "" on Android 11 and earlier, so the app keeps its own colours there.
     */
    AsyncFunction("dynamicColors") {
      if (Build.VERSION.SDK_INT < 31) return@AsyncFunction ""
      val res = context.resources
      val out = JSONObject()
      for (palette in listOf("accent1", "accent2", "neutral1", "neutral2")) {
        for (tone in listOf(0, 10, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000)) {
          val id = res.getIdentifier("system_${palette}_$tone", "color", "android")
          if (id != 0) out.put("${palette}_$tone", String.format("#%06X", 0xFFFFFF and context.getColor(id)))
        }
      }
      out.toString()
    }

    AsyncFunction("installInfo") {
      val pm = context.packageManager
      val installer = try {
        if (Build.VERSION.SDK_INT >= 30) pm.getInstallSourceInfo(context.packageName).installingPackageName ?: ""
        else @Suppress("DEPRECATION") (pm.getInstallerPackageName(context.packageName) ?: "")
      } catch (e: Exception) { "" }
      val requested = requestedPermissions()
      val out = JSONObject()
      out.put("installer", installer)
      out.put("selfUpdate", requested.contains("android.permission.REQUEST_INSTALL_PACKAGES"))
      out.put("smsDeclared", requested.contains("android.permission.READ_SMS"))      // this build asks for READ_SMS (the APK, or a Play build made with with_sms = yes)
      out.toString()
    }

    /**
     * Copies text flagged as sensitive (hidden from clipboard previews). With clearAfterMs > 0 an alarm clears the
     * clipboard later even if the app is closed or killed (see ClipboardClear for the trade-off). Old JS passes one argument.
     */
    AsyncFunction("copySensitive") { text: String, clearAfterMs: Int? ->
      val clip = android.content.ClipData.newPlainText("", text)
      val extras = android.os.PersistableBundle()
      extras.putBoolean("android.content.extra.IS_SENSITIVE", true)
      clip.description.extras = extras
      ClipboardClear.copy(context, text, clip, clearAfterMs ?: 0)
      true
    }

    /** Cancels a pending clipboard clear (for example after the person pastes and no longer needs it cleared). */
    AsyncFunction("cancelClipboardClear") {
      ClipboardClear.cancel(context)
    }

    /**
     * PBKDF2-HMAC-SHA256 over the raw password bytes (base64 in, base64 out), byte-compatible with src/vaultCrypto.js.
     * AsyncFunction bodies run on the module's background thread, not the UI thread. Throws when iterations is outside
     * 1000..5,000,000 or lengthBytes outside 16..64.
     */
    AsyncFunction("pbkdf2Sha256") { passwordB64: String, saltB64: String, iterations: Int, lengthBytes: Int ->
      val pw = android.util.Base64.decode(passwordB64, android.util.Base64.DEFAULT)
      val salt = android.util.Base64.decode(saltB64, android.util.Base64.DEFAULT)
      val key = Pbkdf2.derive(pw, salt, iterations, lengthBytes)
      java.util.Arrays.fill(pw, 0.toByte())
      android.util.Base64.encodeToString(key, android.util.Base64.NO_WRAP)
    }

    /**
     * FLAG_SECURE on the current window: screenshots, screen recording and the recent-apps preview are blank while on.
     * False (never throws) when there is no activity. The wish is remembered and re-applied when the activity comes
     * back to the foreground, which covers recreation; a recreated activity that never reaches the foreground is not covered.
     */
    AsyncFunction("setSecureScreen") { on: Boolean ->
      secureWanted = on
      val activity = appContext.currentActivity ?: return@AsyncFunction false
      activity.runOnUiThread { applySecure(activity) }
      true
    }

    OnActivityEntersForeground {
      val activity = appContext.currentActivity
      if (activity != null) activity.runOnUiThread { applySecure(activity) }
    }

    /* ---------- bank SMS (the downloaded app only; the Google Play build has no SMS permission) ---------- */

    AsyncFunction("hasSmsPermission") {
      has(Manifest.permission.READ_SMS)
    }

    /**
     * Inbox messages newer than `seconds` ago that look like a money message, newest first: [{ id, body, sender, receivedAt }].
     * Empty without READ_SMS.
     */
    AsyncFunction("getRecentSms") { seconds: Int, promise: Promise ->
      if (!has(Manifest.permission.READ_SMS)) {
        promise.resolve("[]")
        return@AsyncFunction
      }
      try {
        val since = System.currentTimeMillis() - seconds.toLong() * 1000L
        val out = JSONArray()
        val projection = arrayOf(Telephony.Sms._ID, Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE)
        context.contentResolver.query(
          Telephony.Sms.Inbox.CONTENT_URI,
          projection,
          "${Telephony.Sms.DATE} > ?",
          arrayOf(since.toString()),
          "${Telephony.Sms.DATE} DESC"
        )?.use { c ->
          val idIdx = c.getColumnIndexOrThrow(Telephony.Sms._ID)
          val addrIdx = c.getColumnIndexOrThrow(Telephony.Sms.ADDRESS)
          val bodyIdx = c.getColumnIndexOrThrow(Telephony.Sms.BODY)
          val dateIdx = c.getColumnIndexOrThrow(Telephony.Sms.DATE)
          var n = 0
          // Filter BEFORE counting, so a busy inbox of codes and adverts cannot push real transactions out of the scan.
          while (c.moveToNext() && n < 500) {
            if (!SmsFilter.isTransactional(c.getString(bodyIdx))) continue
            out.put(
              JSONObject()
                .put("id", c.getString(idIdx))
                .put("sender", c.getString(addrIdx) ?: "")
                .put("body", c.getString(bodyIdx) ?: "")
                .put("receivedAt", c.getLong(dateIdx))
            )
            n++
          }
        }
        promise.resolve(out.toString())
      } catch (e: Exception) {
        promise.reject("ERR_SMS_READ", e.message ?: "SMS read failed", e)
      }
    }

    /** Hands over the messages the service collected while the app was closed, and clears the queue. */
    AsyncFunction("drainSmsQueue") { promise: Promise ->
      try {
        val raw = synchronized(TrackerService.LOCK) {
          val r = prefs.getString(TrackerService.KEY_SMS_QUEUE, "[]") ?: "[]"
          prefs.edit().putString(TrackerService.KEY_SMS_QUEUE, "[]").apply()
          r
        }
        JSONArray(raw)                       // parse only to validate
        promise.resolve(raw)
      } catch (e: Exception) {
        promise.reject("ERR_SMS_QUEUE", e.message ?: "queue read failed", e)
      }
    }

    /* ---------- foreground service ---------- */

    /**
     * Starts the always-on tracker (steps, bank messages). pollSeconds is kept for older callers.
     */
    AsyncFunction("startTracking") { pollSeconds: Int ->
      TrackerService.pollSeconds = if (pollSeconds in 5..600) pollSeconds else 15
      prefs.edit().putInt(TrackerService.KEY_POLL_SECONDS, TrackerService.pollSeconds).apply()
      val intent = Intent(context, TrackerService::class.java).setAction(TrackerService.ACTION_START)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent)
      else context.startService(intent)
      true
    }

    AsyncFunction("stopTracking") {
      val intent = Intent(context, TrackerService::class.java).setAction(TrackerService.ACTION_STOP)
      try { context.startService(intent) } catch (_: Exception) {}
      prefs.edit().putBoolean(TrackerService.KEY_RUNNING, false).apply()
      true
    }

    AsyncFunction("isTracking") {
      prefs.getBoolean(TrackerService.KEY_RUNNING, false)
    }

    /* ---------- battery optimisation ---------- */

    /**
     * Aggressive OEM battery management is the main reason a foreground
     * service dies on Xiaomi, Oppo, Vivo, OnePlus and Samsung. Being on the
     * exemption list is what stops the OS reclaiming it.
     */
    AsyncFunction("isBatteryOptimised") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return@AsyncFunction false
      val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
      // Assigned first: a line starting with "!" right after "as PowerManager"
      // is parsed as a continuation of the cast and does not compile.
      val exempt = pm.isIgnoringBatteryOptimizations(context.packageName)
      !exempt
    }

    /**
     * Opens the system prompt asking to exempt this app - only when the build lists
     * REQUEST_IGNORE_BATTERY_OPTIMIZATIONS (the Google Play build leaves it out; without it the prompt is refused).
     * Otherwise, or if the direct request is unavailable (some OEM builds), opens the full battery-optimisation list,
     * where the person picks this app and chooses "Don't optimise".
     */
    AsyncFunction("requestIgnoreBatteryOptimisations") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return@AsyncFunction false
      val openList = {
        try {
          context.startActivity(
            Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
              .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          )
          true
        } catch (_: Exception) { false }
      }
      if (!requestedPermissions().contains(Manifest.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)) return@AsyncFunction openList()
      val direct = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
        data = Uri.parse("package:" + context.packageName)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      try {
        context.startActivity(direct)
        true
      } catch (e: ActivityNotFoundException) {
        openList()
      } catch (_: Exception) { openList() }
    }

    /** Last resort: this app's own settings page. */
    AsyncFunction("openAppSettings") {
      try {
        context.startActivity(
          Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
            .setData(Uri.parse("package:" + context.packageName))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
        true
      } catch (_: Exception) { false }
    }

    /**
     * Keeps the app's screen out of the recent-apps preview while the app
     * lock is on (Android 13+). Unlike FLAG_SECURE it still allows
     * screenshots. False on older Android, where there is no such switch.
     */
    AsyncFunction("setRecentsHidden") { hidden: Boolean ->
      val activity = appContext.currentActivity
      if (activity == null || Build.VERSION.SDK_INT < 33) return@AsyncFunction false
      activity.runOnUiThread {
        try { activity.setRecentsScreenshotEnabled(!hidden) } catch (_: Exception) { }
      }
      true
    }

    /* ---------- exact alarm scheduling ---------- */

    /**
     * The real reason a task/timer alarm - and every notification after the
     * first one in a repeating chain - can arrive late or not at all.
     * Without this, Android 12+ silently downgrades every notification this
     * app schedules from an exact alarm (AlarmManager.setExactAndAllowWhileIdle)
     * to an inexact one (setAndAllowWhileIdle), which Doze mode is then free
     * to batch and delay by minutes or longer. expo-notifications does not
     * expose this check to JS at all, so it lives here.
     */
    AsyncFunction("isExactAlarmAllowed") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return@AsyncFunction true
      val am = context.getSystemService(Context.ALARM_SERVICE) as android.app.AlarmManager
      am.canScheduleExactAlarms()
    }

    /** Opens the system screen to grant it directly - no permission needed to launch this intent. */
    AsyncFunction("requestExactAlarmPermission") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return@AsyncFunction true
      try {
        context.startActivity(
          Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM)
            .setData(Uri.parse("package:" + context.packageName))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
        true
      } catch (_: Exception) { false }
    }

    /* ---------- full-screen task alarms (AlarmRingingActivity) ---------- */

    /**
     * Schedules a single native alarm for one task, independent of the
     * expo-notifications chain in src/notify.js: AlarmReceiver fires at
     * `atMs` and posts a full-screen-intent notification, which the OS
     * promotes straight to AlarmRingingActivity when the device is locked or
     * asleep. One firing is enough here (unlike the notification chain,
     * which repeats because a plain notification's sound only plays once) -
     * AlarmRingingActivity itself rings continuously until dismissed.
     */
    AsyncFunction("scheduleFullScreenAlarm") { taskId: String, atMs: Double, title: String, body: String, promise: Promise ->
      try {
        AlarmStore.schedule(context, taskId, atMs.toLong(), title, body)
        promise.resolve(true)
      } catch (e: Exception) {
        promise.reject("ERR_ALARM_SCHEDULE", e.message ?: "schedule failed", e)
      }
    }

    /** Until when (ms) the web app counts as in use; 0 = not in use. See AlarmStore.setWebActiveUntil. */
    AsyncFunction("setWebActiveUntil") { ms: Double ->
      AlarmStore.setWebActiveUntil(context, ms.toLong())
      true
    }

    /** Silences the ringing alarm if it is for a task whose id starts with `prefix` ("" = whichever is ringing). */
    /** Remembers the ringtone chosen in the app, which the ringing alarm plays. */
    /** The ring sound of the Alarms-screen alarms only. */
    AsyncFunction("setClockSound") { id: String ->
      AlarmStore.setClockSound(context, id)
      true
    }

    AsyncFunction("setAlarmSound") { id: String ->
      AlarmStore.setSound(context, id)
      true
    }

    /** Gradual volume (seconds), a floor for the alarm volume (percent) and the one extra ring (see AlarmStore.setOptions). */
    AsyncFunction("setAlarmOptions") { json: String ->
      AlarmStore.setOptions(context, JSONObject(json))
      true
    }

    /** The sitting alert's settings (JSON, see SittingAlert.parse); false on a phone without a step counter. */
    AsyncFunction("setSittingAlert") { json: String -> SittingAlert.configure(context, json) }
    // The app's language, for the words on the full-screen alarm (AlarmWords).
    AsyncFunction("setUiLanguage") { lang: String -> AlarmWords.setLanguage(context, lang); true }

    /** { available, enabled, running, lastStepAt, nextCheckAt, skippedUntil, firedToday } for the settings screen. */
    AsyncFunction("getSittingState") { SittingAlert.stateJson(context) }

    /** Which alarm-clock alarms rang, were snoozed, done or missed (JSON list, oldest first); and clearing it. */
    AsyncFunction("getAlarmHistory") { AlarmHistory.get(context) }
    AsyncFunction("clearAlarmHistory") { AlarmHistory.clear(context); true }

    /** "wifi", "mobile", "ethernet", "other" or "none": what the phone is online through right now. */
    AsyncFunction("networkKind") {
      try {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as android.net.ConnectivityManager
        val caps = cm.getNetworkCapabilities(cm.activeNetwork)
        when {
          caps == null -> "none"
          caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
          caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_ETHERNET) -> "ethernet"
          caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_CELLULAR) -> "mobile"
          else -> "other"
        }
      } catch (_: Exception) { "other" }
    }

    /** The app update's download progress as a status-bar notification with a progress bar. */
    AsyncFunction("showUpdateProgress") { title: String, percent: Int, text: String, indeterminate: Boolean ->
      UpdateProgress.show(context, title, percent, text, indeterminate)
      true
    }
    AsyncFunction("clearUpdateProgress") { UpdateProgress.clear(context); true }

    /** Opens the phone's Do Not Disturb ("dnd") or sound / volume ("sound") settings, whichever the phone has. */
    AsyncFunction("openAlarmSoundSettings") { kind: String ->
      val tries = if (kind == "dnd") listOf("android.settings.ZEN_MODE_PRIORITY_SETTINGS", Settings.ACTION_SOUND_SETTINGS)
        else listOf(Settings.ACTION_SOUND_SETTINGS)
      var opened = false
      for (action in tries) {
        if (opened) break
        try { context.startActivity(Intent(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); opened = true } catch (_: Exception) {}
      }
      opened
    }

    /** What the alarm did lately (JSON list of { at, msg }), for explaining a silent one; and clearing it. */
    AsyncFunction("getAlarmLog") { AlarmLog.get(context) }
    AsyncFunction("clearAlarmLog") { AlarmLog.clear(context); true }

    /**
     * Phone settings that can silence or delay an alarm (JSON): battery optimisation, Do Not Disturb, notifications,
     * the alarm volume (0..max), and whether the ringtone file the app chose can be found.
     */
    AsyncFunction("getAlarmHealth") {
      val o = JSONObject()
      try {
        val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        val exempt = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || pm.isIgnoringBatteryOptimizations(context.packageName)
        o.put("batteryUnrestricted", exempt)
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        o.put("notificationsOn", nm.areNotificationsEnabled())
        // 1 = everything may make a sound; anything else is a Do Not Disturb mode (alarms usually still get through).
        o.put("dndFilter", if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) nm.currentInterruptionFilter else 1)
        val am = context.getSystemService(Context.AUDIO_SERVICE) as android.media.AudioManager
        o.put("alarmVolume", am.getStreamVolume(android.media.AudioManager.STREAM_ALARM))
        o.put("alarmVolumeMax", am.getStreamMaxVolume(android.media.AudioManager.STREAM_ALARM))
        o.put("sound", AlarmStore.clockSound(context))
      } catch (e: Exception) { o.put("error", e.message ?: "unknown") }
      o.toString()
    }

    /** The id of the task alarm ringing now, or "" - lets the app show its alert screen when it is already open. */
    AsyncFunction("ringingTask") {
      AlarmRingService.ringingTaskId ?: ""
    }

    AsyncFunction("stopAlarmRinging") { prefix: String ->
      AlarmRingService.stopMatching(context, prefix)
      true
    }

    /** Ids of the full-screen alarms still booked (JSON array), for cancelling ones no longer wanted. */
    AsyncFunction("listFullScreenAlarms") {
      JSONArray(AlarmStore.ids(context)).toString()
    }

    AsyncFunction("cancelFullScreenAlarm") { taskId: String, promise: Promise ->
      try {
        AlarmStore.cancel(context, taskId)
        (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(taskId.hashCode())
        promise.resolve(true)
      } catch (e: Exception) {
        promise.reject("ERR_ALARM_CANCEL", e.message ?: "cancel failed", e)
      }
    }

    /**
     * Android 14+ only: whether this app is allowed to promote its
     * notifications to a full-screen launch at all (Settings > Special app
     * access > Alarms & reminders style gate, separate from exact alarms).
     * Always true below API 34, where it is a normal, automatically granted
     * permission.
     */
    AsyncFunction("isFullScreenIntentAllowed") {
      if (Build.VERSION.SDK_INT < 34) return@AsyncFunction true
      val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      nm.canUseFullScreenIntent()
    }

    /** The phone's ringer switch: "normal", "vibrate" or "silent" (the app follows it). */
    AsyncFunction("ringerMode") {
      RingerMode.of(context)
    }

    /** "Display over other apps": lets the alarm open its full screen over an app in use. */
    AsyncFunction("canDrawOverlays") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return@AsyncFunction true
      Settings.canDrawOverlays(context)
    }

    /** Opens the system screen where the person switches "Display over other apps" on for this app. */
    AsyncFunction("requestOverlayPermission") {
      try {
        context.startActivity(
          Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION)
            .setData(Uri.parse("package:" + context.packageName))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
        true
      } catch (_: Exception) { false }
    }

    /** Opens the system screen to grant it directly. */
    AsyncFunction("requestFullScreenIntentPermission") {
      if (Build.VERSION.SDK_INT < 34) return@AsyncFunction true
      try {
        context.startActivity(
          Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT)
            .setData(Uri.parse("package:" + context.packageName))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
        true
      } catch (_: Exception) { false }
    }

    /**
     * What launched MainActivity this time, if it was a tapped alarm
     * (AlarmRingingActivity's buttons, or the notification's own Done
     * action) - consumed once, so the same action is never replayed on a
     * later launch or app-foreground. Returns null when this launch was not
     * from the alarm flow.
     */
    AsyncFunction("consumeInitialAlarmAction") { promise: Promise ->
      val activity = appContext.currentActivity
      val i = activity?.intent
      val taskId = i?.getStringExtra("taskId")
      if (taskId == null) {
        promise.resolve(null)
        return@AsyncFunction
      }
      val action = i.getStringExtra("alarmAction")
      i.removeExtra("taskId")
      i.removeExtra("alarmAction")
      promise.resolve(JSONObject().put("taskId", taskId).put("action", action ?: JSONObject.NULL).toString())
    }

    /** Done answers noted by the alarm screen while the app was closed: [{ taskId, action, at }]; empties the list. */
    AsyncFunction("drainAlarmActions") {
      AlarmActions.drain(context)
    }

    /**
     * Steps the service credited per calendar day, then clears them.
     * Returns { "yyyy-MM-dd": steps }.
     */
    AsyncFunction("drainStepDays") { promise: Promise ->
      try {
        val raw = synchronized(TrackerService.LOCK) {
          val r = prefs.getString(TrackerService.KEY_STEP_DAYS, "{}") ?: "{}"
          prefs.edit().putString(TrackerService.KEY_STEP_DAYS, "{}").putString(TrackerService.KEY_STEP_HOURS, "{}").apply()
          r
        }
        JSONObject(raw)                      // parse only to validate
        promise.resolve(raw)
      } catch (e: Exception) {
        promise.reject("ERR_STEP_DAYS", e.message ?: "step read failed", e)
      }
    }

    /** Steps per day AND per hour the service credited, taken together (one lock), then cleared: { days, hours }. */
    AsyncFunction("drainSteps") { promise: Promise ->
      try {
        val out = synchronized(TrackerService.LOCK) {
          val d = prefs.getString(TrackerService.KEY_STEP_DAYS, "{}") ?: "{}"
          val h = prefs.getString(TrackerService.KEY_STEP_HOURS, "{}") ?: "{}"
          prefs.edit().putString(TrackerService.KEY_STEP_DAYS, "{}").putString(TrackerService.KEY_STEP_HOURS, "{}").apply()
          JSONObject().put("days", try { JSONObject(d) } catch (_: Exception) { JSONObject() })
            .put("hours", try { JSONObject(h) } catch (_: Exception) { JSONObject() })
        }
        promise.resolve(out.toString())
      } catch (e: Exception) {
        promise.reject("ERR_STEP_DAYS", e.message ?: "step read failed", e)
      }
    }

    /** Steps per day and per hour the service has counted that the app has not taken yet, WITHOUT clearing them: { days, hours }. The Steps widget adds them to the saved count. */
    AsyncFunction("peekSteps") { promise: Promise ->
      try {
        val out = synchronized(TrackerService.LOCK) {
          val d = prefs.getString(TrackerService.KEY_STEP_DAYS, "{}") ?: "{}"
          JSONObject().put("days", try { JSONObject(d) } catch (_: Exception) { JSONObject() })
        }
        promise.resolve(out.toString())
      } catch (e: Exception) {
        promise.reject("ERR_STEP_PEEK", e.message ?: "step read failed", e)
      }
    }

    /* ---------- autofill (Chrome and other apps fill a saved login) ---------- */

    /** Stores the logins (JSON array) sealed in the Keystore for the autofill service; an empty array turns it off. */
    AsyncFunction("setAutofillLogins") { json: String ->
      if (json.trim() == "[]") AutofillStore.clear(context) else AutofillStore.save(context, json)
      AutofillStore.count(context)
    }

    AsyncFunction("autofillCount") {
      AutofillStore.count(context)
    }

    /** True when Android's autofill service is set to Monthly Expenses. */
    AsyncFunction("isAutofillSelected") {
      val am = context.getSystemService(android.view.autofill.AutofillManager::class.java)
      am != null && am.hasEnabledAutofillServices()
    }

    /** Opens Android's "Autofill service" choice (Settings > Passwords & accounts), with this app ready to pick. */
    AsyncFunction("openAutofillSettings") {
      val i = Intent(Settings.ACTION_REQUEST_SET_AUTOFILL_SERVICE, Uri.parse("package:" + context.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try { context.startActivity(i); true } catch (e: ActivityNotFoundException) { false }
    }

    /* ---------- screen time (usage access) ---------- */

    AsyncFunction("hasUsageAccess") {
      UsageTracker.hasAccess(context)
    }

    AsyncFunction("openUsageAccessSettings") {
      UsageTracker.openSettings(context)
    }

    /** App usage between two times (ms since epoch), as JSON; see UsageTracker.read. */
    AsyncFunction("getUsage") { fromMs: Double, toMs: Double ->
      UsageTracker.read(context, fromMs.toLong(), toMs.toLong())
    }

    /* ---------- steps ---------- */

    /** Asks the running service to hand over the steps the sensor is still holding back (they arrive within a moment). */
    AsyncFunction("flushSteps") {
      if (prefs.getBoolean(TrackerService.KEY_RUNNING, false)) {
        try {
          context.startService(Intent(context, TrackerService::class.java).setAction(TrackerService.ACTION_FLUSH))
        } catch (_: Exception) {
        }
      }
      true
    }

    AsyncFunction("hasStepCounter") {
      val sm = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
      sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null
    }

    /**
     * Resolves { steps, bootAt, available }.
     * `steps` counts since boot; `bootAt` identifies the boot session so JS can
     * tell a reboot (counter reset to 0) from a genuine decrease.
     */
    AsyncFunction("getStepCounter") { promise: Promise ->
      val sm = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
      val sensor = sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)
      val bootAt = System.currentTimeMillis() - SystemClock.elapsedRealtime()

      if (sensor == null) {
        promise.resolve(JSONObject().put("available", false).put("steps", 0.0).put("bootAt", bootAt).toString())
        return@AsyncFunction
      }
      if (android.os.Build.VERSION.SDK_INT >= 29 && !has(Manifest.permission.ACTIVITY_RECOGNITION)) {
        promise.resolve(JSONObject().put("available", false).put("steps", 0.0).put("bootAt", bootAt).put("reason", "permission").toString())
        return@AsyncFunction
      }

      // The service holds a permanent listener, so its stored value is both
      // fresher and cheaper than spinning up a one-shot listener here.
      if (prefs.getBoolean(TrackerService.KEY_RUNNING, false)) {
        val cached = prefs.getFloat(TrackerService.KEY_STEP_COUNTER, -1f)
        if (cached >= 0f) {
          promise.resolve(
            JSONObject()
              .put("available", true)
              .put("steps", cached.toDouble())
              .put("bootAt", prefs.getLong(TrackerService.KEY_STEP_BOOT, bootAt))
              .put("at", prefs.getLong(TrackerService.KEY_STEP_LAST_AT, 0L))
              .put("source", "service")
              .toString()
          )
          return@AsyncFunction
        }
      }

      var settled = false
      val handler = Handler(Looper.getMainLooper())

      val listener = object : SensorEventListener {
        override fun onSensorChanged(event: SensorEvent) {
          if (settled) return
          settled = true
          sm.unregisterListener(this)
          promise.resolve(
            JSONObject()
              .put("available", true)
              .put("steps", event.values.firstOrNull()?.toDouble() ?: 0.0)
              .put("bootAt", bootAt)
              .put("at", TrackerService.stepWallTime(event.timestamp, 0L))   // when its last step was taken
              .toString()
          )
        }

        override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
      }

      // GAME (50 Hz) is far more than a step counter needs, and well under the 200 Hz above which Android 12+
      // wants HIGH_SAMPLING_RATE_SENSORS (which the app does not ask for).
      sm.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_GAME)

      // The counter only emits on change, so a stationary phone can stay quiet.
      handler.postDelayed({
        if (settled) return@postDelayed
        settled = true
        sm.unregisterListener(listener)
        promise.resolve(JSONObject().put("available", true).put("steps", -1.0).put("bootAt", bootAt).put("reason", "timeout").toString())
      }, 4000)
    }
  }
}
