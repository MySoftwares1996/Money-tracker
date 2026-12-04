import { Alert } from 'react-native';

/** Run a price refresh and tell the user what happened in plain words. */
export async function refreshWithAlert(refresh, which, setBusy, onlyProblems) {
  if (setBusy) setBusy('Getting latest prices…');
  try {
    const r = await refresh(which);
    if (setBusy) setBusy(null);
    const lines = [];
    if (r.updated) lines.push(`Updated ${r.updated} price${r.updated === 1 ? '' : 's'}.`);
    if (r.failed.length) lines.push(`Could not update: ${r.failed.slice(0, 6).map((f) => `${f.name} (${f.why})`).join(', ')}${r.failed.length > 6 ? ` and ${r.failed.length - 6} more` : ''}. Their last price is kept.`);
    if (r.stale && r.stale.length) lines.push(`Old quote (not traded recently): ${r.stale.slice(0, 6).map((x) => `${x.name} (${x.day})`).join(', ')}. It may differ from your broker's live price.`);
    if (!lines.length) lines.push('Nothing to update yet. Add a holding first.');
    if (onlyProblems && !r.failed.length && !(r.stale && r.stale.length)) return;   // pulled down to refresh: say something only if it needs attention
    Alert.alert(r.updated ? 'Prices updated' : 'Prices not updated', lines.join('\n\n'));
  } catch (e) {
    if (setBusy) setBusy(null);
    Alert.alert('Could not get prices', 'Check the internet connection and try again.');
  }
}
