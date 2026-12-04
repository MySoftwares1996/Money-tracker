/** The phone side of src/portfolioCore.js: the Investments portfolio goes into every Money Hub backup and comes back on a restore. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { quiet } from './errorLog';
import { packPortfolio, mergePortfolio } from './portfolioCore';
import { bridge } from './investments/store';

const KEY = 'investment-tracker:data:v1';
const read = async () => { try { return JSON.parse((await AsyncStorage.getItem(KEY)) || 'null'); } catch (e) { quiet('portfolioBackup')(e); return null; } };

/** The portfolio for a backup: the live one when the app is open, else what is saved (the background backup). */
export async function portfolioForBackup() {
  try { return packPortfolio(bridge.get ? bridge.get() : await read()); } catch (e) { quiet('portfolioBackup')(e); return null; }
}

/** Puts a backup's portfolio on this phone ('merge' or 'replace'); returns how many holdings it now has, or 0 when the backup had none. */
export async function restorePortfolio(incoming, mode = 'merge') {
  try {
    if (!incoming || typeof incoming !== 'object' || !incoming.holdings) return 0;
    const have = bridge.get ? bridge.get() : await read();
    const next = mode === 'replace' ? incoming : mergePortfolio(have, incoming);
    if (bridge.set) bridge.set(next);            // the open app takes it and saves it
    else await AsyncStorage.setItem(KEY, JSON.stringify(next));
    return Object.values(next.holdings || {}).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0);
  } catch (e) { quiet('portfolioBackup')(e); return 0; }
}
