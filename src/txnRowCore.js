/**
 * The cleaner Transactions row (iOS look): its title, the one small pill, the right-hand account label and the sentence a screen reader
 * hears. Pure; the labels come from txnWhereCore (countState, whereOf). Tested in tests/suites/expenses-clean.mjs.
 */
import { countState, whereOf } from './txnWhereCore';
import { friendlyPayee } from './senderNameCore';

/** The one pill a row may carry: { tone: 'off' | 'plan', reason } when the entry is not counted or is planned; null otherwise. */
export function rowPill(x, now = Date.now()) {
  const cs = countState(x, now);
  if (cs.state === 'off') return { tone: 'off', reason: cs.reason };
  if (cs.state === 'planned') return { tone: 'plan', reason: '' };
  return null;
}

/** The short account label under the amount: { icon, text } or null (a transfer names both sides in its title). */
export function accountLabel(x, accounts) {
  const w = whereOf(x, accounts);
  if (!w || w.kind === 'transfer') return null;
  return { icon: w.kind === 'card' ? '💳' : w.kind === 'cash' ? '💵' : '', text: w.text };
}

/** Title shown for a row. */
export const rowTitle = (x) => friendlyPayee(x) || 'Unknown';

/** The words a screen reader reads: title, amount, account and whether it counts. `tr` is the translator. */
export function rowSpeech(x, accounts, { tr, amount, now = Date.now() }) {
  const parts = [rowTitle(x), amount];
  const w = accountLabel(x, accounts);
  if (w) parts.push(w.text);
  const cs = countState(x, now);
  if (cs.state === 'counted') parts.push(tr('Counted'));
  else if (cs.state === 'off') parts.push(`${tr('Not counted')}, ${tr(cs.reason)}`);
  else if (cs.state === 'planned') parts.push(tr('Planned'));
  return parts.filter(Boolean).join('. ');
}
