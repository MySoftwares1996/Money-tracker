import { nextVersion, runtimeOf, bumpExpo } from '../../src/versionCore.js';

export async function run({ ck, section }) {
  section('Version numbers');
  ck('an APK build raises the middle number', nextVersion('1.0.0', 'apk') === '1.1.0' && nextVersion('1.1.2', 'apk') === '1.2.0');
  ck('an OTA update raises the last number', nextVersion('1.0.0', 'ota') === '1.0.1' && nextVersion('1.1.1', 'ota') === '1.1.2');
  ck('the runtime version is the APK\'s own version', runtimeOf('1.1.0') === '1.1.0' && runtimeOf('1.1.7') === '1.1.0');
  const apk = bumpExpo({ version: '1.0.0', runtimeVersion: { policy: 'appVersion' }, android: { package: 'p' } }, 'apk');
  ck('an APK gets the new runtime version and the next versionCode', apk.version === '1.1.0' && apk.runtimeVersion === '1.1.0' && apk.android.versionCode === 2 && apk.android.package === 'p');
  const ota = bumpExpo(apk, 'ota');
  ck('an OTA keeps the APK\'s runtime version and versionCode', ota.version === '1.1.1' && ota.runtimeVersion === '1.1.0' && ota.android.versionCode === 2);
  ck('a bad version is refused', (() => { try { nextVersion('1.0', 'apk'); return false; } catch { return true; } })());
}
