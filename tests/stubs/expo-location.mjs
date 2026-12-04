export const GeofencingEventType = { Enter: 1, Exit: 2 };
export const Accuracy = { High: 1 };
// Permission state and the dialogs asked, for the disclosure tests (granted by default, as before).
const perm = { fg: 'granted', bg: 'granted', answerFg: 'granted', answerBg: 'granted' };
export const __asked = [];
export const __setPerms = (p) => { Object.assign(perm, p); __asked.length = 0; };
export const requestForegroundPermissionsAsync = async () => { __asked.push('fg'); perm.fg = perm.answerFg; return { status: perm.fg }; };
export const requestBackgroundPermissionsAsync = async () => { __asked.push('bg'); perm.bg = perm.answerBg; return { status: perm.bg }; };
import { __reg } from './expo-task-manager.mjs';
export let __starts = 0;
export const startGeofencingAsync = async (name, regions = []) => { __starts++; __reg.set(name, { regions }); };
export const stopGeofencingAsync = async (name) => { __reg.delete(name); };
export const getCurrentPositionAsync = async () => ({ coords: { latitude: 0, longitude: 0 } });
export const getForegroundPermissionsAsync = async () => ({ status: perm.fg });
export const hasServicesEnabledAsync = async () => true;
export const getBackgroundPermissionsAsync = async () => ({ status: perm.bg });
