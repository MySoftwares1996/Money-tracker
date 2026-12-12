import { inflate, Inflate } from 'pako';

/**
 * The text of a PDF, page by page, in plain JavaScript (pure; tested in tests/suites/statement-reconcile.mjs).
 *
 * Made for statements that apps save as PDF (PhonePe, banks): Chrome / Skia output with Type 3 fonts, pdf-lib output with Type 0
 * fonts, and plain Type 1 fonts. It reads the objects (also those packed in object streams), unpacks Flate streams with pako, turns
 * each font's codes into letters with its ToUnicode map (or the plain Latin-1 code when there is none), and lays the letters out as
 * lines by where they sit on the page. Letters close together join, a word gap becomes a space and a column gap a tab, so a table
 * row reads "Dec 09, 2026\tPaid to Deepika\tDEBIT\t₹1,000".
 *
 * Nothing here needs a web view or a native module, so it ships in a JavaScript update. A PDF with a password is refused with
 * PdfLockedError (it cannot be read without the password).
 */

export class PdfLockedError extends Error {
  constructor() { super('This PDF has a password'); this.name = 'PdfLockedError'; }
}

/* ---------- bytes ---------- */

function latin1(bytes, from = 0, to = bytes.length) {
  let s = '';
  for (let i = from; i < to; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(to, i + 8192)));
  return s;
}

/* ---------- the object syntax ---------- */

const WS = /[\0\t\n\f\r ]/;
const DELIM = /[()<>[\]{}/%]/;

class Ref { constructor(n, g) { this.n = n; this.g = g; } }
class Name { constructor(v) { this.v = v; } }
class Op { constructor(v) { this.v = v; } }

/** Reads PDF values from a latin-1 string: numbers, names, strings, arrays, dictionaries, references and (in content) operators. */
class Lexer {
  constructor(s, pos = 0) { this.s = s; this.p = pos; }

  skip() {
    const s = this.s;
    for (;;) {
      while (this.p < s.length && WS.test(s[this.p])) this.p += 1;
      if (s[this.p] === '%') { while (this.p < s.length && s[this.p] !== '\n' && s[this.p] !== '\r') this.p += 1; } else return;
    }
  }

  token() {
    this.skip();
    const s = this.s;
    if (this.p >= s.length) return null;
    const c = s[this.p];
    if (c === '[' || c === ']' || c === '{' || c === '}') { this.p += 1; return { d: c }; }
    if (c === '<' && s[this.p + 1] === '<') { this.p += 2; return { d: '<<' }; }
    if (c === '>' && s[this.p + 1] === '>') { this.p += 2; return { d: '>>' }; }
    if (c === '<') {
      const end = s.indexOf('>', this.p);
      const hex = s.slice(this.p + 1, end < 0 ? s.length : end).replace(/[^0-9a-fA-F]/g, '');
      this.p = end < 0 ? s.length : end + 1;
      let out = '';
      for (let i = 0; i < hex.length; i += 2) out += String.fromCharCode(parseInt((hex[i] + (hex[i + 1] || '0')), 16));
      return { str: out };
    }
    if (c === '(') return { str: this.literal() };
    if (c === '/') {
      let e = this.p + 1;
      while (e < s.length && !WS.test(s[e]) && !DELIM.test(s[e])) e += 1;
      const raw = s.slice(this.p + 1, e);
      this.p = e;
      return { name: raw.replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))) };
    }
    let e = this.p;
    while (e < s.length && !WS.test(s[e]) && !DELIM.test(s[e])) e += 1;
    if (e === this.p) { this.p += 1; return { word: c }; }
    const w = s.slice(this.p, e);
    this.p = e;
    return { word: w };
  }

  literal() {
    const s = this.s;
    let depth = 1; let out = '';
    this.p += 1;
    while (this.p < s.length) {
      const c = s[this.p];
      if (c === '\\') {
        const n = s[this.p + 1];
        const map = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' };
        if (n in map) { out += map[n]; this.p += 2; continue; }
        if (/[0-7]/.test(n)) {
          let o = ''; let k = this.p + 1;
          while (o.length < 3 && /[0-7]/.test(s[k])) { o += s[k]; k += 1; }
          out += String.fromCharCode(parseInt(o, 8) & 255); this.p = k; continue;
        }
        if (n === '\r') { this.p += s[this.p + 2] === '\n' ? 3 : 2; continue; }
        if (n === '\n') { this.p += 2; continue; }
        this.p += 1; continue;
      }
      if (c === '(') depth += 1;
      if (c === ')') { depth -= 1; if (!depth) { this.p += 1; break; } }
      out += c; this.p += 1;
    }
    return out;
  }

  /** One value; in content streams (ops) a bare word that is not a number or keyword is an operator. */
  value(t = this.token(), ops = false) {
    if (!t) return null;
    if (t.str != null) return t.str;
    if (t.name != null) return new Name(t.name);
    if (t.d === '[') {
      const arr = [];
      for (;;) { const n = this.token(); if (!n || n.d === ']') break; arr.push(this.value(n, ops)); }
      return arr;
    }
    if (t.d === '<<') {
      const dict = {};
      for (;;) {
        const k = this.token();
        if (!k || k.d === '>>') break;
        if (k.name == null) continue;
        dict[k.name] = this.value(this.token(), ops);
      }
      return dict;
    }
    if (t.word != null) {
      const w = t.word;
      if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) {
        if (!ops && /^\d+$/.test(w)) {               // "12 0 R" is a reference
          const save = this.p;
          const a = this.token(); const b = this.token();
          if (a && b && /^\d+$/.test(a.word || '') && b.word === 'R') return new Ref(Number(w), Number(a.word));
          this.p = save;
        }
        return Number(w);
      }
      if (w === 'true') return true;
      if (w === 'false') return false;
      if (w === 'null') return null;
      return new Op(w);
    }
    return null;
  }
}

/* ---------- the document ---------- */

class Doc {
  constructor(bytes) {
    this.bytes = bytes;
    this.s = latin1(bytes);
    this.objs = new Map();      // "n" -> { at } (in the file) or { value } (from an object stream)
    this.cache = new Map();
    this.index();
  }

  /** Every "n g obj" in the file (the last one wins, as with incremental saves), then the objects packed in object streams. */
  index() {
    const re = /(\d+)\s+(\d+)\s+obj\b/g;
    let m;
    while ((m = re.exec(this.s))) this.objs.set(m[1], { at: m.index + m[0].length });
    for (const [n] of [...this.objs]) {
      const v = this.get(new Ref(Number(n), 0));
      if (v && v.dict && v.dict.Type instanceof Name && v.dict.Type.v === 'ObjStm') this.unpackObjStm(v);
    }
  }

  unpackObjStm(stream) {
    const data = latin1(this.streamBytes(stream));
    const count = Number(stream.dict.N) || 0; const first = Number(stream.dict.First) || 0;
    const head = new Lexer(data);
    const pairs = [];
    for (let i = 0; i < count; i += 1) pairs.push([head.value(), head.value()]);
    for (const [num, off] of pairs) {
      if (this.objs.has(String(num)) && this.objs.get(String(num)).at != null) continue;
      const lx = new Lexer(data, first + Number(off));
      this.objs.set(String(num), { value: lx.value() });
    }
  }

  get(v) {
    if (!(v instanceof Ref)) return v;
    const key = String(v.n);
    if (this.cache.has(key)) return this.cache.get(key);
    // A damaged file whose object points back at itself (e.g. its /Length is itself) would recurse until the stack ran out.
    if (!this.reading) this.reading = new Set();
    if (this.reading.has(key)) return null;
    this.reading.add(key);
    try { return this.read(key); } finally { this.reading.delete(key); }
  }

  read(key) {
    const o = this.objs.get(key);
    let out = null;
    if (o && 'value' in o) out = o.value;
    else if (o) {
      const lx = new Lexer(this.s, o.at);
      const val = lx.value();
      lx.skip();
      if (this.s.startsWith('stream', lx.p) && val && typeof val === 'object' && !Array.isArray(val)) {
        let start = lx.p + 6;
        if (this.s[start] === '\r') start += 1;
        if (this.s[start] === '\n') start += 1;
        const len = this.get(val.Length);
        let end = typeof len === 'number' && this.s.startsWith('endstream', this.skipWs(start + len)) ? start + len : this.s.indexOf('endstream', start);
        if (end < 0) end = this.s.length;
        out = { dict: val, start, end };
      } else out = val;
    }
    this.cache.set(key, out);
    return out;
  }

  skipWs(p) { while (p < this.s.length && WS.test(this.s[p])) p += 1; return p; }

  /** A stream's bytes with its filters undone (Flate; anything else is passed through as it is). */
  streamBytes(stream) {
    let data = this.bytes.subarray(stream.start, stream.end);
    const f = this.get(stream.dict.Filter);
    const filters = (Array.isArray(f) ? f : f ? [f] : []).map((x) => (x instanceof Name ? x.v : ''));
    for (const name of filters) {
      if (name === 'FlateDecode' || name === 'Fl') {
        try { data = inflate(data); } catch { data = trimAndInflate(data); }
      }
    }
    return data;
  }

  pages() {
    const trailerRoot = this.findRoot();
    const out = [];
    const seen = new Set();
    const walk = (node, inherited, depth = 0) => {
      // A page tree that loops back on itself (Kids naming a parent) or is absurdly deep is cut off, not followed for ever.
      if (depth > 64 || out.length > 2000) return;
      if (node instanceof Ref) { if (seen.has(node.n)) return; seen.add(node.n); }
      const n = this.get(node);
      if (!n || typeof n !== 'object') return;
      const res = n.Resources != null ? n.Resources : inherited;
      if (n.Kids) { for (const k of this.get(n.Kids) || []) walk(k, res, depth + 1); return; }
      out.push({ node: n, resources: this.get(res) || {} });
    };
    const root = this.get(trailerRoot);
    if (root && root.Pages) walk(root.Pages, null);
    return out;
  }

  findRoot() {
    const m = /\/Root\s+(\d+)\s+(\d+)\s+R/g;
    let last = null; let x;
    while ((x = m.exec(this.s))) last = x;
    if (last) return new Ref(Number(last[1]), Number(last[2]));
    for (const [n] of this.objs) {                  // a cross-reference stream only: look for the catalog itself
      const v = this.get(new Ref(Number(n), 0));
      if (v && v.Type instanceof Name && v.Type.v === 'Catalog') return new Ref(Number(n), 0);
    }
    return null;
  }

  encrypted() { return /\/Encrypt\s+(\d+\s+\d+\s+R|<<)/.test(this.s); }
}

/** A stream with stray bytes after its end (a wrong /Length): inflate what is there. */
function trimAndInflate(data) {
  try {
    const inf = new Inflate();
    inf.push(data, true);
    return inf.result || new Uint8Array(0);
  } catch { return new Uint8Array(0); }
}

/* ---------- fonts ---------- */

/** A ToUnicode CMap -> { map: Map(code -> text), bytes: 1 | 2 }. */
export function parseCMap(text) {
  const map = new Map();
  let bytes = 1;
  const hex = (h) => h.replace(/[<>\s]/g, '');
  const uni = (h) => {
    const x = hex(h); let out = '';
    for (let i = 0; i < x.length; i += 4) {
      const cu = parseInt(x.slice(i, i + 4).padEnd(4, '0'), 16);
      out += String.fromCharCode(cu);
    }
    return out;
  };
  const space = /begincodespacerange([\s\S]*?)endcodespacerange/.exec(text);
  if (space) { const first = /<([0-9a-fA-F]+)>/.exec(space[1]); if (first) bytes = Math.max(1, Math.ceil(first[1].length / 2)); }
  for (const block of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) map.set(parseInt(m[1], 16), uni(m[2]));
  }
  for (const block of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]*>|\[[^\]]*\])/g)) {
      const lo = parseInt(m[1], 16); const hi = parseInt(m[2], 16);
      if (hi - lo > 65535) continue;
      if (m[3][0] === '[') {
        const items = [...m[3].matchAll(/<([0-9a-fA-F]*)>/g)].map((x) => uni(x[1]));
        for (let c = lo; c <= hi && c - lo < items.length; c += 1) map.set(c, items[c - lo]);
      } else {
        const base = uni(m[3]);
        const last = base.charCodeAt(base.length - 1);
        for (let c = lo; c <= hi; c += 1) map.set(c, base.slice(0, -1) + String.fromCharCode(last + (c - lo)));
      }
    }
  }
  return { map, bytes };
}

function fontOf(doc, ref) {
  const f = doc.get(ref) || {};
  const sub = f.Subtype instanceof Name ? f.Subtype.v : '';
  let cmap = null;
  const tu = doc.get(f.ToUnicode);
  if (tu && tu.dict) cmap = parseCMap(latin1(doc.streamBytes(tu)));
  const type0 = sub === 'Type0';
  const bytes = cmap ? (type0 ? Math.max(2, cmap.bytes) : cmap.bytes) : (type0 ? 2 : 1);
  // Widths, for the gaps between letters: Type 3 in its own glyph units (FontMatrix), the others in 1/1000.
  let unit = 0.001;
  const fm = doc.get(f.FontMatrix);
  if (Array.isArray(fm) && typeof fm[0] === 'number') unit = fm[0];
  const widths = new Map();
  let dflt = 0.5;
  if (type0) {
    const desc = doc.get((doc.get(f.DescendantFonts) || [])[0]) || {};
    if (typeof desc.DW === 'number') dflt = desc.DW / 1000;
    else dflt = 1;
    const w = doc.get(desc.W) || [];
    for (let i = 0; i < w.length;) {
      const a = doc.get(w[i]); const b = doc.get(w[i + 1]);
      if (Array.isArray(b)) { b.forEach((x, k) => widths.set(a + k, (doc.get(x) || 0) * 0.001)); i += 2; } else { const val = doc.get(w[i + 2]) || 0; for (let c = a; c <= b; c += 1) widths.set(c, val * 0.001); i += 3; }
    }
  } else {
    const first = Number(doc.get(f.FirstChar)) || 0;
    const w = doc.get(f.Widths) || [];
    w.forEach((x, k) => widths.set(first + k, (Number(doc.get(x)) || 0) * unit));
  }
  return {
    bytes,
    decode(str) {
      const out = [];
      for (let i = 0; i + bytes - 1 < str.length; i += bytes) {
        let code = 0;
        for (let k = 0; k < bytes; k += 1) code = code * 256 + str.charCodeAt(i + k);
        const text = cmap && cmap.map.has(code) ? cmap.map.get(code) : (bytes === 1 ? String.fromCharCode(code) : '');
        out.push({ code, text, w: widths.has(code) ? widths.get(code) : dflt });
      }
      return out;
    },
  };
}

/* ---------- content ---------- */

const mul = (a, b) => [
  a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5],
];

/** The glyphs of one page: [{ x, y, size, w, text }] in page space (y grows upwards). */
function pageGlyphs(doc, page) {
  const contents = doc.get(page.node.Contents);
  const parts = (Array.isArray(contents) ? contents : [page.node.Contents]).map((r) => doc.get(r)).filter((x) => x && x.dict);
  const src = parts.map((p) => latin1(doc.streamBytes(p))).join('\n');
  const fontsDict = doc.get(page.resources.Font) || {};
  const fonts = new Map();
  const xobjs = doc.get(page.resources.XObject) || {};
  const glyphs = [];
  run(src, fontsDict, xobjs, [1, 0, 0, 1, 0, 0], 0);
  return glyphs;

  function run(code, fontsHere, xobjsHere, startCtm, depth) {
    const lx = new Lexer(code);
    const stack = [];
    let ctm = startCtm; const saved = [];
    let tm = [1, 0, 0, 1, 0, 0]; let tlm = tm;
    let font = null; let size = 1; let leading = 0; let charSp = 0; let wordSp = 0; let hScale = 1; let rise = 0;
    const show = (str) => {
      if (!font) return;
      for (const g of font.decode(str)) {
        const trm = mul([size * hScale, 0, 0, size, 0, rise], mul(tm, ctm));
        const scale = Math.hypot(trm[2], trm[3]) || size;
        const adv = (g.w * size + charSp + (g.text === ' ' ? wordSp : 0)) * hScale;
        const wDev = adv * (Math.hypot(tm[0] * ctm[0], tm[0] * ctm[1]) || 1);
        if (g.text) glyphs.push({ x: trm[4], y: trm[5], size: scale, w: wDev, text: g.text });
        tm = mul([1, 0, 0, 1, adv, 0], tm);
      }
    };
    for (;;) {
      const t = lx.token();
      if (!t) break;
      const v = lx.value(t, true);
      if (!(v instanceof Op)) { stack.push(v); continue; }
      const op = v.v; const a = stack; const n = (i) => Number(a[a.length - i]) || 0;
      switch (op) {
        case 'q': saved.push(ctm); break;
        case 'Q': ctm = saved.pop() || ctm; break;
        case 'cm': ctm = mul([n(6), n(5), n(4), n(3), n(2), n(1)], ctm); break;
        case 'BT': tm = [1, 0, 0, 1, 0, 0]; tlm = tm; break;
        case 'Tf': {
          const nm = a[a.length - 2]; size = n(1);
          const key = nm instanceof Name ? nm.v : '';
          if (!fonts.has(`${depth}:${key}`)) fonts.set(`${depth}:${key}`, fontsHere[key] ? fontOf(doc, fontsHere[key]) : null);
          font = fonts.get(`${depth}:${key}`);
          break;
        }
        case 'Tc': charSp = n(1); break;
        case 'Tw': wordSp = n(1); break;
        case 'Tz': hScale = n(1) / 100; break;
        case 'TL': leading = n(1); break;
        case 'Ts': rise = n(1); break;
        case 'Td': tlm = mul([1, 0, 0, 1, n(2), n(1)], tlm); tm = tlm; break;
        case 'TD': leading = -n(1); tlm = mul([1, 0, 0, 1, n(2), n(1)], tlm); tm = tlm; break;
        case 'Tm': tlm = [n(6), n(5), n(4), n(3), n(2), n(1)]; tm = tlm; break;
        case 'T*': tlm = mul([1, 0, 0, 1, 0, -leading], tlm); tm = tlm; break;
        case 'Tj': show(String(a[a.length - 1] ?? '')); break;
        case "'": tlm = mul([1, 0, 0, 1, 0, -leading], tlm); tm = tlm; show(String(a[a.length - 1] ?? '')); break;
        case '"': wordSp = n(3); charSp = n(2); tlm = mul([1, 0, 0, 1, 0, -leading], tlm); tm = tlm; show(String(a[a.length - 1] ?? '')); break;
        case 'TJ': {
          for (const item of a[a.length - 1] || []) {
            if (typeof item === 'number') tm = mul([1, 0, 0, 1, (-item / 1000) * size * hScale, 0], tm);
            else show(String(item));
          }
          break;
        }
        case 'Do': {
          const nm = a[a.length - 1];
          const xo = nm instanceof Name ? doc.get(xobjsHere[nm.v]) : null;
          if (xo && xo.dict && xo.dict.Subtype instanceof Name && xo.dict.Subtype.v === 'Form' && depth < 4) {
            const res = doc.get(xo.dict.Resources) || {};
            const m = doc.get(xo.dict.Matrix);
            const inner = Array.isArray(m) && m.length === 6 ? mul(m.map(Number), ctm) : ctm;
            run(latin1(doc.streamBytes(xo)), doc.get(res.Font) || fontsHere, doc.get(res.XObject) || {}, inner, depth + 1);
          }
          break;
        }
        case 'BI': { const end = code.indexOf('EI', lx.p); lx.p = end < 0 ? code.length : end + 2; break; }
        default: break;
      }
      stack.length = 0;
    }
  }
}

/** Glyphs -> lines, top to bottom: letters on one baseline joined, a word gap as a space and a wide gap (a new column) as a tab. */
export function glyphsToLines(glyphs) {
  const sorted = [...glyphs].sort((p, q) => q.y - p.y || p.x - q.x);
  const rows = [];
  for (const g of sorted) {
    const row = rows.find((r) => Math.abs(r.y - g.y) <= Math.max(1.5, Math.min(r.size, g.size) * 0.3));
    if (row) { row.items.push(g); row.size = Math.max(row.size, g.size); } else rows.push({ y: g.y, size: g.size, items: [g] });
  }
  rows.sort((p, q) => q.y - p.y);
  return rows.map((r) => {
    const items = r.items.sort((p, q) => p.x - q.x);
    let out = ''; let end = null;
    for (const g of items) {
      if (end != null) {
        const gap = g.x - end;
        const sz = Math.max(4, g.size);
        if (gap > sz * 2.2) out = `${out.replace(/ +$/, '')}\t`;
        else if (gap > sz * 0.18 && !out.endsWith(' ') && !out.endsWith('\t') && g.text !== ' ') out += ' ';
      }
      if (!(g.text === ' ' && (out.endsWith(' ') || out.endsWith('\t')))) out += g.text;
      end = g.x + (g.w > 0 ? g.w : g.size * 0.5);
    }
    // A glyph the font maps to a control code (Chrome's PDFs have no letter for ':') is dropped.
    return out.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').replace(/[ \t]+$/, '').replace(/^\s+/, '');
  }).filter((l) => l);
}

/**
 * The text of a PDF: { pages: [[line, ...], ...] }. `bytes` is a Uint8Array (or an ArrayBuffer).
 * Throws PdfLockedError for a PDF with a password, and an Error when the file is not a PDF.
 */
export function pdfText(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (latin1(b, 0, Math.min(b.length, 1024)).indexOf('%PDF') < 0) throw new Error('This file is not a PDF');
  const doc = new Doc(b);
  if (doc.encrypted()) throw new PdfLockedError();
  return { pages: doc.pages().map((p) => { try { return glyphsToLines(pageGlyphs(doc, p)); } catch { return []; } }) };
}

/**
 * The same as pdfText, page by page with a pause between pages, so the screen keeps drawing (a spinner keeps turning) while a long
 * statement is read. `onPage(done, total)` is told after each page.
 */
export async function pdfTextAsync(bytes, { onPage } = {}) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (latin1(b, 0, Math.min(b.length, 1024)).indexOf('%PDF') < 0) throw new Error('This file is not a PDF');
  const doc = new Doc(b);
  if (doc.encrypted()) throw new PdfLockedError();
  const list = doc.pages();
  const pages = [];
  for (let i = 0; i < list.length; i += 1) {
    await new Promise((r) => setTimeout(r, 0));
    try { pages.push(glyphsToLines(pageGlyphs(doc, list[i]))); } catch { pages.push([]); }
    if (onPage) onPage(i + 1, list.length);
  }
  return { pages };
}
