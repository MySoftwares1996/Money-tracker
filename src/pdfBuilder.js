import { PDFDocument } from 'pdf-lib';

const A4 = [595.28, 841.89];
const MARGIN = 14;
const FIT_LONG_SIDE = 842;     // "fit to the picture": the page is the picture's own shape, its long side this many points

/**
 * One PDF from many pages, as base64. Each part is
 *   { type: 'image', base64, width, height }   a JPEG - one page, the picture fitted to an A4 page
 *   { type: 'pdf', base64 }                    every page of that PDF, as it is
 * in the order given. A wide picture gets a landscape page. Pure (no file access), so it is tested.
 * options: { pageSize: 'a4' (default) | 'fit', margin: points around the picture (default 14) }.
 */
export async function buildPdfBase64(parts = [], { pageSize = 'a4', margin = MARGIN } = {}) {
  const doc = await PDFDocument.create();
  for (const p of parts) {
    if (p.type === 'pdf') {
      let src;
      try { src = await PDFDocument.load(p.base64); }
      catch (e) { throw new Error(/encrypt/i.test(String(e?.message || e)) ? 'A PDF you added is protected with a password. Remove the protection first, then add it again.' : 'A PDF you added could not be read.'); }
      const pages = await doc.copyPages(src, src.getPageIndices());
      pages.forEach((pg) => doc.addPage(pg));
    } else {
      const img = await doc.embedJpg(p.base64);
      const w = p.width || img.width;
      const h = p.height || img.height;
      let pw; let ph;
      if (pageSize === 'fit') {
        const k = FIT_LONG_SIDE / Math.max(w, h);
        pw = w * k + 2 * margin; ph = h * k + 2 * margin;
      } else {
        [pw, ph] = w > h ? [A4[1], A4[0]] : A4;
      }
      const scale = Math.min((pw - 2 * margin) / w, (ph - 2 * margin) / h);
      const dw = w * scale;
      const dh = h * scale;
      const page = doc.addPage([pw, ph]);
      page.drawImage(img, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
    }
  }
  return doc.saveAsBase64();
}
