/**
 * Daily Expenses, main category Savings: the categories offered are only savings and investment ones, and an investment
 * category (Stocks, Mutual Fund, SIP, FD...) opens the Investment tracker to fill the rest; saving it there records both
 * the investment and, through its link (src/links.js), the Daily Expenses entry under Savings.
 * Pure, tested (tests/suites/savings-categories.mjs).
 */
import { SOURCES } from './optionSources';
import { withIcon } from './categoryIcons';

/** Offered under Savings even before anyone has used them. */
export const SAVINGS_CATEGORIES = ['Investment', 'Stocks', 'Mutual Fund', 'SIP', 'Fixed Deposit', 'Recurring Deposit', 'PPF', 'NPS', 'Gold', 'Emergency fund', 'Savings account'];
const SAVINGS_WORD = /saving|invest|stock|share|mutual|\bsip\b|\betf\b|fund|deposit|\bfd\b|\brd\b|\bppf\b|\bnps\b|\bepf\b|gold|bond|chit/i;
export const isSavingsCategory = (name) => SAVINGS_WORD.test(String(name || ''));

/** The investment tracker's asset type and entry type for a category, or null when it is plain saving (opens nothing). */
const INVEST = {
  investment: { assetType: null, txnType: 'Buy' }, stocks: { assetType: 'Stock', txnType: 'Buy' }, 'mutual fund': { assetType: 'Mutual Fund', txnType: 'Buy' },
  sip: { assetType: 'Mutual Fund', txnType: 'SIP' }, 'fixed deposit': { assetType: 'Fixed Deposit', txnType: 'Buy' }, 'recurring deposit': { assetType: 'Fixed Deposit', txnType: 'SIP' },
  ppf: { assetType: 'PPF', txnType: 'Buy' }, nps: { assetType: 'NPS', txnType: 'Buy' }, gold: { assetType: 'Gold', txnType: 'Buy' },
};
export function investTarget(category) {
  const k = String(category || '').trim().toLowerCase();
  if (!k) return null;
  if (INVEST[k]) return INVEST[k];
  // A category the person made: one that sounds like buying something is an investment; "savings", "emergency fund" are not.
  return /invest|stock|share|mutual|\bsip\b|\betf\b|bond/i.test(k) ? { assetType: null, txnType: 'Buy' } : null;
}

/** The Category list under Savings: the savings ones of the person's spend categories, then the built-in ones not there yet. */
export const savingsCategorySource = {
  ...SOURCES.spendCategory,
  id: 'savingsCategory',
  read: (db) => {
    const own = SOURCES.spendCategory.read(db).filter((o) => isSavingsCategory(o.value));
    const have = new Set(own.map((o) => String(o.value).toLowerCase()));
    return [...own, ...SAVINGS_CATEGORIES.filter((c) => !have.has(c.toLowerCase())).map((c) => ({ value: c, label: withIcon(c) }))];
  },
};

/** The Investment tracker's form, prefilled from the expense form ("Investment" alone takes the tracker's first asset type). */
export function investmentDraftFrom({ amount, at, account, main, category, note, party } = {}, assetTypes = []) {
  const target = investTarget(category) || { assetType: null, txnType: 'Buy' };
  // A type the tracker does not list yet (Stock, NPS) is used as it is: saving the entry adds it to the tracker's list.
  const assetType = target.assetType || assetTypes[0] || 'Mutual Fund';
  return {
    at: at || new Date().toISOString(), assetType, assetName: '', txnType: target.txnType, amount: amount ? String(amount) : '', units: '', currentPrice: '',
    note: [String(party || '').trim(), String(note || '').trim()].filter(Boolean).join(' · '), account: account || null,
    expense: { main: main || 'Savings', category: category || 'Investment' },
  };
}
