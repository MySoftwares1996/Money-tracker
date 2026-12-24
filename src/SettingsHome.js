/**
 * The Settings tab, laid out for finding things quickly:
 *   - a summary on top (the app and its version, when the last backup was, how much data it holds);
 *   - three quick switches (Daily review, Bank SMS, Auto backup) and six cards (Money, Organise, Bank messages, Backup & data, Look, About) that open a page each;
 *   - a search box that finds any setting by name and shows where it lives, with the last few opened as chips under it;
 *   - short groups (Money, Organise, Bank messages, Data, Look) where every row is the same: a symbol, a name, a line under it and an arrow or a switch.
 * Choices (theme, motion, the daily review time) and the import / export tools live one tap inside their row, so no row wraps or carries loose chips.
 * Delete and Reset are alone at the bottom, in red. The figures and actions come from the Expenses screen as props.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, TextInput, BackHandler } from 'react-native';
import { Sheet } from './ui';
import { IosGroup, IosRow, IosSwitch } from './iosKit';
import { SettingTile } from './widgetKit/Tiles';
import { dataGlance, cardsGlance, remindersGlance } from './settingsGlanceCore';
import { Chip, ChipRow } from './kit/Chip';
import { useTheme } from './theme';
import { panel } from './panelStyle';
import { useExpensesLook } from './expensesLook';
import { tr, trf } from './i18n';
import { inr, useStore } from './store';
import { Hero } from './detailKit';
import AppUpdate from './AppUpdate';
import Constants from 'expo-constants';
import { loadPlan, savePlan } from './autoBackup';
import { planWords, placesOf } from './backupSchedule';
import { duesBreakdown } from './duesBreakdown';
import { loanLine } from './loanCore';
import { normaliseAppearance, SHORT_APPEARANCES } from './nightModeCore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { searchSettings, pushRecent, recentEntries } from './settingsSearchCore';
import { UNUSUAL_LEVELS, unusualLevel } from './unusualCore';

/** Settings › Money › Smart alerts: how unusual charges are flagged (chips) and whether they also notify (a switch). src/unusualCore.js. */
function SmartAlerts() {
  const { data, update } = useStore();
  const t = useTheme();
  const k = t.iosTok;
  const level = unusualLevel(data?.settings);
  const set = (patch) => update((db) => ({ ...db, settings: { ...db.settings, ...patch } }));
  return (
    <IosGroup title="Smart alerts" footer={tr(level === 'all' ? 'All: at least 2× the usual for that shop and ₹200 more, and the same charge twice within 10 minutes.' : level === 'big' ? 'Big ones only: at least 3× the usual for that shop and ₹500 more, and the same charge twice within 10 minutes.' : 'No unusual charges are flagged.')}>
      <View style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
        <Text style={{ color: k.label, fontSize: t.fs(16), marginBottom: 8 }}>{tr('Unusual charge alerts')}</Text>
        <ChipRow wrap>{UNUSUAL_LEVELS.map(([key, label]) => <Chip key={key} label={label} selected={level === key} onPress={() => set({ unusual: key })} />)}</ChipRow>
      </View>
      {level !== 'off' && <IosRow compact icon="🔔" tint="red" title="Notify me" subtitle="Once for each unusual charge" switchValue={!!data?.settings?.unusualNotify} onSwitch={(v) => set({ unusualNotify: v })} />}
    </IosGroup>
  );
}

const RECENT_KEY = 'settings.recent.v1';

const REVIEW_TIMES = ['19:00', '20:00', '21:00', '22:00', '23:00'];

/** A quick on/off switch at the top: a name, a short line and the switch. */
function Quick({ title, sub, on, onToggle }) {
  const t = useTheme();
  const k = t.iosTok;
  // The name gets the whole width (two lines at most), the line under it, then the switch: nothing is cut short beside a wide switch.
  return (
    <View style={{ flex: 1, ...panel(t), padding: 14 }}>
      <Text numberOfLines={2} style={{ color: k.label, fontSize: t.fs(13), fontWeight: '700' }}>{tr(title)}</Text>
      <Text numberOfLines={1} style={{ color: k.secondary, fontSize: t.fs(11.5), marginTop: 2, marginBottom: 8 }}>{sub}</Text>
      <View style={{ alignItems: 'flex-start' }}><IosSwitch value={!!on} onValueChange={onToggle} accessibilityLabel={tr(title)} /></View>
    </View>
  );
}

/** One of the six cards, as a pastel tile of the Widgets look: a name, what is inside, a faint symbol. Tapping opens its page. */
const TILE_OF = { pink: 'pink', orange: 'orange', indigo: 'indigo', green: 'green', blue: 'blue', purple: 'purple', gray: 'slate' };
function Card({ icon, tint, title, value, sub, onPress, wide }) {
  const t = useTheme();
  return <SettingTile style={{ width: wide ? '100%' : '48.5%' }} grad={TILE_OF[tint] || 'violet'} title={tr(title)} value={value} sub={sub} mark={icon} onPress={onPress} fs={t.fs} />;
}

/** A group of rows. `rows`: [{ key, icon, title, sub, value, onPress, switchValue, onSwitch, warn }]. */
function Group({ title, tint, rows }) {
  if (!rows.length) return null;
  return (
    <IosGroup title={title}>
      {rows.map((r) => (
        <IosRow key={r.key} compact icon={r.icon} tint={tint} title={r.title} subtitle={r.sub} value={r.value} valueColor={r.valueColor}
          switchValue={r.switchValue} onSwitch={r.onSwitch} onPress={r.onPress} destructive={r.destructive} />
      ))}
    </IosGroup>
  );
}

export default function SettingsHome({ data, mk, isAll, monthName, budget, review, setReview, setLook, hasSample, onSample, dupCount, canReadSms, smsCfg, smsFromText, toggleSms, go, tools }) {
  const t = useTheme();
  const k = t.iosTok;
  const L = useExpensesLook();
  const [q, setQ] = useState('');
  const [sheet, setSheet] = useState(null);       // 'look' | 'review' | 'transfer'
  const [plan, setPlan] = useState(null);
  const [page, setPage] = useState(null);   // null = the cards; else one card's page: money | organise | sms | data | look | about
  // The phone's Back goes from a page to the cards before it leaves Settings.
  useEffect(() => {
    if (!page) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setPage(null); return true; });
    return () => sub.remove();
  }, [page]);
  useEffect(() => { loadPlan().then(setPlan).catch(() => {}); }, [sheet]);
  const words = plan ? planWords(plan, new Date()) : null;
  const milk = useMemo(() => duesBreakdown(data), [data.expenses, data.deliveries]); // eslint-disable-line react-hooks/exhaustive-deps
  const hasMilk = (data.deliveries?.items || []).length > 0;
  const backedUp = !!(plan && plan.lastOkAt);
  const appearance = SHORT_APPEARANCES[normaliseAppearance(data.settings?.appearance)] || 'Auto';
  const motion = data.settings?.motionMode === 'follow' ? 'Follow phone' : 'Always';
  const entries = (data.expenses?.txns || []).filter((x) => !x.needsReview).length;
  const accounts = (data.expenses?.accounts || []).length;

  const groups = [
    { key: 'money', title: 'Money', tint: 'orange', rows: [
      { key: 'review', icon: '🌙', title: 'Daily review', sub: review.enabled ? `${tr('Every evening at')} ${review.time}` : tr('A nightly check of the day'), switchValue: !!review.enabled, onSwitch: (v) => setReview({ enabled: v }), words: 'reminder night evening' },
      ...(review.enabled ? [{ key: 'reviewtime', icon: '🕙', title: 'Review time', value: review.time, onPress: () => setSheet('review'), words: 'daily review time' }] : []),
      { key: 'ring', icon: '🎯', title: 'Home ring', sub: 'What the ring on Home counts', onPress: () => go('ring'), words: 'ring budget circle' },
      { key: 'repeat', icon: '🔁', title: 'Repeating expenses', sub: 'Rent, fees, subscriptions on their day', onPress: () => go('repeat'), words: 'recurring monthly' },
      { key: 'goals', icon: '🪙', title: 'Savings goals', sub: 'Gold, emergency fund, annuity plan', onPress: () => go('goals'), words: 'gold emergency annuity sip saving target' },
      { key: 'subs', icon: '🔔', title: 'Subscriptions', sub: 'Payments that repeat, found for you', onPress: () => go('subs'), words: 'netflix recurring yearly cost' },
      { key: 'remind', icon: '⏰', title: 'Reminders', sub: 'Bills and dues to remember', onPress: () => go('remind'), words: 'alerts notifications' },
      { key: 'split', icon: '👥', title: 'Split with people', sub: 'Shared bills and who owes whom', onPress: () => go('split'), words: 'friends share' },
    ] },
    { key: 'organise', title: 'Organise', tint: 'indigo', rows: [
      { key: 'lists', icon: '🏷️', title: 'Categories & tags', sub: 'Categories, main categories, sub-categories, payment modes', onPress: () => go('lists'), words: 'category subcategory tag mode' },
      { key: 'rules', icon: '🔎', title: 'Merchant rules', sub: 'A shop name sets the category', onPress: () => go('rules'), words: 'payee automatic' },
      { key: 'dups', icon: '🧬', title: 'Duplicate entries', sub: dupCount ? trf('{n} possible duplicates', { n: dupCount }) : 'None found', onPress: () => go('dups'), words: 'twice same' },
      { key: 'reconcile', icon: '🧾', title: 'Reconcile a statement', sub: 'Check a PhonePe statement PDF against your entries', onPress: () => go('reconcile'), words: 'phonepe upi statement pdf match missing compare' },
    ] },
    { key: 'sms', title: 'Bank messages', tint: 'green', rows: [
      ...(canReadSms ? [{ key: 'smson', icon: '✉️', title: 'Add expenses from bank SMS', sub: 'Reads bank messages and lists them to check', switchValue: smsCfg.capture, onSwitch: toggleSms, words: 'sms read capture' }] : []),
      ...(canReadSms ? [{ key: 'smsfrom', icon: '📅', title: 'Start reading from', value: smsFromText, onPress: () => go('smsFrom'), words: 'date' }] : []),
      ...(canReadSms && smsCfg.capture ? [{ key: 'smsnow', icon: '📥', title: 'Read messages now', onPress: () => go('smsNow'), words: 'fetch' }] : []),
      { key: 'paste', icon: '📋', title: 'Paste a message', sub: canReadSms ? 'Add one from text you copied' : 'This build cannot read messages by itself', onPress: () => go('paste'), words: 'copy sms' },
    ] },
    { key: 'data', title: 'Data', tint: 'blue', rows: [
      { key: 'backup', icon: '☁️', title: 'Backup & restore', sub: words ? (plan && (placesOf(plan).phone || placesOf(plan).drive) ? `${[placesOf(plan).phone ? tr('This phone') : '', placesOf(plan).drive ? 'Google Drive' : ''].filter(Boolean).join(' + ')} · ${tr('Last backup')}: ${words.last}` : tr('Choose where to back up: this phone, Google Drive, or both')) : undefined, onPress: () => go('backup'), words: 'google drive phone folder save automatic' },
      { key: 'transfer', icon: '🔄', title: 'Import & export', sub: 'Older backup file, CSV and sample data', onPress: () => setSheet('transfer'), words: 'csv json file sample restore' },
    ] },
    { key: 'look', title: 'Look', tint: 'purple', rows: [
      { key: 'appearance', icon: '🎨', title: 'Appearance', value: `${tr(appearance)} · ${tr(motion)}`, onPress: () => setSheet('look'), words: 'theme dark light motion animation' },
    ] },
  ];
  const topRows = [
    { key: 'top-budget', icon: '💰', title: 'Budget', value: isAll ? '' : budget ? inr(budget) : tr('not set'), onPress: () => go('budget') },
    { key: 'top-goals', icon: '🪙', title: 'Savings goals', onPress: () => go('goals') },
    { key: 'top-loans', icon: '🤝', title: 'Loans', value: loanLine(data.loans), onPress: () => go('loans') },
    { key: 'top-backup', icon: '☁️', title: 'Backup & restore', value: backedUp ? words.last : tr('Not set up yet'), onPress: () => go('backup') },
    { key: 'top-cats', icon: '🏷️', title: 'Categories & tags', onPress: () => go('lists') },
    { key: 'top-look', icon: '🎨', title: 'Appearance', value: `${tr(appearance)}`, onPress: () => setSheet('look') },
  ];
  const query = q.trim().toLowerCase();
  // One index of every setting, each with where it lives; tapping a result also remembers it for the "Recent" chips.
  const extra = [
    { key: 'x-budget', icon: '💰', title: 'Budget', where: 'Money', words: 'monthly limit spend', onPress: () => go('budget') },
    { key: 'x-loans', icon: '🤝', title: 'Loans', where: 'Money', words: 'lent borrowed emi', onPress: () => go('loans') },
    { key: 'x-cards', icon: '💳', title: 'Credit cards', where: 'Settings', words: 'card limit bill accounts', onPress: () => go('accounts') },
    { key: 'x-accounts', icon: '🏦', title: 'Accounts', where: 'Settings › Credit cards', words: 'bank wallet cash', onPress: () => go('accounts') },
    { key: 'x-autobackup', icon: '🗓️', title: 'Auto backup', where: 'Settings › Quick switches', words: 'schedule daily drive', onPress: () => go('backup') },
    { key: 'x-theme', icon: '🌗', title: 'Theme: light, dark or auto', where: 'Look › Appearance', words: 'dark mode night colour', onPress: () => setSheet('look') },
    { key: 'x-motion', icon: '🎞️', title: "Follow the phone's reduced motion", where: 'Look › Appearance', words: 'animation motion', onPress: () => setSheet('look') },
    { key: 'x-restore', icon: '♻️', title: 'Restore from a backup file', where: 'Data › Import & export', words: 'json older', onPress: () => setSheet('transfer') },
    { key: 'x-csvout', icon: '📤', title: 'Export entries (CSV)', where: 'Data › Import & export', words: 'excel sheets spreadsheet', onPress: () => setSheet('transfer') },
    { key: 'x-csvin', icon: '📥', title: 'Import entries (CSV)', where: 'Data › Import & export', words: 'excel sheets spreadsheet', onPress: () => setSheet('transfer') },
    { key: 'x-sample', icon: '🧪', title: hasSample ? 'Remove sample data' : 'Add sample data', where: 'Data › Import & export', words: 'example demo', onPress: () => setSheet('transfer') },
    { key: 'x-delete', icon: '🗑️', title: 'Delete entries…', where: 'Data › Careful', words: 'remove clear', destructive: true, onPress: () => go('delete') },
    { key: 'x-reset', icon: '⚠️', title: 'Reset the app…', where: 'Data › Careful', words: 'factory start over', destructive: true, onPress: () => go('reset') },
    { key: 'x-update', icon: 'ℹ️', title: 'App version and updates', where: 'About', words: 'ota update version', onPress: () => setPage('about') },
  ];
  const index = [...groups.flatMap((g) => g.rows.map((r) => ({ ...r, where: g.title, tint: g.tint }))), ...extra];
  const [recent, setRecent] = useState([]);
  useEffect(() => { AsyncStorage.getItem(RECENT_KEY).then((v) => { try { const a = JSON.parse(v || '[]'); if (Array.isArray(a)) setRecent(a.filter((x) => typeof x === 'string')); } catch (e) { /* none */ } }).catch(() => {}); }, []);
  const remember = (key) => setRecent((cur) => { const next = pushRecent(cur, key); AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next)).catch(() => {}); return next; });
  const openEntry = (e) => { remember(e.key); setQ(''); if (e.onPress) e.onPress(); };
  const found = query ? searchSettings(index.map((e) => ({ ...e, title: tr(e.title) })), query) : [];
  const recentShown = recentEntries(index, recent).filter((e) => !!e.onPress);   // a chip opens its setting: on/off rows are switched in their own place

  const rowsOf = (key) => groups.find((g) => g.key === key)?.rows || [];
  const places = plan ? placesOf(plan) : { phone: false, drive: false };
  const glance = dataGlance(data); const cardsInfo = cardsGlance(data); const remInfo = remindersGlance(data, review);
  const toggleAuto = (v) => {
    if (v && !(places.phone || places.drive)) return go('backup');   // choose where to back up first
    savePlan({ enabled: v }).then(setPlan).catch(() => {});
  };
  const PAGES = {
    money: { title: 'Money', icon: '💰', tint: 'orange', sub: 'Budget, goals, repeats, reminders', body: (
      <>
        <Group title="" tint="orange" rows={[topRows[0], topRows[2]]} />
        <Group title="" tint="orange" rows={rowsOf('money')} />
        <SmartAlerts />
      </>) },
    organise: { title: 'Organise', icon: '🏷️', tint: 'indigo', sub: 'Categories, rules, duplicates', body: <Group title="" tint="indigo" rows={rowsOf('organise')} /> },
    sms: { title: 'Bank messages', icon: '✉️', tint: 'green', sub: canReadSms ? 'SMS reading, paste' : 'Paste a message', body: <Group title="" tint="green" rows={rowsOf('sms')} /> },
    data: { title: 'Backup & data', icon: '☁️', tint: 'blue', sub: 'One file for everything', body: (
      <>
        <Group title="" tint="blue" rows={rowsOf('data')} />
        <IosGroup title="Careful" footer={tr('Delete entries removes saved entries of the month or all of them. Reset puts the app back to how it was on day one. Make a backup first.')}>
          <IosRow compact icon="🗑️" tint="red" title="Delete entries…" destructive onPress={() => go('delete')} />
          <IosRow compact icon="⚠️" tint="red" title="Reset the app…" destructive onPress={() => go('reset')} />
        </IosGroup>
      </>) },
    look: { title: 'Look', icon: '🎨', tint: 'purple', sub: 'Theme and motion', body: <Group title="" tint="purple" rows={rowsOf('look')} /> },
    about: { title: 'About', icon: 'ⓘ', tint: 'gray', sub: `v${Constants.expoConfig?.version || ''}, updates`, body: (
      <>
        <Hero label="Money Hub" value={`v${Constants.expoConfig?.version || ''}`}
          sub={backedUp ? `${tr('Last backup')} ${words.last}` : tr('No backup yet. Set one up so nothing is ever lost.')}
          cells={[{ label: tr('Entries'), value: String(entries) }, { label: tr('Accounts'), value: String(accounts) }, { label: tr('Backup'), value: backedUp ? '✓' : '—', colour: backedUp ? k.green : k.red }]} />
        <IosGroup title="About"><AppUpdate /></IosGroup>
      </>) },
  };
  const open = page && !query ? PAGES[page] : null;

  return (
    <View>
      {open && (
        <>
          <ChipRow style={{ marginBottom: 8 }}><Chip label="‹ Settings" onPress={() => setPage(null)} /></ChipRow>
          <Text accessibilityRole="header" style={{ color: k.label, fontSize: t.fs(28), fontWeight: '800', marginBottom: 10 }}>{tr(open.title)}</Text>
          {open.body}
        </>
      )}

      {!open && (
        <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: k.fill, borderRadius: 12, paddingHorizontal: 12, minHeight: 40, marginBottom: 10 }}>
          <Text style={{ fontSize: t.fs(15), marginRight: 8 }}>🔍</Text>
          <TextInput accessibilityLabel={tr('Search settings')} value={q} onChangeText={setQ} placeholder={tr('Search settings')} placeholderTextColor={k.secondary} autoCorrect={false}
            style={{ flex: 1, color: k.label, fontSize: t.fs(14.5), paddingVertical: 8 }} />
          {!!q && <Pressable accessibilityRole="button" accessibilityLabel={tr('Clear')} hitSlop={8} onPress={() => setQ('')}><Text style={{ color: k.secondary, fontSize: t.fs(16) }}>✕</Text></Pressable>}
        </View>
      )}

      {!open && !query && (
        <>
          <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
            <Quick title="Daily review" sub={review.enabled ? review.time : tr('Off')} on={review.enabled} onToggle={(v) => setReview({ enabled: v })} />
            {canReadSms ? <Quick title="Bank SMS" sub={smsCfg.capture ? tr('Reading') : tr('Off')} on={smsCfg.capture} onToggle={toggleSms} /> : null}
            <Quick title="Auto backup" sub={plan && plan.enabled ? (plan.everyDays === 1 ? tr('Daily') : `${plan.everyDays} ${tr('days')}`) : tr('Off')} on={plan && plan.enabled} onToggle={toggleAuto} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10, marginBottom: 12 }}>
            <Card icon="☁️" tint="blue" title="Backup" value={backedUp ? words.last : tr('Never')} sub={places.phone || places.drive ? [places.phone ? tr('This phone') : '', places.drive ? 'Google Drive' : ''].filter(Boolean).join(' · ') : tr('No place chosen yet')} onPress={() => go('backup')} />
            <Card icon="🗂️" tint="indigo" title="My data" value={`${glance.entries} ${tr('entries')}`} sub={`${glance.accounts} ${tr('accounts')} · ${glance.loans} ${tr('loans')}`} onPress={() => setPage('data')} />
            <Card icon="💳" tint="orange" title="Credit cards" value={String(cardsInfo.count)} sub={cardsInfo.count ? trf('{n} with a limit set', { n: cardsInfo.withLimit }) : tr('None added yet')} onPress={() => go('accounts')} />
            <Card icon="⏰" tint="green" title="Reminders" value={remInfo.review ? remInfo.review : tr('Off')} sub={`${tr('Daily review')} · ${trf('{n} repeating', { n: remInfo.repeating })}`} onPress={() => go('remind')} />
            {Object.entries(PAGES).map(([key, p]) => <Card key={key} icon={p.icon} tint={p.tint} title={p.title} sub={p.sub} onPress={() => setPage(key)} />)}
          </View>
        </>
      )}

      {!open && !query && recentShown.length > 0 && (
        <View style={{ marginBottom: 10 }}>
          <Text style={{ color: k.secondary, fontSize: t.fs(12), marginBottom: 4 }}>{tr('Recent')}</Text>
          <ChipRow wrap>{recentShown.map((e) => <Chip key={e.key} label={tr(e.title)} onPress={() => openEntry(e)} />)}</ChipRow>
        </View>
      )}

      {!!query && found.length > 0 && (
        <IosGroup title={trf('{n} found', { n: found.length })}>
          {found.map((r) => (
            <IosRow key={r.key} compact icon={r.icon} tint={r.tint || 'blue'} title={r.title} subtitle={`${tr('In')} ${r.where.split(' › ').map(tr).join(' › ')}`}
              value={r.value} valueColor={r.valueColor} destructive={r.destructive}
              switchValue={r.switchValue} onSwitch={r.onSwitch}
              onPress={r.onPress ? () => openEntry(r) : undefined} />
          ))}
        </IosGroup>
      )}
      {!!query && !found.length && <Text style={{ color: k.secondary, textAlign: 'center', marginVertical: 24 }}>{tr('No setting matches.')}</Text>}

      <Sheet visible={sheet === 'look'} onClose={() => setSheet(null)} title="Appearance">
        <View>
          <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 6 }}>{tr('Theme')}</Text>
          <ChipRow wrap style={{ marginBottom: 12 }}>{['system', 'light', 'dark'].map((key) => <Chip key={key} label={SHORT_APPEARANCES[key]} selected={normaliseAppearance(data.settings?.appearance) === key} onPress={() => setLook({ appearance: key })} />)}</ChipRow>
          <IosGroup footer={tr('On: the animations turn off when the phone asks for less motion. Off: they always play.')}>
            <IosRow compact icon="🎞️" tint="purple" title="Follow the phone's reduced motion" switchValue={data.settings?.motionMode === 'follow'} onSwitch={(v) => setLook({ motionMode: v ? 'follow' : 'always' })} />
          </IosGroup>
        </View>
      </Sheet>

      <Sheet visible={sheet === 'review'} onClose={() => setSheet(null)} title="Daily review time">
        <View>
          <ChipRow wrap>{REVIEW_TIMES.map((tm) => <Chip key={tm} label={tm} selected={review.time === tm} onPress={() => setReview({ time: tm })} />)}</ChipRow>
          <Text style={{ color: k.secondary, fontSize: t.fs(12), marginTop: 10 }}>{tr('You get a short evening note to check the day\'s entries.')}</Text>
        </View>
      </Sheet>

      <Sheet visible={sheet === 'transfer'} onClose={() => setSheet(null)} title="Import & export">
        <View>
          <IosGroup title="Older backup file">
            <IosRow compact icon="♻️" tint="blue" title="Restore from a backup file" subtitle="A JSON file from your older app or an earlier backup" onPress={tools.restoreBackupFile} />
          </IosGroup>
          <IosGroup title="Spreadsheet (CSV)">
            <IosRow compact icon="📤" tint="green" title="Export entries" subtitle="Open in Excel or Sheets" onPress={tools.exportCsv} />
            <IosRow compact icon="📥" tint="green" title="Import entries" subtitle="Add entries from a CSV file" onPress={tools.importCsv} />
          </IosGroup>
          <IosGroup title="Examples" footer={tr(hasSample ? '25 months of example entries are on.' : 'Fills 25 months with example entries so you can look around.')}>
            <IosRow compact icon="🧪" tint="orange" title={hasSample ? 'Remove sample data' : 'Add sample data'} destructive={hasSample} onPress={onSample} />
          </IosGroup>
        </View>
      </Sheet>
    </View>
  );
}
