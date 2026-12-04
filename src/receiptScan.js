/**
 * A shop bill photo, read on the phone (NativeTools.recognizeText), turned into a payment: the shop, the total, and
 * its items grouped into a split by category (expenseSmart.guessCategory). Pure, so it is tested.
 *
 * Text recognition returns lines with their boxes, but a bill's item name and its amount are often read as separate
 * lines side by side; lines whose vertical middles are close are joined into one row, left to right, first.
 */
import { guessCategory } from './expenseSmart';

const round2 = (n) => Math.round(n * 100) / 100;
const AMOUNT_AT_END = /(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+\.\d{1,2}|\d+)\s*$/i;
const TOTAL_WORDS = /\b(grand total|net total|total amount|net amount|amount payable|bill amount|net payable|to pay|total)\b/i;
const PAYABLE_WORDS = /\b(grand total|net amount|amount payable|net payable|bill amount|to pay)\b/i;
const NOT_ITEM = /\b(sub ?total|total|grand total|net amount|amount payable|net payable|bill amount|to pay|gst|cgst|sgst|igst|vat|tax|cess|discount|savings|you saved|round(?:ing)? ?off|change|cash|card|upi|paid|balance|tender|mrp total|qty|items?:|invoice|bill no|date|time|phone|ph\b|mob|gstin|fssai|cashier|thank)\b/i;

/** OCR lines ({ t, l, tp, r, b }) joined into rows of text, top to bottom. */
export function ocrRows(lines = []) {
  const items = lines.filter((x) => x && String(x.t || '').trim()).map((x) => ({ ...x, mid: ((x.tp ?? 0) + (x.b ?? 0)) / 2, h: Math.max(1, (x.b ?? 0) - (x.tp ?? 0)) }));
  items.sort((a, b) => a.mid - b.mid);
  const rows = [];
  for (const it of items) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row.mid - it.mid) < Math.min(row.h, it.h) * 0.6) { row.parts.push(it); row.mid = (row.mid + it.mid) / 2; }
    else rows.push({ mid: it.mid, h: it.h, parts: [it] });
  }
  return rows.map((r) => r.parts.sort((a, b) => (a.l ?? 0) - (b.l ?? 0)).map((p) => String(p.t).trim()).join(' '));
}

const amountOf = (text) => {
  const m = String(text).match(AMOUNT_AT_END);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};

/**
 * { shop, total, items: [{ name, amount }] } from a bill's rows. The total is the largest "Net amount / Amount
 * payable / Grand total" figure, else the largest plain "Total" (never an MRP total); without one it is the items' sum. Item rows are text ending in an amount that is not a
 * tax, discount, payment or heading line; a quantity × rate before the amount is left in the name.
 */
export function parseReceipt(rows = []) {
  const clean = rows.map((r) => String(r || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  // "MRP Total" is the price before the shop's discount, not what was paid; "Net amount / Amount payable / Grand
  // total" beats a plain "Total", which may be the gross before discount.
  const totalRows = clean.filter((r) => TOTAL_WORDS.test(r) && !/\bsub ?total\b/i.test(r) && !/\bmrp\b/i.test(r));
  const payable = totalRows.filter((r) => PAYABLE_WORDS.test(r)).map(amountOf).filter(Boolean);
  const totals = payable.length ? payable : totalRows.map(amountOf).filter(Boolean);
  const items = [];
  for (const r of clean) {
    if (NOT_ITEM.test(r)) continue;
    const amt = amountOf(r);
    if (!amt) continue;
    const name = r.replace(AMOUNT_AT_END, '').replace(/[\s:*x×@-]+$/i, '').trim();
    if (!/[a-z]{2,}/i.test(name)) continue;          // a row of numbers only (qty / rate / amount headings)
    if (amt > 200000) continue;                       // a phone number or bill number read as an amount
    items.push({ name, amount: round2(amt) });
  }
  const itemSum = round2(items.reduce((s, i) => s + i.amount, 0));
  const total = totals.length ? Math.max(...totals) : itemSum;
  // The shop: the first line with letters that is not a heading like "TAX INVOICE".
  const shop = clean.find((r) => /[a-z]{3,}/i.test(r) && !/\b(tax invoice|invoice|bill|receipt|cash memo|gstin|welcome)\b/i.test(r)) || '';
  return { shop: shop.slice(0, 40), total: round2(total), items, itemSum };
}

/**
 * The bill's items grouped into split parts by category: [{ category, amount, items: [names] }], largest first, adding
 * up to `total` exactly - tax, discount or rounding (the total less the items) is added to the largest part. Items
 * whose category cannot be told go to `fallback` (your chosen category), or stay uncategorised.
 */
export function receiptToParts(receipt, categories = [], fallback = null) {
  const groups = new Map();
  for (const it of receipt.items || []) {
    const cat = guessCategory(it.name, categories) || fallback || null;
    const k = cat || '';
    const g = groups.get(k) || { category: cat, amount: 0, items: [] };
    g.amount = round2(g.amount + it.amount); g.items.push(it.name);
    groups.set(k, g);
  }
  const parts = [...groups.values()].sort((a, b) => b.amount - a.amount);
  if (!parts.length) return [];
  const diff = round2((receipt.total || 0) - parts.reduce((s, p) => s + p.amount, 0));
  if (diff) parts[0].amount = round2(Math.max(0, parts[0].amount + diff));
  return parts.filter((p) => p.amount > 0);
}
