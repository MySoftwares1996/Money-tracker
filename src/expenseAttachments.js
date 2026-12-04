/**
 * Receipt photos on expense transactions - the same soft-copy-file pattern
 * as Health Records (healthRecordsCore.js), just over a flat array of
 * transactions instead of a patients -> doctors -> documents tree.
 */
import { uid } from './storeCore';

/** Every attachment across every transaction, flattened - for pruning orphaned files after a restore. */
export function allExpenseAttachments(txns = []) {
  const out = [];
  for (const x of txns) out.push(...(x.attachments || []));
  return out;
}

const extOf = (uri = '') => (uri.split('?')[0].split('.').pop() || '').toLowerCase();

/**
 * For export: each attachment's file content goes into the JSON as base64,
 * so the one backup file carries receipt photos with it. A file missing on
 * disk is skipped rather than failing the whole backup.
 */
export async function packExpenseAttachments(txns = [], readBase64) {
  const out = [];
  for (const x of txns) {
    if (!x.attachments?.length) { out.push(x); continue; }
    const attachments = [];
    for (const a of x.attachments) {
      try {
        const base64 = await readBase64(a.uri);
        // Files left out of this backup: keep the reference, so a restore on this phone keeps the file.
        if (!base64) { attachments.push(a); continue; }
        attachments.push({ id: a.id, name: a.name, kind: a.kind, ext: extOf(a.uri) || (a.kind === 'pdf' ? 'pdf' : a.kind === 'file' ? 'bin' : 'jpg'), base64 });
      } catch {
        // missing on disk - drop silently, same as Health Records
      }
    }
    out.push({ ...x, attachments });
  }
  return out;
}

/**
 * For restore: writes each embedded file back to local storage and points the transaction at it. A reference with no
 * file in it (a backup made without the files) is kept only when `exists` says the file is on this phone - on another
 * phone it would point at nothing.
 */
export async function unpackExpenseAttachments(txns = [], writeBase64, exists = null) {
  const out = [];
  for (const x of txns) {
    if (!x.attachments?.length) { out.push(x); continue; }
    const attachments = [];
    for (const a of x.attachments) {
      if (a.uri && !a.base64) { if (!exists || await exists(a.uri)) attachments.push(a); continue; } // already a local file reference
      if (!a.base64) continue;
      const uri = await writeBase64(a.base64, a.ext || (a.kind === 'pdf' ? 'pdf' : a.kind === 'file' ? 'bin' : 'jpg'));
      attachments.push({ id: a.id || uid(), uri, name: a.name, kind: a.kind === 'pdf' || a.kind === 'file' ? a.kind : 'image' });
    }
    out.push({ ...x, attachments });
  }
  return out;
}

/* ---------- Shopkeeper bills (one file per ledger entry, in the same attachments folder) ---------- */

/** Every bill file across the Shopkeeper's entries - for pruning orphaned files after a restore. */
export const allShopBills = (shop) => (shop?.entries || []).map((e) => e?.bill).filter((b) => b?.uri);

/** For export: each entry's bill goes into the JSON as base64. A file missing on disk is dropped, not fatal. */
export async function packShopBills(shop, readBase64) {
  const entries = [];
  for (const e of shop?.entries || []) {
    if (!e?.bill?.uri) { entries.push(e); continue; }
    try {
      const base64 = await readBase64(e.bill.uri);
      // Files left out of this backup: keep the reference, so a restore on this phone keeps the file.
      if (!base64) { entries.push(e); continue; }
      entries.push({ ...e, bill: { id: e.bill.id, name: e.bill.name, kind: e.bill.kind, ext: extOf(e.bill.uri) || (e.bill.kind === 'file' ? 'bin' : 'pdf'), base64 } });
    } catch { entries.push({ ...e, bill: null }); }
  }
  return { ...shop, entries };
}

/** For restore: embedded bills are written back to files; a bill that already points at a file is kept when the file is here. */
export async function unpackShopBills(shop, writeBase64, exists = null) {
  const entries = [];
  for (const e of shop?.entries || []) {
    const b = e?.bill;
    if (!b) { entries.push(e); continue; }
    if (b.uri && !b.base64) { entries.push(!exists || await exists(b.uri) ? e : { ...e, bill: null }); continue; }
    if (!b.base64) { entries.push({ ...e, bill: null }); continue; }
    const uri = await writeBase64(b.base64, b.ext || 'pdf');
    entries.push({ ...e, bill: { id: b.id || uid(), uri, name: b.name || 'bill', kind: b.kind === 'file' ? 'file' : b.kind === 'image' ? 'image' : 'pdf' } });
  }
  return { ...shop, entries };
}
