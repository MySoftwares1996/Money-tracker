/**
 * The per-tool open counter behind Home's "Most used" row. Kept in its own AsyncStorage key (not the main store, so
 * opening a tool never rewrites the whole database and it never rides in a backup). App.js calls noteToolOpened when a route opens.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SECTIONS } from './dashboardLayout';
import { cleanCounts, countOpen } from './mostUsedCore';
import { quiet } from './errorLog';

const KEY = 'MPT_TOOL_OPENS';
const TOOL_KEYS = SECTIONS.flatMap((s) => s.items.map((i) => i.key));
let counts = {};
let loaded = false;
let saveTimer = null;
const subs = new Set();
const emit = () => subs.forEach((f) => f(counts));

async function load() {
  if (loaded) return;
  loaded = true;
  try {
    const stored = cleanCounts(JSON.parse((await AsyncStorage.getItem(KEY)) || '{}'));
    // opens counted before the saved copy arrived are added on top of it
    const merged = { ...stored };
    for (const k of Object.keys(counts)) merged[k] = (stored[k] || 0) + counts[k];
    counts = merged;
    emit();
  } catch (e) { quiet('MostUsed')(e); }
}
load();

const saveSoon = () => {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { saveTimer = null; AsyncStorage.setItem(KEY, JSON.stringify(counts)).catch(quiet('MostUsed')); }, 2000);
};

/** Restore: the counter becomes `merge(counts)` (a backup's counts merged with this phone's), kept and shown. */
export async function mergeToolOpens(merge) {
  await load();
  counts = cleanCounts(merge(counts));
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  await AsyncStorage.setItem(KEY, JSON.stringify(counts));
  emit();
}

/** A route opened: count it if it is a tool. */
export function noteToolOpened(route) {
  const next = countOpen(counts, route, TOOL_KEYS);
  if (next === counts) return;
  counts = next;
  saveSoon();
  emit();
}

/** The counter, redrawing only when `pick(counts)` (a string) changes. */
export function useToolOpens(pick) {
  const [v, setV] = React.useState(() => pick(counts));
  React.useEffect(() => {
    const on = (c) => setV(pick(c));
    subs.add(on);
    on(counts);
    return () => { subs.delete(on); };
  }, [pick]);
  return v;
}
