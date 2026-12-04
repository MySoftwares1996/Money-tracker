import { alertTr } from './alertTr';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { quiet } from './errorLog';
import { tr } from './i18n';
import { PermissionsAndroid, Platform } from 'react-native';
import { LOCATION_DISCLOSURE_KEY, NO_THANKS, CONTINUE, STEPS_TITLE, STEPS_TEXT } from './disclosureCore';

/**
 * Shows one disclosure and waits for the answer: true for Continue, false for No thanks or a tap outside. Shown
 * before Android's own permission dialog, never after it.
 */
export function askDisclosure(title, text) {
  return new Promise((resolve) => {
    let done = false;
    const answer = (v) => { if (!done) { done = true; resolve(v); } };
    alertTr(tr(title), tr(text), [
      { text: tr(NO_THANKS), style: 'cancel', onPress: () => answer(false) },
      { text: tr(CONTINUE), onPress: () => answer(true) },
    ], { cancelable: true, onDismiss: () => answer(false) });
  });
}

/** Whether the person already read the location disclosure and chose Continue. */
export async function locationDisclosureAccepted() {
  try { return (await AsyncStorage.getItem(LOCATION_DISCLOSURE_KEY)) === '1'; } catch (e) { quiet('disclosure')(e); return false; }
}

export async function rememberLocationDisclosure() {
  try { await AsyncStorage.setItem(LOCATION_DISCLOSURE_KEY, '1'); } catch (e) { quiet('disclosure')(e); }
}

/**
 * Android's "Physical activity" (step counter) dialog, with the step disclosure shown first whenever it is not
 * allowed yet. True when allowed; false when the person chose No thanks or denied it.
 */
export async function askActivityPermission() {
  if (Platform.OS !== 'android' || Platform.Version < 29) return true;
  const perm = PermissionsAndroid.PERMISSIONS.ACTIVITY_RECOGNITION;
  try {
    if (await PermissionsAndroid.check(perm)) return true;
    if (!(await askDisclosure(STEPS_TITLE, STEPS_TEXT))) return false;
    return (await PermissionsAndroid.request(perm)) === PermissionsAndroid.RESULTS.GRANTED;
  } catch (e) { quiet('disclosure')(e); return false; }
}
