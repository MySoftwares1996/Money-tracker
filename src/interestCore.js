/**
 * Interest between two dates, as used by Lent & Borrowed (loanCore), and the plain-words line joiner. "₹2 interest" means ₹2 per
 * ₹100 per month; banks quote a yearly percentage: rupee rate × 12 = simple annual %. Pure logic (tested). The Interest
 * Calculator's own maths (EMI and simple interest, worked forwards and backwards) is in interestCalc.js.
 */
export const toAnnual = (rupee) => Math.round(Number(rupee) * 12 * 1e6) / 1e6;
export const toRupee = (annual) => Math.round((Number(annual) / 12) * 1e6) / 1e6;
/** The yearly cost when each month's interest is added to the balance: (1 + r/100)^12 − 1, in %. */
export const compoundedAnnual = (rupee) => Math.round((((1 + Number(rupee) / 100) ** 12 - 1) * 100) * 100) / 100;

/** "₹1.50", "75 paise" for a rupee rate. */
export function rupeeText(rupee) {
  const r = Number(rupee);
  if (!Number.isFinite(r)) return '';
  return r < 1 ? `${Math.round(r * 100)} paise` : `₹${Number.isInteger(r) ? r : r.toFixed(2).replace(/0$/, '')}`;
}

const DAY = 86400000;
const dateOf = (k) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(k || '')); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null; };
/** The date `n` whole months after `d`, a 31st landing on the month's last day. */
function plusMonths(d, n) {
  const y = d.getUTCFullYear(); const m = d.getUTCMonth() + n; const day = d.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(day, last)));
}

/** From 'YYYY-MM-DD' to 'YYYY-MM-DD': { days (the start day not counted), months (whole), remDays, years, monthsLeft } or null for a bad or backwards range. */
export function period(from, to) {
  const a = dateOf(from); const b = dateOf(to);
  if (!a || !b || b < a) return null;
  let months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
  if (plusMonths(a, months) > b) months -= 1;
  const remDays = Math.round((b - plusMonths(a, months)) / DAY);
  return { days: Math.round((b - a) / DAY), months, remDays, years: Math.floor(months / 12), monthsLeft: months % 12 };
}

const r2 = (n) => Math.round(n * 100) / 100;

/**
 * Interest on `principal` from one date to another.
 *  - rateUnit 'month': the rate is ₹ per ₹100 per month (or the same as a %); 'year': % per year.
 *  - type 'simple': a month-rate counts whole months at the monthly rate plus leftover days at 1/30 of it (how it is
 *    done in practice, so 12 months at ₹2 is exactly 24%); a yearly rate counts days / 365.
 *  - type 'compound': each whole month's interest is added to the balance (monthly compounding at rate/12 for a yearly
 *    rate); leftover days are simple on the grown balance.
 * Returns the period, the rates in both forms, the interest per year / month / day on the principal, and the total.
 */
export function loanInterest({ principal, rate, rateUnit = 'month', type = 'simple', from, to }) {
  const p = Number(principal); const q = Number(rate);
  const per = period(from, to);
  if (!per || !(p > 0) || !(q >= 0)) return null;
  const monthlyPct = rateUnit === 'year' ? q / 12 : q;
  const annualPct = rateUnit === 'year' ? q : q * 12;
  const mr = monthlyPct / 100;
  let interest;
  if (type === 'compound') interest = p * (1 + mr) ** per.months * (1 + (mr * per.remDays) / 30) - p;
  else if (rateUnit === 'year') interest = (p * annualPct / 100 * per.days) / 365;
  else interest = p * mr * (per.months + per.remDays / 30);
  const perYear = (p * annualPct) / 100; const perMonth = (p * monthlyPct) / 100;
  const perDay = rateUnit === 'year' ? perYear / 365 : perMonth / 30;
  return {
    ...per, monthlyPct: Math.round(monthlyPct * 1e6) / 1e6, annualPct: Math.round(annualPct * 1e6) / 1e6,
    perYear: r2(perYear), perMonth: r2(perMonth), perDay: r2(perDay), interest: r2(interest), payable: r2(p + interest),
    effectiveAnnualPct: type === 'compound' ? compoundedAnnual(monthlyPct) : Math.round(annualPct * 100) / 100,
  };
}

/**
 * One line of plain words as text. A line is a list of pieces: a string (fixed words, translated by `say`), { m: rupees }
 * (written by `money`) or { t: text } (left as it is). Used by Lent & Borrowed, Loan EMI and the Interest Calculator.
 */
export function plainText(line, { say = (s) => s, money = (n) => `₹${Math.round(n * 100) / 100 >= 0 ? (Math.round(n * 100) / 100).toLocaleString('en-IN') : n}` } = {}) {
  return line.map((x) => (typeof x === 'string' ? say(x) : x.m != null ? money(x.m) : x.t)).join(' ')
    .replace(/ ([.:,])/g, '$1').replace(/\( /g, '(').replace(/ \)/g, ')');
}

/**
 * Whether a label + value line should stack (label on top, value below) instead of sitting side by side, so neither
 * side is squeezed into a column of single letters. `scale` is the app text size (t.fs(100) / 100).
 */
export function stacksLine(label, value, scale = 1) {
  const l = String(label || '').length; const v = String(value || '').length;
  return v * scale > 16 || (l + v) * scale > 44;
}
