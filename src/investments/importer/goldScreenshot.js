'use strict';
/*
 * Reads a gold or silver holding from a screenshot of its form or details page (name, weights, price, whose, kept where, HUID, note).
 * The text comes from on-device OCR as [{ text, frame }]. Each label's value is the text under it (side-by-side labels such as
 * "Whose" and "Kept where" are told apart by their columns). The weight's unit is read from its label ("... in grams / tola / pavan / troy oz")
 * and converted to grams. A form screenshot cannot say which Metal, "What is it" and Purity chips are chosen (the chosen one differs only in
 * colour), so those get the usual values (Gold, Jewellery, 22K) and a note asks the user to check them; a details page that says them in
 * words (for example "Gold - 22K (916)") is read as written.
 */
const GRAMS_PER = { g: 1, tola: 11.6638, pavan: 8, oz: 31.1035 };
const round3 = (n) => Math.round(n * 1000) / 1000;

const LABELS = [
  ['name', /^name\b/i],
  ['gross', /^gross weight\b/i],
  ['net', /^net weight\b/i],
  ['price', /^(price paid|total (cost|paid)|purchase (cost|price))\b/i],
  ['whose', /^whose\b/i],
  ['kept', /^(kept where|kept at|location)\b/i],
  ['huid', /^(hallmark|huid)\b/i],
  ['note', /^notes?\b/i],
];
const CHIP_TEXT = /^(gold|silver|jewellery|jewelry|coin|bar|digital gold|gold bond \(sgb\)|other|24k \(99\.9\)|22k|18k|14k|g|tola|pavan|troy oz|metal|what is it|purity|weights in|stones and others.*|weight in tola or pavan.*|1 tola.*|1 pavan.*|save|mark as sold|delete|close|edit holding)$/i;

function boxOf(l) {
  const f = l.frame || {};
  const left = Number(f.left); const top = Number(f.top);
  const w = f.width !== undefined ? Number(f.width) : Number(f.right) - left;
  const h = f.height !== undefined ? Number(f.height) : Number(f.bottom) - top;
  return [left, top, w, h].every(Number.isFinite) ? { left, top, right: left + w, bottom: top + h, cx: left + w / 2, cy: top + h / 2 } : null;
}

function numberIn(text) {
  const m = String(text || '').replace(/[₹,\s]/g, '').match(/\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

function unitOf(label) {
  if (/tola/i.test(label)) return 'tola';
  if (/pavan/i.test(label)) return 'pavan';
  if (/troy|ounce|\boz\b/i.test(label)) return 'oz';
  return 'g';
}

/** True when the text looks like this kind of page (used to choose this reader when no kind was asked for). */
function looksLikeMetal(input) {
  const text = (input || []).map((l) => (typeof l === 'string' ? l : l.text)).join('\n');
  const hits = [/gross weight/i, /net weight/i, /\bpurity\b/i, /hallmark|huid/i, /\b(jewellery|jewelry)\b/i, /\b(tola|pavan)\b/i].filter((re) => re.test(text)).length;
  return hits >= 3;
}

function analyzeMetalScreenshot(input) {
  const lines = (input || []).map((l) => (typeof l === 'string' ? { text: l } : l)).filter((l) => l && String(l.text || '').trim())
    .map((l) => ({ text: String(l.text).replace(/\s+/g, ' ').trim(), box: boxOf(l), frame: l.frame }));
  const placed = lines.every((l) => l.box);
  if (placed) lines.sort((a, b) => a.box.top - b.box.top || a.box.left - b.box.left);
  const labelOf = (text) => { const hit = LABELS.find(([, re]) => re.test(text)); return hit ? hit[0] : null; };
  const labels = lines.map((l, i) => ({ i, key: labelOf(l.text) })).filter((x) => x.key);

  const valueOf = (key) => {
    const lab = labels.find((x) => x.key === key);
    if (!lab) return null;
    const L = lines[lab.i];
    // The text after the colon or dash on the same line ("Name: K P Haram") wins.
    const same = L.text.match(/[:\-–]\s*(.+)$/);
    if (same && !/\(.*\)$/.test(L.text.slice(0, same.index))) { const v = same[1].trim(); if (v && !CHIP_TEXT.test(v)) return v; }
    for (let j = lab.i + 1; j < lines.length; j++) {
      const c = lines[j];
      if (labelOf(c.text)) {
        // A label on the same row (side by side) does not end the search; one lower down does.
        if (!(placed && L.box && c.box && Math.abs(c.box.top - L.box.top) < Math.max(8, L.box.bottom - L.box.top))) break;
        continue;
      }
      if (CHIP_TEXT.test(c.text)) continue;
      if (placed && L.box && c.box) {
        if (c.box.top - L.box.bottom > (L.box.bottom - L.box.top) * 4.5) break;        // too far below: this label has no value
        const sib = labels.find((x) => x.i !== lab.i && lines[x.i].box && Math.abs(lines[x.i].box.top - L.box.top) < Math.max(8, L.box.bottom - L.box.top));
        if (sib) {
          const sibLeft = lines[sib.i].box.left;
          const mine = L.box.left < sibLeft;
          if (mine ? c.box.cx >= sibLeft : c.box.cx < L.box.left - 10) continue;      // the other column's value
        }
      }
      return c.text;
    }
    return null;
  };

  const all = lines.map((l) => l.text).join('\n');
  const isForm = /\bpurity\b/i.test(all) && /\b(jewellery|jewelry)\b/i.test(all) && /\bcoin\b/i.test(all);
  const warnings = [];
  const checks = [];
  const missing = [];

  const grossLabel = (lines[(labels.find((x) => x.key === 'gross') || {}).i] || {}).text || '';
  const netLabel = (lines[(labels.find((x) => x.key === 'net') || {}).i] || {}).text || '';
  const toG = (v, label) => (v == null ? null : round3(v * GRAMS_PER[unitOf(label)]));
  const gross = toG(numberIn(valueOf('gross')), grossLabel);
  const net = toG(numberIn(valueOf('net')), netLabel);
  const price = numberIn(valueOf('price'));
  const name = valueOf('name');
  const whose = valueOf('whose');
  const kept = valueOf('kept');
  const huid = valueOf('huid');
  const note = valueOf('note');

  // Metal, form and purity.
  let metal = 'Gold'; let form = 'Jewellery'; let purity = '22K (916)';
  if (isForm) {
    if (name && /silver/i.test(name)) { metal = 'Silver'; purity = ''; }
    warnings.push('A form screenshot does not show which Metal, What is it and Purity are chosen, so Gold, Jewellery and 22K were put in. Check them against your screenshot.');
  } else {
    metal = /platinum/i.test(all) ? 'Platinum' : /silver/i.test(all) && !/gold/i.test(all) ? 'Silver' : 'Gold';
    form = /\bsgb\b|sovereign/i.test(all) ? 'Sovereign Gold Bond (SGB)' : /digital/i.test(all) ? 'Digital gold' : /\bcoin\b|\bbar\b/i.test(all) ? 'Coin / Bar' : /\bjewel/i.test(all) ? 'Jewellery' : '';
    purity = /\b24\s?k\b|\b999\b|fine/i.test(all) ? 'Fine (24K / 999)' : /\b22\s?k\b|916/i.test(all) ? '22K (916)' : /\b18\s?k\b|750/i.test(all) ? '18K (750)' : /\b14\s?k\b|585/i.test(all) ? '14K (585)' : /925|sterling/i.test(all) ? 'Sterling silver (925)' : '';
    if (!purity) warnings.push('The purity was not on the screenshot. Choose it.');
  }

  if (!name) missing.push('name');
  if (!(net > 0) && !(gross > 0)) missing.push('weight');

  if (net > 0 && gross > 0) checks.push({ id: 'net-gross', ok: net <= gross + 0.001, text: net <= gross + 0.001 ? `Net weight ${net} g is not above gross weight ${gross} g` : `Net weight ${net} g is above gross weight ${gross} g` });
  const stones = all.match(/stones and others:?\s*([\d.]+)/i);
  if (stones && net > 0 && gross > 0) {
    const s = Number(stones[1]);
    const ok = Math.abs(gross - net - s) < 0.06;
    checks.push({ id: 'stones', ok, text: ok ? `Gross ${gross} g − net ${net} g = stones ${s} g` : `Gross ${gross} g − net ${net} g is not the stones weight ${s} g shown` });
  }
  if (whose && /(\.\.\.|…)$/.test(whose)) warnings.push(`"Whose" was cut short on the screenshot (${whose}). Complete it in the notes.`);
  if (unitOf(grossLabel) !== 'g') warnings.push(`Weights were in ${unitOf(grossLabel)} and were converted to grams.`);
  checks.filter((c) => !c.ok).forEach((c) => warnings.push(c.text));

  const passed = checks.filter((c) => c.ok).length;
  const failed = checks.length - passed;
  const confidence = failed > 0 ? 'review' : passed >= 2 && !isForm ? 'verified' : 'low';

  const noteText = [whose ? `Whose: ${whose}` : '', huid ? `HUID: ${huid}` : '', note || ''].filter(Boolean).join(' · ');
  return {
    rows: lines.map((l) => l.text),
    ok: missing.length === 0,
    missing,
    fields: { name, metal, form, purity, gross, net, price, kept, noteText },
    checks, warnings, confidence,
  };
}

/** The Gold & Silver form values for a reading. */
function toMetalHolding(analysis) {
  const f = analysis.fields;
  const out = { description: f.name || '', metal: f.metal, form: f.form, purity: f.purity };
  if (f.gross > 0) out.grossWeight = f.gross;
  if (f.net > 0) out.netWeight = f.net;
  if (f.price > 0) out.purchasePrice = f.price;
  if (f.kept) out.location = f.kept;
  if (f.noteText) out.notes = f.noteText;
  return out;
}

module.exports = { analyzeMetalScreenshot, toMetalHolding, looksLikeMetal };
