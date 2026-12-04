/**
 * The app's five tabs: Dashboard, Expenses, Loans, Investments, Settings. Each one is the screen it was in its own app (the Dashboard is new):
 *   Dashboard    this month's spending, the loans position and the portfolio at a glance; each card opens its tab;
 *   Expenses     the Monthly Expenses screen (its own Home / Transactions / Accounts / Insights bar is unchanged);
 *   Loans        the Loans page (Overview / Receivables / Payables / Transactions), no longer a sheet;
 *   Investments  the Investment Tracker (src/investments), with its own data, theme and bottom tabs;
 *   Settings     the Monthly Expenses settings.
 * The Expenses screen stays mounted for Expenses and Settings (the sheets Settings opens live in it); Loans and Investments
 * are mounted the first time they are opened and then kept, so they come back as they were left.
 */
import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, Text, useColorScheme, useWindowDimensions, View } from 'react-native';
import { SafeAreaInsetsContext, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Expenses from '../screens/Expenses';
import LoansSheet from '../LoansSheet';
import TabIcon from '../tabIcons';
import { useStore } from '../store';
import { useTheme, blend } from '../theme';
import { useExpensesLook } from '../expensesLook';
import { tr } from '../i18n';
import { MAIN_TABS, backSection, lastBackTo, startSection } from './shellCore';
import { isLeaving } from '../stepBackCore';
import Dashboard from './Dashboard';
import { NoDockCtx } from '../ui';
import { useStore as useInvestStore, StoreProvider as InvestStoreProvider } from '../investments/store';
import { palettes as investPalettes } from '../investments/theme';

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

function LoansPage() {
  const { data, update } = useStore();
  const t = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.iosTok.sheet || t.iosTok.bg }} edges={['top', 'left', 'right']}>
      <LoansSheet inline visible onClose={() => {}} data={data} update={update} />
    </SafeAreaView>
  );
}

/** A pane of the shell: kept mounted when hidden, so its state stays. */
const Pane = ({ on, children }) => <View style={{ flex: 1, display: on ? 'flex' : 'none' }} pointerEvents={on ? 'auto' : 'none'}>{children}</View>;

function MainTabsInner({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const t = useTheme();
  const L = useExpensesLook();
  const [section, setSection] = useState(() => startSection(route));
  const [seen, setSeen] = useState(() => ({ [startSection(route)]: true, expenses: true }));
  const go = (next) => { setSeen((s) => (s[next] ? s : { ...s, [next]: true })); setSection(next); };
  const sectionRef = useRef(section);
  sectionRef.current = section;
  const goRef = useRef(go);
  goRef.current = go;

  // A notification or link that asks for an Expenses tab opens Expenses (or Settings).
  useEffect(() => { if (route?.params?.tab) goRef.current(startSection(route)); }, [route?.params?.tab]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const to = backSection(sectionRef.current);
      if (!to) return false;
      goRef.current(to);
      return true;
    });
    return () => sub.remove();
  }, []);
  // Expenses at its first page (it has already stepped back through its own tabs) goes back to the Dashboard, not out of the app.
  useEffect(() => navigation.addListener('beforeRemove', (e) => {
    const to = lastBackTo(sectionRef.current);
    if (!to || e.defaultPrevented || isLeaving()) return;
    e.preventDefault();
    goRef.current(to);
  }), [navigation]);

  // The main bar takes the phone's bottom inset; the screens above it see none, so their own bars sit right on top of it.
  const above = { ...insets, bottom: 0 };
  const Investments = seen.investments ? require('../investments/InvestmentsApp').Embedded : null;
  const { prefs } = useInvestStore();
  const system = useColorScheme();
  const itBg = investPalettes[prefs.theme || (system === 'dark' ? 'dark' : 'light')].bg;
  const barBg = section === 'investments' ? itBg : section === 'loans' ? (t.iosTok.sheet || t.iosTok.bg) : L.bg;
  return (
    <View style={{ flex: 1, backgroundColor: barBg }}>
      <SafeAreaInsetsContext.Provider value={above}>
        <NoDockCtx.Provider value>
        <View style={{ flex: 1 }}>
          <Pane on={section === 'dashboard'}><Dashboard onGo={go} /></Pane>
          <Pane on={section === 'expenses' || section === 'settings'}>
            <Expenses navigation={navigation} route={route} section={section === 'settings' ? 'settings' : 'expenses'} onSection={go} />
          </Pane>
          {seen.loans ? <Pane on={section === 'loans'}><LoansPage /></Pane> : null}
          {Investments ? <Pane on={section === 'investments'}><Investments active={section === 'investments'} onExit={() => go('dashboard')} /></Pane> : null}
        </View>
        </NoDockCtx.Provider>
      </SafeAreaInsetsContext.Provider>
      <MainBar value={section} onChange={go} bg={barBg} />
    </View>
  );
}

/** The Investment Tracker's data is loaded once here, for its own tab and for the Dashboard. */
export default function MainTabs(props) {
  return <InvestStoreProvider><MainTabsInner {...props} /></InvestStoreProvider>;
}
