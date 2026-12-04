/**
 * The fonts the shop PDFs (and every simplePdf report) print with, so Telugu and Hindi names and notes come out as letters
 * instead of "????": Noto Sans (Latin, with the ₹ sign), Noto Sans Telugu and Noto Sans Devanagari, regular and bold,
 * bundled in assets/fonts (SIL Open Font License, see assets/fonts/OFL.txt). They ship inside the JavaScript update as
 * assets, so no native module is needed: expo-asset puts each file on the phone and expo-file-system reads it.
 *
 * Only the scripts a PDF actually uses are read, once, and kept in memory for the next PDF.
 */
import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import { quiet } from './errorLog';

const SCRIPTS = ['latin', 'te', 'hi'];

// The require() calls are inside a function: Metro bundles the files, and tests (plain node, no require) never reach it.
function bundled() {
  return {
    latin: [require('../assets/fonts/NotoSans-Regular.ttf'), require('../assets/fonts/NotoSans-Bold.ttf')],
    te: [require('../assets/fonts/NotoSansTelugu-Regular.ttf'), require('../assets/fonts/NotoSansTelugu-Bold.ttf')],
    hi: [require('../assets/fonts/NotoSansDevanagari-Regular.ttf'), require('../assets/fonts/NotoSansDevanagari-Bold.ttf')],
  };
}

const cache = {};

async function readModule(mod) {
  const asset = Asset.fromModule(mod);
  if (!asset.localUri) await asset.downloadAsync();
  return FileSystem.readAsStringAsync(asset.localUri || asset.uri, { encoding: 'base64' });
}

/**
 * { latin: { regular, bold }, te: {...}, hi: {...} } as base64, for the scripts asked for. A script whose font cannot be
 * read is left out (its letters then print as "?"); null when nothing could be read (the PDF falls back to Helvetica).
 */
export async function loadPdfFonts(scripts = SCRIPTS) {
  if (typeof require !== 'function') return null;          // plain node (tests): no bundled assets
  let files;
  try { files = bundled(); } catch (e) { quiet('shopPdfFonts')(e); return null; }
  const out = {};
  for (const sc of new Set(['latin', ...scripts])) {
    if (!files[sc]) continue;
    try {
      if (!cache[sc]) cache[sc] = { regular: await readModule(files[sc][0]), bold: await readModule(files[sc][1]) };
      out[sc] = cache[sc];
    } catch (e) { quiet('shopPdfFonts')(e); }
  }
  return out.latin ? out : null;
}
