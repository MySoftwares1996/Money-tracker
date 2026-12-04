import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { CATEGORIES } from './categories';
import { normalize, rowsFor } from './store';
import { today } from './format';

async function shareText(filename, text, mimeType) {
  const file = new File(Paths.cache, filename);
  file.create({ overwrite: true });
  await file.write(text);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device');
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: filename });
}

/** Share the full portfolio as a JSON file (save to Drive, email it, etc.). */
export async function exportBackup(state) {
  const payload = { app: 'investment-tracker', exportedAt: new Date().toISOString(), ...state };
  await shareText(`investment-tracker-backup-${today()}.json`, JSON.stringify(payload, null, 2), 'application/json');
}

/** Let the user pick a backup JSON file. Resolves to a normalized state, or null if cancelled. */
export async function pickBackup() {
  const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
  if (res.canceled || !res.assets || !res.assets.length) return null;
  const text = await new File(res.assets[0].uri).text();
  let parsed;
  try { parsed = JSON.parse(text); } catch (e) { throw new Error('That file is not valid JSON.'); }
  if (!parsed || typeof parsed !== 'object' || !parsed.holdings) throw new Error('This is not an Investment Tracker backup file.');
  return normalize(parsed);
}

function csvCell(v) {
  if (Array.isArray(v)) v = v.map((l) => (l.qty !== undefined ? `${l.qty} @ ${l.price}` : `${l.amount}${l.units ? ` for ${l.units} units` : ''}${l.price ? ` @ NAV ${l.price}` : ''}`) + (l.date ? ' on ' + l.date : '')).join('; ');
  const s = v === undefined || v === null ? '' : String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function categoryCSV(state, cat) {
  const header = ['Category'].concat(cat.fields.map((f) => f.label), ['Invested (₹)', 'Current value (₹)', 'Gain (₹)', 'Gain %', 'CAGR %']);
  const lines = [header.map(csvCell).join(',')];
  rowsFor(state, cat).forEach((r) => {
    const vals = [cat.label].concat(cat.fields.map((f) => r.item[f.key]));
    vals.push(r.v.invested.toFixed(2), r.v.current.toFixed(2), r.v.gain.toFixed(2),
      r.gainPct === null ? '' : (r.gainPct * 100).toFixed(2), r.cagr === null ? '' : (r.cagr * 100).toFixed(2));
    lines.push(vals.map(csvCell).join(','));
  });
  return lines.join('\n');
}

/** Share one category (or all, when cat is null) as CSV for Excel / Google Sheets. */
export async function exportCSV(state, cat) {
  const cats = cat ? [cat] : CATEGORIES;
  const text = cats.map((c) => categoryCSV(state, c)).join('\n\n');
  await shareText(`${cat ? cat.id : 'all-holdings'}-${today()}.csv`, '﻿' + text, 'text/csv');
}
