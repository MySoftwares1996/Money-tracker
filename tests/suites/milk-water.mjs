import { addItem, updateItem, removeItem, markPaid, unmarkPaid, paymentOf, withOutstandingAsOf, dayBefore, recordPayment } from '../../src/deliveryActions.js';
import { setMark, clearMark, skipRange, presetItem, monthSummary, dayKey } from '../../src/deliveryCore.js';
import { syncLinkedEntries, DUES_ACCOUNT } from '../../src/links.js';
import { accountSummaries, ALL_MONTHS } from '../../src/expenseFilter.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const balOf = (db, id) => accountSummaries(db.expenses.accounts, db.expenses.txns, ALL_MONTHS).find((a) => a.id === id).balance;

export async function run({ ck, section }) {
  const now = new Date(2026, 10, 30, 13, 0, 0);          // Mon 30 Nov 2026
  const base = { expenses: { accounts: [{ id: 'bank', name: 'HDFC Bank AC', kind: 'bank', opening: 10000 }], txns: [] }, deliveries: { items: [], marks: {} } };
  const input = { ...presetItem('milk', now), name: 'Milk', unit: 'packet', qty: 2, alt: 4, price: 45, start: '2026-11-01' };

  section('Milk & Water: setting up');
  const a = addItem(base.deliveries, input, now);
  ck('an item is added with its price, usual amount and days', !a.error && a.deliveries.items.length === 1 && a.item.qty === 2 && a.item.price === 45);
  ck('incomplete input is refused in words', /name/.test(addItem(base.deliveries, { ...input, name: '' }, now).error) && /price/.test(addItem(base.deliveries, { ...input, price: '' }, now).error));
  const edited = updateItem(a.deliveries, a.item.id, { price: 50 }, now);
  ck('an item can be changed; its id stays', edited.item.id === a.item.id && edited.item.price === 50);

  section('Milk & Water: the days, the month and what is owed');
  let db = { ...clone(base), deliveries: a.deliveries };
  db = syncLinkedEntries(db, now);
  const sum = monthSummary(db.deliveries, '2026-11', '2026-11-30');
  ck('30 days of 2 packets at ₹45 = ₹2,700 for November', sum.totalAmount === 2700);
  const dayRows = db.expenses.txns.filter((x) => x.link && x.link.src === 'delivery' && x.type === 'spend');
  ck('each delivered day is its own spend on the "Milk & Water (to pay)" account', dayRows.length === 30 && dayRows.every((x) => x.account === DUES_ACCOUNT.id && x.amount === 90 && x.category === 'Bills'));
  ck('the account is a bill to pay: it owes ₹2,700', db.expenses.accounts.find((x) => x.id === DUES_ACCOUNT.id).kind === 'payable' && balOf(db, DUES_ACCOUNT.id) === -2700);
  let d2 = skipRange(setMark(db.deliveries, a.item.id, '2026-11-12', 4), a.item.id, '2026-11-26', '2026-11-27');
  db = syncLinkedEntries({ ...db, deliveries: d2 }, now);
  ck('two days skipped and one day of 4 packets change what is owed: 2,700 - 180 + 90 = ₹2,610', balOf(db, DUES_ACCOUNT.id) === -2610);
  db = syncLinkedEntries({ ...db, deliveries: clearMark(db.deliveries, a.item.id, '2026-11-12') }, now);
  ck('undoing a mark puts the day back', balOf(db, DUES_ACCOUNT.id) === -2520);

  section('Milk & Water: paying last month at month end');
  const paid = markPaid(db.deliveries, '2026-11', a.item.id, 2520, 'bank', new Date(2026, 11, 2, 10));
  db = syncLinkedEntries({ ...db, deliveries: paid.deliveries }, new Date(2026, 11, 2, 12, 0, 0));
  ck('marking November paid moves the money from the bank into the bill account: only 1-2 December (₹180) is still owed', balOf(db, DUES_ACCOUNT.id) === -180);
  ck('the bank went down by what was paid', balOf(db, 'bank') === 10000 - 2520);
  ck('the payment is remembered; an empty amount is refused', paymentOf(db.deliveries, '2026-11', a.item.id).amount === 2520 && !!markPaid(db.deliveries, '2026-11', a.item.id, 0).error);
  const back = syncLinkedEntries({ ...db, deliveries: unmarkPaid(db.deliveries, '2026-11', a.item.id) }, new Date(2026, 11, 2, 12, 0, 0));
  ck('taking the payment back gives the money back to the bank', balOf(back, 'bank') === 10000 && balOf(back, DUES_ACCOUNT.id) === -2700);

  section('Milk & Water: removing it');
  const gone = syncLinkedEntries({ ...back, deliveries: removeItem(back.deliveries, a.item.id) }, now);
  ck('removing the item removes its entries and its marks', gone.expenses.txns.filter((x) => x.link).length === 0 && Object.keys(gone.deliveries.marks).length === 0);

  section('Milk & Water: entries that came from the older app');
  const old = clone(base);
  old.expenses.accounts.push({ id: 'csv_milk', name: 'Milk & Water (to pay)', kind: 'payable', opening: 0 });
  old.expenses.txns = [{ id: 'o1', type: 'spend', amount: 2520, at: new Date(2026, 10, 15, 10).toISOString(), party: 'Milk', account: 'csv_milk', category: 'Bills' }, { id: 'o2', type: 'spend', amount: 100, at: new Date(2026, 10, 3, 10).toISOString(), party: 'Tea', account: 'bank', link: { src: 'loan', key: 'x' } }];
  const first = addItem(old.deliveries, { ...input, start: '2026-12-01' }, now);
  const mixed = syncLinkedEntries({ ...old, deliveries: first.deliveries }, now);
  ck('an imported account of the same name becomes the bill account and keeps its entries', mixed.expenses.accounts.filter((x) => /milk/i.test(x.name)).length === 1 && mixed.expenses.accounts.find((x) => /milk/i.test(x.name)).id === DUES_ACCOUNT.id && mixed.expenses.txns.find((x) => x.id === 'o1').account === DUES_ACCOUNT.id);
  ck('November already came in: the tool starts clean in December, nothing is doubled', mixed.deliveries.duesFrom === '2026-12' && balOf(mixed, DUES_ACCOUNT.id) === -2520);
  ck('another tool\'s entry stays as an ordinary entry', mixed.expenses.txns.some((x) => x.id === 'o2' && !x.link));
  ck('with nothing set up, entries from the old Milk & Water stay as ordinary ones', (() => { const r = syncLinkedEntries({ ...old, expenses: { ...old.expenses, txns: [{ ...old.expenses.txns[0], link: { src: 'delivery', key: 'day:1' } }] } }, now); return r.expenses.txns.length === 1 && !r.expenses.txns[0].link; })());

  section('Milk & Water: outstanding as on a date');
  ck('the day before the counting date', dayBefore('2026-12-01') === '2026-11-30' && dayBefore('2026-03-01') === '2026-02-28' && dayBefore('x') === '');
  const o = clone(old);
  o.expenses.accounts.push({ id: 'csv_milk2', name: 'Other', kind: 'bank', opening: 0 });
  const second = addItem(o.deliveries, { ...input, start: '2026-12-01' }, now);
  const withItem = syncLinkedEntries({ ...o, deliveries: second.deliveries }, now);
  const set = withOutstandingAsOf(withItem, '2026-11-30', 3520, now);
  ck('outstanding as on 30/11/2026 = ₹3,520 shows as owed exactly, whatever the imported entries add up to', !set.error && balOf(set.db, DUES_ACCOUNT.id) === -3520);
  ck('the entries are not touched; the date and amount are remembered', set.db.expenses.txns.length === withItem.expenses.txns.length && set.db.deliveries.outstanding.asOf === '2026-11-30' && set.db.deliveries.outstanding.amount === 3520);
  const dec = syncLinkedEntries(set.db, new Date(2026, 11, 3, 12, 0, 0));
  ck('December\'s days then add to it: 3 days of ₹90 = ₹3,790', balOf(dec, DUES_ACCOUNT.id) === -(3520 + 270));
  const plain = recordPayment(dec, 3520, 'bank', new Date(2026, 11, 3, 13), 'Milk & Water · November 2026', new Date(2026, 11, 3, 13));
  ck('paying the outstanding (a month the tool did not count) is an ordinary transfer: it clears just that, once', !plain.error && balOf(plain.db, DUES_ACCOUNT.id) === -270 && balOf(plain.db, 'bank') === balOf(dec, 'bank') - 3520);
  const paidDec = syncLinkedEntries({ ...plain.db, deliveries: markPaid(plain.db.deliveries, '2026-12', second.item.id, 270, 'bank', new Date(2026, 11, 3, 14)).deliveries }, new Date(2026, 11, 3, 14, 0, 0));
  ck('then December, paid through the tool, clears the rest', balOf(paidDec, DUES_ACCOUNT.id) === 0);
  ck('a payment of nothing is refused', !!recordPayment(dec, 0).error);
  ck('zero is allowed; a bad date or amount is refused in words', withOutstandingAsOf(withItem, '2026-11-30', 0, now).db && !!withOutstandingAsOf(withItem, 'x', 5, now).error && !!withOutstandingAsOf(withItem, '2026-11-30', -1, now).error);
  ck('no Milk & Water yet: asks to add it first', /Add Milk/.test(withOutstandingAsOf(clone(base), '2026-11-30', 5, now).error));
}
