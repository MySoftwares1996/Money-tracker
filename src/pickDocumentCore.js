/**
 * Android allows one file-picker at a time. A double tap, or a picker left over from a screen that was
 * closed, makes the next call fail with "Different document picking in progress". This wraps a picker so a
 * second call while one is open is ignored (it counts as "cancelled"), and a stale lock is retried once.
 */
export function guardedPicker(pick, { wait = (ms) => new Promise((r) => setTimeout(r, ms)), retryMs = 700 } = {}) {
  let busy = false;
  return async (options) => {
    if (busy) return { canceled: true, assets: null, busy: true };
    busy = true;
    try {
      try {
        return await pick(options);
      } catch (e) {
        if (!/picking in progress/i.test(String(e?.message || e))) throw e;
        await wait(retryMs);
        try { return await pick(options); } catch (e2) {
          if (/picking in progress/i.test(String(e2?.message || e2))) return { canceled: true, assets: null, busy: true };
          throw e2;
        }
      }
    } finally { busy = false; }
  };
}
