/**
 * The app's settings are in app.json. This file changes them only for the Google Play build (APP_STORE=play, set by
 * .github/workflows/play-bundle.yml): Play does not allow an app to install its own updates, allows exact-alarm and
 * all-apps and battery-exemption permissions only for a few kinds of app, so the Play build leaves those permissions out (and blocks them
 * if a library adds them). The app sees the difference at run time (src/storeFlavor.js) and hides its own updater.
 * Every other build, and every OTA update, uses app.json as it is. Bank-SMS capture (READ_SMS) is in the downloaded app; the Play build
 * leaves READ_SMS out and blocks it unless APP_SMS=1 (an explicit opt-in, see below). RECEIVE_SMS, which no build asks for, stays on app.json's blockedPermissions.
 */
const PLAY_LEAVES_OUT = [
  'android.permission.REQUEST_INSTALL_PACKAGES',
  'android.permission.USE_EXACT_ALARM',
  'android.permission.QUERY_ALL_PACKAGES',
  // Play allows the direct "stop optimising this app" prompt only for a few kinds of app; the Play build opens
  // Android's battery optimisation list instead (NativeToolsModule requestIgnoreBatteryOptimisations).
  'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
  // Google Play allows SMS access only for the default messages app and a few other uses: the Play build never reads SMS.
  // The app hides the feature at run time (src/storeFlavor.js playCopy()) and keeps "Paste a message".
  'android.permission.READ_SMS',
];

/**
 * A Play build can ask for READ_SMS only on purpose: APP_SMS=1 (the Play workflow's `with_sms = yes`, which needs Google's approved
 * SMS permission declaration). Without it the Play build never has the permission. RECEIVE_SMS is never asked for by any build.
 */
const SMS = 'android.permission.READ_SMS';
const smsWanted = () => process.env.APP_SMS === '1';

module.exports = ({ config }) => {
  const play = process.env.APP_STORE === 'play';
  const extra = { ...(config.extra || {}), smsInBuild: !play || smsWanted() };
  if (!play) return { ...config, extra };
  const leaves = PLAY_LEAVES_OUT.filter((p) => !(p === SMS && smsWanted()));
  const android = config.android || {};
  return {
    ...config,
    extra,
    android: {
      ...android,
      permissions: (android.permissions || []).filter((p) => !leaves.includes(p)),
      blockedPermissions: [...new Set([...(android.blockedPermissions || []).filter((p) => !(p === SMS && smsWanted())), ...leaves])],
    },
  };
};
module.exports.PLAY_LEAVES_OUT = PLAY_LEAVES_OUT;
module.exports.smsWanted = smsWanted;
