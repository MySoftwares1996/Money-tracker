export const Platform = { OS: 'android', Version: 33, select: (o) => o.android };
export const NativeModules = {};
export const PermissionsAndroid = {
  PERMISSIONS: { READ_SMS: 'READ_SMS', ACTIVITY_RECOGNITION: 'AR', POST_NOTIFICATIONS: 'PN' },
  RESULTS: { GRANTED: 'granted' },
  request: async () => 'granted',
  check: async () => false,
};
export const Vibration = { vibrate() {}, cancel() {} };
export const Image = { getSize(uri, ok, fail) { fail(new Error('no image in tests')); } };
// Alert: records each dialog; the button pressed is the one whose text __alertAnswer names (none pressed when null).
export const __alerts = [];
let alertAnswer = null;
export const __setAlertAnswer = (text) => { alertAnswer = text; };
export const Alert = {
  alert(title, message, buttons = [], opts = {}) {
    __alerts.push({ title, message, buttons: buttons.map((b) => b.text) });
    const b = buttons.find((x) => x.text === alertAnswer);
    if (b) b.onPress?.(); else if (alertAnswer === null) opts.onDismiss?.();
  },
};
export const Linking = { openURL: async () => true };
