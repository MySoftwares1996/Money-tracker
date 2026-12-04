import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { quiet } from './errorLog';
import { makeSerial } from './serialQueue';
import { bookTimer, cancelTimerRing, stopTimerRinging, bookedTimerRings } from './timerNotify';
import {
  TIMER_KEY, MAX_TIMERS, MAX_QUICK, ADD_MS, makeTimer, makeQuick, normaliseState, pauseTimer, resumeTimer, resetTimer, addToTimer,
  isRunning, isFinished, timerIdOfAlarm, snoozeAtOf, applySnooze, swStart, swStop, swLap, swReset, timerEndOfAlarm,
} from './timerCore';
import { restartTimer, makeSequence } from './timerPlus';

/*
 * Timers and the stopwatch live in their own key (MPT_TIMERS), not in the app's data: they are transient, so they are not in the
 * backup file. Saved quick timers are kept in the same key. Every change is read, changed and written in one queue, so two
 * quick presses (or the app opening while a ring is answered) cannot overwrite each other. A read that fails or finds
 * something unreadable gives the empty state; a read that FAILS is not remembered (it is tried again on the next call) and
 * nothing is written while it has failed, so timers that could not be read are never overwritten.
 */
const serial = makeSerial(15000, 'timerStore');
let cache = null;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => { try { fn(cache); } catch (e) { quiet('timerStore')(e); } });

async function load() {
  if (cache) return cache;
  let raw = null;
  try { raw = await AsyncStorage.getItem(TIMER_KEY); } catch (e) { quiet('timerStore')(e); return null; }   // not cached: retried next time
  cache = normaliseState(raw);
  return cache;
}
export const readTimers = () => serial(async () => (await load()) || normaliseState(null));

/** Changes the state: `fn(state)` returns the new one (or nothing for no change). Resolves with the state after. */
export function mutate(fn) {
  return serial(async () => {
    const cur = await load();
    if (!cur) return normaliseState(null);   // the stored timers could not be read: change nothing, write nothing
    const next = fn(cur) || cur;
    if (next === cur) return cur;
    cache = next;
    emit();
    try { await AsyncStorage.setItem(TIMER_KEY, JSON.stringify(cache)); } catch (e) { quiet('timerStore')(e); }
    return cache;
  });
}

/** The saved state, kept up to date as it changes (null until it has been read). */
export function useTimerState() {
  const [state, setState] = useState(cache);
  useEffect(() => {
    let on = true;
    const fn = (s) => { if (on) setState(s); };
    listeners.add(fn);
    readTimers().then(fn).catch(quiet('timerStore'));
    return () => { on = false; listeners.delete(fn); };
  }, []);
  return state;
}

/**
 * Books a timer's ring and notes how it will ring ('native': the phone's full-screen alarm, which has its own Snooze and
 * Done, so the screen does not ask again; 'notice': only a notification could be booked, so the screen does).
 */
function ring(t) {
  return bookTimer(t).then((mode) => {
    if (!mode) return;
    mutate((cur) => { const x = cur.timers.find((y) => y.id === t.id); return x && x.ring !== mode ? { ...cur, timers: cur.timers.map((y) => (y.id === t.id ? { ...y, ring: mode } : y)) } : null; }).catch(quiet('timerStore'));
  }).catch(quiet('timerStore'));
}

const replace = (s, id, change) => ({ ...s, timers: s.timers.map((t) => (t.id === id ? change(t) : t)) });
const find = (s, id) => s.timers.find((t) => t.id === id);

/** Starts a timer now; returns it, or null when there are already too many. */
export async function startTimer(spec) {
  const t = spec?.steps?.length ? makeSequence(spec) : makeTimer(spec);
  if (!t) return null;
  let added = null;
  await mutate((s) => { if (s.timers.length >= MAX_TIMERS) return null; added = t; return { ...s, timers: [...s.timers, t] }; });
  if (added) ring(added);
  return added;
}
export async function pauseTimerById(id) {
  const s = await mutate((cur) => (find(cur, id) ? replace(cur, id, (t) => pauseTimer(t)) : null));
  cancelTimerRing(id).catch(quiet('timerStore'));
  return find(s, id);
}
export async function resumeTimerById(id) {
  const s = await mutate((cur) => (find(cur, id) ? replace(cur, id, (t) => resumeTimer(t)) : null));
  const t = find(s, id);
  if (t) ring(t);
  return t;
}
export async function resetTimerById(id) {
  const s = await mutate((cur) => (find(cur, id) ? replace(cur, id, resetTimer) : null));
  cancelTimerRing(id).catch(quiet('timerStore'));
  stopTimerRinging(id);
  return find(s, id);
}
/** +1 min by default; on a timer that has run out it starts again for that long. */
export async function addToTimerById(id, ms = ADD_MS) {
  const s = await mutate((cur) => (find(cur, id) ? replace(cur, id, (t) => addToTimer(t, ms)) : null));
  const t = find(s, id);
  if (t && isRunning(t)) { stopTimerRinging(id); ring(t); }
  return t;
}
/**
 * Removes a timer; resolves with it (or null). `ringEnd`: Done answered on a ring booked for that time - a sequence rings
 * at the end of each step, and Done on one of those leaves the rest of the sequence running.
 * A timer that had run to its end is noted in `done` (the app moves it into the focus history, src/timerPlus.js).
 */
export async function removeTimerById(id, ringEnd = null) {
  let removed = null;
  await mutate((cur) => {
    const t = find(cur, id);
    if (!t || (ringEnd && isRunning(t) && ringEnd < t.endAt - 1000)) return null;
    removed = t;
    const finished = isFinished(t, Date.now()) || !!ringEnd;
    const done = finished ? [...(cur.done || []), { id: `${t.id}${t.endAt || ''}`, at: Date.now(), label: t.name || '', ms: t.totalMs }].slice(-50) : cur.done;
    return { ...cur, timers: cur.timers.filter((x) => x.id !== id), ...(done ? { done } : {}) };
  });
  if (!removed) return null;
  cancelTimerRing(id).catch(quiet('timerStore'));
  stopTimerRinging(id);
  return removed;
}
/** Puts a removed timer back (Undo): a running one rings again at its end. */
export async function restoreTimer(t) {
  if (!t) return null;
  let back = null;
  await mutate((cur) => { if (find(cur, t.id) || cur.timers.length >= MAX_TIMERS) return null; back = t; return { ...cur, timers: [...cur.timers, t] }; });
  if (back && isRunning(back)) ring(back);
  return back;
}
/** A finished timer from the start again. */
export async function restartTimerById(id) {
  const s = await mutate((cur) => (find(cur, id) ? replace(cur, id, (t) => restartTimer(t)) : null));
  const t = find(s, id);
  stopTimerRinging(id);
  if (t) ring(t);
  return t;
}
export const pauseAll = () => mutate((cur) => ({ ...cur, timers: cur.timers.map((t) => (isRunning(t) && !isFinished(t) ? pauseTimer(t) : t)) }))
  .then((s) => { for (const t of s.timers) if (!isRunning(t)) cancelTimerRing(t.id).catch(quiet('timerStore')); return s; });
/** The finished timers waiting to go into the focus history, taken out. */
export async function takeDone() {
  let out = [];
  await mutate((cur) => { if (!(cur.done || []).length) return null; out = cur.done; return { ...cur, done: [] }; });
  return out;
}
/** Quick timers saved on the phone only (before they moved into the app's data), taken out once they are copied. */
export async function takeLegacyQuick() {
  let out = [];
  await mutate((cur) => { if (!cur.quick.length) return null; out = cur.quick; return { ...cur, quick: [] }; });
  return out;
}
/**
 * Ring-screen answers for timers (Done with the app open in front, or read by the background task): Done finishes the
 * timer (or, for a step of a sequence, only that step). Returns how many it applied.
 */
export async function applyRingAnswers(list = []) {
  let n = 0;
  for (const x of list || []) {
    if (x?.action !== 'DONE') continue;
    const id = timerIdOfAlarm(x.taskId);
    if (id && await removeTimerById(id, timerEndOfAlarm(x.taskId))) n++;
  }
  return n;
}
/** The "Time is up" sheet has been shown for this one: it does not pop up again. */
export const markSeen = (id) => mutate((cur) => (find(cur, id) && !find(cur, id).seen ? replace(cur, id, (t) => ({ ...t, seen: true })) : null));

/** Saves a quick timer; returns it, or null when there are already too many (or the saved timers could not be read). */
export function saveQuick(spec) {
  const q = makeQuick(spec);
  let saved = null;
  return mutate((s) => { if (s.quick.length >= MAX_QUICK) return null; saved = q; return { ...s, quick: [...s.quick, q] }; }).then(() => saved);
}
export const deleteQuick = (id) => mutate((s) => (s.quick.some((q) => q.id === id) ? { ...s, quick: s.quick.filter((q) => q.id !== id) } : null));

/* ---------- stopwatch ---------- */
export const stopwatchStart = () => mutate((s) => ({ ...s, sw: swStart(s.sw) }));
export const stopwatchStop = () => mutate((s) => ({ ...s, sw: swStop(s.sw) }));
export const stopwatchLap = () => mutate((s) => ({ ...s, sw: swLap(s.sw) }));
export const stopwatchReset = () => mutate((s) => ({ ...s, sw: swReset() }));

/**
 * Brings the timers in line with the phone: a ring that was snoozed on the ring screen keeps its timer running until the
 * snooze rings, and every running timer's ring is booked again (a force-stop clears the phone's alarms). Called when the app
 * opens, comes back to the front and when the Timer screen is shown.
 */
export async function resyncTimers() {
  const s = await readTimers();
  if (!s.timers.length) return s;
  const now = Date.now();
  const booked = await bookedTimerRings();
  const snoozes = {};
  for (const t of s.timers) {
    if (!isFinished(t, now)) continue;
    const at = booked.filter((id) => timerIdOfAlarm(id) === t.id).map(snoozeAtOf).filter((x) => x && x > now).sort((a, b) => a - b)[0];
    if (at) snoozes[t.id] = at;
  }
  // Re-read inside the queue: a timer removed meanwhile (Done on the ring screen) must not come back.
  const next = Object.keys(snoozes).length ? await mutate((cur) => ({ ...cur, timers: cur.timers.map((t) => (snoozes[t.id] ? applySnooze(t, snoozes[t.id], now) : t)) })) : s;
  for (const t of next.timers) if (isRunning(t) && !isFinished(t, now) && !booked.some((id) => timerIdOfAlarm(id) === t.id && !String(id).includes(':snooze-'))) ring(t);
  return next;
}
