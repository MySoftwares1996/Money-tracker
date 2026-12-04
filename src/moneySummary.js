/**
 * One month of money on a page: income, spending, saving, what went into investments, the portfolio today, loans
 * lent and borrowed. Works the figures out (pure, tested) and lays them out
 * with simplePdf.js.
 */
import { monthReport } from './expenseReport';
import { buildPositions, isBuy } from './investmentMath';
import { simplePdfBase64, rs } from './simplePdf';

const round2 = (n) => Math.round(n * 100) / 100;
const mkOf = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const monthName = (mk) => { const [y, m] = mk.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }); };

export function moneySummary(db = {}, mk, now = new Date()) {
  const rep = monthReport(db.expenses || {}, mk, now);
  const inv = db.investments || {};
  const month = (inv.txns || []).filter((x) => mkOf(x.at) === mk);
  const bought = round2(month.filter(isBuy).reduce((s, x) => s + (Number(x.amount) || 0), 0));
  const sold = round2(month.filter((x) => x.txnType === 'Sell').reduce((s, x) => s + (Number(x.amount) || 0), 0));
  const pos = buildPositions(inv.txns || [], inv.marketData || {}, now);
  const saved = round2(rep.earned - rep.spent);
  return {
    mk, rep, earned: rep.earned, spent: rep.spent, saved, savingRate: rep.earned > 0 ? Math.round((saved / rep.earned) * 100) : null,
    bought, sold, invested: round2(pos.totals.invested), value: round2(pos.totals.value), unrealized: round2(pos.totals.unrealized), holdings: pos.holdings.length,
    loans: rep.loans,
  };
}

export async function moneySummaryPdf(db, mk, now = new Date()) {
  const s = moneySummary(db, mk, now);
  const sections = [];
  if (s.rep.byCategory.length) sections.push({ heading: 'Where the money went', rows: s.rep.byCategory.slice(0, 6).map((c) => [c.label, rs(c.amount)]) });
  sections.push({
    heading: 'Investments',
    rows: [
      ['Put in this month', rs(s.bought)], ['Taken out this month', rs(s.sold)],
      [`Portfolio today (${s.holdings} holdings)`, rs(s.value)], ['Invested in total', rs(s.invested)],
      ['Profit or loss so far', rs(s.unrealized), s.unrealized >= 0 ? 'good' : 'bad'],
    ],
  });
  if (s.loans.open.length) {
    sections.push({ heading: 'Lent and borrowed', rows: [['Others owe you', rs(s.loans.owedToYou), 'good'], ['You owe others', rs(s.loans.youOwe), s.loans.youOwe ? 'bad' : undefined], ...s.loans.open.slice(0, 6).map((l) => [`${l.person} (${l.direction === 'lent' ? 'owes you' : 'you owe'})`, rs(l.left)])] });
  }
  const base64 = await simplePdfBase64({
    title: 'Monthly money summary',
    subtitle: monthName(s.mk),
    tiles: [['Income', rs(s.earned), 'good'], ['Spent', rs(s.spent)], [s.saved >= 0 ? 'Saved' : 'Overspent', rs(Math.abs(s.saved)), s.saved >= 0 ? 'good' : 'bad'], ['Invested', rs(s.bought)]],
    sections,
    footer: `${s.savingRate != null ? `Saving rate ${s.savingRate}%. ` : ''}Made with Monthly Expenses on ${now.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}.`,
  });
  return { base64, summary: s };
}
