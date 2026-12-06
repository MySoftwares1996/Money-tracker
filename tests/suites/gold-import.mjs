import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { analyzeMetalScreenshot, toMetalHolding, looksLikeMetal } = require('../../src/investments/importer/goldScreenshot.js');
const { buildTarget } = require('../../src/investments/importer/targets.js');
const { analyzeScreenshot } = require('../../src/investments/importer/index.js');

// The lines and boxes the text reader gives for the "Edit holding" screenshot (left, top, width, height).
const L = (text, left, top, width = 200, height = 30) => ({ text, frame: { left, top, width, height } });
const form = [
  L('Close', 20, 80), L('Edit holding', 200, 80), L('Metal', 25, 140), L('Gold', 60, 190), L('Silver', 150, 190),
  L('What is it', 25, 240), L('Jewellery', 60, 290), L('Coin', 200, 290), L('Bar', 310, 290), L('Digital gold', 60, 380), L('Gold bond (SGB)', 200, 380), L('Other', 420, 380),
  L('Name (optional)', 30, 420), L('K P Haram', 55, 485),
  L('Purity', 25, 550), L('24K (99.9)', 50, 605), L('22K', 200, 605), L('18K', 310, 605), L('14K', 410, 605),
  L('Weights in', 25, 650), L('g', 40, 705), L('tola', 130, 705), L('pavan', 220, 705), L('troy oz', 340, 705),
  L('Gross weight in grams (with stones, optional)', 30, 755), L('55.7', 55, 815),
  L('Net weight in grams (metal only, the price is worked out on this)', 30, 883), L('40.8', 55, 943),
  L('Stones and others: 14.9 g (not priced)', 25, 1011), L('Weight in tola or pavan? Convert it to grams:', 25, 1043),
  L('1 tola = 11.6638 g', 50, 1097), L('1 pavan = 8 g', 255, 1097),
  L('Price paid in total (₹, optional)', 30, 1142),
  L('Whose (optional)', 30, 1270, 150), L('Kept where (optional)', 272, 1270, 180), L('Me, Amma...', 55, 1330, 150), L('Bank locker 112', 296, 1330, 150),
  L('Hallmark HUID (optional)', 30, 1399), L('AB12CD', 55, 1459),
  L('Note (optional)', 30, 1528), L('Save', 240, 1740), L('Mark as sold', 200, 1824), L('Delete', 240, 1908),
];
export async function run({ ck, section }) {
  section('Gold and silver screenshot import');
  const a = analyzeMetalScreenshot(form);
  ck('reads the name', a.fields.name === 'K P Haram');
  ck('reads the gross weight', a.fields.gross === 55.7);
  ck('reads the net weight', a.fields.net === 40.8);
  ck('an empty price stays empty', a.fields.price == null);
  ck('whose is not mixed with kept where', a.fields.noteText.includes('Whose: Me, Amma...') && !a.fields.noteText.includes('Bank locker'));
  ck('kept where is its own column', a.fields.kept === 'Bank locker 112');
  ck('the HUID is read', a.fields.noteText.includes('HUID: AB12CD'));
  ck('gross minus net matches the stones', a.checks.some((c) => c.id === 'stones' && c.ok));
  ck('a form says the chips need checking', a.warnings.some((w) => /Purity are chosen/.test(w)));
  ck('the reading is usable', a.ok === true);
  const h = toMetalHolding(a);
  ck('the form values', h.description === 'K P Haram' && h.metal === 'Gold' && h.purity === '22K (916)' && h.grossWeight === 55.7 && h.netWeight === 40.8 && h.location === 'Bank locker 112');
  ck('it is picked without being asked', looksLikeMetal(form) && analyzeScreenshot(form).kind === 'metals');
  const tg = buildTarget({ holdings: { metals: [{ id: 'g1', description: 'k p haram' }] } }, 'metals', a, { index: 1, total: 1 });
  ck('the same holding is updated, not repeated', tg.id === 'g1' && tg.import.updating === true && tg.prefill.description === 'k p haram');
  const tola = analyzeMetalScreenshot([L('Name', 10, 10), L('Coin', 10, 50), L('Gross weight in tola', 10, 100), L('2', 20, 140), L('Net weight in tola', 10, 200), L('1.5', 20, 240)]);
  ck('tola is turned into grams', tola.fields.gross === 23.328 && tola.fields.net === 17.496);
  ck('a page with no weight is refused', analyzeMetalScreenshot([L('Name', 10, 10), L('Ring', 10, 50)]).ok === false);
}
