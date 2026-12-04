import AsyncStorage from '@react-native-async-storage/async-storage';
import { quiet } from './errorLog';
import { KEY as DB_KEY } from './storeCore';
import { parseStyles, settleStyles, withStyle, withStyleForAll, OLD_DEFAULT_WIDGET_STYLE, WIDGET_LOOK_VERSION, needsWidgetRedraw } from './widgetStyles';

const KEY = 'MPT_WIDGET_STYLES_V1';
/** The widget drawing version the placed widgets were last redrawn with (see WIDGET_LOOK_VERSION). */
const LOOK_KEY = 'MPT_WIDGET_LOOK_V';

/**
 * Decides the looks once, when nothing is stored yet: an install that already has app data keeps the old default,
 * a new install gets Glass (settleStyles). index.js calls this first thing, before the app has saved anything.
 */
export async function settleWidgetStyles() {
  const got = Object.fromEntries(await AsyncStorage.multiGet([KEY, DB_KEY]));
  const { st, write } = settleStyles(got[KEY], got[DB_KEY] != null);
  if (write) await AsyncStorage.setItem(KEY, JSON.stringify(st));
  return st;
}

/** Which look each widget has. Read from the widget's own headless run too, so it is plain AsyncStorage. */
export async function loadWidgetStyles() {
  try { return await settleWidgetStyles(); } catch (e) { quiet('widgetStyleStore')(e); return parseStyles(null, OLD_DEFAULT_WIDGET_STYLE); }
}
async function save(st) { await AsyncStorage.setItem(KEY, JSON.stringify(st)); return st; }
export async function setWidgetStyle(widgetId, key) { return save(withStyle(await loadWidgetStyles(), widgetId, key)); }
export async function setAllWidgetStyles(key) { return save(withStyleForAll(await loadWidgetStyles(), key)); }

/** Whether the placed widgets were drawn by an older version of the widget code (then they need redrawing). */
export async function widgetLookStale() {
  try { return needsWidgetRedraw(await AsyncStorage.getItem(LOOK_KEY)); } catch (e) { quiet('widgetStyleStore')(e); return true; }
}
export async function markWidgetLookDrawn() {
  try { await AsyncStorage.setItem(LOOK_KEY, WIDGET_LOOK_VERSION); } catch (e) { quiet('widgetStyleStore')(e); }
}
