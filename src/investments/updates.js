import * as Updates from 'expo-updates';
import { fmtDate } from './format';

/** One line describing which build of the JavaScript is running. */
export function describeRunning() {
  if (!Updates.isEnabled) return 'Over-the-air updates are not set up in this build';
  if (Updates.isEmbeddedLaunch || !Updates.updateId) return 'Running the version built into the app';
  const when = Updates.createdAt ? ` from ${fmtDate(Updates.createdAt.toISOString())}` : '';
  return `Running update ${Updates.updateId.slice(0, 8)}${when}`;
}

/**
 * Ask the update server for a newer version and download it.
 * Resolves to { status: 'disabled' | 'current' | 'ready' | 'error', message? }.
 * 'ready' means it is downloaded and will be used after a restart.
 */
export async function checkAndDownload() {
  if (!Updates.isEnabled) return { status: 'disabled' };
  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable && !check.isRollBackToEmbedded) return { status: 'current' };
    const fetched = await Updates.fetchUpdateAsync();
    return fetched.isNew || fetched.isRollBackToEmbedded ? { status: 'ready' } : { status: 'current' };
  } catch (e) {
    return { status: 'error', message: e && e.message ? e.message : String(e) };
  }
}

export const restartApp = () => Updates.reloadAsync();
export const useUpdateState = () => Updates.useUpdates();
