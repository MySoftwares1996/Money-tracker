/**
 * The app is in English only. These helpers keep one place for the app's words: `tr` returns the text as it is and
 * `trf` fills the {name} places in a sentence. trf('Delete "{name}"?', { name: 'Rent' })
 */

export const LANGUAGES = [{ key: 'en', label: 'English' }];

/** Kept so older saved settings still load; the app always shows English. */
export function setLanguage() {}
export const language = () => 'en';

/** The app's own text, as written. */
export const translate = (s) => s;
export const tr = (s) => s;

/** A sentence with names or numbers in it: each {name} is filled from `values`; a place with no value is left as it is. */
export function trf(template, values = {}) {
  return typeof template === 'string' ? template.replace(/\{(\w+)\}/g, (all, k) => (values[k] === undefined || values[k] === null ? all : String(values[k]))) : template;
}

/** Children of a Text-like component, unchanged. */
export const trChildren = (children) => children;
