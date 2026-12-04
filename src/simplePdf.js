/**
 * A small report layout for one- or two-page PDFs: a title, a row of figures, then sections of lines, label/value rows
 * or a table, an optional QR code and a footer.
 *
 * Letters: the bundled Noto fonts (see shopPdfFonts.js) print English with the ₹ sign, Telugu and Hindi. Each line is
 * split into runs by script and every run is drawn with its own font; fontkit joins Telugu and Devanagari letters into
 * their proper conjuncts. A letter no bundled font has (Tamil, an emoji) prints as "?". When the fonts cannot be read at
 * all, the PDF falls back to pdf-lib's built-in Helvetica, as before: amounts as "Rs 1,234" and Indian scripts as "?".
 */
import 'regenerator-runtime/runtime.js';     // fontkit's Indic shaping uses it as a global
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { loadPdfFonts } from './shopPdfFonts';
import { quiet } from './errorLog';
import { qrMatrix, qrRuns } from './shopQr';

const safe = (s) => String(s ?? '').replace(/₹/g, 'Rs ').replace(/[^\x20-\x7E -ÿ]/g, '?');
export const rs = (n) => `${n < 0 ? '-' : ''}Rs ${Math.abs(Math.round(Number(n) || 0)).toLocaleString('en-IN')}`;

/** Which script a character belongs to: 'te' (Telugu), 'hi' (Devanagari), 'mark' (a joiner that sticks to its neighbours) or 'latin'. */
export function scriptOf(cp) {
  if (cp >= 0x0C00 && cp <= 0x0C7F) return 'te';
  if ((cp >= 0x0900 && cp <= 0x097F) || (cp >= 0xA8E0 && cp <= 0xA8FF) || (cp >= 0x1CD0 && cp <= 0x1CFF)) return 'hi';
  if (cp === 0x200C || cp === 0x200D || cp === 0x25CC) return 'mark';
  return 'latin';
}
const neutral = (cp) => cp < 0x80 && !((cp >= 65 && cp <= 90) || (cp >= 97 && cp <= 122));   // space, digits, punctuation

/** The scripts other than Latin that some text uses, so only those fonts are read. */
export function scriptsIn(text) {
  const out = new Set();
  for (const ch of String(text ?? '')) { const s = scriptOf(ch.codePointAt(0)); if (s === 'te' || s === 'hi') out.add(s); }
  return [...out];
}

/**
 * A line split into runs of one script each: [{ script, text }]. `has(script, codePoint)` says whether that script's font
 * has the letter. Spaces, digits and punctuation stay in the run they are in when its font has them, so a Telugu phrase
 * is one run; a letter no font has becomes "?" in a Latin run.
 */
export function splitRuns(text, has = () => true) {
  const runs = [];
  const push = (script, ch) => { const last = runs[runs.length - 1]; if (last && last.script === script) last.text += ch; else runs.push({ script, text: ch }); };
  for (const ch of String(text ?? '')) {
    const cp = ch.codePointAt(0);
    const sc = scriptOf(cp);
    const cur = runs[runs.length - 1]?.script;
    if (sc === 'mark') { if (cur && cur !== 'latin') push(cur, ch); continue; }      // a joiner only matters inside Indic text
    if (neutral(cp) && cur && cur !== 'latin' && has(cur, cp)) { push(cur, ch); continue; }
    if (has(sc, cp)) { push(sc, ch); continue; }
    const other = ['latin', 'te', 'hi'].find((x) => x !== sc && has(x, cp));
    if (other) push(other, ch); else push('latin', '?');
  }
  return runs;
}

// The positioning features are left out: pdf-lib draws glyphs by their advance widths only, and fontkit 1.x stops on
// some Noto mark-anchor tables. Letter joining (the substitution features) is kept.
export const FEATURES = { kern: false, mark: false, mkmk: false, dist: false, abvm: false, blwm: false, curs: false };

/**
 * { title, subtitle, tiles: [[label, value, tone?]], sections: [{ heading, lines?: [str], rows?: [[label, value, tone?]],
 *   table?: { head: [str], rows: [[str]], widths?: [fraction], align?: ['l' | 'r'] } }], qr?: { text, caption }, footer }
 * tone: 'good' | 'bad' | undefined. Returns base64.
 * opts.fonts: the fonts to use ({ latin: { regular, bold }, te?, hi? } as bytes or base64), a function that returns them,
 * or null for Helvetica only. Left out, the bundled fonts are read (shopPdfFonts.js).
 */
export async function simplePdfBase64(spec, opts = {}) {
  let fontSet = null;
  try {
    const want = scriptsIn(JSON.stringify(spec));
    const given = 'fonts' in opts ? opts.fonts : loadPdfFonts;
    fontSet = typeof given === 'function' ? await given(want) : given;
  } catch (e) { quiet('simplePdf')(e); fontSet = null; }       // a PDF in Helvetica is better than none
  if (!fontSet) return buildPdf(spec, null);
  // A font that reads but cannot be embedded, laid out or saved (a damaged file, a table fontkit stops on) fails the
  // whole build, not just the embed: the PDF is then made again in Helvetica.
  try { return await buildPdf(spec, fontSet); }
  catch (e) { quiet('simplePdf')(e); return buildPdf(spec, null); }
}

async function buildPdf(spec, fontSet) {
  const { title, subtitle = '', tiles = [], sections = [], footer = '', qr = null } = spec;
  const doc = await PDFDocument.create();
  const faces = {};          // script -> { regular, bold, chars }
  if (fontSet?.latin) {
    doc.registerFontkit(fontkit);
    for (const sc of ['latin', 'te', 'hi']) {
      if (!fontSet[sc]) continue;
      const regular = await doc.embedFont(fontSet[sc].regular, { subset: true, features: FEATURES });
      const bold = fontSet[sc].bold ? await doc.embedFont(fontSet[sc].bold, { subset: true, features: FEATURES }) : regular;
      faces[sc] = { regular, bold, chars: new Set(regular.getCharacterSet()) };
    }
  }
  const custom = !!faces.latin;
  const helv = custom ? null : { regular: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) };
  const has = (sc, cp) => !!faces[sc]?.chars.has(cp);
  /** [{ font, text }] for a string, ready to measure and draw. */
  const runsOf = (s, b) => (custom
    ? splitRuns(String(s ?? ''), has).map((r) => ({ font: b ? faces[r.script].bold : faces[r.script].regular, text: r.text }))
    : [{ font: b ? helv.bold : helv.regular, text: safe(s) }]);
  const widthOf = (s, size = 10, b = false) => runsOf(s, b).reduce((n, r) => n + r.font.widthOfTextAtSize(r.text, size), 0);

  const W = 595.28; const H = 841.89; const M = 40;
  const ink = rgb(0.12, 0.12, 0.16); const dim = rgb(0.42, 0.42, 0.48); const accent = rgb(0.2, 0.32, 0.8); const bad = rgb(0.75, 0.2, 0.2); const good = rgb(0.1, 0.55, 0.3);
  const col = (tone) => (tone === 'bad' ? bad : tone === 'good' ? good : ink);
  let page = doc.addPage([W, H]); let y = H - M;
  const need = (h) => { if (y - h < M) { page = doc.addPage([W, H]); y = H - M; } };
  const drawAt = (s, x, yy, size, b, color) => { let cx = x; for (const r of runsOf(s, b)) { if (r.text) page.drawText(r.text, { x: cx, y: yy, size, font: r.font, color }); cx += r.font.widthOfTextAtSize(r.text, size); } };
  const text = (s, x, size = 10, b = false, color = ink) => drawAt(s, x, y, size, b, color);
  const right = (s, xr, size = 10, b = false, color = ink) => drawAt(s, xr - widthOf(s, size, b), y, size, b, color);
  const fit = (s, width, size = 10, b = false) => {
    let t = String(s ?? '');
    if (widthOf(t, size, b) <= width) return t;
    const chars = [...t];
    while (chars.length > 1 && widthOf(`${chars.join('')}...`, size, b) > width) chars.pop();
    return `${chars.join('')}...`;
  };
  const wrap = (s, width, size = 10, b = false) => {
    const out = [];
    for (const para of String(s ?? '').split('\n')) {
      let line = '';
      for (const w of para.split(/\s+/)) {
        const t = line ? `${line} ${w}` : w;
        if (widthOf(t, size, b) > width && line) { out.push(line); line = w; } else line = t;
      }
      out.push(line);
    }
    return out.map((l) => (widthOf(l, size, b) > width ? fit(l, width, size, b) : l));
  };

  for (const l of wrap(title, W - 2 * M, 20, true)) { need(24); text(l, M, 20, true); y -= 24; }
  if (subtitle) { for (const l of wrap(subtitle, W - 2 * M, 12)) { text(l, M, 12, false, dim); y -= 16; } y -= 10; }
  if (tiles.length) {
    const tw = (W - 2 * M) / tiles.length;
    need(40);
    tiles.forEach(([l, v, tone], i) => { drawAt(fit(l, tw - 6, 9), M + i * tw, y, 9, false, dim); drawAt(fit(v, tw - 6, 14, true), M + i * tw, y - 16, 14, true, col(tone)); });
    y -= 40;
  }
  for (const s of sections) {
    need(40); y -= 12; text(fit(s.heading, W - 2 * M, 13, true), M, 13, true, accent); y -= 18;
    for (const line of s.lines || []) for (const l of wrap(line, W - 2 * M)) { need(15); text(l, M, 10, false, ink); y -= 14; }
    for (const [l, v, tone] of s.rows || []) { need(16); text(fit(l, 330), M, 10); right(fit(v, W - 2 * M - 340, 10, true), W - M, 10, true, col(tone)); y -= 15; }
    if (s.table) {
      const n = s.table.head.length;
      const fr = Array.isArray(s.table.widths) && s.table.widths.length === n ? s.table.widths : Array(n).fill(1 / n);
      const sum = fr.reduce((a, b) => a + b, 0) || 1;
      const xs = []; let acc = M;
      for (const f of fr) { const w = ((W - 2 * M) * f) / sum; xs.push([acc, w]); acc += w; }
      const left = (i) => (s.table.align ? s.table.align[i] === 'l' : i === 0);
      const cell = (c, i, size, b, color) => {
        const [x, w] = xs[i];
        const t = fit(c, w - 6, size, b);
        if (left(i)) text(t, x, size, b, color); else right(t, x + w, size, b, color);
      };
      need(16); s.table.head.forEach((h, i) => cell(h, i, 9, false, dim)); y -= 14;
      for (const r of s.table.rows) { need(16); r.forEach((c, i) => (i < n ? cell(c, i, 10, false, ink) : null)); y -= 15; }
    }
  }
  if (qr?.text) {
    const m = qrMatrix(qr.text);
    if (m.length) {
      const size = 120; const cellSize = size / m.length;
      need(size + 30); y -= 14;
      const top = y;
      for (const r of qrRuns(m)) page.drawRectangle({ x: M + r.x * cellSize, y: top - (r.y + 1) * cellSize, width: r.w * cellSize + 0.05, height: cellSize + 0.05, color: ink });
      let ty = top - 14;
      for (const l of wrap(qr.caption || '', W - 2 * M - size - 20, 11, true)) { drawAt(l, M + size + 20, ty, 11, true, ink); ty -= 15; }
      y = top - size - 10;
    }
  }
  if (footer) { y -= 10; for (const l of wrap(footer, W - 2 * M, 8)) { need(12); text(l, M, 8, false, dim); y -= 11; } }
  return doc.saveAsBase64();
}
