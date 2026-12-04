/**
 * The app's links between tools, in one place. Every tool keeps its own records; this module keeps the money side of
 * them in Daily Expenses (db.expenses) in step, so a balance is right without typing anything twice:
 *
 *   Loans          a loan given or taken with an account: the money leaving or arriving there, and each repayment
 *   Investments    a buy, SIP or deposit with an account: money leaving it; a sale, withdrawal or dividend: money arriving
 *   Gold & Silver  a holding bought with an account and a price paid: money leaving it
 *   Savings goals  money added to a goal from an account: money leaving it
 *   Medicines      a refill bought with a price and an account: a SPEND (Health) out of it
 *   Deliveries     what was delivered is a SPEND owed to the "Milk & Water (to pay)" account (a liability, like a credit card),
 *                  month by month as the days pass; marking a month paid moves the money into it, clearing what is owed
 *   (Vehicles keep their own link: a fill-up or service saved to Daily Expenses carries its entry's id, src/vehicleCore.js.)
 *
 * The money side of a loan, an investment or gold is a TRANSFER entry (never counted as spending or income: it is money
 * moving, the loan / holding is counted in its own tool and in Net worth) with `link: { src, key }`. syncLinkedEntries
 * works the wanted entries out from the tools every time one of them changes (src/store.js) and replaces only entries
 * with a link, keeping their id, so editing or deleting the loan, investment or holding changes or removes its entry.
 * A linked entry is changed in its own tool, not in Daily Expenses (screens/AddTransaction.js shows where).
 *
 * Pure functions only, tested directly (tests/suites/links.mjs).
 */
import { followExpense } from './vehicleCore';
import { monthSummary, monthKeyOf, shiftMonth, monthLabel, dayKey as dayKeyOfDate } from './deliveryCore';

const num = (v) => { const n = Number(String(v ?? '').replace(/[, ₹]/g, '')); return Number.isFinite(n) ? n : 0; };
const r2 = (n) => Math.round(n * 100) / 100;
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

export const LINK_SOURCES = ['loan', 'investment', 'gold', 'goal', 'medicine', 'delivery', 'epf', 'shop', 'split'];
/** The tool a linked entry belongs to: the screen to open and its name. */
export const LINK_TOOL = {
  loan: { route: 'Loans', name: 'Loans' }, investment: { route: 'Investment', name: 'Investments' }, gold: { route: 'GoldSilver', name: 'Gold & Silver' },
  goal: { route: 'Goals', name: 'Savings goals' }, medicine: { route: 'Medicines', name: 'Medicines' }, delivery: { route: 'Deliveries', name: 'Milk & Water' },
  epf: { route: 'Epfo', name: 'EPFO Passbook' }, shop: { route: 'Shopkeeper', name: 'Shopkeeper' },
  split: { route: 'Loans', name: 'Loans' },
};

/** A 'YYYY-MM-DD' (or an ISO time) as the ISO time of 10 am that day, local time; '' when it is not a date. */
export function dayAt(day) {
  const s = String(day || '');
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], 10, 0, 0).toISOString();
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString() : '';
}

/** One linked entry: money out of `out` and/or into `into` (an account id or null for "outside the app's accounts"). */
function entry({ src, key, at, amount, out = null, into = null, party, note = '' }) {
  return {
    id: `lk_${src}_${key}`.replace(/[^A-Za-z0-9_:-]/g, '_'), type: 'transfer', amount: r2(amount), at,
    account: out, toAccount: into, mode: 'Bank Transfer', party, note, isExpense: false, category: 'Transfer', sub: null, tags: [],
    attachments: [], source: src, needsReview: false, link: { src, key },
  };
}

/** One linked SPEND: counted as spending in its category, like any other expense, but kept by its tool. */
function spendEntry({ src, key, at, amount, account, party, category, tag, note = '', main = 'Needs' }) {
  return {
    ...entry({ src, key, at, amount, out: account, party, note }), type: 'spend', toAccount: null, mode: null, isExpense: true,
    category, main, tags: [tag], repeats: false,
  };
}

const accountIds = (db) => new Set((db?.expenses?.accounts || []).map((a) => a.id));

/**
 * The Daily Expenses account a new loan's money goes through, so the bank balance matches: the account used in the latest entry, else
 * the first bank account, else the first account; null when there are no accounts at all.
 */
export function defaultLoanAccount(db) {
  const accounts = db?.expenses?.accounts || [];
  if (!accounts.length) return null;
  const ids = new Set(accounts.map((a) => a.id));
  const used = (db?.expenses?.txns || []).filter((x) => x && ids.has(x.account) && x.at).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))[0];
  if (used) return used.account;
  return (accounts.find((a) => /bank/i.test(a.kind || '')) || accounts[0]).id;
}

/** The entries the loans want: the money given or received, and every repayment, for loans with an account. */
export function loanEntries(db) {
  const ids = accountIds(db); const out = [];
  for (const l of db?.loans?.items || []) {
    if (!l) continue;
    const lent = l.dir !== 'borrowed'; const who = clean(l.person) || 'someone';
    const at = dayAt(l.start) || dayAt(l.createdAt);
    // The money given or taken goes through the loan's account; a payment may carry an account of its own (a repayment matched to an entry
    // in Daily Expenses, src/repayMatch.js), so it is kept even for a loan that has no account.
    if (ids.has(l.account) && num(l.principal) > 0 && at) {
      out.push(entry({ src: 'loan', key: l.id, at, amount: num(l.principal), out: lent ? l.account : null, into: lent ? null : l.account,
        party: lent ? `Loan given to ${who}` : `Loan from ${who}`, note: l.note || '' }));
    }
    (Array.isArray(l.payments) ? l.payments : []).forEach((p, i) => {
      const acc = ids.has(p?.account) ? p.account : ids.has(l.account) ? l.account : null;
      const pat = dayAt(p?.date);
      if (!acc || !(num(p?.amount) > 0) || !pat) return;
      out.push(entry({ src: 'loan', key: `${l.id}:${p.id || i}`, at: pat, amount: num(p.amount), out: lent ? null : acc, into: lent ? acc : null,
        party: lent ? `${who} paid back` : `Repaid ${who}`, note: p.note || '' }));
    });
  }
  return out;
}

const MONEY_OUT = ['Buy', 'SIP', 'Deposit'];
const MONEY_IN = ['Sell', 'Withdrawal', 'Dividend'];
/** The entries the investments want: money out for a buy, SIP or deposit; money in for a sale, withdrawal or dividend. */
export function investmentEntries(db) {
  const ids = accountIds(db); const out = [];
  for (const x of db?.investments?.txns || []) {
    if (!x || !ids.has(x.account) || !(num(x.amount) > 0)) continue;
    const goesOut = MONEY_OUT.includes(x.txnType); const comesIn = MONEY_IN.includes(x.txnType);
    if (!goesOut && !comesIn) continue;
    const name = clean(x.assetName) || 'investment';
    // Started in Daily Expenses under Savings (src/savingsCategories.js): the entry stays there, under that main category and category.
    if (goesOut && x.expense && typeof x.expense === 'object') {
      out.push(spendEntry({ src: 'investment', key: x.id, at: dayAt(x.at) || new Date(0).toISOString(), amount: num(x.amount), account: x.account,
        party: `${x.txnType === 'SIP' ? 'SIP' : 'Invested'}: ${name}`, category: clean(x.expense.category) || 'Investment', main: clean(x.expense.main) || 'Savings', tag: 'investment', note: x.note || '' }));
      continue;
    }
    out.push(entry({ src: 'investment', key: x.id, at: dayAt(x.at) || new Date(0).toISOString(), amount: num(x.amount), out: goesOut ? x.account : null, into: comesIn ? x.account : null,
      party: `${x.txnType === 'Dividend' ? 'Dividend' : x.txnType === 'Sell' ? 'Sold' : x.txnType === 'Withdrawal' ? 'Withdrawn' : 'Invested'}: ${name}` }));
  }
  return out;
}

/** The entries gold and silver want: the price paid, out of the account it was paid from. */
export function goldEntries(db) {
  const ids = accountIds(db); const out = [];
  for (const h of db?.gold?.items || []) {
    if (!h || !ids.has(h.account) || !(num(h.paid) > 0)) continue;
    const at = dayAt(h.bought);
    if (!at) continue;
    out.push(entry({ src: 'gold', key: h.id, at, amount: num(h.paid), out: h.account, party: `Bought: ${clean(h.name) || (h.metal === 'silver' ? 'Silver' : 'Gold')}` }));
  }
  return out;
}

/** Money added to a savings goal from an account (goal.adds[].account): money leaving it. */
export function goalEntries(db) {
  const ids = accountIds(db); const out = [];
  for (const g of db?.goals?.items || []) {
    (Array.isArray(g?.adds) ? g.adds : []).forEach((a, i) => {
      if (!a || !ids.has(a.account) || !dayAt(a.at)) return;
      const amt = num(a.amount);
      if (!amt) return;
      // Money taken back out of a goal (a negative add) comes back into the account.
      out.push(entry({ src: 'goal', key: `${g.id}:${a.id || i}`, at: dayAt(a.at), amount: Math.abs(amt), out: amt > 0 ? a.account : null, into: amt > 0 ? null : a.account,
        party: amt > 0 ? `Saved for ${clean(g.name) || 'a goal'}` : `Taken from ${clean(g.name) || 'a goal'}` }));
    });
  }
  return out;
}

/** Medicines bought (medicines.purchases [{ id, medId, at, qty, amount, account }]): a Health spend out of the account. */
export function medicineEntries(db) {
  const ids = accountIds(db); const out = [];
  const names = new Map((db?.medicines?.items || []).map((m) => [m.id, m.name]));
  for (const p of db?.medicines?.purchases || []) {
    if (!p || !ids.has(p.account) || !(num(p.amount) > 0) || !dayAt(p.at)) continue;
    out.push(spendEntry({ src: 'medicine', key: p.id, at: dayAt(p.at), amount: num(p.amount), account: p.account,
      party: `Medicine: ${clean(names.get(p.medId) || p.name) || 'medicine'}`, category: 'Health', tag: 'medicine', note: p.qty ? `${p.qty} added to stock` : '' }));
  }
  return out;
}

/** The account that holds what is owed for deliveries: a liability ("payable") that the deliveries fill and payments clear. */
export const DUES_ACCOUNT = { id: 'acct_dues_deliveries', name: 'Milk & Water (to pay)', kind: 'payable', opening: 0, auto: true };
export const isLiability = (a) => /credit|payable/i.test(String(a?.kind || ''));
const MAX_DUE_MONTHS = 24;
const MAX_DAY_MONTHS = 36;   // how far back the tool's days are listed in Transactions

/**
 * db with the deliveries' dues account when something with a price is delivered (same db otherwise), and deliveries.duesFrom:
 * the month what is owed starts from, set once to the month this began. Months before it were settled before the app kept
 * this, so they are never shown as owed.
 */
export function ensureDuesAccount(db, now = new Date()) {
  const has = (db?.deliveries?.items || []).some((x) => x && Number(x.price) > 0) || Object.keys(db?.deliveries?.paid || {}).length > 0;
  let accounts = db?.expenses?.accounts || [];
  if (!has || !db.expenses) return db;
  let txns = db.expenses.txns || [];
  let expenses = db.expenses;
  // An account of the same name that came in from the older app (a CSV gives it a new id) becomes the dues account: its entries move with it.
  if (!accounts.some((a) => a.id === DUES_ACCOUNT.id)) {
    const same = accounts.find((a) => String(a.name || '').trim().toLowerCase() === DUES_ACCOUNT.name.toLowerCase());
    if (same) {
      const old = same.id;
      accounts = accounts.map((a) => (a.id === old ? { ...a, id: DUES_ACCOUNT.id, kind: 'payable' } : a));
      txns = txns.map((x) => (x && (x.account === old || x.toAccount === old) ? { ...x, account: x.account === old ? DUES_ACCOUNT.id : x.account, toAccount: x.toAccount === old ? DUES_ACCOUNT.id : x.toAccount } : x));
      expenses = { ...expenses, accounts, txns };
    }
  }
  const needAccount = !accounts.some((a) => a.id === DUES_ACCOUNT.id);
  const needFrom = !/^\d{4}-\d{2}$/.test(String(db.deliveries.duesFrom || ''));
  if (!needAccount && !needFrom && expenses === db.expenses) return db;
  // What is owed counts from this month, or from the next when this month's Milk & Water already came in as ordinary entries (from the older
  // app): the tool then starts clean next month and never doubles what is already there.
  const thisMonth = monthKeyOf(now);
  const hadThisMonth = txns.some((x) => x && !x.link && x.account === DUES_ACCOUNT.id && x.type === 'spend' && monthOfIso(x.at) === thisMonth);
  return {
    ...db,
    ...(needFrom ? { deliveries: { ...db.deliveries, duesFrom: hadThisMonth ? shiftMonth(thisMonth, 1) : thisMonth } } : {}),
    expenses: needAccount ? { ...expenses, accounts: [...accounts, { ...DUES_ACCOUNT }] } : expenses,
  };
}

const monthOfIso = (iso) => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? monthKeyOf(d) : ''; };

/**
 * Deliveries in Daily Expenses: each delivered day (up to today) is its own spend on that day, owed to the dues account,
 * and a month marked paid (deliveries.paid { 'YYYY-MM': { [itemId]: { amount, at, account } } }) moves the money from the
 * account it was paid from (or from outside, when none was picked) into it, clearing what is owed.
 */
export function deliveryEntries(db, now = new Date()) {
  const ids = accountIds(db); const out = [];
  if (!ids.has(DUES_ACCOUNT.id)) return out;
  const d = db?.deliveries || {};
  const items = new Map((d.items || []).map((x) => [x.id, x]));
  const today = dayKeyOfDate(now); const thisMonth = monthKeyOf(now);
  const starts = (d.items || []).map((x) => String(x.start || '').slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m));
  let mk = starts.length ? starts.sort()[0] : thisMonth;
  const duesFrom = /^\d{4}-\d{2}$/.test(String(d.duesFrom || '')) ? d.duesFrom : thisMonth;
  const oldest = shiftMonth(thisMonth, -(MAX_DAY_MONTHS - 1));
  if (mk < oldest) mk = oldest;
  // Days that already came in as ordinary entries (from the older app) on the dues account are not entered twice.
  const plain = new Map();     // day -> the ordinary spends on the dues account that day
  for (const x of db.expenses?.txns || []) if (x && !x.link && x.account === DUES_ACCOUNT.id && x.type === 'spend') { const k = dayOf(x.at); if (!plain.has(k)) plain.set(k, []); plain.get(k).push(x); }
  const sameWords = (a, b) => { const p = String(a || '').toLowerCase().trim(); const q = String(b || '').toLowerCase().trim(); return !!p && !!q && (p.includes(q) || q.includes(p)); };
  // An ordinary entry is that day's milk when it has the item's name or the same amount; anything else on the account (another bill) is not.
  const alreadyThere = (key, item, amt) => (plain.get(key) || []).some((x) => sameWords(x.party, item.name) || Math.abs(num(x.amount) - amt) < 0.005);
  // The spend for each item's month: what was delivered so far, or what was paid for it when that is more (a month paid at its
  // month-end amount shows that amount, the same as Milk & Water says). So the spend and the payment always agree.
  const paidOf = (pmk, itemId) => { const p = d.paid?.[pmk]?.[itemId]; return p && num(p.amount) > 0 && dayAt(p.at) ? p : null; };
  const spends = new Map();     // 'mk|itemId' -> { mk, item, days: [{ key, qty, price }], delivered }
  for (; mk <= thisMonth; mk = shiftMonth(mk, 1)) {
    for (const m of monthSummary(d, mk, today).items) {
      if (m.amount > 0) spends.set(`${mk}|${m.item.id}`, { mk, item: m.item, days: m.days.filter((x) => x.qty > 0 && x.price > 0), delivered: m.amount });
    }
  }
  for (const [pmk, row] of Object.entries(d.paid || {})) {
    for (const itemId of Object.keys(row || {})) if (paidOf(pmk, itemId) && !spends.has(`${pmk}|${itemId}`)) spends.set(`${pmk}|${itemId}`, { mk: pmk, item: items.get(itemId) || { id: itemId }, days: [], delivered: 0 });
  }
  for (const { mk: smk, item, days, delivered } of spends.values()) {
    const p = paidOf(smk, item.id);
    const label = `${clean(item.name) || 'Delivery'} · ${monthLabel(smk)}`;
    const settled = smk < duesFrom;      // a month before the tool took over: its days are listed, but it is not owed again (see backfillAdjust)
    // Each delivered day is its own spend ON that day (so Today and the 7-day bars show only that day's milk), all owed to the dues account.
    for (const x of days) {
      if (alreadyThere(x.key, item, r2(x.qty * x.price))) continue;
      out.push(spendEntry({ src: 'delivery', key: `day:${x.key}:${item.id}`, at: dayAt(x.key), amount: r2(x.qty * x.price), account: DUES_ACCOUNT.id,
        party: clean(item.name) || 'Delivery', category: 'Bills', tag: 'delivery', note: `${r2(x.qty)} ${clean(item.unit) || ''}`.trim() + (p ? ' · month paid' : ' · not paid yet') }));
    }
    // A month paid at more than what was delivered (its month-end amount): the rest is one more spend, so the spend and the payment agree.
    const rest = r2(Math.max(0, (p ? num(p.amount) : 0) - delivered));
    if (settled) continue;
    if (rest > 0) {
      const at = smk === thisMonth ? dayAt(today) : new Date(new Date(dayAt(`${shiftMonth(smk, 1)}-01`)).getTime() - 86400000).toISOString();
      out.push(spendEntry({ src: 'delivery', key: `due:${smk}:${item.id}`, at, amount: rest, account: DUES_ACCOUNT.id, party: label, category: 'Bills', tag: 'delivery', note: 'Rest of the paid bill' }));
    }
    // The payment moves the money from the account it was paid from into the dues account, clearing what is owed.
    if (p) {
      out.push(entry({ src: 'delivery', key: `paid:${smk}:${item.id}`, at: dayAt(p.at), amount: num(p.amount), out: ids.has(p.account) ? p.account : null, into: DUES_ACCOUNT.id,
        party: `Paid: ${label}` }));
    }
  }
  return out;
}

/* ---------- PF, the shop, shared bills ---------- */

/** "01-04-2026" (or "2026-04-01") as a Date at 10 am, or null. */
const passbookDay = (s) => {
  const t = String(s || '');
  let m = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(t);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], 10, 0, 0);
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], 10, 0, 0) : null;
};
/**
 * PF: each month's own share in the EPFO passbook (a credit row's employee contribution) is money put away, so it shows in Daily
 * Expenses under Savings (category EPF). It was taken from the salary before it reached any account, so it moves no account.
 * The last 12 months only.
 */
export function epfEntries(db, now = new Date()) {
  const out = [];
  const since = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate()).getTime();
  (db?.epfo?.transactions || []).forEach((x, i) => {
    if (!x || x.transactionType !== 'CR' || !(num(x.employeeContribution) > 0)) return;
    const d = passbookDay(x.transactionDate);
    if (!d || d.getTime() < since || d > now) return;
    out.push({ ...spendEntry({ src: 'epf', key: `${x.transactionDate}:${x.wageMonth || ''}:${i}`, at: d.toISOString(), amount: num(x.employeeContribution), account: null,
      party: `PF · ${x.wageMonth || ''}`.trim(), category: 'EPF', main: 'Savings', tag: 'epf', note: 'Your share, taken from salary' }) });
  });
  return out;
}

/** The shop's cash book rows "Taken home" (shop.cash kind 'home') with an account: income there, from the shop. */
export function shopEntries(db) {
  const ids = accountIds(db); const out = [];
  for (const r of db?.shop?.cash || []) {
    if (!r || r.kind !== 'home' || r.voidedAt || !ids.has(r.account) || !(num(r.amount) > 0)) continue;
    out.push({ ...entry({ src: 'shop', key: r.id, at: new Date(r.at).toISOString(), amount: num(r.amount), into: r.account, party: `From the shop${r.note ? ` · ${r.note}` : ''}` }),
      type: 'income', account: r.account, toAccount: null, mode: 'Cash', category: 'Shop income', isExpense: false });
  }
  return out;
}

/** Settling up a shared bill (expenses.settlements with an account): the money they paid you comes in, what you paid them goes out. */
export function splitEntries(db) {
  const ids = accountIds(db); const out = [];
  for (const st of db?.expenses?.settlements || []) {
    if (!st || !ids.has(st.account) || !(num(st.amount) > 0) || !st.at) continue;
    const inward = st.dir !== 'out';
    out.push(entry({ src: 'split', key: st.id, at: new Date(st.at).toISOString(), amount: num(st.amount), out: inward ? null : st.account, into: inward ? st.account : null,
      party: inward ? `${clean(st.person)} paid you back (shared bill)` : `Paid ${clean(st.person)} back (shared bill)` }));
  }
  return out;
}

/** True for an entry this module keeps. */
export const isLinked = (x) => !!(x && x.link && LINK_SOURCES.includes(x.link.src));

const SAME_KEYS = ['type', 'amount', 'at', 'account', 'toAccount', 'party', 'note', 'category', 'isExpense', 'main'];
const sameEntry = (a, b) => SAME_KEYS.every((k) => (a[k] ?? null) === (b[k] ?? null));

/** The entry without its tool link: an ordinary entry that Daily Expenses owns (it can be edited and deleted here). */
export const withoutLink = (x) => { if (!x || !x.link) return x; const { link, ...plain } = x; return plain; };

/** True while Milk & Water (the deliveries tool) is in use: it has an item or a month marked paid. */
export const deliveriesInUse = (db) => (db?.deliveries?.items || []).length > 0 || Object.keys(db?.deliveries?.paid || {}).length > 0;
/** True while there are loans. */
export const loansInUse = (db) => (db?.loans?.items || []).length > 0;
/** True while there are shared-bill settlements. */
export const settlementsInUse = (db) => (db?.expenses?.settlements || []).length > 0;

/**
 * Entries kept by a tool. Monthly Expenses has three: Milk & Water (each delivered day, a month's payment), Loans (the money given or taken, and
 * every repayment, in the loan's account) and shared-bill settlements. Their entries follow the tool's records, and an entry whose record is gone
 * is removed. Entries of the older app's OTHER tools (Goals, Investments, Gold...) have no tool here: they used to be DELETED because their
 * record was missing, which silently removed spending, income and transfers; now they stay, and only their link goes, so they are ordinary
 * entries that can be edited and deleted. The same db comes back when nothing changed.
 */
/**
 * The tool lists the days of months before it took over (they show in Transactions), but those months were settled before: the dues account's
 * opening moves by exactly what those days add, so its balance (and the "outstanding as on" figure) does not change. The sum counted so far is
 * kept on the account (backfill), so each sync moves the opening only by the difference.
 */
function backfillAdjust(db, want) {
  const from = /^\d{4}-\d{2}$/.test(String(db.deliveries?.duesFrom || '')) ? `${db.deliveries.duesFrom}-01` : '';
  const sum = from ? r2(want.filter((w) => w.link.src === 'delivery' && w.link.key.startsWith('day:') && dayOf(w.at) < from).reduce((s, w) => s + num(w.amount), 0)) : 0;
  const acct = (db.expenses.accounts || []).find((a) => a.id === DUES_ACCOUNT.id);
  if (!acct) return db;
  const had = num(acct.backfill);
  if (Math.abs(sum - had) < 0.005) return db;
  const accounts = db.expenses.accounts.map((a) => (a.id === DUES_ACCOUNT.id ? { ...a, opening: r2(num(a.opening) + (sum - had)), backfill: sum } : a));
  return { ...db, expenses: { ...db.expenses, accounts } };
}

export function syncLinkedEntries(db0, now = new Date()) {
  if (!db0 || typeof db0 !== 'object' || !db0.expenses || !Array.isArray(db0.expenses.txns)) return db0;
  const milk = deliveriesInUse(db0);
  let db = milk ? ensureDuesAccount(db0, now) : db0;
  const managed = { delivery: milk, loan: loansInUse(db), split: settlementsInUse(db) };
  const want = [...(managed.delivery ? deliveryEntries(db, now) : []), ...(managed.loan ? loanEntries(db) : []), ...(managed.split ? splitEntries(db) : [])];
  const byKey = new Map(want.map((w) => [`${w.link.src}|${w.link.key}`, w]));
  db = backfillAdjust(db, want);
  const txns = db.expenses.txns;
  let changed = false; const seen = new Set(); const next = [];
  for (let x of txns) {
    // An entry a tool made that lost its link (a restore by an older version stripped it): its id says whose it is, so it is linked again
    // when that tool still has the record, and then opens in the tool instead of the edit form.
    if (x && !x.link) {
      const m = /^lk_(delivery|loan|split)_(.+)$/.exec(String(x.id || ''));
      if (m && managed[m[1]] && byKey.has(`${m[1]}|${m[2]}`)) { x = { ...x, link: { src: m[1], key: m[2] } }; changed = true; }
    }
    if (!x || !x.link) { next.push(x); continue; }
    if (!managed[x.link.src]) { next.push(withoutLink(x)); changed = true; continue; }          // a tool this app has no record of: the entry stays, as an ordinary one
    const k = `${x.link.src}|${x.link.key}`;
    const w = byKey.get(k);
    if (!w || seen.has(k)) { changed = true; continue; }                                         // its record is gone (or a copy): the entry goes too
    seen.add(k);
    if (sameEntry(x, w)) { next.push(x); continue; }
    changed = true;
    next.push({ ...x, ...w, id: x.id, attachments: x.attachments || [] });
  }
  const added = [...byKey].filter(([k]) => !seen.has(k)).map(([, w]) => w);   // new ones go first, as a new entry does
  if (!changed && !added.length) return db === db0 ? db0 : db;
  return { ...db, expenses: { ...db.expenses, txns: [...added, ...next] } };
}

/** What syncLinkedEntries reads: the same values mean the same result, so the store skips the work. */
export const linkInputs = (db) => [db?.expenses?.accounts, db?.expenses?.txns, db?.expenses?.settlements, db?.loans, db?.deliveries?.paid, db?.deliveries?.items, db?.deliveries?.marks, db?.deliveries?.duesFrom];

/* ---------- loans kept inside Daily Expenses before (expenses.loans) ---------- */

const dayOf = (iso) => { const t = Date.parse(iso || ''); if (!Number.isFinite(t)) return ''; const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/**
 * Moves the "Money lent and borrowed" records of Daily Expenses into the Loans tool (no interest), once, so the app has one list
 * of loans. Returns { db, moved, notifIds (the old reminders to cancel) }; the same db when there is nothing to move.
 */
export function moveOldLoans(db) {
  const old = Array.isArray(db?.expenses?.loans) ? db.expenses.loans : [];
  if (!old.length) return { db, moved: 0, notifIds: [] };
  const items = Array.isArray(db?.loans?.items) ? db.loans.items : [];
  const have = new Set(items.map((l) => l.id));
  const moved = []; const notifIds = [];
  for (const o of old) {
    if (!o) continue;
    if (o.notifId) notifIds.push(o.notifId);
    const id = `old_${o.id}`;
    if (have.has(id)) continue;
    const pays = (Array.isArray(o.repayments) ? o.repayments : []).map((r, i) => ({ id: `old_${o.id}_${i}`, date: dayOf(r.at), amount: r2(num(r.amount)), note: '' })).filter((p) => p.date && p.amount > 0);
    const paid = pays.reduce((s, p) => s + p.amount, 0);
    moved.push({
      id, dir: o.direction === 'borrowed' ? 'borrowed' : 'lent', person: clean(o.person), phone: '', principal: r2(num(o.amount)), rate: 0, unit: 'month', type: 'simple',
      start: dayOf(o.at), due: dayOf(o.dueAt), note: clean(o.note), closed: paid >= num(o.amount) - 0.005, payments: pays,
    });
  }
  const expenses = { ...db.expenses, loans: [] };
  return { db: { ...db, expenses, loans: { ...(db.loans || {}), items: [...items, ...moved] } }, moved: moved.length, notifIds };
}

/**
 * The other way: an entry a tool made that was then edited or deleted in Daily Expenses. Vehicles (a fill-up or service's
 * txnId) follow the new amount and date; a deleted entry only loses its link (the fill-up stays). Same db when nothing changed.
 */
export function followEditedEntries(prev, next) {
  const after = next?.expenses?.txns;
  if (!Array.isArray(after) || prev?.expenses?.txns === after) return next;
  const veh = next.vehicles || {};
  const vehLinked = [...(veh.fuel || []), ...(veh.services || [])].some((e) => e && e.txnId);
  if (!vehLinked) return next;
  const byId = new Map(after.map((x) => [x.id, x]));
  let out = next;
  if (vehLinked) {
    const fix = (list) => {
      let changed = false;
      const l = (list || []).map((e) => {
        if (!e?.txnId) return e;
        const x = byId.get(e.txnId);
        if (!x) { changed = true; return { ...e, txnId: null }; }
        const f = followExpense(e, x);
        if (f !== e) changed = true;
        return f;
      });
      return changed ? l : list;
    };
    const fuel = fix(veh.fuel); const services = fix(veh.services);
    if (fuel !== veh.fuel || services !== veh.services) out = { ...out, vehicles: { ...veh, fuel, services } };
  }
  return out;
}

/** `next` with its linked entries in step, worked out only when something they come from changed since `prev`. */
export function withLinks(prev, next0) {
  const next = followEditedEntries(prev, next0);
  const a = linkInputs(prev); const b = linkInputs(next);
  if (a.every((v, i) => v === b[i])) return next;
  return syncLinkedEntries(next);
}

/** Everything above, for data that was just loaded or restored: one loans list and the linked entries. */
export const linkAll = (db) => syncLinkedEntries(moveOldLoans(db).db);
