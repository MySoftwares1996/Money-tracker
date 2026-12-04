import React from 'react';
import { quiet } from './errorLog';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { FlexWidget, TextWidget, SvgWidget, requestWidgetUpdate, requestPinWidget } from 'react-native-android-widget';
import { loadAll, assemble, todayKey } from './storeCore';
import NativeTools from '../modules/native-tools';
import { readQueue as readWaterQueue, queueDrink, undoLastQueued } from './waterQueue';
import { paletteOf, styleFor, DEFAULT_WIDGET_STYLE } from './widgetStyles';
import { loadWidgetStyles, widgetLookStale, markWidgetLookDrawn } from './widgetStyleStore';
import { glassSvg } from './glassIconsCore';
import { WIDGET_NAMES, expensesWidgetData, stepsWidgetData, waterWidgetData, occasionsWidgetData, alarmWidgetData, medicinesWidgetData, habitsWidgetData, screenTimeWidgetData, documentsWidgetData, loansWidgetData, STEP_PENDING_KEY, queuedStepsOn } from './widgetData';

/**
 * Android home-screen widgets: To-Do, Expenses, Steps, Water, Birthdays, Next alarm, Medicines, Habits, Screen Time, Documents and Loans.
 *
 * They are drawn from the saved data, never from the React tree, because the
 * OS asks for them with the app closed (the handler below is registered in
 * index.js as a headless task). Tapping a widget opens that tool; tapping a
 * to-do's circle ticks it off without opening the app.
 */

// Widgets are drawn by the launcher, so their colours are fixed: one of the looks in widgetStyles.js (platinum glass,
// aurora, ice, rose gold, obsidian, soft clay, sunset), chosen per widget (long-press it) or for all in Settings.
// The Glass look (the default for a new install) is the app's own glass: an aurora gradient with a frosted pane inside
// it (its own gradient and a light rim), the app's glass tool icons (SvgWidget) and gradient progress bars.

const open = (path) => ({ clickAction: 'OPEN_URI', clickActionData: { uri: `moneyhub://${path}` } });

const glass = (c) => ({
  height: 'match_parent', width: 'match_parent', flexDirection: 'column', borderRadius: c.radius, paddingHorizontal: 16, paddingBottom: 16, paddingTop: c.sheen ? 10 : 16,
  backgroundGradient: { from: c.from, to: c.to, orientation: 'TL_BR' }, borderWidth: c.bw, borderColor: c.edge,
});
/** The Glass look: the aurora behind (a thin glowing frame of it shows round the pane) ... */
const aurora = (c) => ({
  height: 'match_parent', width: 'match_parent', flexDirection: 'column', borderRadius: c.radius, padding: 4,
  backgroundGradient: { from: c.from, to: c.to, orientation: 'TL_BR' }, borderWidth: c.bw, borderColor: c.edge,
});
/** ... and the frosted pane on it, with its light rim. */
const pane = (c) => ({
  height: 'match_parent', width: 'match_parent', flexDirection: 'column', borderRadius: c.radius - 4, paddingHorizontal: 13, paddingVertical: 12,
  backgroundGradient: { from: c.panel[0], to: c.panel[1], orientation: 'TOP_BOTTOM' }, borderWidth: 1, borderColor: c.rim,
});

/** The thin bright line along the top edge of a platinum pane. */
function Sheen({ c }) {
  return <FlexWidget style={{ width: 'match_parent', height: 2, borderRadius: 1, backgroundColor: c.sheen, marginBottom: 10 }} />;
}

/** The widget's frame: one tap target (unchanged by the look); the Glass look draws its pane inside. */
function Shell({ c, click, a11y, center, children }) {
  const mid = center ? { justifyContent: 'center', alignItems: 'center' } : null;
  if (c.panel) {
    return (
      <FlexWidget {...click} accessibilityLabel={a11y} style={aurora(c)}>
        <FlexWidget style={{ ...pane(c), ...mid }}>{children}</FlexWidget>
      </FlexWidget>
    );
  }
  return (
    <FlexWidget {...click} accessibilityLabel={a11y} style={{ ...glass(c), ...mid }}>
      {!!c.sheen && <Sheen c={c} />}
      {children}
    </FlexWidget>
  );
}

function Card({ c, path, children, a11y }) {
  return <Shell c={c} click={open(path)} a11y={a11y}>{children}</Shell>;
}

/** A tool's glass icon as an SVG string for SvgWidget, cached (the same few are drawn on every refresh). */
const iconCache = {};
export function widgetIcon(tool, dark) {
  const k = `${tool}-${dark ? 'd' : 'l'}`;
  if (!(k in iconCache)) iconCache[k] = glassSvg(tool, { dark, size: 48 });
  return iconCache[k];
}

/** The widget's heading: the emoji and name, or on the Glass look the app's glass icon and the name. */
function Title({ c, tool, emoji, text, size = 13, weight = '700', color }) {
  const svg = c.icons ? widgetIcon(tool, c.dark) : null;
  if (!svg) return <TextWidget text={`${emoji} ${text}`} style={{ fontSize: size, fontWeight: weight, color: color || c.dim }} />;
  return (
    <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
      <SvgWidget svg={svg} style={{ width: size + 7, height: size + 7, marginRight: 6 }} />
      <TextWidget text={text} style={{ fontSize: size, fontWeight: weight, color: color || c.dim }} />
    </FlexWidget>
  );
}

function Chip({ c, text, color, ...rest }) {
  return (
    <FlexWidget {...rest} style={{ backgroundColor: c.chip, borderRadius: 14, borderWidth: 1, borderColor: c.edge, paddingHorizontal: 10, paddingVertical: 4 }}>
      <TextWidget text={text} style={{ fontSize: 12, fontWeight: '800', color: color || c.accent }} />
    </FlexWidget>
  );
}

/** A bar's fill: on the Glass look the matching gradient (violet to teal, or the ok / danger one), else the colour. */
export function barPaint(c, color) {
  const key = color === c.ok ? 'ok' : color === c.danger ? 'danger' : color === c.accent ? 'accent' : null;
  const g = key && c.bars?.[key];
  return g ? { backgroundGradient: { from: g[0], to: g[1], orientation: 'LEFT_RIGHT' } } : { backgroundColor: color };
}

function Bar({ c, pct, color }) {
  const fill = Math.round(Math.max(0, Math.min(1, pct)) * 100);
  return (
    <FlexWidget style={{ width: 'match_parent', height: 10, flexDirection: 'row', backgroundColor: c.track, borderRadius: 5, marginTop: 10 }}>
      {fill > 0 && <FlexWidget style={{ flex: fill, height: 10, borderRadius: 5, ...barPaint(c, color) }} />}
      {fill < 100 && <FlexWidget style={{ flex: 100 - fill, height: 10 }} />}
    </FlexWidget>
  );
}

/** A widget of the removed To-Do tool that is still on a home screen (the tool's widget goes with the next full app update). */
function RemovedTodoView({ c }) {
  return (
    <Card c={c} path="" a11y="To-Do removed">
      <TextWidget text="To-Do was removed from the app." style={{ fontSize: 13, color: c.dim }} />
      <TextWidget text="You can remove this widget." style={{ fontSize: 12, color: c.dim, marginTop: 4 }} />
    </Card>
  );
}

function ExpensesView({ c, d }) {
  return (
    <Card c={c} path="expenses" a11y="Daily Expenses">
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Title c={c} tool="Expenses" emoji="💸" text={d.title} />
        {/* Straight to a new expense, without opening the app first. */}
        <Chip c={c} text="＋ Add" {...open('add-expense')} accessibilityLabel="Add an expense" />
      </FlexWidget>
      <TextWidget text={d.spent} adjustsFontSizeToFit style={{ fontSize: 24, fontWeight: '800', color: d.over ? c.danger : c.text, marginTop: 4 }} />
      <TextWidget text={d.today} style={{ fontSize: 12, color: c.dim, marginTop: 2 }} />
      <Bar c={c} pct={d.pct} color={d.over ? c.danger : c.accent} />
      <TextWidget text={d.budgetLine} style={{ fontSize: 11, color: d.over ? c.danger : c.dim, marginTop: 4 }} />
    </Card>
  );
}

function StepsView({ c, d }) {
  return (
    <Card c={c} path="steps" a11y="Step count">
      <Title c={c} tool="Steps" emoji="👟" text="Steps" />
      <TextWidget text={d.steps} adjustsFontSizeToFit style={{ fontSize: 26, fontWeight: '800', color: d.reached ? c.ok : c.text, marginTop: 4 }} />
      <TextWidget text={d.goalLine} style={{ fontSize: 12, color: c.dim, marginTop: 2 }} />
      <Bar c={c} pct={d.pct} color={d.reached ? c.ok : c.accent} />
    </Card>
  );
}

/** What an Office hours widget left on a home screen shows until it is removed (the tool is gone; the app's next full update drops the widget itself). */
function RemovedView({ c }) {
  return (
    <Card c={c} path="" a11y="Office hours was removed">
      <TextWidget text="Office hours was removed" style={{ fontSize: 14, fontWeight: '700', color: c.text }} />
      <TextWidget text="Press and hold this widget, then remove it." style={{ fontSize: 11, color: c.dim, marginTop: 4 }} />
    </Card>
  );
}

function WaterView({ c, d }) {
  const add = (n) => ({ clickAction: 'WATER_ADD', clickActionData: { ml: n } });
  return (
    <Card c={c} path="water" a11y="Water">
      <Title c={c} tool="Water" emoji="💧" text="Water" />
      <TextWidget text={d.drunk} adjustsFontSizeToFit style={{ fontSize: 26, fontWeight: '800', color: d.reached ? c.ok : c.text, marginTop: 4 }} />
      <TextWidget text={d.goalLine} style={{ fontSize: 12, color: c.dim, marginTop: 2 }} />
      <Bar c={c} pct={d.pct} color={d.reached ? c.ok : c.accent} />
      <TextWidget text={d.line} style={{ fontSize: 11, color: c.dim, marginTop: 4 }} />
      {/* Logged right here, without opening the app: the drink waits in a queue the app adds to the log. */}
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', marginTop: 8 }}>
        <Chip c={c} text={d.glass} {...add(d.glassMl)} accessibilityLabel={`Add ${d.glassMl} ml of water`} />
        <FlexWidget style={{ width: 6, height: 1 }} />
        <Chip c={c} text={`＋ ${d.big} ml`} {...add(d.big)} accessibilityLabel={`Add ${d.big} ml of water`} />
        {d.canUndo && <FlexWidget style={{ width: 6, height: 1 }} />}
        {d.canUndo && <Chip c={c} text="↶ Undo" clickAction="WATER_UNDO" accessibilityLabel="Take back the last drink added here" />}
      </FlexWidget>
    </Card>
  );
}

function OccasionsView({ c, d }) {
  return (
    <Card c={c} path="occasions" a11y="Birthdays and anniversaries">
      {c.icons
        ? <Title c={c} tool="Occasions" emoji="" text={d.head.replace(/^\S+\s+/u, '')} size={14} weight="800" color={d.today ? c.ok : c.text} />
        : <TextWidget text={d.head} style={{ fontSize: 14, fontWeight: '800', color: d.today ? c.ok : c.text }} />}
      {!d.rows.length && <TextWidget text="Add birthdays in the app" style={{ fontSize: 12, color: c.dim, marginTop: 8 }} />}
      {d.rows.map((r, i) => (
        <FlexWidget key={i} style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
          <TextWidget text={r.icon} style={{ fontSize: 16, marginRight: 8 }} />
          <FlexWidget style={{ flex: 1 }}><TextWidget text={r.name} maxLines={1} truncate="END" style={{ fontSize: 14, color: c.text }} /></FlexWidget>
          <TextWidget text={r.when} style={{ fontSize: 12, color: c.dim, marginLeft: 8 }} />
        </FlexWidget>
      ))}
    </Card>
  );
}

function AlarmView({ c, d }) {
  return (
    <Card c={c} path="alarms" a11y="Next alarm">
      <Title c={c} tool="Alarms" emoji="⏰" text="Next alarm" />
      <TextWidget text={d.time} adjustsFontSizeToFit style={{ fontSize: 30, fontWeight: '800', color: d.on ? c.text : c.dim, marginTop: 4 }} />
      <TextWidget text={d.label} maxLines={1} truncate="END" style={{ fontSize: 13, color: c.text, marginTop: 2 }} />
      <TextWidget text={d.until} style={{ fontSize: 12, color: c.dim, marginTop: 2 }} />
    </Card>
  );
}

function MedicinesView({ c, d }) {
  return (
    <Card c={c} path="medicines" a11y="Medicines">
      <Title c={c} tool="Medicines" emoji="💊" text="Medicines" />
      <TextWidget text={d.head} adjustsFontSizeToFit style={{ fontSize: 22, fontWeight: '800', color: d.done ? c.ok : c.text, marginTop: 4 }} />
      <TextWidget text={d.sub} style={{ fontSize: 12, color: c.dim, marginTop: 2 }} />
      <Bar c={c} pct={d.pct} color={d.done ? c.ok : c.accent} />
      {!!d.next && <TextWidget text={d.next} maxLines={1} truncate="END" style={{ fontSize: 11, color: c.dim, marginTop: 4 }} />}
      {d.low > 0 && <TextWidget text={`${d.low} running low`} style={{ fontSize: 11, color: c.danger, marginTop: 2 }} />}
    </Card>
  );
}

function HabitsView({ c, d }) {
  return (
    <Card c={c} path="habits" a11y="Habits">
      <Title c={c} tool="Habits" emoji="🎯" text="Habits" />
      <TextWidget text={d.head} adjustsFontSizeToFit style={{ fontSize: 22, fontWeight: '800', color: d.done ? c.ok : c.text, marginTop: 4 }} />
      <TextWidget text={d.sub} style={{ fontSize: 12, color: c.dim, marginTop: 2 }} />
      <Bar c={c} pct={d.pct} color={d.done ? c.ok : c.accent} />
    </Card>
  );
}

function ScreenTimeView({ c, d }) {
  const bad = d.state === 'over';
  return (
    <Card c={c} path="screen-time" a11y="Screen time">
      <Title c={c} tool="ScreenTime" emoji="📱" text="Screen time" />
      <TextWidget text={d.time} adjustsFontSizeToFit style={{ fontSize: 26, fontWeight: '800', color: bad ? c.danger : c.text, marginTop: 4 }} />
      <TextWidget text={d.sub} style={{ fontSize: 12, color: bad ? c.danger : c.dim, marginTop: 2 }} />
      <Bar c={c} pct={d.pct} color={bad ? c.danger : c.accent} />
      <TextWidget text={d.goalLine} style={{ fontSize: 11, color: c.dim, marginTop: 4 }} />
    </Card>
  );
}

function DocumentsView({ c, d }) {
  return (
    <Card c={c} path="documents" a11y="Documents">
      <Title c={c} tool="Documents" emoji="🪪" text="Documents" />
      <TextWidget text={d.head} adjustsFontSizeToFit style={{ fontSize: 20, fontWeight: '800', color: d.bad ? c.danger : c.text, marginTop: 4 }} />
      <TextWidget text={d.sub} style={{ fontSize: 12, color: c.dim, marginTop: 2 }} />
      {d.rows.map((r, i) => (
        <FlexWidget key={i} style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
          <FlexWidget style={{ flex: 1 }}><TextWidget text={r.title} maxLines={1} truncate="END" style={{ fontSize: 13, color: c.text }} /></FlexWidget>
          <TextWidget text={r.when} style={{ fontSize: 12, color: r.late ? c.danger : c.dim, marginLeft: 8 }} />
        </FlexWidget>
      ))}
    </Card>
  );
}

function LoansView({ c, d }) {
  return (
    <Card c={c} path="loans" a11y="Loans">
      <Title c={c} tool="Loans" emoji="🤝" text="Loans" />
      {!!d.lent && <TextWidget text={d.lent} maxLines={1} truncate="END" style={{ fontSize: 15, fontWeight: '800', color: c.ok, marginTop: 6 }} />}
      {!!d.borrowed && <TextWidget text={d.borrowed} maxLines={1} truncate="END" style={{ fontSize: 15, fontWeight: '800', color: c.text, marginTop: 4 }} />}
      {!d.lent && !d.borrowed && <TextWidget text={d.head} style={{ fontSize: 18, fontWeight: '800', color: c.text, marginTop: 6 }} />}
      <TextWidget text={d.line} style={{ fontSize: 12, color: d.late ? c.danger : c.dim, marginTop: 6 }} />
    </Card>
  );
}


/**
 * The steps taken today that are not saved in the app yet (0 when there are none): those still held by the always-on
 * counter (peekSteps) plus those the step reader already moved into its queue (the background task does this with the
 * app closed) - neither is cleared here.
 */
export async function pendingStepsToday(now = new Date()) {
  const key = todayKey(now);
  let held = 0;
  try {
    if (NativeTools?.peekSteps) {
      const got = await NativeTools.peekSteps();
      held = Math.max(0, Math.round(Number(got?.days?.[key]) || 0));
    }
  } catch (e) { quiet('widgets')(e); }
  let queued = 0;
  try { queued = queuedStepsOn(await AsyncStorage.getItem(STEP_PENDING_KEY), key); } catch (e) { quiet('widgets')(e); }
  return held + Math.max(0, Math.round(queued));
}

/** Reads the saved data and returns the light + dark layout for one widget. */
export async function renderWidgetByName(name, now = new Date(), styleKey = DEFAULT_WIDGET_STYLE) {
  const PALETTE = { light: paletteOf(styleKey, false), dark: paletteOf(styleKey, true) };
  const { core, slices } = await loadAll();
  const db = assemble(core, slices || {});
  const pendingSteps = name === 'StepsWidget' ? await pendingStepsToday(now) : 0;
  const waterQueued = name === 'WaterWidget' ? await readWaterQueue() : [];
  const build = (c) => {
    if (name === 'ExpensesWidget') return <ExpensesView c={c} d={expensesWidgetData(db, now)} />;
    if (name === 'StepsWidget') return <StepsView c={c} d={stepsWidgetData(db, now, pendingSteps)} />;
    if (name === 'AttendanceWidget') return <RemovedView c={c} />;
    if (name === 'WaterWidget') return <WaterView c={c} d={waterWidgetData(db, now, waterQueued)} />;
    if (name === 'OccasionsWidget') return <OccasionsView c={c} d={occasionsWidgetData(db, now)} />;
    if (name === 'AlarmWidget') return <AlarmView c={c} d={alarmWidgetData(db, now)} />;
    if (name === 'MedicinesWidget') return <MedicinesView c={c} d={medicinesWidgetData(db, now)} />;
    if (name === 'HabitsWidget') return <HabitsView c={c} d={habitsWidgetData(db, now)} />;
    if (name === 'ScreenTimeWidget') return <ScreenTimeView c={c} d={screenTimeWidgetData(db, now)} />;
    if (name === 'DocumentsWidget') return <DocumentsView c={c} d={documentsWidgetData(db, now)} />;
    if (name === 'LoansWidget') return <LoansView c={c} d={loansWidgetData(db, now)} />;
    return null;
  };
  if (name === 'TodoWidget') return { light: <RemovedTodoView c={PALETTE.light} />, dark: <RemovedTodoView c={PALETTE.dark} /> };
  return { light: build(PALETTE.light), dark: build(PALETTE.dark) };
}

/** The OS asking for a widget: added, resized, its 30-minute refresh, or a tap. */
export async function widgetTaskHandler({ widgetInfo, widgetAction, clickAction, clickActionData, renderWidget }) {
  if (widgetAction === 'WIDGET_DELETED') return;
  if (widgetAction === 'WIDGET_CLICK' && clickAction === 'WATER_ADD') {
    try { await queueDrink({ ml: Number(clickActionData?.ml) || 250, at: new Date() }); } catch { /* redrawn as it was */ }
  }
  if (widgetAction === 'WIDGET_CLICK' && clickAction === 'WATER_UNDO') {
    try { await undoLastQueued(); } catch { /* redrawn as it was */ }
  }
  const styles = await loadWidgetStyles();
  renderWidget(await renderWidgetByName(widgetInfo.widgetName, new Date(), styleFor(styles, widgetInfo.widgetId)));
}

/** Redraws every placed widget; called when the data they show changes. */
export async function refreshWidgets() {
  if (Platform.OS !== 'android') return;
  for (const widgetName of WIDGET_NAMES) {
    try {
      await requestWidgetUpdate({
        widgetName,
        renderWidget: async (info) => renderWidgetByName(widgetName, new Date(), styleFor(await loadWidgetStyles(), info?.widgetId)),
      });
    } catch { /* no widget placed, or a build without the widget module */ }
  }
}

/**
 * At app start: when the widget drawing changed in an update (WIDGET_LOOK_VERSION, e.g. the Glass look arriving by the
 * quick update), redraw every placed widget now rather than at the launcher's next 30-minute refresh. Once per version.
 */
export async function refreshWidgetsAfterUpdate() {
  if (Platform.OS !== 'android' || !(await widgetLookStale())) return false;
  await refreshWidgets();
  await markWidgetLookDrawn();
  return true;
}

/** Asks the launcher to place a widget; false if it cannot. */
export async function pinWidget(widgetName) {
  if (Platform.OS !== 'android') return false;
  try { return await requestPinWidget({ widgetName }); } catch (e) { quiet('widgets')(e); return false; }
}

