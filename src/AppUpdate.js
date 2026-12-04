/** Settings > App updates (Expenses > Settings): which version is running, and a chip that checks for an update now. */
import React, { useState } from 'react';
import * as Updates from 'expo-updates';
import Constants from 'expo-constants';
import { IosRow } from './iosKit';
import { Chip } from './kit/Chip';
import { tr } from './i18n';
import { quiet } from './errorLog';
import { UPDATE_CHIP, updateStatusText, runningText } from './appUpdateCore';

export default function AppUpdate() {
  const [state, setState] = useState(Updates.isEnabled ? 'idle' : 'off');
  const [detail, setDetail] = useState('');

  const check = async () => {
    if (state === 'checking' || state === 'downloading') return;
    if (state === 'ready') { Updates.reloadAsync().catch(quiet('AppUpdate')); return; }
    if (!Updates.isEnabled) { setState('off'); return; }
    try {
      setState('checking');
      const r = await Updates.checkForUpdateAsync();
      if (!r.isAvailable) { setState('current'); return; }
      setState('downloading');
      await Updates.fetchUpdateAsync();
      setState('ready');
    } catch (e) {
      quiet('AppUpdate')(e);
      setDetail(String((e && e.message) || '').slice(0, 80));
      setState('error');
    }
  };

  const line = runningText({ isEnabled: Updates.isEnabled, isEmbeddedLaunch: Updates.isEmbeddedLaunch, updateId: Updates.updateId, createdAt: Updates.createdAt, version: Constants.expoConfig?.version });
  const [head, ...rest] = line.split(' · ');
  // One row of Settings' first group: "Version 1.0.1", the update and the result of the last check under it, and the check chip.
  return (
    <IosRow compact icon="refresh" tint="blue" title={head}
      subtitle={[rest.join(' · '), state === 'idle' ? '' : tr(updateStatusText(state, detail))].filter(Boolean).join('\n')}
      right={<Chip tone={state === 'ready' ? undefined : 'blue'} selected={state === 'ready'} label={state === 'idle' || state === 'off' ? 'Check' : UPDATE_CHIP[state]} onPress={check} />} />
  );
}
