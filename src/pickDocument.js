import * as DocumentPicker from 'expo-document-picker';
import { guardedPicker } from './pickDocumentCore';

/** The one way the app opens the file picker: never two at once (see pickDocumentCore). */
export const pickDocument = guardedPicker((options) => DocumentPicker.getDocumentAsync(options));
