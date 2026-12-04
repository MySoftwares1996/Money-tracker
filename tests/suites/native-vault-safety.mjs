import { readFileSync } from 'fs';
import { pbkdf2Sync } from 'crypto';
import { pbkdf2Sha256, utf8 } from '../../src/vaultCrypto.js';

const D = 'modules/native-tools/android/src/main/';
const rd = (p) => readFileSync(p, 'utf8');

export async function run({ ck, section }) {
  const mod = rd(D + 'java/expo/modules/nativetools/NativeToolsModule.kt');
  const clr = rd(D + 'java/expo/modules/nativetools/ClipboardClear.kt');
  const kdf = rd(D + 'java/expo/modules/nativetools/Pbkdf2.kt');
  const man = rd(D + 'AndroidManifest.xml');
  const bridge = rd('modules/native-tools/index.js');
  const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const recv = clr.slice(clr.indexOf('class ClipboardClearReceiver'));

  section('Native vault safety: structure');
  for (const f of ['setSecureScreen', 'cancelClipboardClear', 'pbkdf2Sha256', 'copySensitive']) {
    ck(`Kotlin exposes ${f}`, new RegExp(`AsyncFunction\\("${f}"\\)`).test(mod));
    ck(`bridge calls ${f}`, bridge.includes(`Native.${f}(`));
  }
  ck('FLAG_SECURE is set and cleared on the UI thread and re-applied on foreground', /FLAG_SECURE/.test(mod) && /addFlags\(.*FLAG_SECURE/.test(mod) && /clearFlags\(.*FLAG_SECURE/.test(mod) && /runOnUiThread/.test(mod) && /OnActivityEntersForeground/.test(mod));
  ck('setSecureScreen returns false without an activity', /currentActivity \?: return@AsyncFunction false/.test(mod));
  ck('copySensitive keeps IS_SENSITIVE and takes an optional second argument', /IS_SENSITIVE/.test(mod) && /"copySensitive"\) \{ text: String, clearAfterMs: Int\?/.test(mod));
  ck('receiver is registered, not exported', /<receiver[^>]*ClipboardClearReceiver[^>]*android:exported="false"/.test(man.replace(/\n/g, ' ')));
  ck('receiver class exists', /class ClipboardClearReceiver : BroadcastReceiver/.test(clr));
  ck('receiver never reads the clipboard', !/primaryClip\b(?!Changed)|getPrimaryClip|getText|coerceToText|getItemAt/.test(code(clr).replace(/setPrimaryClip|clearPrimaryClip|PrimaryClipChanged\w*/g, '')) && !/getPrimaryClip/.test(code(clr)));
  ck('clear overwrites with empty clip and clearPrimaryClip on API 28+', /setPrimaryClip\(ClipData\.newPlainText\("", ""\)\)/.test(clr) && /VERSION_CODES\.P\)\s*cm\.clearPrimaryClip\(\)/.test(clr));
  ck('alarm uses inexact AlarmManager, no exact permission', /setAndAllowWhileIdle/.test(clr) && !/setExact|SCHEDULE_EXACT_ALARM/.test(clr));
  ck('hash stored, not the text', /MessageDigest\.getInstance\("SHA-256"\)/.test(clr) && /putString\(KEY_HASH, sha256Hex\(text\)\)/.test(clr) && !/putString\([^)]*,\s*text\)/.test(clr));
  ck('change listener cancels the pending clear and ignores our own set', /addPrimaryClipChangedListener/.test(clr) && /selfChange/.test(clr) && /cancel\(app\)/.test(clr));
  ck('PBKDF2 is hand-written over Mac/HmacSHA256, not PBEKeySpec', /Mac\.getInstance\("HmacSHA256"\)/.test(kdf) && /SecretKeySpec\(/.test(kdf) && !/PBEKeySpec|SecretKeyFactory/.test(code(kdf) + code(mod)));
  ck('PBKDF2 bounds are 1000..5,000,000 and 16..64', /MIN_ITERATIONS = 1000/.test(kdf) && /MAX_ITERATIONS = 5_000_000/.test(kdf) && /MIN_LENGTH = 16/.test(kdf) && /MAX_LENGTH = 64/.test(kdf) && /throw IllegalArgumentException/.test(kdf));
  ck('self-test vector documented', /55ac046e56e3089fec1691c22544b605/.test(kdf) && /c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a/.test(kdf));
  ck('Kotlin pbkdf2 function goes through the bounds-checked derive', /Pbkdf2\.derive\(/.test(mod));

  section('Native vault safety: PBKDF2 contract (node crypto vs src/vaultCrypto.js)');
  const vectors = [
    ['password', 'salt', 1], ['password', 'salt', 2], ['passwd', 'salt', 1], ['pässwörd 密码 🔐', 'sälz', 1000], ['', 'x', 3], ['correct horse battery staple', 'NaCl-salt-16byte!', 4096],
  ];
  for (const [pw, salt, it] of vectors) {
    const p = utf8(pw), s = utf8(salt);
    const ref = new Uint8Array(pbkdf2Sync(Buffer.from(p), Buffer.from(s), it, 32, 'sha256'));
    const js = await pbkdf2Sha256(p, s, it);
    ck(`pbkdf2 "${pw.slice(0, 12)}" x${it}`, Buffer.from(ref).equals(Buffer.from(js)));
  }
  const rfc = Buffer.from(pbkdf2Sync('password', 'salt', 4096, 32, 'sha256')).toString('hex');
  ck('RFC vector (4096) matches the documented constant', rfc === 'c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a');
  ck('64-byte vector (two blocks) matches the documented constant', pbkdf2Sync('passwd', 'salt', 1, 64, 'sha256').toString('hex') === '55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc49ca9cccf179b645991664b39d77ef317c71b845b1e30bd509112041d3a19783');
}
