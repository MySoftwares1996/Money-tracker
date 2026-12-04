// Controllable stand-in for expo-updates.
export let isEnabled = true;
export let updateId = null;
export let isEmbeddedLaunch = true;
let script = { available: false, isNew: false, checkError: null, fetchError: null };
export const __set = (o) => { script = { ...script, ...o }; };
export const __setApp = (o) => { if ('isEnabled' in o) isEnabled = o.isEnabled; if ('updateId' in o) updateId = o.updateId; if ('isEmbeddedLaunch' in o) isEmbeddedLaunch = o.isEmbeddedLaunch; };
export let reloaded = 0;
export async function checkForUpdateAsync() { if (script.checkError) throw new Error(script.checkError); return { isAvailable: script.available }; }
export async function fetchUpdateAsync() { if (script.fetchError) throw new Error(script.fetchError); return { isNew: script.isNew }; }
export async function reloadAsync() { reloaded++; }
