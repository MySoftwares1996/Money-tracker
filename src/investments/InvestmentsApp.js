import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, BackHandler, Modal, Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { CATEGORIES } from './categories';
import { palettes, ThemeContext } from './theme';
import { countHoldings, emptyState, sampleData, StoreProvider, useStore } from './store';
import { exportBackup, exportCSV, pickBackup } from './backup';
import { pickScreenshots, readScreenshot } from './importer/ocr';
import { buildTarget } from './importer/targets';
import { checkAndDownload, describeRunning, restartApp, useUpdateState } from './updates';
import Dashboard from './screens/Dashboard';
import CategoryScreen from './screens/CategoryScreen';
import { refreshWithAlert } from './components/refreshAlert';
import HoldingForm from './components/HoldingForm';
import EntryForm from './components/EntryForm';
import DetailScreen from './screens/DetailScreen';
import MoreScreen from './screens/MoreScreen';
import BottomTabBar from './components/BottomTabBar';
import AddMenu from './components/AddMenu';

// Bottom tabs and the asset type each one shows.
const TAB_CAT = { stocks: 'stocks', funds: 'mf', gold: 'metals' };
const CAT_TAB = { stocks: 'stocks', mf: 'funds', metals: 'gold' };

function Main({ active = true, onExit, dark }) {
  const { state, prefs, ready, saveError, setPrefs, replaceAll, refresh } = useStore();
  const system = useColorScheme();
  const theme = palettes[typeof dark === 'boolean' ? (dark ? 'dark' : 'light') : (prefs.theme || (system === 'dark' ? 'dark' : 'light'))];   // inside Money Hub the light / dark choice is the app's (Settings)
  // Navigation: one of five tabs, plus screens pushed on top (a list, then one holding).
  const [tab, setTab] = useState('home');
  const [stack, setStack] = useState([]);
  const [form, setForm] = useState(null);
  const [entry, setEntry] = useState(null); // New entry sheet: { assetClass, holdingId }
  const [queue, setQueue] = useState([]); // screenshot imports waiting for review
  const [busy, setBusy] = useState(null);
  const [addMenu, setAddMenu] = useState(false);
  const insets = useSafeAreaInsets();
  const { isUpdatePending } = useUpdateState();

  /** Stocks and funds are added with New entry; other types use their own form. */
  const addTo = (catId) => (catId === 'stocks' || catId === 'mf' ? setEntry({ assetClass: catId }) : setForm({ catId }));
  const goTab = (id) => { setTab(id); setStack([]); };
  const push = (screen) => setStack((s) => [...s, screen]);
  const pop = () => setStack((s) => s.slice(0, -1));
  /** Show a whole asset type: on its own tab when it has one, otherwise under More. */
  const showCat = (catId) => {
    if (CAT_TAB[catId]) goTab(CAT_TAB[catId]);
    else { setTab('more'); setStack([{ type: 'category', catId }]); }
  };

  // Prices refresh by themselves when the app opens or comes back, at most once an hour. Quiet: no popups.
  const lastTry = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  useEffect(() => {
    if (!ready) return undefined;
    const maybeRefresh = () => {
      const st = stateRef.current;
      const any = ['stocks', 'mf', 'metals'].some((k) => (st.holdings[k] || []).length);
      const last = Date.parse(st.settings.pricesUpdated || '') || 0;
      const now = Date.now();
      if (!any || now - last < 60 * 60 * 1000 || now - lastTry.current < 15 * 60 * 1000) return;
      lastTry.current = now;
      refresh().catch(() => {});
    };
    maybeRefresh();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') maybeRefresh(); });
    return () => sub.remove();
  }, [ready, refresh]);

  useEffect(() => {
    if (!active) return undefined;   // kept mounted behind the other tabs: it must not take their Back
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length) { pop(); return true; }
      if (tab !== 'home') { goTab('home'); return true; }
      if (onExit) { onExit(); return true; }   // inside Money Hub: Back from Portfolio returns to Expenses
      return false;
    });
    return () => sub.remove();
  }, [active, stack.length, tab, onExit]);

  useEffect(() => { if (saveError) Alert.alert('Storage problem', saveError); }, [saveError]);

  // Show the next review form from the import queue, or close the form when it is empty.
  const showNext = (items) => {
    setForm(items.length ? items[0] : null);
    setQueue(items.slice(1));
  };
  const closeForm = () => showNext(queue);

  // kind: 'stocks' | 'mf' to read that kind of page, or nothing to detect it.
  const importScreenshots = async (kindArg) => {
    const kind = kindArg === 'stocks' || kindArg === 'mf' || kindArg === 'metals' ? kindArg : undefined;
    try {
      const picked = await pickScreenshots();
      if (!picked.length) return;
      const results = [];
      for (let i = 0; i < picked.length; i++) {
        setBusy(`Reading screenshot ${i + 1} of ${picked.length}…`);
        results.push(await readScreenshot(picked[i].uri, kind));
      }
      setBusy(null);
      const good = results.filter((r) => r.analysis && r.analysis.ok);
      const failed = results.filter((r) => !r.analysis || !r.analysis.ok);
      if (!good.length) {
        const first = failed[0];
        if (first && first.error) {
          // The text reader itself failed: that is an app problem, not a bad screenshot.
          Alert.alert('Text recognition failed', `${first.error}\n\nThis is a problem inside the app, not with your screenshot. You can still add it by hand with +.`);
        } else {
          const missing = first && first.analysis ? first.analysis.missing.join(', ') : '';
          Alert.alert(
            "Couldn't read the screenshot",
            `${missing ? `Could not find: ${missing}.\n\n` : ''}${kind === 'metals' ? 'Use a screenshot of a gold or silver holding with its name and weight visible.' : 'Use a screenshot of a stock or mutual fund\'s "Holding details" page with the name, current value, invested amount and quantity or units visible.'}`,
          );
        }
        return;
      }
      goTab(good[0].kind === 'mf' ? 'funds' : good[0].kind === 'metals' ? 'gold' : 'stocks');
      showNext(good.map((r, i) => buildTarget(state, r.kind, r.analysis, { index: i + 1, total: good.length })));
      if (failed.length) {
        Alert.alert(`${failed.length} screenshot${failed.length > 1 ? 's' : ''} skipped`, 'They did not look like a stock or fund holding-details page, or the text could not be read.');
      }
    } catch (e) {
      setBusy(null);
      Alert.alert('Import failed', e && e.message ? e.message : String(e));
    }
  };

  const loadSample = () => {
    const go = () => { replaceAll(sampleData()); goTab('home'); };
    if (countHoldings(state) === 0) return go();
    Alert.alert('Load sample data?', 'This replaces your current data. Back up first if you want to keep it.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Replace', style: 'destructive', onPress: go },
    ]);
  };

  const restore = async () => {
    try {
      const next = await pickBackup();
      if (!next) return;
      const n = countHoldings(next);
      const apply = () => { replaceAll(next); goTab('home'); Alert.alert('Restored', `${n} holdings restored.`); };
      if (countHoldings(state) === 0) return apply();
      Alert.alert('Restore backup?', `Replace your current ${countHoldings(state)} holdings with ${n} holdings from the backup?`, [
        { text: 'Cancel', style: 'cancel' }, { text: 'Replace', style: 'destructive', onPress: apply },
      ]);
    } catch (e) {
      Alert.alert('Restore failed', e.message);
    }
  };

  const onAction = async (action) => {
    try {
      switch (action) {
        case 'backup': await exportBackup(state); break;
        case 'restore': await restore(); break;
        case 'csvAll': await exportCSV(state, null); break;
        case 'theme': setPrefs((p) => ({ ...p, theme: p.theme === null || p.theme === undefined ? 'light' : p.theme === 'light' ? 'dark' : null })); break;
        case 'sample': loadSample(); break;
        case 'prices': await refreshWithAlert(refresh, undefined, setBusy); break;
        case 'update': {
          setBusy('Checking for updates…');
          const r = await checkAndDownload();
          setBusy(null);
          if (r.status === 'disabled') {
            Alert.alert('Updates are not set up', 'This build was made without over-the-air updates, so new versions arrive as a new APK. See "Over-the-air updates" in the README to turn them on.');
          } else if (r.status === 'current') {
            Alert.alert('You are up to date', 'You already have the latest version.');
          } else if (r.status === 'ready') {
            Alert.alert('Update ready', 'The new version is downloaded. Restart the app to use it.', [
              { text: 'Later', style: 'cancel' }, { text: 'Restart now', onPress: () => restartApp() },
            ]);
          } else {
            Alert.alert("Couldn't check for updates", r.message);
          }
          break;
        }
        case 'clear':
          Alert.alert('Clear all data?', 'This deletes every holding and setting on this phone. Back up first if you want to keep them.', [
            { text: 'Cancel', style: 'cancel' }, { text: 'Delete everything', style: 'destructive', onPress: () => { replaceAll(emptyState()); goTab('home'); } },
          ]);
          break;
        default:
      }
    } catch (e) {
      Alert.alert('Something went wrong', e.message);
    }
  };

  // ---- which screen is showing
  const top = stack[stack.length - 1];
  const catById = (id) => CATEGORIES.find((c) => c.id === id);
  const themeLabel = prefs.theme === 'dark' ? 'Dark' : prefs.theme === 'light' ? 'Light' : 'System';
  const rootLabel = tab === 'home' ? 'Portfolio' : tab === 'more' ? 'More' : catById(TAB_CAT[tab]).label;
  const backLabel = (index) => {
    if (index === 0) return rootLabel;
    const below = stack[index - 1];
    return below.type === 'category' ? catById(below.catId).label : rootLabel;
  };

  let screen;
  if (!ready) {
    screen = <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={theme.accent} /></View>;
  } else if (top && top.type === 'detail') {
    const cat = catById(top.catId);
    const item = state.holdings[cat.id].find((x) => x.id === top.id);
    screen = (
      <DetailScreen
        key={top.id}
        cat={cat}
        id={top.id}
        back={backLabel(stack.length - 1)}
        onBack={pop}
        onEdit={() => setForm({ catId: cat.id, id: top.id })}
        onNewEntry={cat.id === 'stocks' || cat.id === 'mf' ? () => setEntry({ assetClass: cat.id, holdingId: top.id }) : undefined}
        onDuplicate={() => { if (item) { const { id, createdAt, updatedAt, ...rest } = item; setForm({ catId: cat.id, prefill: rest }); } }}
        onClosed={pop}
      />
    );
  } else if (top && top.type === 'category') {
    const cat = catById(top.catId);
    screen = (
      <CategoryScreen key={`s-${cat.id}`} cat={cat} back={backLabel(stack.length - 1)} onBack={pop}
        onOpen={(id) => push({ type: 'detail', catId: cat.id, id })} onAdd={() => addTo(cat.id)} onImport={() => importScreenshots(cat.id)} />
    );
  } else if (tab === 'home') {
    screen = (
      <Dashboard
        onOpenCat={(id) => push({ type: 'category', catId: id })}
        onAdd={() => setAddMenu(true)}
        onLoadSample={loadSample}
        onRestore={typeof dark === 'boolean' ? undefined : restore}   // inside Money Hub, restoring is Settings > Backup
        onImport={importScreenshots}
      />
    );
  } else if (tab === 'more') {
    screen = <MoreScreen onOpenCat={(id) => push({ type: 'category', catId: id })} onAction={onAction} themeLabel={themeLabel} updateHint={describeRunning()} embedded={typeof dark === 'boolean'} />;
  } else {
    const cat = catById(TAB_CAT[tab]);
    screen = (
      <CategoryScreen key={`t-${cat.id}`} cat={cat} onOpen={(id) => push({ type: 'detail', catId: cat.id, id })}
        onAdd={() => addTo(cat.id)} onImport={() => importScreenshots(cat.id)} />
    );
  }

  return (
    <ThemeContext.Provider value={theme}>
      {active ? <StatusBar style={theme.dark ? 'light' : 'dark'} /> : null}
      <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top }}>
        {isUpdatePending ? (
          <Pressable onPress={() => restartApp()} accessibilityRole="button" accessibilityLabel="Restart to install the downloaded update"
            style={[styles.updateBar, { backgroundColor: theme.accent }]}>
            <Text style={{ color: theme.accentInk, fontWeight: '700', flex: 1 }}>A new version is ready</Text>
            <Text style={{ color: theme.accentInk, fontWeight: '700' }}>Restart ›</Text>
          </Pressable>
        ) : null}
        <View style={{ flex: 1 }}>{screen}</View>
        {top && top.type === 'detail' ? null : <BottomTabBar tab={tab} onChange={goTab} onHome={onExit} />}
      </View>
      <HoldingForm target={form} onClose={closeForm} />
      <EntryForm target={entry} onClose={() => setEntry(null)} onSaved={(tx) => { if (!entry || !entry.holdingId) showCat(tx.assetClass); }} onImport={(kind) => importScreenshots(kind)} />
      <Modal visible={!!busy} transparent animationType="fade" onRequestClose={() => {}}>
        <View style={[styles.busy, { backgroundColor: theme.overlay }]}>
          <View style={[styles.busyBox, { backgroundColor: theme.surface }]}>
            <ActivityIndicator color={theme.accent} size="large" />
            <Text style={{ color: theme.text, marginTop: 12, fontSize: 15 }}>{busy}</Text>
            <Text style={{ color: theme.muted, marginTop: 4, fontSize: 12 }}>Processed on this phone</Text>
          </View>
        </View>
      </Modal>
      <AddMenu visible={addMenu} currentCat={null} onClose={() => setAddMenu(false)}
        onAdd={(catId) => { showCat(catId); setForm({ catId }); }} onEntry={() => setEntry({ assetClass: tab === 'funds' ? 'mf' : 'stocks' })} onImport={importScreenshots} />
    </ThemeContext.Provider>
  );
}

/** Inside Money Hub: the same app without its own SafeAreaProvider (the host's insets apply), with the store from the host and Back handed to the host. */
export function Embedded({ active, onExit, dark }) {
  return <Main active={active} onExit={onExit} dark={!!dark} />;   // the host (src/shell/MainTabs.js) provides the store, so the Dashboard can read it too
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <Main />
      </StoreProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 16, paddingTop: 8 },
  grabber: { width: 40, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 14 },
  updateBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  busy: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  busyBox: { borderRadius: 18, paddingVertical: 24, paddingHorizontal: 32, alignItems: 'center' },
});
