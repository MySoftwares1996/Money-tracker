/*
 * Runs the photo editor page and the PDF editor page in a real browser engine (headless Chromium through Playwright) and
 * checks what they do: turn, ratio, adjust, markup, save, Move, big PDFs in pieces, translation. `npm test` cannot do this
 * (it has no browser), so run it by hand after changing src/imageEditorHtml.js, src/pdfEditorHtml.js or src/pdfEditPlan.js:
 *
 *     node scripts/e2e/editors.cjs
 *
 * Needs Playwright and a Chromium: PLAYWRIGHT_MODULE (default /opt/node-tools/node_modules/playwright, else the one in
 * node_modules) and CHROMIUM (default /opt/pw-browsers/chromium).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..', '..');
const pw = (() => { for (const m of [process.env.PLAYWRIGHT_MODULE, '/opt/node-tools/node_modules/playwright', 'playwright']) { if (!m) continue; try { return require(m); } catch { /* next */ } } throw new Error('Playwright not found'); })();
const { PDFDocument, StandardFonts } = require(path.join(ROOT, 'node_modules', 'pdf-lib'));
const CHROMIUM = process.env.CHROMIUM || '/opt/pw-browsers/chromium';

let failures = 0;
const ck = (name, cond, extra) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond ? '' : '  ' + JSON.stringify(extra))); if (!cond) failures += 1; };

/** The editor page's html, built from the real source (the app's require() is given to it so the real pdf.js is used). */
async function pageHtml(file, exportName, options) {
  const tmp = path.join(os.tmpdir(), `e2e-${path.basename(file)}-${Date.now()}.mjs`);
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  fs.writeFileSync(tmp, `import { createRequire } from 'node:module';\nconst require = createRequire(${JSON.stringify(path.join(ROOT, 'src') + path.sep)});\n${src}`);
  const mod = await import(pathToFileURL(tmp).href);
  fs.unlinkSync(tmp);
  return mod[exportName](...options);
}

async function photoEditor(browser) {
  console.log('Photo editor');
  const page = await browser.newPage({ viewport: { width: 400, height: 800 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const photo = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 500; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 800, 0); gr.addColorStop(0, '#202020'); gr.addColorStop(1, '#e0d0c0'); g.fillStyle = gr; g.fillRect(0, 0, 800, 500); g.fillStyle = '#f00'; g.fillRect(100, 100, 150, 100); return c.toDataURL('image/png'); });
  const html = await pageHtml('src/imageEditorHtml.js', 'imageEditorHtml', [photo, '#5A5BFF', { words: { Save: 'సేవ్' } }]);
  const messages = []; await page.exposeFunction('__collect', (m) => messages.push(m));
  await page.setContent(html); await page.evaluate(() => { window.__onEditorMessage = (m) => window.__collect(m); });
  await page.waitForFunction(() => window.__editor && !document.getElementById('next').disabled, null, { timeout: 15000 });
  const size = () => page.evaluate(() => window.__editor.size());
  await page.click('#turnR'); await page.waitForTimeout(200);
  const turned = await size(); ck('turn right swaps width and height', turned.w === 500 && turned.h === 800, turned);
  await page.click('#turnL'); await page.waitForTimeout(200);
  await page.evaluate(() => { [...document.querySelectorAll('#ratios button')].find((b) => b.textContent === '1:1').click(); });
  const sq = await page.evaluate(() => { const q = window.__editor.getQuad(); return { w: q[1].x - q[0].x, h: q[3].y - q[0].y }; });
  ck('1:1 crop is a square', Math.abs(sq.w - sq.h) < 1, sq);
  await page.click('#next'); await page.waitForTimeout(500);
  const save = async () => { messages.length = 0; await page.click('#save'); for (let i = 0; i < 60 && !messages.find((m) => m.type === 'save'); i++) await page.waitForTimeout(100); return messages.find((m) => m.type === 'save'); };
  const pixel = (b64) => page.evaluate(async (b) => { const im = new Image(); im.src = 'data:image/jpeg;base64,' + b; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return [...g.getImageData(Math.floor(im.width / 2), Math.floor(im.height / 2), 1, 1).data]; }, b64);
  const base = await pixel((await save()).base64);
  await page.evaluate(() => { const i = document.getElementById('sl_bright'); i.value = 60; i.dispatchEvent(new Event('input')); }); await page.waitForTimeout(200);
  const bright = await pixel((await save()).base64);
  ck('brightness +60 makes the picture lighter', bright[0] > base[0] + 40, { base, bright });
  await page.evaluate(() => { const i = document.getElementById('sl_bright'); i.value = 0; i.dispatchEvent(new Event('input')); const s = document.getElementById('sl_saturation'); s.value = -100; s.dispatchEvent(new Event('input')); }); await page.waitForTimeout(200);
  const grey = await pixel((await save()).base64);
  ck('saturation -100 makes it grey', Math.abs(grey[0] - grey[1]) < 3 && Math.abs(grey[1] - grey[2]) < 3, grey);
  await page.evaluate(() => { document.getElementById('reset').click(); window.__editor.addStroke({ type: 'box', colour: '#000', size: 0.01, pts: [{ x: 0.4, y: 0.4 }, { x: 0.6, y: 0.6 }] }); }); await page.waitForTimeout(200);
  const boxed = await pixel((await save()).base64);
  ck('a hide box turns the middle black', boxed[0] < 10 && boxed[1] < 10 && boxed[2] < 10, boxed);
  ck('the Save button is shown in the language given', (await page.evaluate(() => document.getElementById('save').textContent)) === 'సేవ్');
  ck('no page errors', errors.length === 0, errors);
  await page.close();
}

async function pdfEditor(browser) {
  console.log('PDF editor');
  const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.Helvetica);
  [[300, 400], [400, 300], [300, 400]].forEach((s, i) => { doc.addPage(s).drawText('Page ' + (i + 1), { x: 40, y: s[1] - 60, size: 28, font }); });
  const b64 = await doc.saveAsBase64();
  const page = await browser.newPage({ viewport: { width: 420, height: 800 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const html = await pageHtml('src/pdfEditorHtml.js', 'pdfEditorHtml', [{ words: { Save: 'సేవ్', 'Blank page': 'ఖాళీ పేజీ' } }]);
  const msgs = []; await page.exposeFunction('__collect', (m) => msgs.push(m));
  await page.setContent(html); await page.evaluate(() => { window.__onEditorMessage = (m) => window.__collect(m); });
  await page.evaluate((b) => window.__addDoc('d0', b), b64);
  await page.waitForFunction(() => window.__pe && window.__pe.state().n === 3, null, { timeout: 30000 });
  const st = () => page.evaluate(() => window.__pe.state());
  const sel = (n) => page.evaluate((i) => document.querySelectorAll('.tile')[i].click(), n);
  await sel(2); await page.click('#pEarlier'); await page.click('#pEarlier');
  ck('moving a page earlier twice puts page 3 first', (await st()).order[0] === 'd0:2:0:0', await st());
  await page.click('#pTurnR'); await page.click('#pDup');
  ck('turn and duplicate: two turned copies', (await st()).order.slice(0, 2).join() === 'd0:2:90:0,d0:2:90:0', await st());
  await page.click('#pNone'); await sel(2); await page.click('#pDel');
  ck('delete removes the selected page', (await st()).n === 3, await st());
  await page.click('#pNone'); await page.click('#pBlank');
  ck('a blank page is added', (await st()).order.slice(-1)[0] === 'null:0:0:0', await st());
  ck('thumbnails are drawn', await page.evaluate(async () => { await new Promise((r) => setTimeout(r, 1500)); const c = document.querySelector('.tile canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 100) dark++; return dark > 20; }));
  await page.evaluate(() => document.querySelector('.tile .open').click()); await page.waitForTimeout(800);
  const box = await (await page.$('#ovc')).boundingBox();
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5); await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6, { steps: 6 }); await page.mouse.up();
  await page.evaluate(() => window.__pe.tool('hide')); await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.1); await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.2, { steps: 4 }); await page.mouse.up();
  await page.evaluate(() => window.__pe.tool('tick')); await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.8);
  ck('pen, hide box and a tick are three marks on the page', (await st()).order[0].endsWith(':3'), await st());
  await page.evaluate(() => window.__pe.tool('move')); await page.mouse.move(box.x + box.width * 0.7 + 2, box.y + box.height * 0.8 + 2); await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5, { steps: 5 }); await page.mouse.up();
  const moved = await page.evaluate(() => window.__pe.annoPos());
  ck('the Move tool drags a placed mark', Math.abs(moved.x - 0.4) < 0.05 && Math.abs(moved.y - 0.5) < 0.05, moved);
  await page.click('#undo'); await page.click('#redo');
  ck('undo then redo keeps the three marks', (await st()).order[0].endsWith(':3'));
  msgs.length = 0; await page.click('#mPages'); await page.click('#save');
  for (let i = 0; i < 100 && !msgs.find((m) => m.type === 'save'); i++) await page.waitForTimeout(100);
  const saved = msgs.find((m) => m.type === 'save');
  ck('save posts the plan: the marked page is flattened, the rest are plain', saved && saved.plan.length === 4 && saved.plan[0].render && !saved.plan[1].render && saved.plan[3].blank === true, saved && saved.plan);
  const big = await PDFDocument.create(); big.addPage([200, 200]); big.addPage([200, 200]); const bb = await big.saveAsBase64(); const third = Math.ceil(bb.length / 3);
  const n0 = (await st()).n;
  for (let i = 0; i < 3; i++) await page.evaluate(([i2, piece]) => window.__addPart('d9', i2, 3, piece), [i, bb.slice(i * third, (i + 1) * third)]);
  await page.waitForTimeout(800);
  ck('a PDF handed over in three pieces is added as its two pages', (await st()).n === n0 + 2, await st());
  ck('the Save button is shown in the language given', (await page.evaluate(() => document.getElementById('save').textContent)) === 'సేవ్');
  ck('no page errors', errors.length === 0, errors);
  await page.close();
}

async function pdfReader(browser) {
  console.log('PDF reader: info, text, outline, jump, marks, night');
  const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.setTitle('Lab report'); doc.setAuthor('Ravi');
  const lines = ['Total cholesterol 238 mg/dL', 'Second page has the word cholesterol again', 'Third page: nothing relevant'];
  lines.forEach((t) => { const pg = doc.addPage([595, 842]); pg.drawText(t, { x: 60, y: 760, size: 18, font }); });
  const b64 = await doc.saveAsBase64();
  const page = await browser.newPage({ viewport: { width: 400, height: 800 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const messages = []; await page.exposeFunction('__collect', (m) => messages.push(JSON.parse(m)));
  await page.addInitScript(() => { window.ReactNativeWebView = { postMessage: (m) => window.__collect(m) }; });
  const html = await pageHtml('src/pdfViewerHtml.js', 'pdfViewerHtml', [b64, { bg: '#888888', ink: '#111111', line: '#cccccc' }]);
  await page.route('http://viewer.test/', (r) => r.fulfill({ body: html, contentType: 'text/html' }));
  await page.goto('http://viewer.test/');
  const wait = async (type, ms = 15000) => { for (let i = 0; i < ms / 100 && !messages.find((m) => m.type === type); i++) await page.waitForTimeout(100); return messages.find((m) => m.type === type); };
  const ready = await wait('ready'); ck('ready with 3 pages', ready && ready.pages === 3, ready);
  const info = await wait('info'); ck('info: title, author, size and a text layer', info && info.meta.Title === 'Lab report' && info.meta.Author === 'Ravi' && Math.round(info.wPt) === 595 && info.searchable === true && info.words > 10, info);
  await page.evaluate(() => window.__cmd({ type: 'getText' }));
  const text = await wait('text'); ck('all page text comes back, page by page', text && text.pages.length === 3 && /cholesterol 238/.test(text.pages[0]) && /nothing relevant/.test(text.pages[2]), text);
  await page.evaluate(() => window.__cmd({ type: 'goto', page: 3 })); await page.waitForTimeout(400);
  const y3 = await page.evaluate(() => Math.round(document.querySelectorAll('.wrap')[2].getBoundingClientRect().top));
  ck('go to page 3 brings it into view (as far up as the end of the document allows)', y3 < 300, y3);
  await page.evaluate(() => window.__cmd({ type: 'mark', page: 1, src: 'cholesterol', flags: 'gi', n: 1 })); await page.waitForTimeout(500);
  const marks = await page.evaluate(() => ({ n: document.querySelectorAll('.hl').length, cur: document.querySelectorAll('.hl.cur').length }));
  ck('a match is marked on the page, the current one in orange', marks.n === 1 && marks.cur === 1, marks);
  await page.evaluate(() => window.__cmd({ type: 'clear' }));
  ck('marks clear', await page.evaluate(() => document.querySelectorAll('.hl').length) === 0);
  await page.evaluate(() => window.__cmd({ type: 'night', on: true }));
  ck('night mode inverts the pages', await page.evaluate(() => document.getElementById('pages').classList.contains('night')));
  await page.evaluate(() => window.__cmd({ type: 'getOutline' }));
  const outline = await wait('outline'); ck('an outline message is sent (empty for a PDF without bookmarks)', outline && Array.isArray(outline.items), outline);
  ck('no page errors', errors.length === 0, errors);
  await page.close();
}

(async () => {
  const browser = await pw.chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
  try { await photoEditor(browser); await pdfEditor(browser); await pdfReader(browser); } finally { await browser.close(); }
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll editor checks passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error('E2E error', e); process.exit(2); });
