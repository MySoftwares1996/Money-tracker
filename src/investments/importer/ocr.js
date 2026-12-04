import * as ImagePicker from 'expo-image-picker';
import { analyzeScreenshot } from './index';

/** Let the user choose one or more screenshots from the gallery. Resolves to [] if cancelled. */
export async function pickScreenshots() {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: 10,
    quality: 1, // never recompress: OCR needs the original pixels
    exif: false,
  });
  return res.canceled || !res.assets ? [] : res.assets;
}

/** Run on-device text recognition (Google ML Kit, offline). Resolves to [{ text, frame }]. */
export async function recognizeLines(uri) {
  let recognizeText;
  try {
    // Loaded lazily: the native module only exists in the Android/iOS build.
    ({ recognizeText } = require('@infinitered/react-native-mlkit-text-recognition'));
  } catch (e) {
    throw new Error('Text recognition is not available in this build of the app.');
  }
  const result = await recognizeText(uri);
  const lines = [];
  (result.blocks || []).forEach((b) => (b.lines || []).forEach((l) => lines.push({ text: l.text, frame: l.frame })));
  return lines;
}

/**
 * OCR one screenshot and analyse it. `kind` is 'stocks', 'mf', or omitted to detect which.
 * Never rejects: failures come back as { error }.
 */
export async function readScreenshot(uri, kind) {
  try {
    const lines = await recognizeLines(uri);
    if (!lines.length) return { uri, error: 'No text found in the image.' };
    return { uri, ...analyzeScreenshot(lines, kind) };
  } catch (e) {
    return { uri, error: e && e.message ? e.message : String(e) };
  }
}
