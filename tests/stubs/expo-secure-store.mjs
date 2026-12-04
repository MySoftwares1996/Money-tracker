// In-memory stand-in for the device's encrypted key-value store.
let store = {};
let failing = false;
export const __reset = () => { store = {}; failing = false; };
// Makes reads throw, like a Keystore that cannot be opened.
export const __fail = (on = true) => { failing = on; };

export async function getItemAsync(key) {
  if (failing) throw new Error('Keystore unavailable');
  return key in store ? store[key] : null;
}
export async function setItemAsync(key, value) {
  store[key] = String(value);
}
export async function deleteItemAsync(key) {
  delete store[key];
}
// Everything stored, as a copy (for tests that check what is - and is not - written, and under which keys).
export const __dump = () => ({ ...store });
