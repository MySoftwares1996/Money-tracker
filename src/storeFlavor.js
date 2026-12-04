import Native from '../modules/native-tools';
import { quiet } from './errorLog';

/**
 * Whether this copy of the app came from Google Play. Play does not allow an app to download and install its own
 * updates, so a Play copy never offers the APK from the downloads page; Play updates it. Read once at start-up
 * (loadStoreFlavor); a build older than this check counts as the downloaded APK, as it is.
 */
const PLAY_INSTALLER = 'com.android.vending';
export const PLAY_LISTING = 'https://play.google.com/store/apps/details?id=com.moneyhub.app';

/** Pure, for the tests: from the native answer { installer, selfUpdate } (null on an older build). */
export const isPlayCopy = (info) => !!info && (info.installer === PLAY_INSTALLER || info.selfUpdate === false);

/**
 * Pure, for the tests: may bank-SMS reading exist in this copy? The native answer says whether this build asks for READ_SMS
 * (`smsDeclared`). A Play copy needs it declared (only a Play build made with with_sms = yes has it); the downloaded APK
 * always can, also when an older build does not report it.
 */
export const smsInBuildFrom = (info) => (!info ? true : isPlayCopy(info) ? info.smsDeclared === true : info.smsDeclared !== false);

let play = false;
let sms = true;
let loading = null;
export const playCopy = () => play;
/** Whether this build can read bank SMS at all (see smsInBuildFrom). A Play copy without the opt-in build is false. */
export const smsInBuild = () => sms;
export function loadStoreFlavor() {
  if (!loading) {
    loading = (async () => {
      try { if (Native?.installInfo) { const info = await Native.installInfo(); play = isPlayCopy(info); sms = smsInBuildFrom(info); } } catch (e) { quiet('storeFlavor')(e); }
      return play;
    })();
  }
  return loading;
}
/** The answer, waiting for it the first time (an update check may run before start-up has asked). */
export const playCopyNow = () => loadStoreFlavor();
