/**
 * The app's five sections: Dashboard, Expenses, Loans, Investments, Settings.
 *   Dashboard    this month's spending, the loans position and the portfolio; the five main tabs are at its foot (the only place they show);
 *   Expenses     the Monthly Expenses screen with its own bottom bar (Home / Transactions / + / Accounts / Insights);
 *   Loans        the Loans page with its own bottom bar (Overview / Receivables / + / Payables / Transactions);
 *   Investments  the Investment Tracker (src/investments), own data, theme and bottom bar (Home / Stocks / Funds / Gold / More);
 *   Settings     the Monthly Expenses settings.
 * Inside a section the main tabs are hidden; the section's bar starts with a small icon that returns to the Dashboard (hold it: Jump to).
 * There is no strip above a section: each section starts right under the status bar, so the whole screen is its own.
 * The Expenses screen stays mounted for Expenses and Settings (the sheets Settings opens live in it); Loans and Investments
 * are mounted the first time they are opened and then kept, so they come back as they were left.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Platform, Pressable, Text, ToastAndroid, useWindowDimensions, View } from 'react-native';
import { useReduceMotion } from '../iosMotion';
import { PANE_IN } from '../kit/tokens';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Expenses from '../screens/Expenses';
import LoansSheet from '../LoansSheet';
import TabIcon from '../tabIcons';
import { useStore, inr } from '../store';
import { unusualAlerts, toNotify, alertWords } from '../unusualCore';
import { notifyNow } from '../notify';
import { useTheme, blend } from '../theme';
import { useExpensesLook } from '../expensesLook';
import { tr } from '../i18n';
import { MAIN_TABS, backSection, lastBackTo, startSection, finalBack } from './shellCore';
import { isLeaving } from '../stepBackCore';
import Dashboard from './Dashboard';
import { StoreProvider as InvestStoreProvider } from '../investments/store';
import { Sheet } from '../ui';
import { setJumpHandler, JUMP_ITEMS } from './jump';
import WelcomeScreen from '../WelcomeScreen';
import { needsWelcome, shouldMarkWelcomeDone } from '../welcomeCore';

function MainBar({ value, onChange, bg }) {
  const t = useTheme();
  const k = t.iosTok;
  const L = useExpensesLook();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const on = t.ios ? (L.primary || k.blue) : (t.accentText || t.accent);
  // A floating pill: the chosen tab opens into a wide pill with its icon and name, the others are the icon alone (as in the Expenses bar).
  const barW = width - 28;
  const selW = Math.min(Math.round(barW * 0.36), 150);
  const otherW = (barW - 2 - selW) / (MAIN_TABS.length - 1);
  return (
    <View style={{ backgroundColor: bg, paddingHorizontal: 14, paddingTop: 4, paddingBottom: Math.max(insets.bottom, 6) + 4 }}>
      <View accessibilityRole="tablist" style={{ height: 58, borderRadius: 34, flexDirection: 'row', backgroundColor: k.bar || k.group, borderWidth: 1, borderColor: k.sep, boxShadow: k.dark ? '0 6px 18px rgba(0,0,0,0.5)' : '0 6px 18px rgba(0,0,0,0.12)' }}>
        {MAIN_TABS.map((x) => {
          const sel = value === x.key;
          const colour = sel ? on : k.secondary;
          return (
            <Pressable key={x.key} onPress={() => onChange(x.key)} accessibilityRole="tab" accessibilityState={{ selected: sel }} accessibilityLabel={tr(x.label)}
              style={{ width: sel ? selW : otherW, alignItems: 'center', justifyContent: 'center', paddingVertical: 6, paddingHorizontal: 3 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch', flex: 1, borderRadius: 26, gap: 6, paddingHorizontal: sel ? 8 : 0, overflow: 'hidden', backgroundColor: sel ? blend(colour, k.dark ? 0.22 : 0.13, k.bar || k.group) : 'transparent' }}>
                <TabIcon name={x.icon} color={colour} active={sel} size={22} />
                {sel ? <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ color: colour, fontSize: t.fs(13), fontWeight: '800', flexShrink: 1 }}>{tr(x.label)}</Text> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function LoansPage({ onHome }) {
  const { data, update } = useStore();
  const t = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.iosTok.sheet || t.iosTok.bg }} edges={['top', 'left', 'right']}>
      <LoansSheet inline visible onClose={() => {}} data={data} update={update} onHome={onHome} />
    </SafeAreaView>
  );
}

/**
 * A pane of the shell: kept mounted when hidden, so its state stays. When it comes to the front it fades in and glides up 8 points
 * (Soft pass: PANE_IN in src/kit/tokens.js); with reduce motion it simply appears.
 */
const Pane = ({ on, children }) => {
  const reduce = useReduceMotion();
  const fade = useRef(new Animated.Value(1)).current;
  const was = useRef(on);
  useEffect(() => {
    const show = on && !was.current;
    was.current = on;
    if (!show || reduce) { fade.setValue(1); return undefined; }
    fade.setValue(0);
    const a = Animated.timing(fade, { toValue: 1, duration: PANE_IN.ms, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View style={{ flex: 1, display: on ? 'flex' : 'none', opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [PANE_IN.rise, 0] }) }] }} pointerEvents={on ? 'auto' : 'none'}>
      {children}
    </Animated.View>
  );
};

function MainTabsInner({ navigation, route }) {
  const t = useTheme();
  const L = useExpensesLook();
  const [section, setSection] = useState(() => startSection(route));
  // A section is mounted the first time it is shown, never while it is hidden: a screen mounted out of sight (display: none) can keep its
  // opening animations at their first frame, which left an empty band over the top of Expenses Home. Expenses and Settings share one screen.
  const paneOf = (s) => (s === 'settings' ? 'expenses' : s);
  const [seen, setSeen] = useState(() => ({ [paneOf(startSection(route))]: true }));
  const go = (next) => { setSeen((s) => (s[paneOf(next)] ? s : { ...s, [paneOf(next)]: true })); setSection(next); };
  const sectionRef = useRef(section);
  sectionRef.current = section;
  const goRef = useRef(go);
  goRef.current = go;
  const [jumpOpen, setJumpOpen] = useState(false);
  // A fresh install starts on Welcome (Start fresh / Restore from backup); an app that already has data is marked so it never shows it.
  const { data, ready, update } = useStore();
  const welcome = needsWelcome(data, ready);
  const markDone = shouldMarkWelcomeDone(data, ready);
  useEffect(() => { if (markDone) update({ settings: { welcomeDone: true } }); }, [markDone]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setJumpHandler(() => setJumpOpen(true)), []);
  const jumpTo = (key) => { setJumpOpen(false); if (key === 'cards') navigation.navigate('Cards'); else go(key); };

  // Unusual charge notifications (off unless switched on in Settings › Money › Smart alerts): each alert once, newest 3 at most.
  const txnsRef = data?.expenses?.txns;
  useEffect(() => {
    if (!ready || !data?.settings?.unusualNotify) return;
    const fresh = toNotify(unusualAlerts(data, new Date()), data.settings).slice(0, 3);
    if (!fresh.length) return;
    for (const a of fresh) notifyNow({ ...alertWords(a, inr), group: 'reminders', data: { tab: 'all' } }).catch(() => {});
    update((db) => ({ ...db, settings: { ...db.settings, unusualNotified: [...(db.settings?.unusualNotified || []), ...fresh.map((a) => a.key)].slice(-300) } }));
  }, [ready, txnsRef, data?.settings?.unusualNotify, data?.settings?.unusual]); // eslint-disable-line react-hooks/exhaustive-deps

  // A notification or link that asks for an Expenses tab opens Expenses (or Settings).
  useEffect(() => { if (route?.params?.tab) goRef.current(startSection(route)); }, [route?.params?.tab]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!navigation.isFocused()) return false;          // a screen on top (Add transaction, Cards ...) takes its own Back
      const to = backSection(sectionRef.current);
      if (!to) return false;
      goRef.current(to);
      return true;
    });
    return () => sub.remove();
  }, [navigation]);
  // The last word on Back, registered before the sections' own handlers (a layout effect runs before every child's effect) so it is asked
  // after them: when a section has nothing more to step back through (Expenses at its first page, Investments at its first page, any other
  // section) Back goes to the Dashboard instead of closing the app. On the Dashboard the first Back says so and the second leaves.
  const lastBack = useRef(0);
  useLayoutEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const r = finalBack(sectionRef.current, navigation.isFocused(), lastBack.current, Date.now());
      if (r.pass || r.exit) return false;                  // not ours, or the second press: leave the app
      if (r.to) { goRef.current(r.to); return true; }
      lastBack.current = Date.now();
      if (Platform.OS === 'android') ToastAndroid.show(tr('Press Back again to exit'), ToastAndroid.SHORT);
      return true;
    });
    return () => sub.remove();
  }, [navigation]);
  // Expenses at its first page (it has already stepped back through its own tabs) goes back to the Dashboard, not out of the app.
  useEffect(() => navigation.addListener('beforeRemove', (e) => {
    const to = lastBackTo(sectionRef.current);
    if (!to || e.defaultPrevented || isLeaving()) return;
    e.preventDefault();
    goRef.current(to);
  }), [navigation]);

  // The five main tabs show only on the Dashboard. Inside a section they are hidden and the section's own bar (with a small icon back to the Dashboard) is the only bottom bar.
  const Investments = seen.investments ? require('../investments/InvestmentsApp').Embedded : null;
  return (
    <View style={{ flex: 1, backgroundColor: L.bg }}>
      <View style={{ flex: 1 }}>
        <Pane on={section === 'dashboard'}><Dashboard onGo={go} /></Pane>
        {seen.expenses ? (
          <Pane on={section === 'expenses' || section === 'settings'}>
            <Expenses navigation={navigation} route={route} section={section === 'settings' ? 'settings' : 'expenses'} onSection={go} />
          </Pane>
        ) : null}
        {seen.loans ? <Pane on={section === 'loans'}><LoansPage onHome={() => go('dashboard')} /></Pane> : null}
        {Investments ? <Pane on={section === 'investments'}><Investments active={section === 'investments'} onExit={() => go('dashboard')} dark={t.dark} /></Pane> : null}
      </View>
      <Sheet visible={jumpOpen} onClose={() => setJumpOpen(false)} title="Jump to">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingBottom: 12 }}>
          {JUMP_ITEMS.map((x) => {
            const here = x.key === section;
            return (
              <Pressable key={x.key} onPress={() => jumpTo(x.key)} accessibilityRole="button" accessibilityState={{ selected: here }} accessibilityLabel={`${tr(x.label)}${here ? `, ${tr('you are here')}` : ''}`}
                style={{ width: '31%', borderRadius: 16, paddingVertical: 14, alignItems: 'center', backgroundColor: blend(here ? t.iosTok.blue : t.iosTok.secondary, here ? 0.16 : 0.1, L.card) }}>
                <Text style={{ fontSize: t.fs(26) }}>{x.icon}</Text>
                <Text numberOfLines={1} style={{ color: here ? t.iosTok.blue : L.ink, fontSize: t.fs(13), fontWeight: '600', marginTop: 4 }}>{tr(x.label)}</Text>
                {here ? <Text style={{ color: L.secondary, fontSize: t.fs(10.5) }}>{tr('you are here')}</Text> : null}
              </Pressable>
            );
          })}
        </View>
        <Text style={{ color: L.secondary, fontSize: t.fs(12), textAlign: 'center', paddingBottom: 8 }}>{tr('Tip: hold the small Dashboard icon in any bottom bar to open this.')}</Text>
      </Sheet>
      {section === 'dashboard' ? <MainBar value={section} onChange={(key) => (key === 'cards' ? navigation.navigate('Cards') : go(key))} bg={L.bg} /> : null}
      {welcome ? <WelcomeScreen /> : null}
    </View>
  );
}

/** The Investment Tracker's data is loaded once here, for its own tab and for the Dashboard. */
export default function MainTabs(props) {
  return <InvestStoreProvider><MainTabsInner {...props} /></InvestStoreProvider>;
}
