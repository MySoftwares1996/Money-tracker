import { readFileSync } from 'node:fs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { deflateSync } from 'node:zlib';
import { pdfText, pdfTextAsync, parseCMap, PdfLockedError } from '../../src/pdfText.js';
import { parsePhonePeStatement, looksLikePhonePe, maskedTail, splitDetails } from '../../src/phonepeStatement.js';
import { reconcileStatement, applyReconcile, entryFromRow, sameWay, reconcileTotals, rowParty, namesAgree, viaIsCard, viaLabel, statementSources, guessSourceAccount, sourceAccounts, chooseSourceAccount, strayEntries, cleanStmtAccountMap, undoMoves, toCheck, rememberSourceAccount } from '../../src/statementReconcile.js';

/**
 * PhonePe statement reconcile: the PDF reader (src/pdfText.js), the statement reader (src/phonepeStatement.js) and the matching
 * (src/statementReconcile.js). The statements here are made up (names, numbers and UTRs are invented), laid out like PhonePe's.
 */

const FONT = new URL('../../assets/fonts/NotoSans-Regular.ttf', import.meta.url);

// One made-up statement: [date, time, details (lines), type, amount, txn id, utr, via]
const LINES = [
  ['Dec 10, 2026', '09:51 am', ['Paid to TEA CORNER'], 'DEBIT', '₹80', 'T2612100951000000000001', '100000000001', 'Paid by', '111111XXXXXXXX80'],
  ['Dec 09, 2026', '06:52 pm', ['Received from Ravi K'], 'CREDIT', '₹1,780', 'T2612091852000000000002', '100000000002', 'Credited to', 'XXXXXXXXXX1234'],
  ['Dec 09, 2026', '01:41 pm', ['Paid to', 'SAMPLE TRAVELS AND TOURS PRIVATE LIMITED', 'BRANCH OFFICE'], 'DEBIT', '₹2,269.50', 'T2612091341000000000003', '100000000003', 'Paid by', 'XXXXXXXXXX1234'],
  ['Dec 08, 2026', '10:16 am', ['Paid to CORNER BAKERY'], 'DEBIT', '₹70', 'T2612081016000000000004', '100000000004', 'Paid by', 'XXXXXXXXXX1234'],
  ['Dec 08, 2026', '10:04 am', ['Paid to CORNER BAKERY'], 'DEBIT', '₹70', 'T2612081004000000000005', '100000000005', 'Paid by', 'XXXXXXXXXX1234'],
  ['Dec 07, 2026', '05:32 pm', ['Paid to TOWN ATM CASH WITHDRAWAL THROUGH UPI'], 'DEBIT', '₹10,000', 'T2612071732000000000006', '100000000006', 'Paid by', 'XXXXXXXXXX1234'],
  ['Dec 07, 2026', '05:28 pm', ['Transfer to XXXXXX6484'], 'DEBIT', '₹16,000', 'T2612071728000000000007', '100000000007', 'Paid by', 'XXXXXXXXXX1234'],
  ['Dec 05, 2026', '07:20 pm', ['Paid to CRED Club'], 'DEBIT', '₹3,044', 'T2612051920000000000008', '100000000008', 'Paid by', 'XXXXXXXXXX1234'],
  ['Dec 04, 2026', '01:18 pm', ['Requested by 4510'], 'DEBIT', '₹1,922', 'D2612041318000000000009', '100000000009', 'Paid by', 'XXXXXXXXXX1234'],
];

/** A statement PDF in PhonePe's layout: a title, the period, a table with one entry per block, several pages. */
async function makeStatement({ standard = false, perPage = 4, colon = true } = {}) {
  const doc = await PDFDocument.create();
  let font;
  if (standard) font = await doc.embedFont(StandardFonts.Helvetica);
  else { doc.registerFontkit(fontkit); font = await doc.embedFont(readFileSync(FONT), { subset: true }); }
  const money = (s) => (standard ? s.replace('₹', 'Rs ') : s);
  let page = null; let y = 0; let n = 0;
  const text = (s, x, size = 10) => page.drawText(s, { x, y, size, font });
  for (let i = 0; i < LINES.length; i += 1) {
    if (i % perPage === 0) {
      if (page) { y = 40; text(`Page ${n} of ${Math.ceil(LINES.length / perPage)}`, 260, 9); }
      page = doc.addPage([595, 842]); n += 1; y = 800;
      if (n === 1) { text('Transaction Statement for 9000000000', 90, 13); y -= 18; text('01 Dec, 2026 - 31 Dec, 2026', 90, 11); y -= 30; }
      text('Date', 40, 10); text('Transaction Details', 130, 10); text('Type', 420, 10); text('Amount', 500, 10); y -= 26;
    }
    const [date, time, details, type, amount, id, utr, viaWord, via] = LINES[i];
    text(date, 40); text(details[0], 130); text(type, 420); text(money(amount), 500); y -= 15;
    for (const more of details.slice(1)) { text(more, 130); y -= 15; }
    text(colon ? time : time.replace(':', ''), 40); text(`Transaction ID ${id}`, 130); y -= 15;
    text(`UTR No. ${utr}`, 130); y -= 15;
    text(viaWord, 130); text(via, 200); y -= 30;
  }
  y = 40; page.drawText(`Page ${n} of ${n}`, { x: 260, y, size: 9, font });
  return doc.save({ useObjectStreams: false });
}

export async function run({ ck: rawCk, section }) {
  const ck = (cond, msg, extra) => rawCk(msg, cond, extra);

  section('Statement reconcile: reading a PDF');
  const pdf = await makeStatement();
  const text = pdfText(pdf);
  ck(text.pages.length === 3, 'three pages read: ' + text.pages.length);
  ck(text.pages[0][0] === 'Transaction Statement for 9000000000', 'the title is one line: ' + JSON.stringify(text.pages[0][0]));
  const first = text.pages[0].find((l) => l.startsWith('Dec 10, 2026'));
  ck(/^Dec 10, 2026\tPaid to TEA CORNER\tDEBIT\t₹80$/.test(first || ''), 'a table row reads with tabs between columns and the rupee sign: ' + JSON.stringify(first));
  ck(text.pages[0].some((l) => l === 'UTR No. 100000000001'), 'words keep their spaces');
  const packed = await (async () => { const d = await PDFDocument.load(pdf); return d.save({ useObjectStreams: true }); })();
  ck(JSON.stringify(pdfText(packed).pages) === JSON.stringify(text.pages), 'the same PDF saved with object streams reads the same');
  const seen = [];
  const slow = await pdfTextAsync(pdf, { onPage: (d, n) => seen.push(`${d}/${n}`) });
  ck(JSON.stringify(slow.pages) === JSON.stringify(text.pages) && seen.length === text.pages.length && seen[seen.length - 1] === `${text.pages.length}/${text.pages.length}`, 'reading page by page (the screen stays free) gives the same text and counts the pages: ' + seen.join(' '));
  const plain = pdfText(await makeStatement({ standard: true }));
  ck(plain.pages[0].some((l) => /^Dec 10, 2026\tPaid to TEA CORNER\tDEBIT\tRs 80$/.test(l)), 'a plain font without a ToUnicode map reads too');

  const cmap = parseCMap('1 begincodespacerange <00> <FF> endcodespacerange 2 beginbfchar <01> <0041> <02> <20B9> endbfchar 1 beginbfrange <10> <12> <0061> endbfrange 1 beginbfrange <20> <21> [<0058> <0059>] endbfrange');
  ck(cmap.bytes === 1 && cmap.map.get(1) === 'A' && cmap.map.get(2) === '₹' && cmap.map.get(0x12) === 'c' && cmap.map.get(0x21) === 'Y', 'a ToUnicode map: single codes, ranges and range arrays');
  ck(parseCMap('begincodespacerange <0000> <FFFF> endcodespacerange').bytes === 2, 'two-byte codes are recognised');

  let locked = null;
  try { pdfText(new TextEncoder().encode('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R /Encrypt 5 0 R >>')); } catch (e) { locked = e; }
  ck(locked instanceof PdfLockedError, 'a PDF with a password is refused in words, not read as nonsense');
  let notPdf = null;
  try { pdfText(new TextEncoder().encode('hello')); } catch (e) { notPdf = e; }
  ck(notPdf && /not a PDF/.test(notPdf.message), 'a file that is not a PDF says so');

  // A hand-written page with a Flate stream, TJ kerning, a Form XObject and a word gap made by moving the pen.
  const content = deflateSync(Buffer.from('BT /F1 12 Tf 50 700 Td (Paid) Tj 30 0 Td (to) Tj ET BT /F1 12 Tf 50 680 Td [(Ka) -20 (rthik)] TJ ET /X1 Do'));
  const form = Buffer.from('BT /F1 12 Tf 50 660 Td (inside a form) Tj ET');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> /XObject << /X1 6 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${content.length} /Filter /FlateDecode >>\nstream\n${content.toString('latin1')}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Type /XObject /Subtype /Form /BBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Length ${form.length} >>\nstream\n${form.toString('latin1')}\nendstream`,
  ];
  let body = '%PDF-1.4\n';
  objs.forEach((o, i) => { body += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  body += 'trailer\n<< /Root 1 0 R >>\n%%EOF';
  const hand = pdfText(Buffer.from(body, 'latin1')).pages[0];
  ck(hand[0] === 'Paid to', 'a gap made by moving the pen is a space: ' + JSON.stringify(hand[0]));
  ck(hand[1] === 'Karthik', 'TJ kerning keeps a word together: ' + JSON.stringify(hand[1]));
  ck(hand[2] === 'inside a form', 'text inside a form XObject is read: ' + JSON.stringify(hand[2]));

  section('Statement reconcile: reading the statement');
  ck(looksLikePhonePe(text.pages), 'the statement is recognised as PhonePe');
  ck(!looksLikePhonePe([['Account statement', 'Date Narration Debit Credit']]), 'another bank statement is not taken for PhonePe');
  const stmt = parsePhonePeStatement(text.pages);
  ck(stmt.rows.length === LINES.length, `every entry read across pages: ${stmt.rows.length} of ${LINES.length}`);
  ck(stmt.from === '2026-12-01' && stmt.to === '2026-12-31', 'the period is read from the top: ' + stmt.from + ' ' + stmt.to);
  ck(stmt.problems === 0, 'nothing left unread');
  const r0 = stmt.rows[0];
  const d0 = new Date(r0.at);
  ck(r0.dir === 'debit' && r0.amount === 80 && r0.kind === 'paid' && r0.party === 'TEA CORNER' && d0.getDate() === 10 && d0.getHours() === 9 && d0.getMinutes() === 51, 'a payment: way, amount, name, day and time');
  ck(r0.txnId === 'T2612100951000000000001' && r0.utr === '100000000001' && r0.viaTail === '80', 'its transaction id, UTR and the card it was paid by');
  ck(stmt.rows[1].dir === 'credit' && stmt.rows[1].amount === 1780 && stmt.rows[1].kind === 'received' && stmt.rows[1].viaTail === '1234', 'money received, with a thousands comma', JSON.stringify(stmt.rows[1]));
  ck(stmt.rows[2].party === 'SAMPLE TRAVELS AND TOURS PRIVATE LIMITED BRANCH OFFICE' && stmt.rows[2].amount === 2269.5, 'a name wrapped onto two more lines is joined; paise kept: ' + stmt.rows[2].party);
  ck(new Date(stmt.rows[1].at).getHours() === 18, 'pm times are afternoon');
  ck(stmt.rows[6].kind === 'transfer' && rowParty(stmt.rows[6]) === 'Transfer to ••6484', 'a transfer to an account: ' + rowParty(stmt.rows[6]));
  ck(stmt.rows[8].kind === 'request' && rowParty(stmt.rows[8]) === 'Requested by 4510', 'a collect request');
  const noColon = parsePhonePeStatement(pdfText(await makeStatement({ colon: false })).pages);
  ck(noColon.rows.length === LINES.length && new Date(noColon.rows[0].at).getMinutes() === 51 && new Date(noColon.rows[0].at).getHours() === 9, 'a time printed without its colon ("0951 am") is still 09:51');
  ck(parsePhonePeStatement(plain.pages).rows.length === LINES.length, 'the plain-font statement reads the same');
  ck(maskedTail('XXXXXXXXXX0985') === '0985' && maskedTail('653003XXXXXXXX80') === '80' && maskedTail('') === '', 'the digits a masked number ends with');
  ck(splitDetails('Received from  A  B').party === 'A B' && splitDetails('Something else').kind === 'other', 'the words before a name are taken off');

  section('Statement reconcile: matching');
  const rows = stmt.rows;
  const at = (r, h = 0) => new Date(new Date(r.at).getTime() + h * 3600e3).toISOString();
  const txns = [
    { id: 'tea', type: 'spend', amount: 80, party: 'Tea', at: at(rows[0], 1), mode: 'UPI', account: 'sbi' },                              // an hour later, another spelling
    { id: 'ravi', type: 'income', amount: 1780, party: 'Ravi', at: at(rows[1], -30), mode: 'UPI', account: 'sbi' },                     // over a day earlier
    { id: 'bus', type: 'spend', amount: 2269.5, party: 'Bus ticket', at: at(rows[2]), raw: 'Rs 2269.50 debited UPI Ref 100000000003', account: 'sbi' },  // the UTR is in the message
    { id: 'bake1', type: 'spend', amount: 70, party: 'Corner Bakery', at: at(rows[3], 0.1), account: 'sbi' },
    { id: 'cash', type: 'transfer', amount: 10000, party: 'ATM', at: at(rows[5], 2), account: 'sbi', toAccount: 'cashw' },             // a transfer stands for a payment
    { id: 'wrongway', type: 'income', amount: 16000, party: 'Salary', at: at(rows[6]), account: 'sbi' },                              // the same amount the other way
    { id: 'old', type: 'spend', amount: 3044, party: 'CRED', at: at(rows[7], -24 * 5), account: 'sbi' },                               // five days off: too far
    { id: 'ghost', type: 'spend', amount: 450, party: 'Ghost shop', at: '2026-12-06T06:00:00.000Z', mode: 'UPI', account: 'sbi' },       // not in the statement
    { id: 'cashbuy', type: 'spend', amount: 30, party: 'Vegetables', at: '2026-12-06T06:00:00.000Z', mode: 'Cash', account: 'cashw' },  // paid in cash: not PhonePe's
    { id: 'nov', type: 'spend', amount: 99, party: 'Old', at: '2026-11-20T06:00:00.000Z', mode: 'UPI', account: 'sbi' },               // before the period
  ];
  const accounts = [{ id: 'sbi', name: 'SBI', last4: '1234' }, { id: 'cashw', name: 'Cash', kind: 'cash' }];
  const res = reconcileStatement(stmt, txns, { accounts });
  const byRow = (i) => res.matched.find((m) => m.row === rows[i]);
  ck(byRow(0)?.txn.id === 'tea', 'the same amount an hour later matches');
  ck(byRow(1)?.txn.id === 'ravi' && byRow(1).days === 1, 'a day apart still matches, and says how far apart');
  ck(byRow(2)?.txn.id === 'bus' && byRow(2).sure, 'a UTR in the bank message is a sure match');
  ck(byRow(3)?.txn.id === 'bake1' && !byRow(4), 'two equal payments, one entry: it answers the closer line only');
  ck(byRow(5)?.txn.id === 'cash', 'an ATM withdrawal saved as a move to Cash matches the payment');
  ck(!byRow(6), 'an entry of the same amount the other way does not match');
  ck(!byRow(7), 'an entry five days off is not taken for it');
  ck(res.missing.length === 4, 'the rest are missing: ' + res.missing.length);
  ck(res.onlyApp.map((x) => x.id).join() === 'wrongway,ghost', 'only in the app, newest first: the entry going the other way and the UPI entry the statement lacks, not cash or last month: ' + res.onlyApp.map((x) => x.id));
  ck(res.period.from === '2026-12-01', 'the period comes from the statement');
  const tot = reconcileTotals(res, rows);
  ck(Math.round(tot.out * 100) === Math.round((80 + 2269.5 + 70 + 70 + 10000 + 16000 + 3044 + 1922) * 100) && tot.in === 1780, 'totals paid and received');
  ck(tot.missingOut === 70 + 16000 + 3044 + 1922, 'the missing total');
  ck(sameWay({ type: 'spend', amount: -50 }, 'credit') && !sameWay({ type: 'spend', amount: 50 }, 'credit'), 'a refund (a negative spend) stands for money received');
  const near = reconcileStatement({ rows: [rows[0]] }, [
    { id: 'far', type: 'spend', amount: 80, party: 'TEA CORNER', at: at(rows[0], 20) },
    { id: 'close', type: 'spend', amount: 80, party: 'Bus', at: at(rows[0], 2) },
    { id: 'name', type: 'spend', amount: 80, party: 'Tea Corner', at: at(rows[0], 6) },
  ]);
  ck(near.matched[0].txn.id === 'name', 'the same shop name a few hours off wins over another shop closer in time');
  ck(namesAgree('Tea', 'TEA CORNER') && namesAgree('Corner Bakery', 'CORNER BAKERY') && namesAgree('Redbus', 'Redbus India Private Limited') && !namesAgree('Kings Bakers', 'SRI RAGHAVENDRA SWAMY RESTAURANT') && !namesAgree('Sri Vinayaka', 'Sri Rama Stores') && !namesAgree('Laxmi Kirana general Store', 'Sri Vinayaka kirana General store') && namesAgree('Kings', 'KINGS BAKERS') && namesAgree('ATM', 'TOWN ATM CASH WITHDRAWAL'), 'names agree on a word of their own, not on Sri / Store / Limited or a kind of shop like Kirana');
  const loose = reconcileStatement({ rows: [rows[0]] }, [{ id: 'other', type: 'spend', amount: 80, party: 'Kings Bakers', at: at(rows[0], 13) }]);
  ck(loose.matched.length === 1 && loose.matched[0].loose, 'another name the same day still matches, marked to check');
  ck(toCheck(loose).length === 1 && toCheck({ matched: [{ loose: false, days: 0 }] }).length === 0 && toCheck({ matched: [{ loose: false, days: 1 }] }).length === 1, 'to check: another name, or saved on another day');
  const looseDb = { expenses: { txns: [{ id: 'other', type: 'spend', amount: 80, party: 'Kings Bakers', at: at(rows[0], 13) }], accounts: [] }, settings: {} };
  ck(!applyReconcile(looseDb, loose).db.expenses.txns[0].utr, 'a match under another name is not given the UTR: it waits to be checked');
  ck(reconcileStatement({ rows: [rows[0]] }, [{ id: 'other', type: 'spend', amount: 80, party: 'Kings Bakers', at: at(rows[0], 60) }]).missing.length === 1, 'another name over 2 days away does not match');
  ck(reconcileStatement({ rows: [rows[0]] }, [{ id: 'same', type: 'spend', amount: 80, party: 'Tea Corner', at: at(rows[0], 60) }]).matched.length === 1, 'the same name may be up to 3 days away');
  ck(!res.matched.find((m) => m.txn.id === 'tea').loose && !res.matched.find((m) => m.txn.id === 'cash').loose, 'a name sharing a word ("Tea", "ATM") is not marked to check');
  ck(reconcileStatement({ rows: [rows[0]] }, [{ id: 'tied', type: 'spend', amount: 80, at: rows[0].at, utr: '999' }]).missing.length === 1, 'an entry tied to another UTR is not reused');

  section('Statement reconcile: adding what is missing');
  const db = { expenses: { txns, accounts }, settings: { smsAccountMap: {} } };
  const out = applyReconcile(db, res, { add: res.missing });
  ck(out.added === 4 && out.db.expenses.txns.length === txns.length + 4, 'the missing lines are added: ' + out.added);
  const added = out.db.expenses.txns.slice(0, 4);
  ck(added.every((x) => x.needsReview && x.source === 'statement' && x.utr && x.stmtTxnId && x.mode === 'UPI'), 'they wait for review and keep the UTR and the PhonePe id');
  const bakery = added.find((x) => x.utr === '100000000005');
  ck(bakery.type === 'spend' && bakery.amount === 70 && bakery.party === 'CORNER BAKERY' && bakery.account === 'sbi', 'a payment gets the account its digits name: ' + bakery.account);
  const cred = added.find((x) => x.utr === '100000000008');
  ck(cred.isExpense === false && (cred.tags || []).includes('card payment'), 'paying a card through CRED is not counted as spending');
  ck(out.db.expenses.txns.find((x) => x.id === 'tea').utr === '100000000001', 'a matched entry is given its UTR, so the next check is sure');
  ck(!out.db.expenses.txns.find((x) => x.id === 'bus').stmtTxnId, 'a sure match is left as it was');
  const again = reconcileStatement(stmt, out.db.expenses.txns, { accounts });
  ck(again.missing.length === 0 && again.matched.length === LINES.length, 'checking the same statement again: everything matched');
  ck(again.matched.filter((m) => m.sure).length === LINES.length, 'and every match is now sure');
  ck(applyReconcile(out.db, res, { add: res.missing }).added === 0, 'adding the same lines twice adds nothing');
  const atm = entryFromRow(rows[5], { txns: [], accounts });
  ck(atm.type === 'transfer' && atm.toAccount === 'cashw' && atm.account === 'sbi', 'an ATM withdrawal by UPI becomes money moved to Cash');
  const learned = entryFromRow(rows[0], { txns: [{ id: 'p', type: 'spend', amount: 20, party: 'TEA CORNER', category: 'Food', main: 'Daily', at: '2026-11-01T00:00:00.000Z' }], accounts });
  ck(learned.category === 'Food' && learned.suggested, 'a payee you named before gets its category: ' + learned.category);
  ck(entryFromRow(rows[1], { accounts }).type === 'income', 'money received is income');
  ck(applyReconcile(db, { matched: [], missing: [], onlyApp: [] }).db === db, 'nothing to do leaves the data as it was');

  section('Statement reconcile: the account each line was paid from');
  ck(viaIsCard('653003XXXXXXXX80') && !viaIsCard('XXXXXXXXXX0985') && !viaIsCard(''), 'a card used through UPI is told from a bank account');
  ck(viaLabel('653003XXXXXXXX80') === 'Card 653003 ••80' && viaLabel('XXXXXXXXXX0985') === 'Bank account ••0985', 'the names shown for them: ' + viaLabel('653003XXXXXXXX80'));
  const srcs = statementSources(stmt);
  ck(srcs.length === 2 && srcs[0].via === 'XXXXXXXXXX1234' && srcs[0].count === 8 && srcs[1].card && srcs[1].tail === '80' && srcs[1].out === 80, 'the statement paid from one bank account (8 lines) and one card (1 line)');
  const accs2 = [
    { id: 'hdfc', name: 'HDFC Bank AC', kind: 'bank' },
    { id: 'sbi', name: 'SBI', last4: '1234', kind: 'bank' },
    { id: 'sbicard', name: 'SBI Card', kind: 'credit', last4: '5580' },
    { id: 'hdfccard', name: 'HDFC Credit Card', kind: 'credit', last4: '7791' },
    { id: 'cashw', name: 'Cash', kind: 'cash' },
  ];
  ck(guessSourceAccount(srcs[0], accs2) === 'sbi', 'a bank account is found by its last four digits');
  ck(guessSourceAccount(srcs[1], accs2) === 'sbicard', 'a card is found by its last two digits, among cards only');
  ck(guessSourceAccount(srcs[1], [...accs2, { id: 'other', name: 'Axis Card', kind: 'credit', last4: '1180' }]) === null, 'two cards ending the same: no guess');
  ck(guessSourceAccount(srcs[1], accs2, { '111111XXXXXXXX80': 'hdfccard' }) === 'hdfccard', 'what you chose before wins');
  ck(guessSourceAccount(srcs[1], accs2, { '111111XXXXXXXX80': 'gone' }) === 'sbicard', 'a chosen account that was deleted is ignored');
  const af = sourceAccounts(stmt, accs2);
  const onCard = entryFromRow(rows[0], { accounts: accs2, accountFor: af });
  ck(onCard.account === 'sbicard' && onCard.mode === 'Credit Card' && onCard.via === '111111XXXXXXXX80', 'a line paid by card is added on the card, as a credit card payment: ' + onCard.account + ' ' + onCard.mode);
  const onBank = entryFromRow(rows[3], { accounts: accs2, accountFor: af });
  ck(onBank.account === 'sbi' && onBank.mode === 'UPI', 'a line paid from the bank account is added on it');
  ck(entryFromRow(rows[0], { accounts: accs2 }).mode === 'Credit Card', 'a card line is a credit card payment even before its account is chosen');
  const db3 = { expenses: { txns: [], accounts: accs2 }, settings: {} };
  const added3 = applyReconcile(db3, reconcileStatement(stmt, []), { add: [rows[0], rows[3]], accountFor: af }).db;
  ck(added3.expenses.txns.every((x) => x.account === (x.via === '111111XXXXXXXX80' ? 'sbicard' : 'sbi')), 'Add all puts each line on its own account');
  // Entries added before this existed: no account and no via, only the text "paid by 111111XXXXXXXX80".
  const before = { id: 'b1', type: 'spend', amount: 80, party: 'TEA CORNER', source: 'statement', needsReview: true, at: rows[0].at, raw: 'PhonePe statement: Paid to TEA CORNER ₹80 · paid by 111111XXXXXXXX80 · UTR 100000000001' };
  const saved = { ...before, id: 'b2', needsReview: false, account: 'hdfc' };
  const db4 = { expenses: { txns: [before, saved], accounts: accs2 }, settings: {} };
  ck(strayEntries(db4.expenses.txns, '111111XXXXXXXX80', 'hdfccard').map((x) => x.id).join() === 'b1', 'entries added earlier and still waiting are found by the text they keep; one you saved is left alone');
  const ch = chooseSourceAccount(db4, '111111XXXXXXXX80', 'hdfccard');
  const b1 = ch.db.expenses.txns.find((x) => x.id === 'b1');
  ck(ch.changed === 1 && b1.account === 'hdfccard' && b1.mode === 'Credit Card' && ch.db.expenses.txns.find((x) => x.id === 'b2').account === 'hdfc', 'choosing the card moves the waiting entry onto it');
  ck(ch.db.settings.stmtAccountMap['111111XXXXXXXX80'] === 'hdfccard', 'and the choice is remembered for the next statement');
  ck(chooseSourceAccount(ch.db, '111111XXXXXXXX80', 'hdfccard').changed === 0, 'choosing it again moves nothing');
  ck(ch.moves.length === 1 && ch.moves[0].id === 'b1', 'choosing lists the entries it moved');
  const edited = { ...ch.db, expenses: { ...ch.db.expenses, txns: [...ch.db.expenses.txns, { id: 'new', type: 'spend', amount: 5, at: rows[0].at }] } };
  const back = undoMoves(edited, ch.moves);
  ck(!back.expenses.txns.find((x) => x.id === 'b1').account && back.expenses.txns.find((x) => x.id === 'b1').mode === before.mode && back.expenses.txns.some((x) => x.id === 'new'), 'undo puts back only the moved entries, keeping anything added since');
  ck(undoMoves(db4, []) === db4, 'undo with nothing moved changes nothing');
  ck(rememberSourceAccount({}, '653003XXXXXXXX80', 'sbicard')['653003XXXXXXXX80'] === 'sbicard' && !('653003XXXXXXXX80' in rememberSourceAccount({ '653003XXXXXXXX80': 'x' }, '653003XXXXXXXX80', null)), 'an account saved in the form is remembered for its statement source; none clears it');
  ck(Object.keys(cleanStmtAccountMap({ '653003XXXXXXXX80': 'a', 'bad key!': 'b', XXXX0985: 5 })).join() === '653003XXXXXXXX80', 'the remembered choices are cleaned when read from a backup');
}
