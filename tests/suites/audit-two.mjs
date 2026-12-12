import { createSaver, saveRetryDelay } from '../../src/storeCore.js';
import { pdfText } from '../../src/pdfText.js';
const enc = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
export async function run({ ck, section }) {
  section('audit two: failed saves retried, damaged PDFs cut off');
  ck('retry waits grow', saveRetryDelay(0) === 2000 && saveRetryDelay(1) === 4000 && saveRetryDelay(3) === 15000);
  ck('then it stops', saveRetryDelay(4) === null);
  let fail = true; let saved = 0; let errors = 0;
  const sv = createSaver({ slices: [], core: (d) => d, write: async () => { if (fail) throw new Error('disk busy'); }, onError: () => { errors += 1; }, onSaved: () => { saved += 1; } });
  await sv.save({ a: 1 });
  ck('a failed save reports the error', errors === 1 && saved === 0);
  fail = false;
  await sv.save({ a: 1 });
  ck('the same data is written again on the retry (it was kept as unsaved)', saved === 1);
  await sv.save({ a: 1 });
  ck('nothing to write afterwards', saved === 1);
  // A page tree whose Kids name its own parent, and an object whose /Length is itself.
  const loop = '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [2 0 R 3 0 R] >> endobj\n'
    + '3 0 obj << /Type /Page /Contents 4 0 R >> endobj\n4 0 obj << /Length 4 0 R >> stream\nBT ET\nendstream endobj\ntrailer << /Root 1 0 R >>\n%%EOF';
  let r = null; let err = null;
  try { r = pdfText(enc(loop)); } catch (e) { err = e; }
  ck('a looping PDF finishes without running out of stack', !err && r && r.pages.length === 1);
  ck('not a PDF is still refused', (() => { try { pdfText(enc('hello')); return false; } catch (e) { return /not a PDF/.test(e.message); } })());
}
