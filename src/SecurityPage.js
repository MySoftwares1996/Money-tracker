import React from 'react';
import { Text, View } from 'react-native';
import { useTheme } from './theme';
import { Chip, ChipRow } from './kit/Chip';
import { Sheet } from './ui';
import { IosGroup, IosRow } from './iosKit';
import { tr } from './i18n';
import { useStore } from './store';
import { vaultGraceMin, vaultGraceLabel, VAULT_GRACE_OPTIONS } from './vaultCore';
import { IDLE_OPTIONS, HIDE_OPTIONS, CLIP_OPTIONS, idleSeconds, hideSeconds, clipSeconds, shotsBlocked } from './securityCore';

/**
 * "Security": one page of grouped rows for the Cards and Passwords tools (the same settings, so one place): when they lock, what they
 * hide, how long copied text stays, and and a note on backups: the cards and passwords are part of every backup, which is locked as a whole with the account key.
 * `extra` rows (Export, Import, Recently deleted ...) are the tool's own, drawn under "Backup and export".
 */
function Choice({ title, options, value, onPick }) {
  // A choice between a few timings: a row with its name, the small chips under it (the owner's rule: never a list of tick rows).
  const t = useTheme();
  const k = t.iosTok;
  return (
    <View style={{ paddingHorizontal: k.inset, paddingTop: 12, paddingBottom: 10 }}>
      <Text style={{ color: k.label, fontSize: t.fs(16), fontWeight: '500', marginBottom: 8 }}>{tr(title)}</Text>
      <ChipRow wrap>
        {options.map(([n, label]) => <Chip key={n} label={label} selected={value === n} accessibilityLabel={`${tr(title)}: ${tr(label)}`} onPress={() => onPick(n)} />)}
      </ChipRow>
    </View>
  );
}

export default function SecurityPage({ visible, onClose, extra }) {
  const { data, update } = useStore();
  const st = data.settings || {};
  const set = (patch) => update({ settings: patch });

  const grace = vaultGraceMin(st);
  const note = 'Your cards and passwords are part of every backup, locked with your account key like the rest of your data. Restoring a backup on a new phone brings them back after you verify the same email: no passphrase or recovery key to keep.';

  return (
    <Sheet visible={visible} onClose={onClose} title="Security" full>
      <IosGroup title="Lock">
        <Choice title="Lock when I leave" options={VAULT_GRACE_OPTIONS.map(([n, l]) => [n, n === 0 ? l : l.replace(/^After /, '')])} value={grace} onPick={(n) => set({ vaultGraceMin: n })} />
        <Choice title="Lock after no touch" options={IDLE_OPTIONS} value={idleSeconds(st)} onPick={(n) => set({ secIdleSec: n })} />
        <IosRow title="Too many wrong tries" value="waits 30 s, 1 min, 5 min…" />
      </IosGroup>
      <IosGroup title="Protection">
        <IosRow title="Block screenshots and recents preview" switchValue={shotsBlocked(st)} onSwitch={(on) => update({ settings: { vaultBlockShots: on } })} />
        <Choice title="Hide shown values after" options={HIDE_OPTIONS} value={hideSeconds(st)} onPick={(n) => set({ secHideSec: n })} />
        <Choice title="Clear copied text after" options={CLIP_OPTIONS} value={clipSeconds(st)} onPick={(n) => set({ secClipSec: n })} />
      </IosGroup>
      <IosGroup title="Backup and export" footer={note}>
        {extra}
      </IosGroup>
    </Sheet>
  );
}
