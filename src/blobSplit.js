/**
 * Splits a backup into a small "core" and the big embedded files (the base64 of photos, PDFs and scans), so a backup of any
 * size can be sent to the cloud in parts of a safe size and nothing is ever left out. Pure, so it is tested.
 *
 * A string of BLOB_MIN characters or more is replaced in the core by { $blob: 'b3' } and kept aside. Each blob is cut
 * into pieces of at most PART_CHARS, and pieces are packed into parts of at most PART_CHARS. joinBlobs puts it all back.
 */
const BLOB_MIN = 60000;
// A sealed part is about as long as the text it holds, and the cloud script takes at most 9,000,000 characters in one request
// (MAX_BACKUP_CHARS in apps-script/UserSheet.gs): 8,000,000 leaves room for the part's own wrapping.
export const PART_CHARS = 8000000;

export function splitBlobs(value, minLen = BLOB_MIN) {
  const blobs = [];
  const walk = (v) => {
    if (typeof v === 'string') {
      if (v.length < minLen) return v;
      const id = `b${blobs.length}`;
      blobs.push({ id, data: v });
      return { $blob: id };
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = walk(v[k]); return o; }
    return v;
  };
  return { core: walk(value), blobs };
}

/** The blobs as parts: an array of arrays of pieces { id, n, of, data }, each part at most `limit` characters. */
export function planParts(blobs, limit = PART_CHARS) {
  const parts = [];
  let cur = [];
  let size = 0;
  for (const b of blobs) {
    const of = Math.max(1, Math.ceil(b.data.length / limit));
    for (let n = 0; n < of; n++) {
      const piece = b.data.slice(n * limit, (n + 1) * limit);
      if (size + piece.length > limit && cur.length) { parts.push(cur); cur = []; size = 0; }
      cur.push({ id: b.id, n, of, data: piece });
      size += piece.length;
    }
  }
  if (cur.length) parts.push(cur);
  return parts;
}

/** Pieces from any number of parts back into whole blobs: { id: string }. Throws if a piece is missing. */
export function assemble(parts) {
  const got = {};
  for (const part of parts) for (const p of part) { (got[p.id] ||= { of: p.of, pieces: [] }).pieces[p.n] = p.data; }
  const out = {};
  for (const id of Object.keys(got)) {
    const g = got[id];
    for (let n = 0; n < g.of; n++) if (typeof g.pieces[n] !== 'string') throw new Error('The backup is missing a piece');
    out[id] = g.pieces.join('');
  }
  return out;
}

export function joinBlobs(core, map) {
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      if (typeof v.$blob === 'string' && Object.keys(v).length === 1) {
        if (typeof map[v.$blob] !== 'string') throw new Error('The backup is missing a file');
        return map[v.$blob];
      }
      const o = {}; for (const k of Object.keys(v)) o[k] = walk(v[k]); return o;
    }
    return v;
  };
  return walk(core);
}
