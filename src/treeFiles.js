/**
 * Files in a folder the person picked with the system folder picker, which can be a folder on the phone or a folder in Google Drive. With the native
 * calls (modules/native-tools: DocumentsContract on the picked folder, the way a plain Android app does it) every kind of folder works, Google Drive's
 * included. A build made before those calls existed falls back to Expo's file-system helpers, which work for phone folders only.
 */
import * as FileSystem from 'expo-file-system/legacy';
import Native from '../modules/native-tools';

const SAF = FileSystem.StorageAccessFramework;

/** Whether this build can write into any folder, Google Drive's included. */
export const nativeTree = () => !!(Native && Native.treeList && Native.treeCreateFile && Native.treeWriteFile && Native.treeReadFile && Native.treeDelete);

const nameOfUri = (uri) => { try { return decodeURIComponent(String(uri)).split('/').pop().split(':').pop(); } catch { return String(uri); } };

/** Keeps access to the folder across restarts. */
export async function persistFolder(tree) { if (Native && Native.treePersist) { try { await Native.treePersist(tree); } catch { /* the grant of this session still works */ } } }

/** The files in the folder: [{ uri, name, size, modified }]. Throws when the folder cannot be listed. */
export async function listFolder(tree) {
  if (nativeTree()) return (await Native.treeList(tree)).map((f) => ({ uri: f.uri, name: f.name, size: f.size || 0, modified: f.modified || 0 }));
  return (await SAF.readDirectoryAsync(tree)).map((u) => ({ uri: u, name: nameOfUri(u), size: 0, modified: 0 }));
}

/** Makes a file in the folder holding `text`; returns its address. */
export async function createFile(tree, name, text) {
  if (nativeTree()) return Native.treeCreateFile(tree, name, 'application/json', text);
  const uri = await SAF.createFileAsync(tree, name.replace(/\.json$/i, ''), 'application/json');
  try { await SAF.writeAsStringAsync(uri, text, { encoding: 'utf8' }); } catch (e) { await SAF.deleteAsync(uri, { idempotent: true }).catch(() => {}); throw e; }
  return uri;
}

export async function readFile(uri) { return nativeTree() ? Native.treeReadFile(uri) : SAF.readAsStringAsync(uri, { encoding: 'utf8' }); }
export async function writeFile(uri, text) { if (nativeTree()) await Native.treeWriteFile(uri, text); else await SAF.writeAsStringAsync(uri, text, { encoding: 'utf8' }); }
export async function deleteFile(uri) { if (nativeTree()) await Native.treeDelete(uri); else await SAF.deleteAsync(uri, { idempotent: true }); }
