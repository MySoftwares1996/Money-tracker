import fs from 'node:fs';
import { reviewChoices, usualCategories, confidentPick, saveConfident, restoreRows } from '../../src/quickReviewCore.js';
import { payeeRulesOf } from '../../src/expenseSmart.js';
const src = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

export async function run({ ck, section }) {
  section('Audit batch 1: a fast review sheet, a safe "save all", a faster Add transaction, chips in Security');
  const now = new Date('2026-12-22T12:00:00').getTime();
  const cats = ['Food', 'Fuel', 'Rent', 'Groceries', 'Bakery', 'Hotel', 'Medical', 'Mobile'];
  const txns = Array.from({ length: 20000 }, (_, i) => ({ id: `t${i}`, type: i % 15 ? 'spend' : 'income', amount: 50 + (i % 900), party: `Shop ${i % 400}`, category: cats[i % 8], main: `M${i % 4}`, at: new Date(now - (i % 1800) * 86400000).toISOString(), isExpense: true }));
  const waiting = Array.from({ length: 40 }, (_, i) => ({ id: `w${i}`, type: 'spend', amount: 100, party: i % 2 ? `Shop ${i}` : `New ${i}`, needsReview: true, raw: '', at: new Date(now).toISOString() }));

  const rules = payeeRulesOf(txns);
  ck('the payee memory is remembered for the same list (one build)', payeeRulesOf(txns) === rules && payeeRulesOf([...txns]) !== rules);
  const t0 = performance.now();
  const usual = usualCategories(txns, 'spend', now);
  const fast = waiting.map((w) => reviewChoices(w, { rules, txns, categories: cats, now, usual }));
  const ms = performance.now() - t0;
  const t1 = performance.now();
  const slow = waiting.map((w) => reviewChoices(w, { rules, txns, categories: cats, now }));
  const msOld = performance.now() - t1;
  // Compared with the old way on the same machine (a fixed number of ms would fail on a slow build machine).
  ck(`choices for 40 cards with 20,000 entries at least 4 times faster than before (${ms.toFixed(1)} ms against ${msOld.toFixed(1)} ms)`, ms * 4 < msOld);
  ck('the same choices as working the usual categories out per card', JSON.stringify(fast) === JSON.stringify(slow));

  section('"Save all" saves only entries with a sure category; Undo puts them back');
  const rows = [
    { id: 'a', type: 'spend', amount: 10, party: 'Ravi Stores', needsReview: true },                       // payee memory: sure
    { id: 'b', type: 'spend', amount: 10, party: 'Nobody', needsReview: true },                            // only usual ones: not sure
    { id: 'c', type: 'transfer', amount: 10, party: 'ATM', needsReview: true, suggested: true },           // filled in by the app
    { id: 'd', type: 'spend', amount: 10, party: 'X', needsReview: true, suggested: true, category: 'Fuel' },
  ];
  const hist = [...txns.slice(0, 200), { id: 'h1', type: 'spend', amount: 90, party: 'Ravi Stores', category: 'Groceries', main: 'House', at: new Date(now - 86400000).toISOString(), isExpense: true }];
  const rules2 = payeeRulesOf(hist);
  const ch = Object.fromEntries(rows.map((x) => [x.id, reviewChoices(x, { rules: rules2, txns: hist, categories: cats, now })]));
  const picks = Object.fromEntries(rows.map((x) => [x.id, confidentPick(x, ch[x.id])]).filter(([, p]) => p));
  ck('sure: a remembered payee, a filled-in transfer and a filled-in category; not sure: a new payee', Object.keys(picks).sort().join() === 'a,c,d');
  const db = { expenses: { txns: rows } };
  const { db: after, before } = saveConfident(db, picks);
  const byId = Object.fromEntries(after.expenses.txns.map((x) => [x.id, x]));
  ck('the sure ones leave review with their category; the new payee stays', !byId.a.needsReview && byId.a.category && byId.b.needsReview && !byId.c.needsReview && byId.d.category === 'Fuel');
  const back = restoreRows(after, before);
  ck('Undo puts the saved ones back in review as they were', back.expenses.txns.filter((x) => x.needsReview).length === 4 && back.expenses.txns.find((x) => x.id === 'd').suggested === true);

  const e = src('src/screens/Expenses.js');
  ck('no button saves every waiting message as it is', !/tr\('Save all'\)/.test(e) && !/already filled in/.test(e) && /onPress=\{saveAllConfident\}/.test(e));
  ck('with some left in review, the Undo shows inside the sheet (the screen bar is under it)', /if \(n < unreviewed\.length\)/.test(e) && /setBulkUndo\(\{ message, undo: undoIt \}\)/.test(e) && /\{!!bulkUndo && \(/.test(e));
  ck('the choices are worked out once per change, not per card on each redraw', /const reviewChoiceMap = useMemo/.test(e) && /reviewChoiceMap\[x\.id\]/.test(e));
  ck('Add transaction uses the shared payee memory', /const rules = payeeRulesOf\(ex\.txns/.test(src('src/screens/AddTransaction.js')));
  const sec = src('src/SecurityPage.js');
  ck('Security timings are small chips, no tick rows', /<Chip key=\{n\}/.test(sec) && !/tick=/.test(sec));
}
