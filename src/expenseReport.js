/**
 * A month of Daily Expenses as a one-or-two page PDF to keep or share: totals, budget, spending by category and by
 * main category, the biggest payees and payments, money lent and borrowed, and the change from last month.
 *
 * monthReport() works the figures out (pure, tested); reportPdfBase64() lays them out with pdf-lib's built-in
 * Helvetica, which has no ₹ sign or Indian scripts, so amounts are written "Rs 1,234" and any letter the font
 * cannot draw becomes "?".
 */
import { ownAmount } from './ownShare';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { compareMonths } from './expenseInsights';
import { loansSummary } from './expenseSmart';

const round2 = (n) => Math.round(n * 100) / 100;
const mkOf = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

function group(rows, keyOf) {
  const m = new Map();
  for (const x of rows) { const k = keyOf(x) || 'Uncategorised'; m.set(k, (m.get(k) || 0) + (ownAmount(x) || 0)); }
  return [...m.entries()].map(([label, amount]) => ({ label, amount: round2(amount) })).filter((r) => r.amount > 0).sort((a, b) => b.amount - a.amount);
}

/** The figures for month `mk` ("2026-10") from the app's expenses data. */
export function monthReport(expenses = {}, mk, now = new Date()) {
  const txns = (expenses.txns || []).filter((x) => !x.needsReview && mkOf(x.at) === mk);
  const spends = txns.filter((x) => x.type === 'spend' && x.isExpense !== false);
  const spent = round2(spends.reduce((s, x) => s + (ownAmount(x) || 0), 0));
  const earned = round2(txns.filter((x) => x.type === 'income').reduce((s, x) => s + (Number(x.amount) || 0), 0));
  const budget = Number(expenses.budgets?.[mk]) || 0;
  const [y, m] = mk.split('-').map(Number);
  const daysIn = new Date(y, m, 0).getDate();
  const isNow = mkOf(now.toISOString()) === mk;
  const days = isNow ? now.getDate() : daysIn;
  const cmp = compareMonths(expenses.txns || [], mk, 'category', 2);
  return {
    mk, spent, earned, budget, net: round2(earned - spent), entries: spends.length,
    perDay: days ? round2(spent / days) : 0, daysCounted: days, partial: isNow,
    byCategory: group(spends, (x) => x.category),
    byMain: group(spends, (x) => x.main || 'No main category'),
    topPayees: group(spends.filter((x) => Number(x.amount) > 0), (x) => x.party || 'Unknown').slice(0, 5),
    biggest: spends.filter((x) => ownAmount(x) > 0).sort((a, b) => b.amount - a.amount).slice(0, 5).map((x) => ({ party: x.party || 'Unknown', category: x.category || '', amount: round2(ownAmount(x)), at: x.at })),
    vsLastMonth: cmp.rows.slice(0, 8).map((r) => ({ label: r.label, last: round2(r.values[0]), now: round2(r.values[1]), change: round2(r.change) })),
    lastMonthSpent: round2(cmp.totals[0] || 0),
    loans: loansSummary(expenses.loans || [], now),
  };
}

const money = (n) => `${n < 0 ? '-' : ''}Rs ${Math.abs(Math.round(n)).toLocaleString('en-IN')}`;
const monthName = (mk) => { const [y, m] = mk.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }); };
// Helvetica (WinAnsi) draws Latin-1 only; anything else would make pdf-lib throw.
const safe = (s) => String(s ?? '').replace(/₹/g, 'Rs ').replace(/[^\x20-\x7E -ÿ]/g, '?');

/** The report as a base64 PDF. */
export async function reportPdfBase64(r, { title = 'Money Hub · Expenses' } = {}) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28; const H = 841.89; const M = 40;
  let page = doc.addPage([W, H]);
  let y = H - M;
  const ink = rgb(0.12, 0.12, 0.16); const dim = rgb(0.42, 0.42, 0.48); const accent = rgb(0.2, 0.32, 0.8); const bad = rgb(0.75, 0.2, 0.2); const good = rgb(0.1, 0.55, 0.3);
  const need = (h) => { if (y - h < M) { page = doc.addPage([W, H]); y = H - M; } };
  const text = (s, x, size = 10, f = font, color = ink) => page.drawText(safe(s), { x, y, size, font: f, color });
  const right = (s, xr, size = 10, f = font, color = ink) => { const t = safe(s); page.drawText(t, { x: xr - f.widthOfTextAtSize(t, size), y, size, font: f, color }); };
  const fit = (s, width, size = 10) => { let t = safe(s); if (font.widthOfTextAtSize(t, size) <= width) return t; while (t.length > 1 && font.widthOfTextAtSize(`${t}...`, size) > width) t = t.slice(0, -1); return `${t}...`; };
  const heading = (s) => { need(34); y -= 14; text(s, M, 13, bold, accent); y -= 18; };
  const row = (cols) => { need(16); cols.forEach(([s, x, opts = {}]) => (opts.right ? right(s, x, opts.size || 10, opts.bold ? bold : font, opts.color || ink) : text(s, x, opts.size || 10, opts.bold ? bold : font, opts.color || ink))); y -= 15; };

  text(title, M, 20, bold); y -= 24;
  text(`${monthName(r.mk)}${r.partial ? ` (to ${r.daysCounted} ${monthName(r.mk).split(' ')[0]})` : ''}`, M, 12, font, dim); y -= 26;

  // Summary tiles as label / value pairs.
  const tiles = [
    ['Spent', money(r.spent), r.budget && r.spent > r.budget ? bad : ink],
    ['Received', money(r.earned), good],
    ['Budget', r.budget ? money(r.budget) : 'Not set', ink],
    ['Per day', money(r.perDay), ink],
  ];
  const tw = (W - 2 * M) / tiles.length;
  tiles.forEach(([l, v, c], i) => { page.drawText(safe(l), { x: M + i * tw, y, size: 9, font, color: dim }); page.drawText(safe(v), { x: M + i * tw, y: y - 16, size: 14, font: bold, color: c }); });
  y -= 40;
  const diff = r.spent - r.lastMonthSpent;
  text(`${r.entries} payments. ${r.lastMonthSpent ? `${money(Math.abs(diff))} ${diff >= 0 ? 'more' : 'less'} than last month (${money(r.lastMonthSpent)}).` : ''}${r.budget ? ` ${r.spent > r.budget ? `${money(r.spent - r.budget)} over budget.` : `${money(r.budget - r.spent)} of the budget left.`}` : ''}`, M, 10, font, dim);
  y -= 8;

  const table = (rows, total) => rows.forEach((x) => {
    const pct = total > 0 ? Math.round((x.amount / total) * 100) : 0;
    need(16);
    text(fit(x.label, 250), M, 10);
    page.drawRectangle({ x: M + 260, y: y - 1, width: Math.max(1, 150 * (pct / 100)), height: 8, color: rgb(0.78, 0.82, 0.96) });
    right(`${pct}%`, M + 450, 9, font, dim);
    right(money(x.amount), W - M, 10, bold);
    y -= 15;
  });

  heading('Where it went - by category'); table(r.byCategory.slice(0, 14), r.spent);
  if (r.byMain.length > 1 || (r.byMain[0] && r.byMain[0].label !== 'No main category')) { heading('Needs, wants and savings'); table(r.byMain, r.spent); }
  if (r.topPayees.length) { heading('Top payees'); table(r.topPayees, r.spent); }
  if (r.biggest.length) {
    heading('Biggest payments');
    r.biggest.forEach((b) => row([[new Date(b.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), M, { color: dim }], [fit(b.party, 220), M + 60], [fit(b.category, 140), M + 290, { color: dim }], [money(b.amount), W - M, { right: true, bold: true }]]));
  }
  if (r.vsLastMonth.length) {
    heading('Compared with last month');
    row([['Category', M, { color: dim, size: 9 }], ['Last month', M + 330, { right: true, color: dim, size: 9 }], ['This month', M + 430, { right: true, color: dim, size: 9 }], ['Change', W - M, { right: true, color: dim, size: 9 }]]);
    r.vsLastMonth.forEach((c) => row([[fit(c.label, 240), M], [money(c.last), M + 330, { right: true }], [money(c.now), M + 430, { right: true }], [`${c.change > 0 ? '+' : ''}${money(c.change)}`, W - M, { right: true, bold: true, color: c.change > 0 ? bad : good }]]));
  }
  if (r.loans.open.length) {
    heading('Lent and borrowed');
    text(`Others owe you ${money(r.loans.owedToYou)} · you owe ${money(r.loans.youOwe)}`, M, 10, font, dim); y -= 16;
    r.loans.open.slice(0, 10).forEach((l) => row([[fit(l.person, 220), M], [l.direction === 'lent' ? 'owes you' : 'you owe', M + 260, { color: dim }], [money(l.left), W - M, { right: true, bold: true, color: l.direction === 'lent' ? good : bad }]]));
  }
  y -= 10; need(14);
  text(`Made with Monthly Expenses on ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}.`, M, 8, font, dim);
  return doc.saveAsBase64();
}
