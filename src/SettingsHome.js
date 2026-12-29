/**
 * The Settings tab, built like the iPhone's own Settings (iOS 27):
 *   - a search field on top that finds any setting by name and shows where it lives (the last few opened as chips under it);
 *   - the Money Hub card (when the last backup was), then one list of rounded groups where every row is the same: a white symbol
 *     on a coloured square, the name, the current value in grey and an arrow, or a switch right on the row;
 *   - quick switches first (Daily review and its time, Bank SMS, Auto backup), then Backup, Money, Organise, Bank messages,
 *     Look and data, About, and Delete / Reset alone at the bottom in red;
 *   - a few rows open a page inside Settings (Unusual charge alerts, Bank messages, Appearance, Import & export, About): it slides
 *     in with a round glass back button and a large title; the phone's Back returns to the list.
 * Every other row opens the same screen it always did (through `go`, from the Expenses screen). Choices are small chips, times and
 * counts are pop-up menus, buttons are glass capsules (src/kit/Glass.js).
 */
import { clock12 } from './clockWords';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Animated, BackHandler } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { IosGroup, IosRow, IosBadge, IosSearchBar } from './iosKit';
import { Chip, ChipRow } from './kit/Chip';
import { GlassButton, GlassCircle, MenuRow } from './kit/Glass';
import { useTheme, BRAND } from './theme';
import { blend } from './colour';
import { tr, trf } from './i18n';
import { inr } from './store';
import AppUpdate from './AppUpdate';
import Constants from 'expo-constants';
import { loadPlan, savePlan } from './autoBackup';
import { planWords, placesOf } from './backupSchedule';
import { loanLine } from './loanCore';
import { normaliseAppearance, SHORT_APPEARANCES } from './nightModeCore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { searchSettings, pushRecent, recentEntries } from './settingsSearchCore';
import { UNUSUAL_LEVELS, unusualLevel } from './unusualCore';
import { dataGlance } from './settingsGlanceCore';
import { isSmooth } from './smoothMode';
import SoftPress from './kit/SoftPress';
import { quiet } from './errorLog';
import { SETTINGS_PAGE, unusualWords, everyWords } from './settingsListCore';

const RECENT_KEY = 'settings.recent.v1';
const REVIEW_TIMES = ['19:00', '20:00', '21:00', '22:00', '23:00'];

/** A page inside Settings: slides in from the right, a round glass back button, a large title. */
function Page({ title, onBack, inHeader, children }) {
  const t = useTheme();
  const k = t.iosTok;
  const x = useRef(new Animated.Value(isSmooth() ? 0 : 1)).current;
  useEffect(() => { if (!isSmooth()) Animated.spring(x, { toValue: 0, tension: SETTINGS_PAGE.tension, friction: SETTINGS_PAGE.friction, useNativeDriver: true }).start(); }, [x]);
  return (
    <Animated.View style={{ opacity: x.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, SETTINGS_PAGE.from] }) }] }}>
      {!inHeader && <View style={{ flexDirection: 'row', marginBottom: 6 }}><GlassCircle glyph="chevronLeft" onPress={onBack} accessibilityLabel={tr('Back')} accessibilityHint={tr('Settings')} /></View>}
      {!inHeader && <Text accessibilityRole="header" style={{ color: k.label, fontSize: t.fs(k.detailTitle || 28), fontWeight: '700', marginBottom: 14, marginLeft: 2 }}>{tr(title)}</Text>}
      {inHeader && <View style={{ height: 6 }} />}
      {children}
    </Animated.View>
  );
}

/** The card at the top: the app's icon, its name and when it was last backed up. Tapping opens Backup & restore. */
function AppCard({ backedUp, last, onPress }) {
  const t = useTheme();
  const k = t.iosTok;
  const line = backedUp ? `${tr('Backed up')} ${last}` : tr('Not backed up yet');
  return (
    <IosGroup>
      <SoftPress onPress={onPress} scale={1} highlight={k.pressed} accessibilityRole="button" accessibilityLabel={`Money Hub, ${line}`} accessibilityHint={tr('Opens Backup & restore')}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: k.inset, paddingVertical: 12 }}>
          <View style={{ width: 58, height: 58, borderRadius: 15, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', marginRight: 14 }}>
            <LinearGradient colors={[blend(BRAND.white, 0.2, k.icons.blue), k.icons.indigo]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
            <Text style={{ color: k.onBlue, fontSize: t.fs(28), fontWeight: '800' }}>₹</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ color: k.label, fontSize: t.fs(20), fontWeight: '600' }}>Money Hub</Text>
            <Text numberOfLines={1} style={{ color: backedUp ? k.secondary : k.red, fontSize: t.fs(14), marginTop: 2 }}>{line}</Text>
          </View>
          <Text style={{ color: k.chevron, fontSize: t.fs(22), fontWeight: '600', marginLeft: 6 }}>›</Text>
        </View>
      </SoftPress>
    </IosGroup>
  );
}

/** One row of the list: a solid icon square, the name, a value or a red badge, an arrow or a switch. */
function Row({ r }) {
  return (
    <IosRow solidIcon icon={r.icon} tint={r.tint} title={r.title} subtitle={r.sub} subtitleColor={r.subColor} value={r.value} valueColor={r.valueColor}
      switchValue={r.switchValue} onSwitch={r.onSwitch} onPress={r.onPress} destructive={r.destructive}
      right={r.badge ? <View style={{ marginLeft: 8 }}><IosBadge count={r.badge} /></View> : undefined} chevron={r.badge ? true : undefined} />
  );
}

export default function SettingsHome({ page: pageProp, setPage: setPageProp, data, isAll, budget, review, setReview, setLook, hasSample, onSample, dupCount, canReadSms, smsCfg, smsFromText, toggleSms, go, tools }) {
  const t = useTheme();
  const k = t.iosTok;
  const [q, setQ] = useState('');
  const [plan, setPlan] = useState(null);
  const [cardsInfo, setCardsInfo] = useState(null);   // { count, hasPass }: the saved cards and whether they go into backups
  const [pageOwn, setPageOwn] = useState(null);       // null = the list; else alerts | sms | look | transfer | about
  // The Expenses screen keeps the page, so its header shows the round back button and the page's name in place of "Settings".
  const page = setPageProp ? pageProp : pageOwn;
  const setPage = setPageProp || setPageOwn;
  useEffect(() => {
    if (!page) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setPage(null); return true; });
    return () => sub.remove();
  }, [page]);
  useEffect(() => { loadPlan().then(setPlan).catch(() => {}); }, [page]);
  useEffect(() => {
    (async () => {
      try { const { loadCards } = require('./cards'); const { getCardsBackupPass } = require('./cardsBackup'); setCardsInfo({ count: (await loadCards()).length, hasPass: !!(await getCardsBackupPass()) }); } catch (e) { quiet('SettingsHome')(e); }
    })();
  }, [page]);

  const words = plan ? planWords(plan, new Date()) : null;
  const places = plan ? placesOf(plan) : { phone: false, drive: false };
  const backedUp = !!(plan && plan.lastOkAt);
  const appearanceKey = normaliseAppearance(data.settings?.appearance);
  const appearance = SHORT_APPEARANCES[appearanceKey] || 'Auto';
  const level = unusualLevel(data?.settings);
  const glance = useMemo(() => dataGlance(data), [data]);
  const version = Constants.expoConfig?.version || '';
  const cardsLeftOut = !!(cardsInfo && cardsInfo.count > 0 && !cardsInfo.hasPass);
  const setSetting = (patch) => setLook(patch);
  const toggleAuto = (v) => {
    if (v && !(places.phone || places.drive)) return go('backup');   // choose where to back up first
    savePlan({ enabled: v }).then(setPlan).catch(() => {});
  };

  // Every row of the list, in its group. `words` help the search find it.
  const groups = [
    { key: 'quick', title: '', rows: [
      { key: 'review', icon: 'moon', tint: 'indigo', title: 'Daily review', value: review.enabled ? clock12(review.time) : '', switchValue: !!review.enabled, onSwitch: (v) => setReview({ enabled: v }), words: 'reminder night evening' },
      ...(canReadSms ? [{ key: 'smsquick', icon: 'chat', tint: 'green', title: 'Bank SMS', switchValue: !!smsCfg.capture, onSwitch: toggleSms, words: 'sms read capture' }] : []),
      { key: 'auto', icon: 'refresh', tint: 'blue', title: 'Auto backup', value: plan && plan.enabled ? tr(everyWords(plan.everyDays)) : '', switchValue: !!(plan && plan.enabled), onSwitch: toggleAuto, words: 'schedule daily drive' },
    ] },
    { key: 'backup', title: '', rows: [
      { key: 'backup', icon: 'cloud', tint: 'blue', title: 'Backup & restore', value: backedUp ? words.last : tr('Not set up'), onPress: () => go('backup'), words: 'google drive phone folder save restore' },
      { key: 'cards', icon: 'card', tint: 'orange', title: 'Cards in backups', value: cardsInfo && !cardsLeftOut && cardsInfo.count ? tr('Included') : '', badge: cardsLeftOut ? cardsInfo.count : 0, onPress: () => go('cards'), words: 'card password locked' },
      { key: 'accounts', icon: 'bank', tint: 'teal', title: 'Accounts & credit cards', value: String(glance.accounts), onPress: () => go('accounts'), words: 'bank wallet cash credit card limit' },
    ] },
    { key: 'money', title: '', rows: [
      { key: 'budget', icon: 'money', tint: 'orange', title: 'Budget', value: isAll ? '' : budget ? inr(budget) : tr('Not set'), onPress: () => go('budget'), words: 'monthly limit spend' },
      { key: 'loans', icon: 'handshake', tint: 'red', title: 'Loans', value: loanLine(data.loans), onPress: () => go('loans'), words: 'lent borrowed emi' },
      { key: 'goals', icon: 'flag', tint: 'yellow', title: 'Savings goals', onPress: () => go('goals'), words: 'gold emergency annuity sip saving target' },
      { key: 'repeat', icon: 'repeat', tint: 'blue', title: 'Repeating expenses', value: String((data.expenses?.recurring || []).length || ''), onPress: () => go('repeat'), words: 'recurring monthly rent fees' },
      { key: 'subs', icon: 'bell', tint: 'purple', title: 'Subscriptions', onPress: () => go('subs'), words: 'netflix recurring yearly cost' },
      { key: 'remind', icon: 'alarm', tint: 'red', title: 'Reminders', onPress: () => go('remind'), words: 'alerts notifications bills dues' },
      { key: 'split', icon: 'person', tint: 'teal', title: 'Split with people', onPress: () => go('split'), words: 'friends share' },
      { key: 'alerts', icon: 'warning', tint: 'pink', title: 'Unusual charge alerts', value: tr(unusualWords(level)), onPress: () => setPage('alerts'), words: 'smart odd charge notify' },
    ] },
    { key: 'organise', title: '', rows: [
      { key: 'lists', icon: 'layers', tint: 'indigo', title: 'Categories & tags', onPress: () => go('lists'), words: 'category subcategory tag mode' },
      { key: 'rules', icon: 'tools', tint: 'gray', title: 'Merchant rules', onPress: () => go('rules'), words: 'payee automatic shop' },
      { key: 'dups', icon: 'doc', tint: 'red', title: 'Duplicate entries', badge: dupCount || 0, value: dupCount ? '' : tr('None'), onPress: () => go('dups'), words: 'twice same' },
      { key: 'reconcile', icon: 'receipt', tint: 'green', title: 'Reconcile a statement', onPress: () => go('reconcile'), words: 'phonepe upi statement pdf match missing compare' },
      { key: 'ring', icon: 'activity', tint: 'green', title: 'Home ring', onPress: () => go('ring'), words: 'ring budget circle' },
    ] },
    { key: 'sms', title: '', rows: [
      { key: 'smspage', icon: 'mail', tint: 'green', title: 'Bank messages', value: canReadSms ? (smsCfg.capture ? tr('Reading') : tr('Off')) : '', onPress: () => setPage('sms'), words: 'sms read start date' },
      { key: 'paste', icon: 'note', tint: 'gray', title: 'Paste a message', onPress: () => go('paste'), words: 'copy sms' },
    ] },
    { key: 'look', title: '', rows: [
      { key: 'appearance', icon: 'contrast', tint: 'blue', title: 'Appearance', value: tr(appearance), onPress: () => setPage('look'), words: 'theme dark light motion animation night' },
      { key: 'transfer', icon: 'download', tint: 'indigo', title: 'Import & export', onPress: () => setPage('transfer'), words: 'csv json file sample restore older excel' },
    ] },
    { key: 'about', title: '', rows: [
      { key: 'about', icon: 'info', tint: 'gray', title: 'About', value: version, onPress: () => setPage('about'), words: 'ota update version' },
    ] },
  ];
  const careful = [
    { key: 'delete', title: 'Delete entries…', destructive: true, onPress: () => go('delete'), words: 'remove clear' },
    { key: 'reset', title: 'Reset Money Hub…', destructive: true, onPress: () => go('reset'), words: 'factory start over' },
  ];

  // Search: every row plus the settings that live one tap inside a page.
  const WHERE = { quick: 'Settings', backup: 'Settings', money: 'Settings', organise: 'Settings', sms: 'Settings', look: 'Settings', about: 'Settings' };
  const extra = [
    { key: 'x-theme', icon: 'contrast', tint: 'blue', title: 'Theme: light, dark or auto', where: 'Appearance', words: 'dark mode night colour', onPress: () => setPage('look') },
    { key: 'x-motion', icon: 'sparkle', tint: 'purple', title: "Follow the phone's reduced motion", where: 'Appearance', words: 'animation motion', onPress: () => setPage('look') },
    { key: 'x-restore', icon: 'refresh', tint: 'blue', title: 'Restore from a backup file', where: 'Import & export', words: 'json older', onPress: () => setPage('transfer') },
    { key: 'x-csvout', icon: 'share', tint: 'green', title: 'Export entries (CSV)', where: 'Import & export', words: 'excel sheets spreadsheet', onPress: () => setPage('transfer') },
    { key: 'x-csvin', icon: 'download', tint: 'green', title: 'Import entries (CSV)', where: 'Import & export', words: 'excel sheets spreadsheet', onPress: () => setPage('transfer') },
    { key: 'x-sample', icon: 'sparkle', tint: 'orange', title: hasSample ? 'Remove sample data' : 'Add sample data', where: 'Import & export', words: 'example demo', onPress: () => setPage('transfer') },
    ...(canReadSms ? [
      { key: 'x-smsfrom', icon: 'calendar', tint: 'blue', title: 'Start reading from', where: 'Bank messages', words: 'date sms', onPress: () => go('smsFrom') },
      { key: 'x-smsnow', icon: 'download', tint: 'green', title: 'Read messages now', where: 'Bank messages', words: 'fetch sms', onPress: () => go('smsNow') },
    ] : []),
  ];
  const index = [
    ...groups.flatMap((g) => g.rows.map((r) => ({ ...r, where: WHERE[g.key] }))),
    ...careful.map((r) => ({ ...r, where: 'Settings', icon: 'warning', tint: 'red' })),
    ...extra,
  ];
  const query = q.trim().toLowerCase();
  const [recent, setRecent] = useState([]);
  useEffect(() => { AsyncStorage.getItem(RECENT_KEY).then((v) => { try { const a = JSON.parse(v || '[]'); if (Array.isArray(a)) setRecent(a.filter((x) => typeof x === 'string')); } catch (e) { /* none */ } }).catch(() => {}); }, []);
  const remember = (key) => setRecent((cur) => { const next = pushRecent(cur, key); AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next)).catch(() => {}); return next; });
  const openEntry = (e) => { remember(e.key); setQ(''); if (e.onPress) e.onPress(); };
  const found = query ? searchSettings(index.map((e) => ({ ...e, title: tr(e.title) })), query) : [];
  const recentShown = recentEntries(index, recent).filter((e) => !!e.onPress);

  const back = () => setPage(null);

  if (page === 'alerts') {
    return (
      <Page title="Unusual charge alerts" onBack={back} inHeader={!!setPageProp}>
        <IosGroup footer={tr(level === 'all' ? 'All: at least 2× the usual for that shop and ₹200 more, and the same charge twice within 10 minutes.' : level === 'big' ? 'Big ones only: at least 3× the usual for that shop and ₹500 more, and the same charge twice within 10 minutes.' : 'No unusual charges are flagged.')}>
          <View style={{ paddingHorizontal: k.inset, paddingVertical: 12 }}>
            <Text style={{ color: k.label, fontSize: t.fs(k.rowText), marginBottom: 10 }}>{tr('Warn me about')}</Text>
            <ChipRow wrap>{UNUSUAL_LEVELS.map(([key, label]) => <Chip key={key} label={label} selected={level === key} onPress={() => setSetting({ unusual: key })} />)}</ChipRow>
          </View>
        </IosGroup>
        {level !== 'off' && (
          <IosGroup>
            <IosRow title="Notify me" subtitle="Once for each unusual charge" switchValue={!!data?.settings?.unusualNotify} onSwitch={(v) => setSetting({ unusualNotify: v })} />
          </IosGroup>
        )}
      </Page>
    );
  }

  if (page === 'sms') {
    return (
      <Page title="Bank messages" onBack={back} inHeader={!!setPageProp}>
        {canReadSms ? (
          <>
            <IosGroup footer={tr('Reads bank messages and lists each one for you to check before it is saved.')}>
              <IosRow title="Add expenses from bank SMS" switchValue={!!smsCfg.capture} onSwitch={toggleSms} />
            </IosGroup>
            <IosGroup>
              <IosRow title="Start reading from" value={smsFromText} onPress={() => go('smsFrom')} />
            </IosGroup>
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 16 }}>
              {smsCfg.capture && <GlassButton style={{ flex: 1 }} small title="Read now" onPress={() => go('smsNow')} />}
              <GlassButton style={{ flex: 1 }} small kind="glass" title="Paste a message" onPress={() => go('paste')} />
            </View>
          </>
        ) : (
          <>
            <IosGroup footer={tr('This build cannot read messages by itself. Copy a bank message and paste it here.')}>
              <IosRow title="Paste a message" onPress={() => go('paste')} />
            </IosGroup>
          </>
        )}
      </Page>
    );
  }

  if (page === 'look') {
    return (
      <Page title="Appearance" onBack={back} inHeader={!!setPageProp}>
        <IosGroup title="Theme">
          <View style={{ paddingHorizontal: k.inset, paddingVertical: 12 }}>
            <ChipRow wrap>{['system', 'light', 'dark'].map((key) => <Chip key={key} label={SHORT_APPEARANCES[key]} selected={appearanceKey === key} onPress={() => setLook({ appearance: key })} />)}</ChipRow>
          </View>
        </IosGroup>
        <IosGroup footer={tr('On: the animations turn off when the phone asks for less motion. Off: they always play.')}>
          <IosRow title="Follow reduced motion" switchValue={data.settings?.motionMode === 'follow'} onSwitch={(v) => setLook({ motionMode: v ? 'follow' : 'always' })} />
        </IosGroup>
      </Page>
    );
  }

  if (page === 'transfer') {
    return (
      <Page title="Import & export" onBack={back} inHeader={!!setPageProp}>
        <IosGroup title="Older backup file">
          <IosRow title="Restore from a backup file" subtitle="A JSON file from your older app or an earlier backup" onPress={tools.restoreBackupFile} />
        </IosGroup>
        <IosGroup title="Spreadsheet (CSV)">
          <IosRow title="Export entries" subtitle="Open in Excel or Sheets" onPress={tools.exportCsv} />
          <IosRow title="Import entries" subtitle="Add entries from a CSV file" onPress={tools.importCsv} />
        </IosGroup>
        <IosGroup title="Examples" footer={tr(hasSample ? '25 months of example entries are on.' : 'Fills 25 months with example entries so you can look around.')}>
          <IosRow title={hasSample ? 'Remove sample data' : 'Add sample data'} destructive={hasSample} onPress={onSample} />
        </IosGroup>
      </Page>
    );
  }

  if (page === 'about') {
    return (
      <Page title="About" onBack={back} inHeader={!!setPageProp}>
        <IosGroup>
          <IosRow title="Name" value="Money Hub" />
          <IosRow title="Version" value={version} />
          <IosRow title="Entries" value={String(glance.entries)} />
          <IosRow title="Accounts" value={String(glance.accounts)} />
          <IosRow title="Loans" value={String(glance.loans)} />
          <IosRow title="Last backup" value={backedUp ? words.last : tr('Never')} valueColor={backedUp ? undefined : k.red} />
        </IosGroup>
        <IosGroup title="Updates"><AppUpdate /></IosGroup>
      </Page>
    );
  }

  return (
    <View>
      <View style={{ marginBottom: 16 }}>
        <IosSearchBar value={q} onChange={setQ} count={found.length} placeholder="Search" />
      </View>

      {!query && recentShown.length > 0 && (
        <View style={{ marginBottom: 14 }}>
          <Text style={{ color: k.secondary, fontSize: t.fs(12), marginBottom: 4, marginLeft: 4 }}>{tr('Recent')}</Text>
          <ChipRow wrap>{recentShown.map((e) => <Chip key={e.key} label={tr(e.title)} onPress={() => openEntry(e)} />)}</ChipRow>
        </View>
      )}

      {!!query && found.length > 0 && (
        <IosGroup title={trf('{n} found', { n: found.length })}>
          {found.map((r) => (
            <IosRow key={r.key} solidIcon icon={r.icon} tint={r.tint || 'blue'} title={r.title} subtitle={`${tr('In')} ${r.where.split(' › ').map(tr).join(' › ')}`}
              value={r.value} destructive={r.destructive} switchValue={r.switchValue} onSwitch={r.onSwitch}
              onPress={r.onPress ? () => openEntry(r) : undefined} />
          ))}
        </IosGroup>
      )}
      {!!query && !found.length && <Text style={{ color: k.secondary, textAlign: 'center', marginVertical: 24 }}>{tr('No setting matches.')}</Text>}

      {!query && (
        <>
          <AppCard backedUp={backedUp} last={words ? words.last : ''} onPress={() => go('backup')} />
          {groups.map((g) => (
            <IosGroup key={g.key}>
              {g.rows.flatMap((r) => [
                <Row key={r.key} r={r} />,
                // The daily review's time sits right under its switch, as a pop-up menu.
                r.key === 'review' && review.enabled ? <MenuRow key="reviewtime" title="Review time" options={REVIEW_TIMES.map((tm) => ({ key: tm, label: clock12(tm) }))} value={review.time} valueLabel={clock12(review.time)} onPick={(tm) => setReview({ time: tm })} /> : null,
              ]).filter(Boolean)}
            </IosGroup>
          ))}
          <IosGroup footer={tr('Delete entries removes saved entries of the month or all of them. Reset puts the app back to how it was on day one. Make a backup first.')}>
            {careful.map((r) => <IosRow key={r.key} title={r.title} destructive onPress={r.onPress} />)}
          </IosGroup>
        </>
      )}
    </View>
  );
}
