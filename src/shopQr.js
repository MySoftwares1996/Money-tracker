/**
 * QR codes for UPI payment links, drawn by the app itself (no network, no native module): qrcode-generator works out the
 * squares; the screen draws them with react-native-svg and the statement PDF with pdf-lib rectangles. Pure, so it is tested.
 */
import qrcode from 'qrcode-generator';

/** The QR code for `text` as rows of true (dark) / false (light) squares. Error correction 'M' survives a smudge or a crease. */
export function qrMatrix(text, ecc = 'M') {
  const s = String(text || '');
  if (!s) return [];
  const q = qrcode(0, ecc);
  q.addData(s, 'Byte');
  q.make();
  const n = q.getModuleCount();
  const out = [];
  for (let r = 0; r < n; r++) {
    const row = [];
    for (let c = 0; c < n; c++) row.push(q.isDark(r, c));
    out.push(row);
  }
  return out;
}

/**
 * The dark squares as one SVG path ("M x y h w v 1 h -w z" per run of dark squares on a row), so a 1,000-square code is one
 * element to draw, not a thousand. `margin` squares of white are left round it (a scanner needs 2 to 4).
 */
export function qrPath(matrix, margin = 0) {
  const parts = [];
  matrix.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) { x++; continue; }
      let w = 1;
      while (x + w < row.length && row[x + w]) w++;
      parts.push(`M${x + margin} ${y + margin}h${w}v1h${-w}z`);
      x += w;
    }
  });
  return parts.join('');
}

/** The runs of dark squares as rectangles { x, y, w } (one square high), for the PDF. */
export function qrRuns(matrix) {
  const out = [];
  matrix.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) { x++; continue; }
      let w = 1;
      while (x + w < row.length && row[x + w]) w++;
      out.push({ x, y, w });
      x += w;
    }
  });
  return out;
}
