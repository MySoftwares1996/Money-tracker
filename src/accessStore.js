import React, { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { post, accountsEnabled } from './userSheet';
import { quiet } from './errorLog';
import { getSecret } from './cloudBackup';
import { setAccess, getAccess, subscribeAccess, parseUsers, parseDefaults, cleanBlocked } from './accessCore';

const KEY = 'MPT_ACCESS_V1';

async function asking(email, extra) {
  return { email: String(email || '').trim().toLowerCase(), secret: await getSecret(), ...extra };
}

/** Reads the last answer saved on the phone, so tools stay switched off (and the admin row stays) with no internet. */
export async function loadAccess() {
  try { const raw = await AsyncStorage.getItem(KEY); if (raw) setAccess(JSON.parse(raw)); } catch { /* none saved */ }
  return getAccess();
}

/** Forgets the saved answer and goes back to "nothing switched off, not an admin" (after Delete my account). */
export async function clearAccess() {
  setAccess(null);
  try { await AsyncStorage.removeItem(KEY); } catch (e) { quiet('accessStore')(e); }
}

/** Asks the sheet's script what this person may use; keeps the answer. Offline or an error leaves what is already known. */
export async function refreshAccess(email) {
  if (!accountsEnabled() || !email) return getAccess();
  const r = await post(await asking(email, { action: 'accessGet' }));
  if (r.ok) { setAccess(r); try { await AsyncStorage.setItem(KEY, JSON.stringify(getAccess())); } catch { /* not saved */ } }
  return getAccess();
}

/** Admin: everyone with an account, with the tools switched off for each, and the defaults for new people: { users, defaults }. */
export async function listAccess(email) {
  const r = await post(await asking(email, { action: 'accessList' }));
  if (!r.ok) throw new Error(r.error || 'Could not load the people');
  return { users: parseUsers(r), defaults: parseDefaults(r) };
}

/** Admin: save the tools switched off for one person. */
export async function saveAccess(email, target, blocked) {
  const r = await post(await asking(email, { action: 'accessSet', target, blocked: cleanBlocked(blocked) }));
  if (!r.ok) throw new Error(r.error || 'Could not save');
  return cleanBlocked(r.blocked);
}

/** The signed-in person's access, drawn again whenever it changes. */
export function useAccess() {
  const [a, setA] = useState(getAccess());
  useEffect(() => subscribeAccess(setA), []);
  return a;
}
