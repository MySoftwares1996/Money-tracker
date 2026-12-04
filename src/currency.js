/**
 * The money symbol shown in the main places (Daily Expenses, Bills, Lent & Borrowed, Interest, the morning brief and the home tiles). Rupees by
 * default; a person living elsewhere can pick another in Settings. It changes the symbol and the way big numbers are grouped, not the amounts: nothing
 * is converted. Bank messages, UPI, EPFO and the PDF reports stay in rupees. Pure (tested); App.js sets it from Settings.
 */
export const CURRENCIES = [
  { symbol: '₹', label: 'Indian rupee ₹', locale: 'en-IN' },
  { symbol: '$', label: 'Dollar $', locale: 'en-US' },
  { symbol: '£', label: 'Pound £', locale: 'en-GB' },
  { symbol: '€', label: 'Euro €', locale: 'en-IE' },
  { symbol: 'AED ', label: 'Dirham AED', locale: 'en-US' },
  { symbol: 'SAR ', label: 'Riyal SAR', locale: 'en-US' },
  { symbol: 'S$', label: 'Singapore dollar S$', locale: 'en-US' },
  { symbol: 'A$', label: 'Australian dollar A$', locale: 'en-AU' },
  { symbol: 'C$', label: 'Canadian dollar C$', locale: 'en-CA' },
];

const current = { symbol: '₹', locale: 'en-IN' };

/** Chooses the symbol (an unknown one falls back to rupees). */
export function setCurrency(symbol) {
  const c = CURRENCIES.find((x) => x.symbol === symbol) || CURRENCIES[0];
  current.symbol = c.symbol; current.locale = c.locale;
}
export const currencySymbol = () => current.symbol;

/** "₹1,749" / "$1,749.50": the symbol, then the number grouped the local way. */
export const formatMoney = (n, { maxDecimals = 2, minDecimals = 0 } = {}) => `${current.symbol}${Math.abs(Number(n) || 0).toLocaleString(current.locale, { minimumFractionDigits: minDecimals, maximumFractionDigits: maxDecimals })}`;
