/**
 * Sample data for Daily Expenses: Settings > Add sample data fills this month and the 24 months before it (three calendar years)
 * with believable entries, a budget for each month and three accounts, so every screen, month and year can be seen with something on it. Pure functions over the saved data (db), so they are tested.
 *
 * Everything added is marked: entries and accounts have an id that starts with "sample-" and `sample: true`; the budgets the sample set
 * are remembered in `expenses.sampleBudgets` ({ 'YYYY-MM': amount }). Removing sample data takes out exactly those and nothing else, so
 * the person's own entries, accounts and budgets are never touched. The numbers are the same every time (a fixed pseudo-random sequence).
 */

export const SAMPLE_PREFIX = 'sample-';
export const SAMPLE_BUDGET = 40000;

const ACCOUNTS = [
  { id: 'sample-hdfc', name: 'HDFC Bank', kind: 'bank', opening: 30000, sample: true },
  { id: 'sample-icici', name: 'ICICI card', kind: 'credit card', opening: 0, sample: true },
  { id: 'sample-paytm', name: 'Paytm', kind: 'wallet', opening: 1500, sample: true },
  { id: 'sample-savings', name: 'Savings account', kind: 'bank', opening: 50000, sample: true },
];

// The recent days, fixed: [days ago, hour, party, type, amount, main, category, account, tags]. Bills and salary come from the monthly generator.
const ROWS = [
  [0, 9, 'Swiggy', 'spend', 420, 'Wants', 'Food', 'sample-hdfc', []],
  [0, 11, 'Metro card recharge', 'spend', 220, 'Needs', 'Transport', 'sample-paytm', []],
  [0, 13, 'Chai Point', 'spend', 60, 'Wants', 'Snacks', 'cash', []],
  [1, 18, 'BigBasket', 'spend', 1180, 'Needs', 'Groceries', 'sample-icici', ['home']],
  [1, 15, 'Uber', 'spend', 260, 'Needs', 'Transport', 'sample-hdfc', []],
  [2, 12, 'Apollo Pharmacy', 'spend', 342, 'Needs', 'Health', 'sample-hdfc', []],
  [3, 19, 'Zepto', 'spend', 486, 'Needs', 'Groceries', 'sample-hdfc', []],
  [4, 17, 'Petrol · HP', 'spend', 1500, 'Needs', 'Transport', 'sample-icici', []],
  [5, 14, 'Dr. Reddy clinic', 'spend', 600, 'Needs', 'Health', 'sample-hdfc', []],
  [6, 13, 'Dominos', 'spend', 640, 'Wants', 'Food', 'sample-hdfc', []],
  [7, 19, 'Amazon', 'spend', 2299, 'Wants', 'Shopping', 'sample-icici', []],
  [9, 16, 'Cinema', 'spend', 700, 'Wants', 'Entertainment', 'sample-hdfc', []],
];

export const SAMPLE_MONTHS_BACK = 24;   // this month and 24 before it

const dayAt = (now, daysAgo, hour) => {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, hour, 0, 0);
  return d.getTime() > now.getTime() ? new Date(now.getTime() - 60000) : d;   // never in the future (that would be "planned", not spent)
};
const monthKeyOf = (y, m) => `${y}-${String(m + 1).padStart(2, '0')}`;
const monthOf = (d) => monthKeyOf(d.getFullYear(), d.getMonth());

/** A small fixed pseudo-random sequence (mulberry32): the same seed always gives the same numbers. */
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// [party, main, category, low, high, account]: what a month is made of besides the fixed bills
const FOOD = [['Swiggy', 'Wants', 'Food', 220, 650], ['Zomato', 'Wants', 'Food', 240, 700], ['Dominos', 'Wants', 'Food', 380, 820], ['Chai Point', 'Wants', 'Snacks', 40, 160]];
const GROCERY = [['BigBasket', 'Needs', 'Groceries', 900, 2400], ['Zepto', 'Needs', 'Groceries', 260, 720], ['DMart', 'Needs', 'Groceries', 1200, 3200]];
const MOVE = [['Uber', 'Needs', 'Transport', 140, 480], ['Metro card recharge', 'Needs', 'Transport', 200, 500], ['Petrol · HP', 'Needs', 'Transport', 900, 1800]];
const MISC = [['Amazon', 'Wants', 'Shopping', 600, 3800], ['Myntra', 'Wants', 'Shopping', 700, 2600], ['Cinema', 'Wants', 'Entertainment', 400, 900], ['Apollo Pharmacy', 'Needs', 'Health', 150, 900], ['Dr. Reddy clinic', 'Needs', 'Health', 400, 1200]];
const PAY = ['sample-hdfc', 'sample-icici', 'sample-paytm', 'cash'];
const roundTo = (n, step) => Math.round(n / step) * step;

/** The salary for a month: it rises a little each year. */
const salaryFor = (y) => 38000 + Math.max(0, y - 2024) * 7000;

/** The month `back` months before `now`'s: { y, m } (m 0-11). */
const monthBack = (now, back) => { const d = new Date(now.getFullYear(), now.getMonth() - back, 1); return { y: d.getFullYear(), m: d.getMonth() }; };

/** One month's generated entries before money moves between accounts: bills, salary, groceries, food, transport and a few extras; never after `now`. */
function rawMonth(y, m, now) {
  const r = rng(y * 100 + m + 7);
  const pick = (list) => list[Math.floor(r() * list.length)];
  const out = [];
  const push = (day, hour, party, type, amount, main, category, account, tags = []) => {
    const at = new Date(y, m, Math.min(28, Math.max(1, day)), hour, Math.floor(r() * 50), 0);
    if (at.getTime() > now.getTime()) return;   // never in the future
    out.push({ party, type, amount, at, main, category, account, tags });
  };
  // The recent days are the fixed rows: nothing else is generated in the last 12 days (the monthly bills and salary below always are).
  const add = (day, hour, party, type, amount, main, category, account, tags = []) => {
    if (new Date(y, m, Math.min(28, Math.max(1, day)), hour).getTime() > now.getTime() - 12 * 24 * 3600 * 1000) return;
    push(day, hour, party, type, amount, main, category, account, tags);
  };
  push(1, 10, 'Salary', 'income', salaryFor(y), null, 'Salary', 'sample-hdfc');
  push(2, 11, 'Rent', 'spend', y >= 2026 ? 12000 : y === 2025 ? 11000 : 10000, 'Needs', 'Rent', 'sample-hdfc');
  push(5 + Math.floor(r() * 3), 12, 'Electricity bill', 'spend', roundTo(1100 + r() * 1100 + (m >= 3 && m <= 6 ? 900 : 0), 10), 'Needs', 'Bills', 'sample-hdfc');
  push(8, 10, 'Airtel postpaid', 'spend', 799, 'Needs', 'Bills', 'sample-icici');
  push(10, 9, 'Netflix', 'spend', 199, 'Wants', 'Subscriptions', 'sample-icici');
  for (let i = 0; i < 4; i++) { const [p, mn, c, lo, hi] = pick(GROCERY); add(2 + i * 7 + Math.floor(r() * 4), 18, p, 'spend', roundTo(lo + r() * (hi - lo), 10), mn, c, pick(PAY), i === 0 ? ['home'] : []); }
  for (let i = 0; i < 7; i++) { const [p, mn, c, lo, hi] = pick(FOOD); add(1 + Math.floor(r() * 27), 13 + Math.floor(r() * 8), p, 'spend', roundTo(lo + r() * (hi - lo), 10), mn, c, pick(PAY)); }
  for (let i = 0; i < 6; i++) { const [p, mn, c, lo, hi] = pick(MOVE); add(1 + Math.floor(r() * 27), 8 + Math.floor(r() * 10), p, 'spend', roundTo(lo + r() * (hi - lo), 10), mn, c, pick(PAY)); }
  for (let i = 0; i < 2 + Math.floor(r() * 3); i++) { const [p, mn, c, lo, hi] = pick(MISC); add(3 + Math.floor(r() * 24), 16 + Math.floor(r() * 5), p, 'spend', roundTo(lo + r() * (hi - lo), 10), mn, c, pick(PAY)); }
  if (m === 11 || m === 4) add(20, 15, m === 11 ? 'Year-end trip' : 'Summer holiday', 'spend', roundTo(6500 + r() * 5000, 100), 'Wants', 'Travel', 'sample-icici');   // one bigger month a year, so a month can go over budget
  if (m % 3 === 0) add(15, 10, 'Savings interest', 'income', roundTo(380 + r() * 300, 10), null, 'Interest', 'sample-hdfc');
  return out;
}

const NAME = { 'sample-hdfc': 'HDFC Bank', 'sample-icici': 'ICICI card', 'sample-paytm': 'Paytm', 'sample-savings': 'Savings account', cash: 'Cash' };
const sumOf = (list, f) => list.filter(f).reduce((a, e) => a + e.amount, 0);

/**
 * One month's entries, like real life: the card's bill for LAST month is paid from the bank on the 5th, the wallet and cash are topped up
 * from the bank on the 1st (what they will spend), and what is left of the salary goes to the Savings account on the 27th. So no account
 * runs far negative or piles up, and the current month's card spend shows as still to pay.
 */
function monthEntries(y, m, now, tag) {
  const out = rawMonth(y, m, now);
  const prev = monthBack(new Date(y, m, 1), 1);
  const lastMonthCard = sumOf(rawMonth(prev.y, prev.m, now), (e) => e.type === 'spend' && e.account === 'sample-icici');
  const walletUse = sumOf(out, (e) => e.type === 'spend' && e.account === 'sample-paytm');
  const cashUse = sumOf(out, (e) => e.type === 'spend' && e.account === 'cash');
  const transfers = [];
  const move = (day, hour, from, to, amount, bill) => { if (amount > 0) transfers.push({ party: `${NAME[from]} → ${NAME[to]}`, type: 'transfer', amount, at: new Date(y, m, day, hour, 0, 0), main: null, category: 'Transfer', account: from, toAccount: to, tags: [], billPay: bill }); };
  move(1, 9, 'sample-hdfc', 'sample-paytm', Math.ceil(walletUse / 100) * 100);
  move(1, 9, 'sample-hdfc', 'cash', Math.ceil(cashUse / 100) * 100);
  move(5, 10, 'sample-hdfc', 'sample-icici', lastMonthCard, true);
  const hdfcIn = sumOf(out, (e) => e.type === 'income');
  const hdfcOut = sumOf(out, (e) => e.type === 'spend' && e.account === 'sample-hdfc') + Math.ceil(walletUse / 100) * 100 + Math.ceil(cashUse / 100) * 100 + lastMonthCard;
  move(27, 11, 'sample-hdfc', 'sample-savings', Math.max(0, Math.floor((hdfcIn - hdfcOut - 500) / 1000) * 1000));
  const all = [...out, ...transfers.filter((e) => e.at.getTime() <= now.getTime())];
  return all.map((e, i) => ({
    id: `${SAMPLE_PREFIX}${tag}${i + 1}`, sample: true, type: e.type, amount: e.amount, at: e.at.toISOString(), party: e.party,
    mode: 'UPI', account: e.account, isExpense: e.type === 'spend', main: e.main, sub: null, tags: e.tags, repeats: false, category: e.category, note: '', attachments: [],
    source: 'manual', needsReview: false,
    ...(e.type === 'transfer' ? { toAccount: e.toAccount, ...(e.billPay ? { billPay: true } : {}), isExpense: false } : {}),
  }));
}

/** True for an entry or account made by the sample. */
export const isSample = (x) => !!x && (x.sample === true || String(x.id || '').startsWith(SAMPLE_PREFIX));

/** The months the sample covers, oldest first ('YYYY-MM'). */
export const sampleMonths = (now = new Date()) => Array.from({ length: SAMPLE_MONTHS_BACK + 1 }, (_, i) => { const { y, m } = monthBack(now, SAMPLE_MONTHS_BACK - i); return monthKeyOf(y, m); });

/** The sample entries as saved rows: the fixed recent days (today, yesterday...) and every month back, dated relative to `now`. */
export function sampleEntries(now = new Date()) {
  const recent = ROWS.map(([ago, hour, party, type, amount, main, category, account, tags], i) => ({
    id: `${SAMPLE_PREFIX}${i + 1}`, sample: true, type, amount, at: dayAt(now, ago, hour).toISOString(), party,
    mode: 'UPI', account, isExpense: type === 'spend', main, sub: null, tags, repeats: false, category, note: '', attachments: [],
    source: 'manual', needsReview: false,
  }));
  const earlier = [];
  for (let back = 0; back <= SAMPLE_MONTHS_BACK; back++) { const { y, m } = monthBack(now, back); earlier.push(...monthEntries(y, m, now, `${monthKeyOf(y, m)}-`)); }
  return [...recent, ...earlier].sort((a, b) => new Date(b.at) - new Date(a.at));
}

/** Does the saved data hold any sample entry or account? */
export const hasSampleData = (db) => ((db?.expenses?.txns) || []).some(isSample) || ((db?.expenses?.accounts) || []).some(isSample);

/** db with the sample added (nothing is added twice). Each month with no budget of the person's own gets one. */
export function addSampleData(db, now = new Date()) {
  const ex = db?.expenses || {};
  if (hasSampleData(db)) return db;
  const have = new Set((ex.accounts || []).map((a) => a.id));
  const budgets = { ...(ex.budgets || {}) };
  const sampleBudgets = {};
  for (const mk of sampleMonths(now)) if (!(Number(budgets[mk]) > 0)) { budgets[mk] = SAMPLE_BUDGET; sampleBudgets[mk] = SAMPLE_BUDGET; }
  return {
    ...db,
    expenses: {
      ...ex,
      accounts: [...(ex.accounts || []), ...ACCOUNTS.filter((a) => !have.has(a.id))],
      txns: [...sampleEntries(now), ...(ex.txns || [])],
      budgets,
      ...(Object.keys(sampleBudgets).length ? { sampleBudgets } : {}),
    },
  };
}

/** db with exactly the sample taken out: its entries, its accounts and the budgets it set (each only if still the sample's amount). */
export function removeSampleData(db) {
  const ex = db?.expenses || {};
  const { sampleBudgets, sampleBudget, ...rest } = ex;   // sampleBudget: the first version kept one month only
  const set = { ...(sampleBudgets || {}), ...(sampleBudget && sampleBudget.mk ? { [sampleBudget.mk]: sampleBudget.amount } : {}) };
  const budgets = { ...(ex.budgets || {}) };
  for (const [mk, amount] of Object.entries(set)) if (Number(budgets[mk]) === Number(amount)) delete budgets[mk];
  return {
    ...db,
    expenses: { ...rest, txns: (ex.txns || []).filter((x) => !isSample(x)), accounts: (ex.accounts || []).filter((a) => !isSample(a)), budgets },
  };
}
