/**
 * Dates written in the person's language (English, Telugu or Hindi) from tables, with no Intl or toLocaleString
 * (a phone's Hermes engine may not carry the Telugu / Hindi locale data). Pure, so it is tested.
 * `d` is a Date, a time in ms, or a 'YYYY-MM-DD' / ISO text; `lang` is 'en' | 'te' | 'hi' (the app's language by default).
 *   shortDate(d)   "24 Oct"         dayMonth(d)   "24 October"       monthYear(d)  "October 2026"
 *   weekdayLong(d) "Saturday"       weekdayShort(i) "Sat" (i: 0 = Sunday)    dateYear(d)  "24 Oct 2026"
 */
import { language } from './i18n';

const MONTH_SHORT = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  te: ['జన', 'ఫిబ్ర', 'మార్చి', 'ఏప్రి', 'మే', 'జూన్', 'జూలై', 'ఆగ', 'సెప్టెం', 'అక్టో', 'నవం', 'డిసెం'],
  hi: ['जन॰', 'फ़र॰', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुल॰', 'अग॰', 'सित॰', 'अक्टू॰', 'नव॰', 'दिस॰'],
};
const MONTH_LONG = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  te: ['జనవరి', 'ఫిబ్రవరి', 'మార్చి', 'ఏప్రిల్', 'మే', 'జూన్', 'జూలై', 'ఆగస్టు', 'సెప్టెంబర్', 'అక్టోబర్', 'నవంబర్', 'డిసెంబర్'],
  hi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
};
const DAY_LONG = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  te: ['ఆదివారం', 'సోమవారం', 'మంగళవారం', 'బుధవారం', 'గురువారం', 'శుక్రవారం', 'శనివారం'],
  hi: ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'],
};
const DAY_SHORT = {
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  te: ['ఆది', 'సోమ', 'మంగళ', 'బుధ', 'గురు', 'శుక్ర', 'శని'],
  hi: ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'],
};

const pick = (table, lang) => table[lang] || table.en;
const langOf = (lang) => (lang === 'te' || lang === 'hi' || lang === 'en' ? lang : language());

/** A Date from a Date, ms, or 'YYYY-MM-DD' (read as a local day, so the day never shifts) / ISO text; null when it is no date. */
export function toDate(d) {
  if (d instanceof Date) return Number.isNaN(d.getTime()) ? null : d;
  if (typeof d === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d.trim());
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  if (d === null || d === undefined || d === '') return null;
  const x = new Date(d);
  return Number.isNaN(x.getTime()) ? null : x;
}

/** "24 Oct" / "24 అక్టో" / "24 अक्टू॰". */
export function shortDate(d, lang) {
  const x = toDate(d); if (!x) return '';
  return `${x.getDate()} ${pick(MONTH_SHORT, langOf(lang))[x.getMonth()]}`;
}
/** "24 October" with the full month name. */
export function dayMonth(d, lang) {
  const x = toDate(d); if (!x) return '';
  return `${x.getDate()} ${pick(MONTH_LONG, langOf(lang))[x.getMonth()]}`;
}
/** "October 2026". */
export function monthYear(d, lang) {
  const x = toDate(d); if (!x) return '';
  return `${pick(MONTH_LONG, langOf(lang))[x.getMonth()]} ${x.getFullYear()}`;
}
/** "Saturday". */
export function weekdayLong(d, lang) {
  const x = toDate(d); if (!x) return '';
  return pick(DAY_LONG, langOf(lang))[x.getDay()];
}
/** The short weekday name for a weekday number (0 = Sunday). */
export const weekdayShort = (i, lang) => pick(DAY_SHORT, langOf(lang))[((Number(i) % 7) + 7) % 7];
/** "24 Oct 2026". */
export function dateYear(d, lang) {
  const x = toDate(d); if (!x) return '';
  return `${shortDate(x, lang)} ${x.getFullYear()}`;
}
