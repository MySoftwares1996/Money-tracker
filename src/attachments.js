import { Image } from 'react-native';
import { missingFolder } from './appExtras';
import { quiet } from './errorLog';
import { pickDocument } from './pickDocument';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import { uid } from './storeCore';
import { buildPdfBase64 } from './pdfBuilder';

const ATTACHMENT_DIR = (FileSystem.documentDirectory || FileSystem.cacheDirectory) + 'health-records/';
const DIR = ATTACHMENT_DIR;

async function ensureDir() {
  const info = await FileSystem.getInfoAsync(DIR);
  if (!info.exists) await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
}

const IMAGE_EXT = /^(jpg|jpeg|png|webp|heic|heif)$/;

/**
 * Copies a picked file into the app's own document directory under a unique
 * name, so it survives independently of wherever the original came from (a
 * gallery photo, a downloaded PDF, the camera's temp file) - a permanent soft
 * copy, not a reference to a picker result that could later move or vanish.
 */
async function keepCopy(file, kind) {
  await ensureDir();
  const id = uid();
  const rawExt = (file.name || file.uri || '').split('?')[0].split('.').pop()?.toLowerCase();
  const ext = kind === 'pdf' ? 'pdf' : kind === 'file' ? (rawExt && /^[a-z0-9]{1,5}$/.test(rawExt) ? rawExt : 'bin') : (rawExt && IMAGE_EXT.test(rawExt) ? rawExt : 'jpg');
  const dest = `${DIR}${id}.${ext}`;
  await FileSystem.copyAsync({ from: file.uri, to: dest });
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;  // local, not UTC
  return { id, uri: dest, name: file.name || `${kind === 'pdf' ? 'document' : 'photo'}-${day}.${ext}`, kind };
}

/**
 * Saves an edited (cropped / filtered) image as a NEW file and returns the
 * updated attachment. A new name rather than overwriting keeps the original
 * intact until the record itself is saved, and stops <Image> showing a
 * cached copy of the old picture.
 */
export async function saveEditedImage(att, base64) {
  await ensureDir();
  const uri = `${DIR}${uid()}.jpg`;
  await FileSystem.writeAsStringAsync(uri, base64, { encoding: 'base64' });
  const name = (att.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg';
  return { ...att, uri, name };
}

/** Removes a file from local storage - call when a record (or one of its attachments) is deleted. */
export async function deleteFile(uri) {
  if (!uri) return;
  try { await FileSystem.deleteAsync(uri, { idempotent: true }); } catch { /* already gone - fine */ }
}
export const deleteAttachment = (att) => deleteFile(att?.uri);

/** Writes a base64 string (from a restored backup) to a fresh local file and returns its URI. */
export async function writeAttachmentFromBase64(base64, ext = 'jpg') {
  await ensureDir();
  const dest = `${DIR}${uid()}.${ext}`;
  await FileSystem.writeAsStringAsync(dest, base64, { encoding: 'base64' });
  return dest;
}

/** Reads a local attachment file back out as a base64 string, for the backup export. */
export async function readAttachmentAsBase64(uri) {
  return FileSystem.readAsStringAsync(uri, { encoding: 'base64' });
}

/**
 * Deletes every file in the attachments folder that no record points at any
 * more - run after a restore, so a replace (or a merge that skipped records
 * already on the phone) does not leave orphaned photos filling storage.
 */
export async function pruneAttachments(keepUris = []) {
  const keep = new Set(keepUris);
  let names = [];
  try { names = await FileSystem.readDirectoryAsync(DIR); } catch (e) { if (!missingFolder(e)) quiet('attachments')(e); return; }
  for (const n of names) {
    if (!keep.has(DIR + n)) await deleteFile(DIR + n);
  }
}

const MAX_SIDE = 1600;
const dayStamp = () => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; };

/** A picture as a JPEG small enough for a PDF page (long side 1600 px), with its size. Also turns HEIC / WebP / PNG into JPEG. */
export async function toJpegPart(uri, { quality = 0.82, maxSide = MAX_SIDE } = {}) {
  // Size first (cheap), so a big photo is decoded once, already shrunk, instead of once whole and once again.
  let size = null;
  try { size = await new Promise((res, rej) => Image.getSize(uri, (width, height) => res({ width, height }), rej)); } catch (e) { quiet('attachments')(e); size = null; }
  const actions = size && Math.max(size.width, size.height) > maxSide ? [{ resize: size.width >= size.height ? { width: maxSide } : { height: maxSide } }] : [];
  let r = await ImageManipulator.manipulateAsync(uri, actions, { format: ImageManipulator.SaveFormat.JPEG, compress: quality });
  if (!actions.length && Math.max(r.width, r.height) > maxSide) {        // the size was unknown: shrink now
    const first = r;
    r = await ImageManipulator.manipulateAsync(uri, [{ resize: r.width >= r.height ? { width: maxSide } : { height: maxSide } }], { format: ImageManipulator.SaveFormat.JPEG, compress: quality });
    FileSystem.deleteAsync(first.uri, { idempotent: true }).catch(quiet('attachments'));
  }
  const base64 = await FileSystem.readAsStringAsync(r.uri, { encoding: 'base64' });
  FileSystem.deleteAsync(r.uri, { idempotent: true }).catch(quiet('attachments'));      // the cache copy is no longer needed
  return { type: 'image', base64, width: r.width, height: r.height };
}

export const isPdfFile = (f) => (f.mimeType || '').includes('pdf') || /\.pdf$/i.test(f.name || '');
export const isImageFile = (f) => (f.mimeType || '').startsWith('image/') || /\.(jpe?g|png|webp|heic|heif|bmp|gif)$/i.test(f.name || '');

/**
 * Whatever was chosen or photographed, as attachments to keep. Every picture and PDF goes into ONE PDF
 * (a page per picture, a PDF's own pages as they are), so pages stay together and no loose images are kept;
 * any other kind of file (Word, Excel, text...) is kept as it is. files: [{ uri, name?, mimeType? }].
 * Returns [{ id, uri, name, kind: 'pdf' | 'file' }].
 */
export async function attachFiles(files = []) {
  await ensureDir();
  const parts = [];
  const others = [];
  for (const f of files) {
    if (isPdfFile(f)) parts.push({ type: 'pdf', base64: await FileSystem.readAsStringAsync(f.uri, { encoding: 'base64' }) });
    else if (isImageFile(f)) parts.push(await toJpegPart(f.uri));
    else others.push(await keepCopy(f, 'file'));
  }
  const out = [];
  if (parts.length) {
    const id = uid();
    const uri = `${DIR}${id}.pdf`;
    await FileSystem.writeAsStringAsync(uri, await buildPdfBase64(parts), { encoding: 'base64' });
    const pages = parts.length;
    out.push({ id, uri, name: `Scan-${dayStamp()}${pages > 1 ? `-${pages}pages` : ''}.pdf`, kind: 'pdf' });
  }
  return [...out, ...others];
}

/** One picked or photographed file kept as it is (a picture stays a picture, a PDF a PDF): { id, uri, name, kind: 'image' | 'pdf' | 'file' }. For notes. */
export const keepAttachment = (file) => keepCopy(file, isPdfFile(file) ? 'pdf' : isImageFile(file) ? 'image' : 'file');

/** A picture from the gallery ({ uri, name, mimeType }) or null if cancelled. */
export async function pickPhoto() {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
  const file = !res.canceled && res.assets?.[0];
  return file?.uri ? { uri: file.uri, name: file.fileName || 'photo.jpg', mimeType: file.mimeType || 'image/jpeg' } : null;
}

/** Any file type from the phone (several at once): PDFs, pictures, e-mail attachments, documents. */
export async function pickAnyFiles() {
  const picked = await pickDocument({ type: '*/*', multiple: true, copyToCacheDirectory: true });
  if (picked.canceled) return [];
  return (picked.assets || []).filter((f) => f?.uri).map((f) => ({ uri: f.uri, name: f.name, mimeType: f.mimeType }));
}

/** One page from the camera ({ uri }) or null if cancelled. */
export async function takePage() {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) throw new Error('Camera permission is off. Allow it for this app in Android Settings > Apps > Monthly Expenses > Permissions.');
  const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.9 });
  const file = !res.canceled && res.assets?.[0];
  return file?.uri ? { uri: file.uri, name: file.fileName || 'page.jpg', mimeType: 'image/jpeg' } : null;
}
