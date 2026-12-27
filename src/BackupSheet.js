/**
 * Settings > Data > Backup & restore. The whole app is backed up into a folder you pick with Android's own folder picker, and there are two places you can
 * choose, on their own or together: a folder on THIS PHONE and a folder in your own GOOGLE DRIVE. Each has its own status; the schedule (how often, what
 * time, how many to keep) is shared; "Back up now" saves to every place that is on. Every backup is the whole app, read back and checked before older ones go
 * (src/backupSchedule.js, src/autoBackup.js). Writing into a Google Drive folder uses Android's document calls (src/treeFiles.js), the way a plain Android
 * app does it: no Google sign-in and no Google setup.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { Sheet } from './ui';
import { IosGroup, IosRow } from './iosKit';
import { GlassButton, MenuRow } from './kit/Glass';
import { Chip, ChipRow } from './kit/Chip';
import { useTheme } from './theme';
import { alertTr } from './alertTr';
import { quiet } from './errorLog';
import { tr, trf } from './i18n';
import { loadPlan, savePlan, pickFolder, backUpNow, saveCopyToFolder, shareBackup } from './autoBackup';
import { nativeTree } from './treeFiles';
import { KEEP_CHOICES, EVERY_CHOICES, TIME_CHOICES, planWords, countsOf, placesOf, isDriveFolder, NEEDS_NEW_BUILD, cleanKeep } from './backupSchedule';
import { Field } from './ui';

const clockLabel = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); const d = new Date(2000, 0, 1, h, m); return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\bam\b/i, 'am').replace(/\bpm\b/i, 'pm'); };

function Label({ children }) {
  const t = useTheme();
  return <Text style={{ color: t.iosTok.secondary, fontSize: t.fs(12.5), marginTop: 6, marginBottom: 2 }}>{tr(children)}</Text>;
}

export default function BackupSheet({ visible, onClose, data, onRestore }) {
  const t = useTheme();
  const k = t.iosTok;
  const [plan, setPlan] = useState(null);
  const [busy, setBusy] = useState('');
  const [keepText, setKeepText] = useState(null);
  const [panel, setPanel] = useState(null);           // 'settings' (folders, the schedule as chips, a typed number to keep)      // what is being typed in the "keep" box, until it is left
  const [cardsInfo, setCardsInfo] = useState(null);   // { count, hasPass }: are the saved cards going into the backups?
  const refresh = useCallback(() => {
    (async () => {
      try { const { loadCards } = require('./cards'); const { getCardsBackupPass } = require('./cardsBackup'); setCardsInfo({ count: (await loadCards()).length, hasPass: !!(await getCardsBackupPass()) }); } catch (e) { quiet('BackupSheet')(e); }
    })();
    return loadPlan().then(setPlan);
  }, []);
  useEffect(() => { if (visible) refresh(); }, [visible, refresh]);
  if (!plan) return <Sheet visible={visible} onClose={onClose} title="Backup & restore" full><View /></Sheet>;
  const pl = placesOf(plan);
  const w = planWords(plan, new Date());
  const counts = countsOf({ expenses: data.expenses, loans: data.loans, deliveries: data.deliveries });
  // A save that fails (storage full) tells the person, instead of the switch quietly staying where it was.
  const set = async (patch) => { try { setPlan(await savePlan(patch)); } catch (e) { quiet('BackupSheet')(e); alertTr('Could not save', e?.message || 'Try again.'); } };
  const canDrive = nativeTree();

  // One picker for both places: the system folder picker offers the phone's folders and Google Drive's. `slot`: 'phone' | 'drive'.
  const choose = async (slot) => {
    try {
      const f = await pickFolder();
      if (!f) return;
      if (slot === 'drive') await set({ driveFolderUri: f.folderUri, driveFolderName: f.folderName, driveOn: true });
      else await set({ folderUri: f.folderUri, folderName: f.folderName, phoneOn: true });
    } catch (e) { alertTr(slot === 'drive' ? 'Choose a Google Drive folder' : 'Choose a folder on this phone', e.message); }
  };
  const run = async () => {
    if (busy) return;
    setBusy('now');
    const r = await backUpNow(data, { interactive: true });
    setBusy('');
    await refresh();
    const where = [r.places.includes('phone') ? tr('this phone') : '', r.places.includes('drive') ? 'Google Drive' : ''].filter(Boolean).join(` ${tr('and')} `);
    if (r.ok) alertTr('Backed up', `${trf('{n} entries, {a} accounts and everything else were saved and checked', { n: r.counts.txns, a: r.counts.accounts })}: ${where}.${r.error ? `\n\n${r.error}` : ''}`);
    else alertTr('Backup failed', r.error);
  };
  const copy = async () => { try { const r = await saveCopyToFolder(data); if (r) alertTr('Saved', trf('{name} is in {folder}.', { name: r.name, folder: r.folder })); } catch (e) { alertTr('Cannot save', e.message); } };
  const share = async () => { try { await shareBackup(data); } catch (e) { alertTr('Cannot share', e.message); } };

  const placeOn = pl.phone || pl.drive;
  const failed = !!(w.status || w.driveStatus);
  // One glance: is the app backed up? Then one button, the two places as switches, and everything else one tap inside.
  const tone = !placeOn ? 'warn' : failed ? 'bad' : plan.lastOkAt ? 'ok' : 'warn';
  const banner = !placeOn ? tr('Not backed up yet. Choose where below.') : failed ? tr('The last backup did not finish. Tap Back up now to try again.') : plan.lastOkAt ? `✓ ${tr('Backed up')} ${w.last}` : tr('Ready. Tap Back up now for the first backup.');
  const bannerBg = tone === 'ok' ? k.icons.green : tone === 'bad' ? k.icons.red : k.icons.orange;
  const toggle = (slot, on) => {
    if (slot === 'phone') { if (!plan.folderUri) { if (on) choose('phone'); return; } set({ phoneOn: on }); }
    else { if (!plan.driveFolderUri) { if (on) choose('drive'); return; } set({ driveOn: on }); }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Backup & restore" full>
      <View>
        {/* iOS 27: the last backup in large type, then one blue glass button and two clear ones. */}
        <IosGroup>
          <View accessible accessibilityLabel={banner} style={{ alignItems: 'center', paddingTop: 20, paddingHorizontal: 16 }}>
            <Text style={{ color: k.secondary, fontSize: t.fs(13), letterSpacing: 0.4 }}>{tr('LAST BACKUP')}</Text>
            <Text style={{ color: tone === 'bad' ? k.red : k.label, fontSize: t.fs(26), fontWeight: '700', marginTop: 4, textAlign: 'center' }}>{plan.lastOkAt ? w.last : tr('Not yet')}</Text>
            {placeOn && <Text style={{ color: k.secondary, fontSize: t.fs(13), marginTop: 3, textAlign: 'center' }}>{`${counts.txns} ${tr('entries')} · ${[pl.phone ? tr('this phone') : '', pl.drive ? 'Google Drive' : ''].filter(Boolean).join(` ${tr('and')} `)}`}</Text>}
            {tone !== 'ok' && <Text style={{ color: tone === 'bad' ? k.red : bannerBg, fontSize: t.fs(13), marginTop: 6, textAlign: 'center' }}>{banner}</Text>}
          </View>
          <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 14 }}>
            <GlassButton title={busy === 'now' ? 'Backing up…' : 'Back up now'} disabled={!placeOn || !!busy} onPress={run} />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <GlassButton style={{ flex: 1 }} small kind="glass" title="Save a copy" onPress={copy} />
              <GlassButton style={{ flex: 1 }} small kind="glass" title="Share" onPress={share} />
            </View>
          </View>
        </IosGroup>

        {/* The saved cards go in sealed with the cards backup password; without one they are left out, and this says so. */}
        {!!cardsInfo && cardsInfo.count > 0 && (
          <IosGroup title="Cards">
            <IosRow compact icon="💳" tint="blue" title={cardsInfo.hasPass ? trf(cardsInfo.count === 1 ? '{n} card is in every backup' : '{n} cards are in every backup', { n: cardsInfo.count }) : trf(cardsInfo.count === 1 ? '{n} card is NOT in your backups' : '{n} cards are NOT in your backups', { n: cardsInfo.count })}
              subtitle={cardsInfo.hasPass ? 'Locked with your cards backup password' : 'Set a cards backup password: Cards > Cards in backups'} subtitleColor={cardsInfo.hasPass ? undefined : k.red} />
          </IosGroup>
        )}

        <IosGroup title="Automatic">
          <IosRow title="Auto backup" switchValue={plan.enabled} onSwitch={(v) => set({ enabled: v })} />
          {plan.enabled && <MenuRow title="How often" options={EVERY_CHOICES.map((f) => ({ key: f.days, label: f.label }))} value={plan.everyDays} onPick={(d) => set({ everyDays: d })} />}
          {plan.enabled && <MenuRow title="Time" options={TIME_CHOICES.map((h) => ({ key: h, label: clockLabel(h) }))} value={plan.at} valueLabel={clockLabel(plan.at)} onPick={(h) => set({ at: h })} />}
          <MenuRow title="Keep" options={[...KEEP_CHOICES.map((n) => ({ key: n, label: trf('{n} backups', { n }) })), { key: 'other', label: 'Other number…' }]} value={plan.keep} valueLabel={trf('{n} backups', { n: plan.keep })} onPick={(n) => (n === 'other' ? setPanel('settings') : set({ keep: n }))} />
          {plan.enabled && <IosRow title="Next backup" value={w.next} />}
          <IosRow title="Folders and details" onPress={() => setPanel('settings')} />
        </IosGroup>

        <IosGroup title="Save to">
          <IosRow compact icon="📱" tint="blue" title="This phone" subtitle={w.status ? w.status : plan.folderName ? plan.folderName : 'Tap to choose a folder'} subtitleColor={w.status ? k.red : undefined} switchValue={pl.phone} onSwitch={(on) => toggle('phone', on)} />
          <IosRow compact icon="☁️" tint="blue" title="Google Drive" subtitle={w.driveStatus ? w.driveStatus : !canDrive ? NEEDS_NEW_BUILD : plan.driveFolderName ? plan.driveFolderName : 'Tap to choose a Drive folder'} subtitleColor={w.driveStatus || !canDrive ? k.red : undefined} switchValue={pl.drive} onSwitch={(on) => toggle('drive', on)} />
        </IosGroup>
        <IosGroup footer={tr('Every backup is the whole app in one file. It is read back and checked before older copies are removed.')}>
          <IosRow title="Restore from file…" subtitle="Pick a backup file from the phone or from Google Drive" onPress={onRestore} />
        </IosGroup>
      </View>

      <Sheet visible={panel === 'settings'} onClose={() => setPanel(null)} title="Schedule and folders" full>
        <View>
          <IosGroup title="Folders">
            <IosRow compact icon="📱" tint="blue" title="This phone" value={plan.folderName || tr('Not chosen')} right={<Chip tone="blue" label={plan.folderUri ? 'Change' : 'Choose'} onPress={() => choose('phone')} />} />
            <IosRow compact icon="☁️" tint="blue" title="Google Drive" value={plan.driveFolderName || tr('Not chosen')} right={<Chip tone="blue" label={plan.driveFolderUri ? 'Change' : 'Choose'} onPress={() => choose('drive')} />} />
          </IosGroup>
          <Text style={{ color: k.secondary, fontSize: t.fs(12), lineHeight: t.fs(16), marginHorizontal: 4, marginBottom: 10 }}>{tr('In the folder picker, open the menu and pick Drive to choose a folder in your Google Drive. The Google Drive app on the phone does the upload.')}</Text>
          <IosGroup title="Schedule">
            <IosRow compact icon="🔄" tint="blue" title="Automatic backup" subtitle={plan.enabled ? `${tr('Every')} ${plan.everyDays === 1 ? tr('day') : `${plan.everyDays} ${tr('days')}`} ${tr('at')} ${clockLabel(plan.at)}` : tr('Off')} switchValue={plan.enabled} onSwitch={(v) => set({ enabled: v })} />
          </IosGroup>
          {plan.enabled && (
            <>
              <Label>Back up</Label>
              <ChipRow wrap style={{ marginBottom: 4 }}>{EVERY_CHOICES.map((f) => <Chip key={f.days} label={f.label} selected={plan.everyDays === f.days} onPress={() => set({ everyDays: f.days })} />)}</ChipRow>
              <Label>At</Label>
              <ChipRow wrap style={{ marginBottom: 4 }}>{TIME_CHOICES.map((h) => <Chip key={h} label={clockLabel(h)} selected={plan.at === h} onPress={() => set({ at: h })} />)}</ChipRow>
            </>
          )}
          <Label>Keep the newest backups</Label>
          <ChipRow wrap style={{ marginBottom: 4 }}>{KEEP_CHOICES.map((n) => <Chip key={n} label={`${n}`} selected={plan.keep === n} onPress={() => set({ keep: n })} />)}</ChipRow>
          <Field label={tr('Or type a number (1 to 100)')} keyboardType="number-pad" value={keepText !== null ? keepText : String(plan.keep)} onChangeText={(v) => { const d = v.replace(/[^0-9]/g, '').slice(0, 3); setKeepText(d); const n = cleanKeep(d); if (n) set({ keep: n }); }} onEndEditing={() => setKeepText(null)} placeholder="10" />
          <Text style={{ color: k.secondary, fontSize: t.fs(12), marginBottom: 8 }}>{trf('Every backup is its own file. Only the newest {n} stay; older ones are removed after a new one is saved and checked.', { n: plan.keep })}</Text>
          <IosGroup>
            <IosRow compact icon="⏭️" tint="blue" title="Next backup" value={w.next} />
            <IosRow compact icon="🕒" tint="blue" title="Last backup" value={w.last} />
            {!!plan.folderUri && <IosRow compact icon="📄" tint="blue" title="Latest on this phone" value={w.latest || tr('None yet')} />}
            {!!plan.driveFolderUri && <IosRow compact icon="📄" tint="blue" title="Latest in Drive" value={w.latestDrive} />}
          </IosGroup>
        </View>
      </Sheet>

    </Sheet>
  );
}
