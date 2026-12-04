import React, { useState } from 'react';
import { Sheet } from './ui';
import { IosGroup, IosRow } from './iosKit';
import { tr } from './i18n';
import { useStore } from './store';
import { vaultGraceMin, vaultGraceLabel, VAULT_GRACE_OPTIONS } from './vaultCore';
import { IDLE_OPTIONS, HIDE_OPTIONS, CLIP_OPTIONS, idleSeconds, hideSeconds, clipSeconds, shotsBlocked, optionLabel } from './securityCore';

/**
 * "Security": one page of grouped rows for the Cards and Passwords tools (the same settings, so one place): when they lock, what they
 * hide, how long copied text stays, and and a note on backups: the cards and passwords are part of every backup, which is locked as a whole with the account key.
 * `extra` rows (Export, Import, Recently deleted ...) are the tool's own, drawn under "Backup and export".
 */
function Choice({ title, options, value, onPick, open, onToggle }) {
  return (
    <>
      <IosRow title={title} value={tr(optionLabel(options, value))} onPress={onToggle} />
      {open && options.map(([n, label]) => <IosRow key={n} title={label} tick={value === n} onPress={() => onPick(n)} />)}
    </>
  );
}

export default function SecurityPage({ visible, onClose, extra }) {
  const { data, update } = useStore();
  const st = data.settings || {};
  const [open, setOpen] = useState(null);                // which choice list is open

  const set = (patch) => { update({ settings: patch }); setOpen(null); };
  const toggle = (name) => setOpen((o) => (o === name ? null : name));

  const grace = vaultGraceMin(st);
  const note = 'Your cards and passwords are part of every backup, locked with your account key like the rest of your data. Restoring a backup on a new phone brings them back after you verify the same email: no passphrase or recovery key to keep.';

  return (
    <Sheet visible={visible} onClose={onClose} title="Security" full>
      <IosGroup title="Lock">
        <Choice title="Lock when I leave" options={VAULT_GRACE_OPTIONS} value={grace} open={open === 'leave'} onToggle={() => toggle('leave')} onPick={(n) => set({ vaultGraceMin: n })} />
        <Choice title="Lock after no touch" options={IDLE_OPTIONS} value={idleSeconds(st)} open={open === 'idle'} onToggle={() => toggle('idle')} onPick={(n) => set({ secIdleSec: n })} />
        <IosRow title="Too many wrong tries" value="waits 30 s, 1 min, 5 min…" />
      </IosGroup>
      <IosGroup title="Protection">
        <IosRow title="Block screenshots and recents preview" switchValue={shotsBlocked(st)} onSwitch={(on) => update({ settings: { vaultBlockShots: on } })} />
        <Choice title="Hide shown values after" options={HIDE_OPTIONS} value={hideSeconds(st)} open={open === 'hide'} onToggle={() => toggle('hide')} onPick={(n) => set({ secHideSec: n })} />
        <Choice title="Clear copied text after" options={CLIP_OPTIONS} value={clipSeconds(st)} open={open === 'clip'} onToggle={() => toggle('clip')} onPick={(n) => set({ secClipSec: n })} />
      </IosGroup>
      <IosGroup title="Backup and export" footer={note}>
        {extra}
      </IosGroup>
    </Sheet>
  );
}
