/**
 * Monthly Expenses: the app shell. It opens straight into Expenses; Add transaction is the only other screen.
 */
import React, { useEffect, useRef } from 'react';
import { AppState, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { quiet, markAppUp, noteBoot, checkLastBoot } from './src/errorLog';
import { StoreProvider, useStore } from './src/store';
import ErrorBoundary from './src/ErrorBoundary';
import { GlassCircle } from './src/kit/Glass';
import { setCurrency } from './src/currency';
import { ThemeProvider, useTheme, SPLASH } from './src/theme';
import { tr } from './src/i18n';
import { initNotifications } from './src/notify';
import { refreshWidgets } from './src/widgets';
import { runExpenseChores } from './src/expenseChores';
import { smsReaderAvailableNow, captureNow, SMS_POLL_MS } from './src/smsCapture';
import { loadStoreFlavor } from './src/storeFlavor';
import { syncDeliveryReminders } from './src/deliveryNotify';
import { syncCardDueReminders, cardDueSignature } from './src/cardDueNotify';
import { backUpIfDue, ensureBackgroundBackup } from './src/autoBackup';
import { takeDeliveryAnswers } from './src/deliveryAnswers';
import { applyAnswers } from './src/deliveryCore';

/** Runs fn a moment after start and again each time the app comes back to the front (the last booking wins). */
const startup = {
  timers: {},
  schedule(key, fn, ms) { clearTimeout(this.timers[key]); this.timers[key] = setTimeout(fn, ms); return () => this.cancel(key); },
  cancel(key) { clearTimeout(this.timers[key]); delete this.timers[key]; },
};
function bookOnStartAndFront(queue, appState, key, fn, ms) {
  queue.schedule(key, fn, ms);
  const sub = appState.addEventListener('change', (st) => { if (st === 'active') queue.schedule(key, fn, 400); });
  return () => { queue.cancel(key); sub.remove(); };
}

const Stack = createNativeStackNavigator();

SplashScreen.preventAutoHideAsync().catch(quiet('App'));
try { if (SplashScreen.setOptions) SplashScreen.setOptions({ duration: 300, fade: true }); } catch { /* older native module */ }

let splashHidden = false;
function hideSplashOnce() {
  if (splashHidden) return;
  splashHidden = true;
  requestAnimationFrame(() => { SplashScreen.hideAsync().catch(quiet('App')); });
}

let bootChecked = false;

function Root() {
  const { data, ready, update } = useStore();
  useEffect(() => { if (ready) { markAppUp(); noteBoot('ready'); loadStoreFlavor().catch(quiet('App')); } }, [ready]);
  useEffect(() => { if (ready) initNotifications(data.settings).catch(quiet('App')); }, [ready, data.settings?.ringtones]);

  // Daily Expenses upkeep (src/expenseChores.js): budgets carried into a new month, repeating expenses entered on their day,
  // the daily limit and budget notices checked, reminders booked. At start, on return to the app and after any money change.
  const expenseData = useRef(data);
  expenseData.current = data;
  const latestData = useRef(data);
  latestData.current = data;
  useEffect(() => {
    if (!ready) return undefined;
    const run = () => runExpenseChores(() => expenseData.current, update).catch(quiet('App'));
    return bookOnStartAndFront(startup, AppState, 'expenseChores', run, 3800);
  }, [ready, data.expenses?.txns, data.expenses?.recurring, data.expenses?.budgets, data.expenses?.categoryBudgets, data.expenses?.dailyLimit, data.expenses?.weeklyBudget]); // eslint-disable-line react-hooks/exhaustive-deps -- update is stable

  // Milk & Water: what was answered on the morning notice (received, another amount, skip) is marked on its day when the app opens or comes back
  // to the front, and each marked day becomes its bill entry; the next days' reminders are booked again whenever the items or marks change.
  useEffect(() => {
    if (!ready) return undefined;
    const take = async () => {
      const answers = await takeDeliveryAnswers();
      if (answers.length) update((db) => ({ ...db, deliveries: applyAnswers(db.deliveries, answers) }));
    };
    take().catch(quiet('App'));
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') take().catch(quiet('App')); });
    return () => sub.remove();
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps -- update is stable
  useEffect(() => {
    if (!ready) return undefined;
    return startup.schedule('deliveryReminders', () => syncDeliveryReminders(data.deliveries, data.settings?.ringtones?.attendance || 'default').catch(quiet('App')), 2500);
  }, [ready, data.deliveries?.items, data.deliveries?.marks, data.deliveries?.quiet, data.settings?.ringtones]); // eslint-disable-line react-hooks/exhaustive-deps

  // Credit card bills (src/cardDueNotify.js): reminders 3, 2 and 1 days before the due day and on it (the day before rings as an alarm).
  // Booked again only when a card's dates or what is owed on it change, so a paid bill stops reminding.
  const cardDay = new Date().toDateString();   // a new day can start the next bill's reminders
  const cardSig = React.useMemo(() => (ready ? `${cardDay}|${cardDueSignature(data.expenses)}` : ''), [ready, data.expenses, cardDay]);
  useEffect(() => {
    if (!ready) return undefined;
    return startup.schedule('cardDueReminders', () => syncCardDueReminders(latestData.current.expenses, latestData.current.settings?.ringtones?.attendance || 'default').catch(quiet('App')), 4200);
  }, [ready, cardSig]); // eslint-disable-line react-hooks/exhaustive-deps -- latestData is a ref

  // Automatic backup (src/autoBackup.js): when the app opens or comes back to the front, a backup is made if the plan says it is due; the phone
  // is also asked to run it in the background. The whole app is saved, read back and checked before older copies are removed.
  useEffect(() => {
    if (!ready) return undefined;
    const run = () => backUpIfDue(latestData.current).catch(quiet('App'));
    const timer = setTimeout(run, 6000);
    ensureBackgroundBackup().catch(quiet('App'));
    let back = null;
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') { clearTimeout(back); back = setTimeout(run, 2500); } });
    return () => { clearTimeout(timer); clearTimeout(back); sub.remove(); };
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // The home-screen widget follows the saved data.
  useEffect(() => {
    if (!ready) return undefined;
    startup.schedule('widgets', () => refreshWidgets().catch(quiet('App')), 1500);
    return () => startup.cancel('widgets');
  }, [ready, data.expenses]);

  // Bank-SMS capture, only once the person switched it on: new bank messages are read when the app opens and each time it
  // comes back to the front, and added as entries to check.
  const smsCaptureOn = data.settings?.smsCapture === true;
  useEffect(() => {
    if (!ready || !smsCaptureOn) return undefined;
    let alive = true;
    const run = async () => { if (alive && (await smsReaderAvailableNow())) await captureNow(update, 24 * 60 * 60).catch(quiet('App')); };
    const timer = setTimeout(run, 5000);
    const quick = async () => { if (alive && AppState.currentState === 'active' && (await smsReaderAvailableNow())) await captureNow(update, 0).catch(quiet('App')); };
    const poll = setInterval(quick, SMS_POLL_MS);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') run(); });
    return () => { alive = false; clearTimeout(timer); clearInterval(poll); sub.remove(); };
  }, [ready, smsCaptureOn]); // eslint-disable-line react-hooks/exhaustive-deps

  setCurrency(data.settings?.currency);
  const t = useTheme();
  const base = t.dark ? DarkTheme : DefaultTheme;
  const navTheme = { ...base, colors: { ...base.colors, background: t.bg, card: t.surface, text: t.text, primary: t.accent, border: t.border } };
  return (
    <NavigationContainer
      theme={navTheme}
      linking={{ prefixes: ['moneyhub://'], config: { screens: { Expenses: 'expenses', AddTransaction: 'add-expense' } } }}
      onReady={() => { hideSplashOnce(); noteBoot('shown'); }}
    >
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      <Stack.Navigator
        initialRouteName="Expenses"
        screenOptions={({ navigation }) => ({
          headerStyle: { backgroundColor: t.bg },
          headerShadowVisible: false,
          headerTintColor: t.accent,
          headerTitleStyle: { fontWeight: '700', fontSize: t.fs(17), color: t.text },
          headerTitleAlign: 'left',
          contentStyle: { backgroundColor: t.bg },
          animation: 'fade_from_bottom',
          // Cards and Add transaction get the same round glass back button as Settings (it was a plain blue arrow).
          ...(t.ios && !t.bento ? {
            headerBackVisible: false,
            headerLeft: ({ canGoBack }) => (canGoBack ? <View style={{ marginRight: 12 }}><GlassCircle size={40} onPress={() => navigation.goBack()} accessibilityLabel={tr('Back')} /></View> : null),
          } : null),
        })}
      >
        <Stack.Screen name="Expenses" getComponent={() => require('./src/shell/MainTabs').default} options={{ title: tr('Expenses'), headerShown: false }} />
        <Stack.Screen name="Cards" getComponent={() => require('./src/screens/Cards').default} options={{ title: tr('Cards'), animation: 'slide_from_right' }} />
        <Stack.Screen name="AddTransaction" getComponent={() => require('./src/screens/AddTransaction').default} options={{ presentation: 'fullScreenModal', title: tr('Add transaction'), animation: 'slide_from_bottom' }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  if (!bootChecked) { bootChecked = true; checkLastBoot(); }
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: SPLASH.bg }}>
      <SafeAreaProvider>
        <ErrorBoundary>
          <StoreProvider>
            <ThemeProvider>
              <Root />
            </ThemeProvider>
          </StoreProvider>
        </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
