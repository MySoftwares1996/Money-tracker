/**
 * Undo after a delete made on an edit screen that then goes back: the edit screen leaves the undo here, and the
 * list screen it returns to shows the Undo bar for it (ui.js UndoBar). Pure (no React), so it is tested.
 *
 * Each pending undo is { message, undo, commit }:
 *  - `undo()` puts the item back;
 *  - `commit()` runs once the undo window has passed without an undo (say, removing a file that only the deleted
 *    item used, so an undo could still bring the item back whole).
 * The window is timed here, not by the bar, so `commit` still runs when the list screen is never shown.
 */
const pending = new Map();      // scope -> { id, message, undo, commit, timer, shown }
let seq = 0;

export const UNDO_SECONDS = 6;

const finish = (scope, id, run) => {
  const p = pending.get(scope);
  if (!p || p.id !== id) return false;
  clearTimeout(p.timer);
  pending.delete(scope);
  try { run(p); } catch { /* an undo or commit that throws must not break the next one */ }
  return true;
};

/**
 * Leaves an undo for `scope` (the list screen's name). A newer delete in the same scope commits the older one first.
 * `seconds` is the window; a little more than the bar's own six seconds, so the bar never offers a dead Undo.
 */
export function setPendingUndo(scope, { message, undo, commit } = {}, { seconds = UNDO_SECONDS + 2, setTimer = setTimeout } = {}) {
  const old = pending.get(scope);
  if (old) finish(scope, old.id, (p) => p.commit?.());
  const id = ++seq;
  const timer = setTimer(() => finish(scope, id, (p) => p.commit?.()), seconds * 1000);
  pending.set(scope, { id, message, undo, commit, timer, shown: false });
  return id;
}

/**
 * For the list screen, on focus: the undo waiting for it, once ({ id, message }), or null. The bar's Undo calls
 * runPendingUndo(scope, id).
 */
export function takePendingUndo(scope) {
  const p = pending.get(scope);
  if (!p || p.shown) return null;
  p.shown = true;
  return { id: p.id, message: p.message };
}

/** Undo pressed: puts the item back (its commit never runs). False when the window has already closed. */
export function runPendingUndo(scope, id) {
  return finish(scope, id, (p) => p.undo?.());
}

/** Puts deleted items back into a list by id, keeping any that are already there (a second undo does nothing). */
export function restoreById(list = [], items = []) {
  const have = new Set((list || []).map((x) => x.id));
  return [...(list || []), ...(items || []).filter((x) => x && !have.has(x.id))];
}
