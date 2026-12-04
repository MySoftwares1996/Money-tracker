/**
 * Alert.alert in the app's language: the title, a plain-text message and each button's text are looked up by their
 * English text (src/i18n.js). Text the dictionary does not know - a name, a server's error - is shown as it is.
 */
import { Alert } from 'react-native';
import { tr } from './i18n';

const word = (s) => (typeof s === 'string' ? tr(s) : s);

export function alertTr(title, message, buttons, options) {
  const list = Array.isArray(buttons) ? buttons.map((b) => (b && typeof b.text === 'string' ? { ...b, text: tr(b.text) } : b)) : buttons;
  return Alert.alert(word(title), word(message), list, options);
}
