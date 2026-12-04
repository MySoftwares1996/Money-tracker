import { alertTr } from './alertTr';
import { useStore } from './store';
import { tr } from './i18n';
import { isImageFile } from './attachments';
import { makeEditQueue } from './photoEditCore';

let host = null;
/** The editor screen mounted once at the app's root (PhotoEditorHost) hands itself in here. */
export function registerPhotoEditor(fn) {
  host = fn;
  return () => { if (host === fn) host = null; };
}

/** Opens the full photo editor on one picture; resolves { uri } of the edited copy, or null when it was left as it is. */
const editPhoto = makeEditQueue(() => host);

/** Whether pictures should be offered for editing when they are added (Settings > Look & language). On unless switched off. */
export function usePhotoEditEnabled() {
  const { data } = useStore();
  return data.settings?.photoEdit !== false;
}

/**
 * Where a picture is added to a record (a document, a policy, a health record...): asks "Edit this photo?" and, on yes,
 * opens the editor for each picture in turn (crop, turn, flip, straighten, filters, brightness and the other sliders,
 * markup). Anything the person skips, or that is not a picture, is returned as it was.
 * files: [{ uri, name?, mimeType? }] -> the same list, edited pictures swapped in.
 */
export async function editPicked(files = [], { enabled = true } = {}) {
  const pics = files.filter((f) => isImageFile(f));
  if (!enabled || !pics.length || !host) return files;
  const yes = await new Promise((resolve) => {
    alertTr(
      pics.length === 1 ? tr('Edit this photo?') : tr(`Edit these ${pics.length} photos?`),
      tr('Crop, turn, brightness, colours, filters and markup, before it is added.'),
      [{ text: tr('Add as it is'), onPress: () => resolve(false) }, { text: tr('Edit'), onPress: () => resolve(true) }],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
  if (!yes) return files;
  const out = [];
  for (const f of files) {
    if (!isImageFile(f)) { out.push(f); continue; }
    const r = await editPhoto(f.uri);
    out.push(r?.uri ? { ...f, uri: r.uri, mimeType: 'image/jpeg' } : f);
  }
  return out;
}
