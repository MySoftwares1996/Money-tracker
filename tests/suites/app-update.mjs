import { UPDATE_CHIP, updateStatusText, runningText } from '../../src/appUpdateCore.js';

export async function run({ ck, section }) {
  section('App updates: the words');
  const states = ['idle', 'checking', 'downloading', 'ready', 'current', 'off', 'error'];
  ck('every state has a chip and a sentence', states.every((s) => UPDATE_CHIP[s] && updateStatusText(s)));
  ck('ready says to restart', /Restart/.test(UPDATE_CHIP.ready) && /Restart/.test(updateStatusText('ready')));
  ck('an error says why when it knows', /offline/.test(updateStatusText('error', 'offline')) && !/:/.test(updateStatusText('error')));
  ck('updates off tells to install the newest APK', /newest APK/.test(updateStatusText('off')));

  section('App updates: what is running');
  ck('updates off', runningText({ isEnabled: false, version: '1.0.0' }) === 'Version 1.0.0 · updates off');
  ck('the built-in version, no update yet', runningText({ isEnabled: true, isEmbeddedLaunch: true, version: '1.0.0' }) === 'Version 1.0.0 · built-in (no update yet)');
  const r = runningText({ isEnabled: true, isEmbeddedLaunch: false, updateId: 'abcdef12-3456', createdAt: '2026-11-30T07:45:00Z', version: '1.0.0' });
  ck('an update shows its short id and date', r.startsWith('Version 1.0.0 · update abcdef12 · '));
}
