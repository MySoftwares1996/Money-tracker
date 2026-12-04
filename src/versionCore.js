/**
 * Monthly Expenses' version numbers. Pure, so it is tested.
 *
 *   APK build:  the middle number goes up, the last goes back to 0   (1.0.0 -> 1.1.0 -> 1.2.0)
 *   OTA update: the last number goes up                               (1.1.0 -> 1.1.1 -> 1.1.2)
 *
 * Each APK carries its own version as its runtime version ("1.1.0"), and OTA updates keep it: an update made for "1.1.0"
 * reaches only phones that installed the 1.1.0 APK, so an update can never land on an APK whose native code it does not match.
 */
const parse = (v) => {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(v || '').trim());
  if (!m) throw new Error(`Not a version: ${v}`);
  return m.slice(1).map(Number);
};

/** The next version for 'apk' or 'ota'. */
export function nextVersion(version, kind) {
  const [a, b, c] = parse(version);
  if (kind === 'apk') return `${a}.${b + 1}.0`;
  if (kind === 'ota') return `${a}.${b}.${c + 1}`;
  throw new Error(`Unknown kind: ${kind}`);
}

/** The runtime version an APK of `version` carries: the APK's own version (x.y.0). */
export const runtimeOf = (version) => { const [a, b] = parse(version); return `${a}.${b}.0`; };

/**
 * app.json's `expo` block after a release of `kind`: the new version, and for an APK also the new runtime version and the next
 * Android versionCode (it must grow with every APK, or Android refuses to install it as an update).
 */
export function bumpExpo(expo, kind) {
  const version = nextVersion(expo.version, kind);
  if (kind === 'ota') return { ...expo, version };
  return {
    ...expo,
    version,
    runtimeVersion: runtimeOf(version),
    android: { ...(expo.android || {}), versionCode: (Number(expo.android?.versionCode) || 1) + 1 },
  };
}
