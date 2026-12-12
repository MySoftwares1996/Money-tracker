import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { quiet } from './errorLog';
import { tr } from './i18n';
import { AppState, ToastAndroid, Platform } from 'react-native';
import { KEY, DEFAULT_DB, SLICES, coreOf, assemble, loadAll, deepMerge, writeStored, createSaver, saveRetryDelay } from './storeCore';
import { normaliseOptions } from './optionSources';
import { linkAll, withLinks } from './links';
import { LoadFailed } from './ErrorBoundary';
import { withTimeout } from './serialQueue';
import { setSmooth, smoothFrom } from './smoothMode';
import { setMotionMode, motionModeFrom } from './motionMode';
import { drainPendingSteps, bankSteps } from './pendingSteps';

// A read of the saved data that never answers (the phone's storage stuck) left the app on its opening screen for ever:
// after this long it counts as failed, and the "could not be read" screen offers Retry. Nothing is written meanwhile.
export const LOAD_LIMIT_MS = 20000;

// Pure logic lives in storeCore.js; re-exported so every existing
// `import { ... } from '../store'` keeps working unchanged.
export * from './storeCore';

const StoreCtx = createContext(null);

export function StoreProvider({ children }) {
  const [data, setData] = useState(DEFAULT_DB);
  const [ready, setReady] = useState(false);
  const writeTimer = useRef(null);
  const skipNextWrite = useRef(true);
  // Set when the saved data could not be read. Nothing is written while it is,
  // or the first edit would save the empty defaults over every collection.
  const loadFailed = useRef(false);
  const [loadError, setLoadError] = useState(null);
  const saver = useRef(null);
  // A save that fails (storage busy or full) is tried again by itself a few times, sooner rather than at the next edit, and the
  // person is told once, so a change is not lost quietly when the app is closed straight after.
  const retry = useRef({ n: 0, timer: null });
  if (!saver.current) {
    saver.current = createSaver({
      isBlocked: () => loadFailed.current,
      onSaved: () => {
        const r = retry.current;
        if (r.n > 0 && Platform.OS === 'android') ToastAndroid.show(tr('Saved'), ToastAndroid.SHORT);
        r.n = 0; if (r.timer) { clearTimeout(r.timer); r.timer = null; }
      },
      onError: (e) => {
        console.warn('Save failed', e?.message);
        quiet('store')(e);
        const r = retry.current;
        const wait = saveRetryDelay(r.n);
        if (wait == null) { if (Platform.OS === 'android') ToastAndroid.show(tr('Could not save your last change. It will be saved with the next one.'), ToastAndroid.LONG); r.n = 0; return; }
        if (r.n === 0 && Platform.OS === 'android') ToastAndroid.show(tr('Could not save. Trying again…'), ToastAndroid.SHORT);
        r.n += 1;
        if (r.timer) clearTimeout(r.timer);
        r.timer = setTimeout(() => { r.timer = null; saver.current.save(dataRef.current); }, wait);
      },
    });
  }

  const [, setCrash] = useState(null);

  const load = useCallback(async () => {
    // A read can fail transiently (storage busy right after boot): try a few times before giving up.
    let res; let lastErr;
    for (let i = 0; i < 3 && !res; i++) {
      try { res = await withTimeout(loadAll(), LOAD_LIMIT_MS, 'Reading the saved data'); } catch (e) {
        lastErr = e;
        if (/timed out/.test(String(e?.message))) break;      // a stuck read: asking again would only queue behind it
        await new Promise((r) => setTimeout(r, 400 * (i + 1)));
      }
    }
    if (!res) {
      console.warn('Store load failed:', lastErr?.message);
      loadFailed.current = true;
      setLoadError(lastErr?.message || 'Saved data could not be read');
      return;
    }
    loadFailed.current = false;
    setLoadError(null);
    try {
      const { core, slices, migrated, corrupt } = res;
      // A damaged entry is copied to a recovery key before anything can overwrite it.
      const damaged = Object.entries(corrupt || {});
      if (damaged.length) {
        const stamp = Date.now();
        await writeStored(damaged.map(([k, raw]) => [`MPT_CORRUPT_${k}_${stamp}`, raw])).catch(quiet('store'));
      }
      // Repairs older data onto the single-list model; a no-op once done.
      const base = assemble(core, slices);
      // One list of loans (the ones Daily Expenses kept move to Loans), then the money side of loans, investments and gold (src/links.js).
      const assembled = linkAll(normaliseOptions(base));
      saver.current.loaded(assembled);
      // The steps counted while the app was closed are banked now, before the first screen draws, so every screen shows the same number the notifications do.
      let shown = assembled;
      try { const q = await drainPendingSteps(); if (q.length) shown = bankSteps(assembled, q); } catch (e) { quiet('store')(e); }
      setSmooth(smoothFrom(assembled.settings));      // the flag the hot paths read, set before the first screen draws
      setMotionMode(motionModeFrom(assembled.settings));   // Settings > Look > Animations: follow the phone or always animate
      setData(shown);
      setReady(true);
      if (migrated) {
        // Write the split layout once so the next load is already clean.
        await writeStored([
          [KEY, JSON.stringify(coreOf(assembled))],
          ...SLICES.map((s) => [s.key, JSON.stringify(s.read(assembled) ?? s.empty)]),
        ]).catch((e) => console.warn('Store migration write failed:', e?.message));
      }
    } catch (e) {
      // The data was read but could not be prepared: hand it to ErrorBoundary, which offers export
      // and per-collection repair, rather than carrying on with empty data that would be saved over it.
      loadFailed.current = true;
      setCrash(() => { throw e; });
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  /**
   * Persist as an effect, not inside the setState updater: React may call an
   * updater more than once. Slices are compared by reference, so an edit that
   * does not touch a collection does not rewrite it.
   */
  const writeNow = useCallback((snapshot) => saver.current.save(snapshot), []);

  // The latest data, readable from the AppState handler below without re-subscribing on every edit.
  const dataRef = useRef(data);
  dataRef.current = data;

  // Edits are saved 250 ms after you stop; if the app goes to the background or is swiped away
  // inside that window the pending write would be lost, so it is flushed the moment the app leaves the screen.
  useEffect(() => {
    if (!ready) return undefined;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') return;
      if (writeTimer.current) { clearTimeout(writeTimer.current); writeTimer.current = null; }
      writeNow(dataRef.current);
    });
    return () => sub.remove();
  }, [ready, writeNow]);

  useEffect(() => {
    if (!ready) return;
    if (skipNextWrite.current) { skipNextWrite.current = false; return; }
    if (writeTimer.current) clearTimeout(writeTimer.current);
    writeTimer.current = setTimeout(() => { writeNow(data); }, 250);
    return () => { if (writeTimer.current) clearTimeout(writeTimer.current); };
  }, [data, ready, writeNow]);

  // Smooth mode follows the saved setting whenever it changes (the switch, a restore from a backup).
  const smoothOn = smoothFrom(data.settings);
  useEffect(() => { setSmooth(smoothOn); }, [smoothOn]);
  const motionModeNow = motionModeFrom(data.settings);
  useEffect(() => { setMotionMode(motionModeNow); }, [motionModeNow]);

  const update = useCallback((updater) => {
    setData((prev) => withLinks(prev, typeof updater === 'function' ? updater(prev) : deepMerge(prev, updater)));
  }, []);

  /**
   * `next` may be a function of the current data: a restore that waits on a dialog and on file writes
   * would otherwise apply onto the data as it was when it started, dropping steps and edits
   * saved in the meantime.
   */
  const replaceAll = useCallback(async (next) => {
    if (loadFailed.current) throw new Error('Saved data could not be read, so nothing was changed. Close and reopen the app, then try again.');
    const merged = linkAll(normaliseOptions(deepMerge(DEFAULT_DB, typeof next === 'function' ? next(dataRef.current) : next)));
    setData(merged);
    saver.current.forgetAll();
    await writeNow(merged);
    return merged;
  }, [writeNow]);

  /** Force an immediate flush - used before a backup push. */
  const flush = useCallback(async () => {
    if (writeTimer.current) clearTimeout(writeTimer.current);
    await writeNow(dataRef.current);
  }, [writeNow]);

  /**
   * Without this, `{ data, ready, update, ... }` is a brand-new object on
   * every render of this Provider - even when nothing in it actually
   * changed - and because virtually every screen and background component
   * (the always-on prompts, running on every screen) read from this context, that
   * new reference forces the ENTIRE app to re-render every single time.
   */
  const value = React.useMemo(() => ({ data, ready, update, replaceAll, flush }), [data, ready, update, replaceAll, flush]);

  if (loadError) return <LoadFailed message={loadError} onRetry={load} />;

  return (
    <StoreCtx.Provider value={value}>
      {children}
    </StoreCtx.Provider>
  );
}

export const useStore = () => useContext(StoreCtx) || {
  data: DEFAULT_DB, ready: false, update: () => {}, replaceAll: async () => {}, flush: async () => {},
};
