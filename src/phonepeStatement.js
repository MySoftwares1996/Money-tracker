/**
 * A PhonePe transaction statement (the PDF from PhonePe > History > Download statement), read from its text lines (src/pdfText.js).
 * Pure; tested in tests/suites/statement-reconcile.mjs.
 *
 * Each entry of the statement reads:
 *   Dec 09, 2026   Paid to Redbus India Private Limited   DEBIT   ₹2,269
 *   01:41 pm       Transaction ID T2612091341319500110777
 *                  UTR No. 611539132704
 *                  Paid by 653003XXXXXXXX80
 * A long name can wrap onto the next lines ("Paid to" / "KAILA SANDEEP KUMAR MS KINGS FAST FOOD AND" / "JUICES"). The time's ':' may
 * be missing (Chrome's PDFs have no letter for it), so "0141 pm" is read as 01:41 pm.
 */

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const START = /^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b\s*(.*)$/;
const TAIL = /^(.*?)\s*\b(DEBIT|CREDIT)\b\s*(?:₹|Rs\.?|INR)?\s*([\d,]+(?:\.\d+)?)\s*$/i;
const TIME = /^(\d{1,2})\D?(\d{2})\s*([ap])\.?\s*m\.?\b\s*(.*)$/i;
const NOISE = /^(?:Page \d+ of \d+|Date\s+Transaction Details|This is (?:a|an) (?:system|automatically) generated|Customer\(s\)|of any errors|terms-conditions|Disclaimer|etc\. through|the recipient|https?:\/\/)/i;

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const money = (s) => Math.round(Number(String(s).replace(/,/g, '')) * 100) / 100;

/** The digits a masked account or card ends with: "XXXXXXXXXX0985" -> "0985", "653003XXXXXXXX80" -> "80". */
export function maskedTail(masked) {
  const m = /(\d+)\s*$/.exec(String(masked || ''));
  return m ? m[1] : '';
}

/** "Paid to X" -> { kind: 'paid', party: 'X' }; also Received from, Transfer to, Requested by, Refund from. */
export function splitDetails(text) {
  const s = clean(text);
  const rules = [
    [/^Paid to\s*/i, 'paid'], [/^Received from\s*/i, 'received'], [/^Transfer(?:red)? to\s*/i, 'transfer'],
    [/^Requested by\s*/i, 'request'], [/^Refund (?:from|for)\s*/i, 'refund'], [/^Mobile recharged?\s*/i, 'paid'],
  ];
  for (const [re, kind] of rules) if (re.test(s)) return { kind, party: clean(s.replace(re, '')) };
  return { kind: 'other', party: s };
}

/**
 * Lines (one array per page, or one flat array) -> { rows, from, to, problems }. Each row:
 *   { at (ISO), dir: 'debit' | 'credit', amount, kind, party, txnId, utr, via (the masked account / card), viaTail, line }
 * `from` / `to` are the statement's own period ("01 Dec, 2026 - 31 Dec, 2026") as YYYY-MM-DD, when it says so.
 * `problems` counts entry starts that could not be read (an amount or type missing), so the screen can say some were skipped.
 */
export function parsePhonePeStatement(pages) {
  const lines = (Array.isArray(pages[0]) ? pages.flat() : pages).map((l) => String(l || '').replace(/\t/g, '  ').trim()).filter(Boolean);
  const rows = [];
  let cur = null;
  let problems = 0;
  let from = null; let to = null;
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const period = lines.slice(0, 6).map((l) => /(\d{1,2})\s+([A-Za-z]{3})[a-z]*,?\s+(\d{4})\s*[-–to]+\s*(\d{1,2})\s+([A-Za-z]{3})[a-z]*,?\s+(\d{4})/.exec(l)).find(Boolean);
  if (period) {
    const a = new Date(Number(period[3]), MONTHS[period[2].toLowerCase()], Number(period[1]));
    const b = new Date(Number(period[6]), MONTHS[period[5].toLowerCase()], Number(period[4]));
    if (!Number.isNaN(a.getTime()) && !Number.isNaN(b.getTime())) { from = ymd(a); to = ymd(b); }
  }

  const finish = () => {
    if (!cur) return;
    const { kind, party } = splitDetails(cur.details.join(' '));
    const d = new Date(cur.y, cur.mo, cur.d, cur.h, cur.mi);
    rows.push({
      at: d.toISOString(), dir: cur.dir, amount: cur.amount, kind, party: party || (cur.dir === 'credit' ? 'Received' : 'Paid'),
      txnId: cur.txnId || '', utr: cur.utr || '', via: cur.via || '', viaTail: maskedTail(cur.via), line: rows.length + 1,
    });
    cur = null;
  };

  for (const line of lines) {
    const st = START.exec(line);
    if (st && MONTHS[st[1].toLowerCase()] != null) {
      const tail = TAIL.exec(st[4] || '');
      if (!tail) { if (/\b(?:DEBIT|CREDIT)\b/i.test(line)) problems += 1; continue; }   // a date without an amount: not an entry start
      finish();
      cur = {
        y: Number(st[3]), mo: MONTHS[st[1].toLowerCase()], d: Number(st[2]), h: 0, mi: 0,
        dir: tail[2].toUpperCase() === 'CREDIT' ? 'credit' : 'debit', amount: money(tail[3]),
        details: tail[1] ? [tail[1]] : [], txnId: '', utr: '', via: '', timed: false, closed: false,
      };
      continue;
    }
    if (!cur) continue;
    if (NOISE.test(line)) { if (/^(?:This is an automatically|Disclaimer)/i.test(line)) finish(); continue; }
    let rest = line;
    if (!cur.timed) {
      const tm = TIME.exec(rest);
      if (tm) {
        let h = Number(tm[1]) % 12;
        if (tm[3].toLowerCase() === 'p') h += 12;
        cur.h = h; cur.mi = Math.min(59, Number(tm[2])); cur.timed = true;
        rest = tm[4] || '';
        if (!rest) continue;
      }
    }
    const id = /Transaction ID\s*:?\s*([A-Z0-9]+)/i.exec(rest);
    if (id) { cur.txnId = id[1]; cur.closed = true; continue; }
    const utr = /UTR\s*(?:No\.?|Number)?\s*:?\s*([A-Z0-9]+)/i.exec(rest);
    if (utr) { cur.utr = utr[1]; cur.closed = true; continue; }
    const via = /^(?:Paid by|Credited to|Debited from|Paid from)\s*(\S.*)$/i.exec(rest);
    if (via) { cur.via = clean(via[1]); cur.closed = true; continue; }
    if (!cur.closed) cur.details.push(rest);      // a long name wrapped onto the next line
  }
  finish();
  return { rows, from, to, problems };
}

/** Does this text look like a PhonePe statement? (its title, or several "Transaction ID T..." lines) */
export function looksLikePhonePe(pages) {
  const text = (Array.isArray(pages[0]) ? pages.flat() : pages).slice(0, 80).join('\n');
  return /Transaction Statement for/i.test(text) || (text.match(/Transaction ID\s+[TD]\d{6,}/g) || []).length >= 2;
}
