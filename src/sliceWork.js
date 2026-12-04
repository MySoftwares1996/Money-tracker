import { Deflate } from 'pako';
import { toBase64 } from './vaultCrypto';

/**
 * Big byte work done a slice at a time, handing the JS thread back to the screen between slices. A backup's 5 MB part
 * gzipped in one call held the thread for most of a second on a fast computer and several seconds on a phone (the app
 * froze while the daily backup ran); now no stretch runs much past BREATH_MS before taps and scrolling get their turn.
 * The output is the same format (one gzip stream, one base64 text), so every older reader still opens it.
 */
export const GZIP_SLICE = 16 * 1024;
export const B64_SLICE = 48 * 1024;      // a multiple of 3: the slices' base64 joined is exactly the whole one's
export const BREATH_MS = 12;
/**
 * gzip level 6 (pako's own default, now stated). Measured in node on 5.3 MB of record-like JSON: level 6 -> 10.2% of the size in
 * 187 ms, level 9 -> 9.5% in 408 ms (2.2x slower for 7% less); level 1 -> 11.0% in 82 ms. On photo/PDF data (base64 of random bytes,
 * what a JPEG looks like) every level gives 75.3% (6 bits of every 8 are real data), so 9 buys nothing there and costs the same
 * time. Photos and scans are nearly all of a big backup, so level 9 would make a phone's backup slower for almost no saving.
 */
export const GZIP_LEVEL = 6;

/** Lets the screen draw a frame and handle a touch before the next slice. */
export const breathe = () => new Promise((r) => setTimeout(r, 0));

/**
 * A pause to call after each slice: it breathes only once BREATH_MS have passed since the last breath, so a fast phone
 * is not slowed by a wait after every small slice and a slow one still never holds the screen for long.
 */
export function pacer(ms = BREATH_MS, pause = breathe, now = Date.now) {
  let since = now();
  return async () => {
    if (now() - since < ms) return;
    await pause();
    since = now();
  };
}

/** gzip of `bytes` (a Uint8Array), fed to pako's streaming Deflate a slice at a time. */
export async function gzipInSlices(bytes, slice = GZIP_SLICE, pause = pacer()) {
  const d = new Deflate({ gzip: true, level: GZIP_LEVEL });
  for (let i = 0; i < bytes.length; i += slice) {
    d.push(bytes.subarray(i, i + slice), false);
    if (d.err) throw new Error(d.msg || 'Could not compress the backup');
    await pause();
  }
  d.push(new Uint8Array(0), true);
  if (d.err) throw new Error(d.msg || 'Could not compress the backup');
  return d.result;
}

/** The base64 of `bytes`, B64_SLICE at a time: the same text toBase64 gives in one go. */
export async function base64InSlices(bytes, slice = B64_SLICE, pause = pacer()) {
  if (bytes.length <= slice) return toBase64(bytes);
  const out = [];
  for (let i = 0; i < bytes.length; i += slice) {
    out.push(toBase64(bytes.subarray(i, i + slice)));
    await pause();
  }
  return out.join('');
}
