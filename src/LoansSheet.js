/**
 * Loans (Daily Expenses > Settings > Money, and a chip on Accounts): money you gave and took, kept as a ledger, with what is owed on credit cards
 * and shared bills beside it, in four tabs as in the older app:
 *   Overview (net position, due soon, who owes you, what you owe, the last six months), Receivables, Payables, Transactions.
 * A loan has a person, an amount, an optional rate (simple or compound) and due date, and part-payments; its money moves through an account, so the bank
 * balance matches. The numbers are src/loansView.js and src/loanCore.js; what a change does to the data is src/loanActions.js.
 */
import { openJump } from './shell/jump';
import React, { useMemo, useState } from 'react';
import { View, Text, Pressable, Share } from 'react-native';
import { Sheet, Field, DateTimeField } from './ui';
import { IosTabBar } from './iosChrome';
import { DASHBOARD_TAB } from './shell/shellCore';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { UiGlyph } from './uiIcons';
import TabIcon from './tabIcons';
import { bankMark } from './bankMarks';
import BankLogo from './BankLogo';
import { IconPop } from './ExpensesMotion';
import { IosButton } from './iosKit';
import { Chip, ChipRow } from './kit/Chip';
import SoftPress from './kit/SoftPress';
import { CountText } from './kit/CountUp';
import { StaggerItem } from './kit/StaggerList';
import { panel } from './panelStyle';
import { useTheme, blend } from './theme';
import { useExpensesLook } from './expensesLook';
import { alertTr } from './alertTr';
import { useUndo, UndoRow } from './kit/Undo';
import { tr, trf } from './i18n';
import { inr } from './store';
import { loansView, rowWords } from './loansView';
import { groupByPerson, groupRowTitle } from './loanGroups';
import { personTimeline, removeStep, backToExpenses, cameFromExpenses } from './loanTimelineCore';
import { ledger, makeLoan, rateText, reminderMessage, paymentsWithIds, dmy, REMIND_TONES, remindedAgo } from './loanCore';
import { saveLoan, deleteLoan, addPayment, dropPayment, setClosed, markReminded, unlinkedLoanEntries, loansFromEntries } from './loanActions';
import { dayKeyOf, parseKey } from './screenTimeCore';
import { payablesShown, emisThisMonth, PAY_SHOW, PAY_SORT, firstEmi, hasEmi } from './loanEmiCore';

const TABS = [['overview', 'Overview'], ['receivables', 'Receivables'], ['payables', 'Payables'], ['transactions', 'Transactions']];
const toStr = (v) => (v === undefined || v === null ? '' : String(v));
const keyIso = (key) => new Date(`${key}T12:00:00`).toISOString();

const Row = ({ r, first, onOpen, onPay, onEmi, tag = false, index = 0, inGroup = false }) => {
  const t = useTheme();
  const k = t.iosTok;
  const w = rowWords(r);
  const lent = r.dir !== 'borrowed' && r.kind !== 'card';
  const press = r.kind === 'loan' && onOpen ? () => onOpen(r.id) : undefined;
  const tone = r.kind === 'shared' ? k.icons.teal : lent ? k.green : k.icons.orange;
  const remind = !!press && r.kind === 'loan' && lent && r.state === 'overdue';
  // Design 2.0: the name has the whole width (it was cut to "PABBU NARAS..."); the amount and "Got paid" stack on the right,
  // "Remind" sits beside the late warning it answers.
  return (
    <Pressable accessibilityRole={press ? 'button' : 'text'} accessibilityLabel={`${r.person}, ${w.top}${w.bottom ? `, ${w.bottom}` : ''}, ${inr(r.amount)}`} onPress={press}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', minHeight: 68, paddingVertical: 10, opacity: pressed ? 0.7 : 1 })}>
      {!first && <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: inGroup ? 0 : 52, right: 0, height: k.sepWidth || 1, backgroundColor: k.sep }} />}
      <IconPop enter={index} style={{ marginRight: 12 }}>
        {r.kind === 'card' ? <BankLogo name={r.person} card size={40} />
          : r.kind === 'shared' ? <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: blend(tone, k.dark ? 0.24 : 0.13, k.group), alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: t.fs(18) }}>🧾</Text></View>
            : <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: blend(tone, k.dark ? 0.24 : 0.14, k.group), alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: tone, fontSize: t.fs(16), fontWeight: '800' }}>{inGroup ? (lent ? '↗' : '↙') : String(r.person || '?').trim().charAt(0).toUpperCase()}</Text></View>}
      </IconPop>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' }}>
          <Text numberOfLines={2} style={{ color: k.label, fontSize: t.fs(15.5), fontWeight: '600', flexShrink: 1 }}>{inGroup ? groupRowTitle(r) : r.person}</Text>
          {/* Payables: which kind of loan it is, at a glance. */}
          {tag && r.kind === 'loan' && (
            <View style={{ marginLeft: 6, paddingHorizontal: 7, paddingVertical: 1, borderRadius: 6, backgroundColor: r.emiPlan ? blend(k.blue, k.dark ? 0.26 : 0.12, k.group) : k.fill }}>
              <Text style={{ color: r.emiPlan ? k.blue : k.secondary, fontSize: t.fs(11), fontWeight: '700' }}>{tr(r.emiPlan ? 'Fixed EMI' : 'No fixed EMI')}</Text>
            </View>
          )}
        </View>
        <Text numberOfLines={1} style={{ color: k.secondary, fontSize: t.fs(12.5), marginTop: 1 }}>{w.emi ? `${inr(w.emi)} ${tr(w.top)}` : w.top}</Text>
        {!!w.bottom && (
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3, gap: 8 }}>
            <Text numberOfLines={1} style={{ color: w.late ? k.red : k.secondary, fontSize: t.fs(12.5), fontWeight: w.late ? '600' : '400', flexShrink: 1 }}>{w.bottom}</Text>
            {remind && <Chip tone="good" small label="Remind" accessibilityLabel={`${tr('Remind')} ${r.person}`} onPress={() => onOpen(r.id)} />}
          </View>
        )}
        {r.kind === 'loan' && r.repaid != null ? (
          <View accessible accessibilityLabel={`${Math.round(r.repaid * 100)} ${tr('percent repaid')}`} style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
            <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: k.fill, overflow: 'hidden' }}><View style={{ width: `${Math.round(r.repaid * 100)}%`, height: 6, borderRadius: 3, backgroundColor: k.green }} /></View>
            <Text style={{ color: k.secondary, fontSize: t.fs(11.5), marginLeft: 8 }}>{`${Math.round(r.repaid * 100)}%`}</Text>
          </View>
        ) : null}
      </View>
      <View style={{ alignItems: 'flex-end', marginLeft: 10 }}>
        <Text numberOfLines={1} style={{ color: k.label, fontSize: t.fs(16), fontWeight: '700', fontVariant: ['tabular-nums'] }}>{inr(r.amount)}</Text>
        {/* A fixed-EMI loan: one tap adds this month's EMI (Undo after); "I paid" stays in the loan for any other amount. */}
        {!!press && !!onEmi && r.emiPlan && r.emiPlan.next ? <View style={{ marginTop: 6 }}><Chip tone="good" small label={r.dir === 'borrowed' ? 'Pay EMI' : 'Got EMI'} accessibilityLabel={`${tr(r.dir === 'borrowed' ? 'Pay EMI' : 'Got EMI')} ${inr(r.emiPlan.emi)} ${r.person}`} onPress={() => onEmi(r)} /></View>
        : !!press && !!onPay && r.kind === 'loan' && <View style={{ marginTop: 6 }}><Chip tone="blue" small label={r.dir === 'borrowed' ? 'I paid' : 'Got paid'} accessibilityLabel={`${tr(r.dir === 'borrowed' ? 'I paid' : 'Got paid')} ${r.person}`} onPress={() => onPay(r)} /></View>}
      </View>
      {!!press && <Text style={{ color: k.chevron, fontSize: t.fs(20), marginLeft: 6 }}>›</Text>}
    </Pressable>
  );
};
// Several loans with one person: one row with the total ("4 loans · to get"); tapping it opens the loans under it.
const PersonGroup = ({ g, first, index = 0, open, onToggle, onOpen, onPay, onEmi, tag = false }) => {
  const t = useTheme();
  const k = t.iosTok;
  const lent = g.dir !== 'borrowed';
  return (
    <View>
      <SoftPress scale={0.985} accessibilityRole="button" accessibilityState={{ expanded: !!open }} accessibilityLabel={`${g.person}, ${g.count} ${tr('loans')}, ${inr(g.amount)}`} onPress={onToggle}
        style={{ flexDirection: 'row', alignItems: 'center', minHeight: 68, paddingVertical: 10 }}>
        {!first && <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 52, right: 0, height: k.sepWidth || 1, backgroundColor: k.sep }} />}
        <IconPop enter={index} style={{ marginRight: 12 }}>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: blend(lent ? k.green : k.icons.orange, k.dark ? 0.24 : 0.14, k.group), alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: lent ? k.green : k.icons.orange, fontSize: t.fs(16), fontWeight: '800' }}>{String(g.person || '?').trim().charAt(0).toUpperCase()}</Text>
          </View>
        </IconPop>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={2} style={{ color: k.label, fontSize: t.fs(15.5), fontWeight: '600' }}>{g.person}</Text>
          <Text numberOfLines={1} style={{ color: k.secondary, fontSize: t.fs(12.5), marginTop: 1 }}>{`${trf('{n} loans', { n: g.count })} · ${tr(lent ? 'to get' : 'to pay')}`}</Text>
          {g.late && <Text numberOfLines={1} style={{ color: k.red, fontSize: t.fs(11.5), fontWeight: '700' }}>{tr('One is late')}</Text>}
        </View>
        <Text numberOfLines={1} style={{ color: k.label, fontSize: t.fs(16), fontWeight: '700', marginLeft: 8, fontVariant: ['tabular-nums'] }}>{inr(g.amount)}</Text>
        <View style={{ marginLeft: 8, height: 26, minWidth: 26, borderRadius: 13, paddingHorizontal: 8, backgroundColor: k.fill, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: k.secondary, fontSize: t.fs(12), fontWeight: '700' }}>{open ? '▴' : `${g.count} ▾`}</Text>
        </View>
      </SoftPress>
      {open && (
        <View style={{ marginLeft: 20, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: k.fill, marginBottom: 6 }}>
          {g.rows.map((r, i) => <Row key={`${r.id}${i}`} r={r} first={!i} index={i} onOpen={onOpen} onPay={onPay} onEmi={onEmi} tag={tag} inGroup />)}
          <Pressable accessibilityRole="button" accessibilityLabel={trf('Story with {name}', { name: g.person })} hitSlop={6} onPress={() => onOpen([...g.rows].sort((a, b) => String(a.start || '').localeCompare(String(b.start || '')))[0].id)}
            style={{ minHeight: 40, justifyContent: 'center' }}>
            <Text style={{ color: k.blue, fontSize: t.fs(14), fontWeight: '600' }}>{tr('See the story')} ›</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
};

/** The story with this person (all their loans the same way): each amount given and each payment on a line, with what was left after it. */
const Timeline = ({ items, person, dir, accounts, onRemove }) => {
  const t = useTheme();
  const k = t.iosTok;
  const tl = personTimeline(items, person, dir);
  if (!tl.steps.length) return null;
  const lent = dir !== 'borrowed';
  const nameOf = (id) => (accounts.find((a) => a.id === id) || {}).name || '';
  return (
    <View style={{ marginBottom: 6 }}>
      <Head title={tl.count > 1 ? trf('Story with {name} · {n} loans', { name: person, n: tl.count }) : trf('Story with {name}', { name: person })} />
      <View style={{ paddingLeft: 22, marginBottom: 10 }}>
        <View pointerEvents="none" style={{ position: 'absolute', left: 8, top: 10, bottom: 10, width: 2, backgroundColor: k.fill }} />
        {tl.steps.map((s, i) => {
          const gave = s.kind === 'gave';
          const colour = gave ? (lent ? k.icons.orange : k.green) : (lent ? k.green : k.icons.orange);
          const title = gave ? trf(lent ? 'You gave {amt}' : 'You took {amt}', { amt: inr(s.amount) }) : trf(lent ? 'Paid you {amt}' : 'You paid {amt}', { amt: inr(s.amount) });
          const meta = [s.date ? dmy(s.date) : tr('No date'), gave ? nameOf(s.account) : '', s.cleared > 1 ? trf('across {n} loans', { n: s.cleared }) : '', s.note].filter(Boolean).join(' · ');
          return (
            <View key={s.key} style={{ marginBottom: 10 }}>
              <View style={{ position: 'absolute', left: -21, top: 14, width: 14, height: 14, borderRadius: 7, backgroundColor: colour, borderWidth: 3, borderColor: k.bg }} />
              {/* × on each step: remove a wrong loan or payment (asks first; Undo after). */}
              {!!onRemove && (
                <Pressable accessibilityRole="button" accessibilityLabel={`${tr('Remove')} ${title}`} hitSlop={8} onPress={() => onRemove(s, title, meta)}
                  style={{ position: 'absolute', right: 4, top: 4, zIndex: 2, width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: k.secondary, fontSize: t.fs(17) }}>✕</Text>
                </Pressable>
              )}
              <View accessible accessibilityLabel={`${title}. ${meta}. ${tr('Left')} ${inr(s.left)}`} style={{ ...panel(t), paddingHorizontal: 14, paddingRight: 40, paddingVertical: 10, ...(gave ? null : { backgroundColor: blend(colour, k.dark ? 0.16 : 0.06, k.group) }) }}>
                <Text style={{ color: gave ? k.label : colour, fontSize: t.fs(15), fontWeight: '700' }}>{title}</Text>
                <Text numberOfLines={2} style={{ color: k.secondary, fontSize: t.fs(12.5), marginTop: 2 }}>{meta}</Text>
                <Text style={{ color: k.secondary, fontSize: t.fs(12), marginTop: 4 }}>{trf('Left {amt}', { amt: inr(s.left) })}{i === tl.steps.length - 1 && s.left <= 0 ? ' ✓' : ''}</Text>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
};

const Card = ({ children }) => { const t = useTheme(); return <View style={{ ...panel(t), paddingHorizontal: 14, marginBottom: 14 }}>{children}</View>; };
const Head = ({ title }) => { const t = useTheme(); const k = t.iosTok; return <Text accessibilityRole="header" style={{ color: k.secondary, fontSize: t.fs(13), fontWeight: '600', marginLeft: 4, marginBottom: 8, marginTop: 6 }}>{tr(title)}</Text>; };
const SectionHead = ({ title, right }) => {
  const t = useTheme(); const k = t.iosTok;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginLeft: 4, marginRight: 4, marginBottom: 8, marginTop: 6 }}>
      <Text accessibilityRole="header" style={{ color: k.secondary, fontSize: t.fs(13), fontWeight: '600' }}>{tr(title)}</Text>
      {!!right && <Text style={{ color: k.secondary, fontSize: t.fs(12.5), fontVariant: ['tabular-nums'] }}>{right}</Text>}
    </View>
  );
};
const ordinalDay = (d) => { const n = Number(d) || 1; const v = n % 100; return `${n}${v >= 11 && v <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`; };
const Bars = ({ list, colour }) => {
  const t = useTheme();
  const k = t.iosTok;
  const max = Math.max(1, ...list.map((x) => x.amount));
  return list.map((x, i) => (
    <View key={x.person} style={{ paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: k.sep }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text numberOfLines={1} style={{ flex: 1, color: k.label, fontSize: t.fs(14), fontWeight: '600' }}>{x.person}</Text>
        <Text style={{ color: colour, fontSize: t.fs(14), fontWeight: '800', fontVariant: ['tabular-nums'] }}>{inr(x.amount)}</Text>
      </View>
      <View style={{ height: 5, borderRadius: 3, backgroundColor: k.fill, marginTop: 5, overflow: 'hidden' }}><View style={{ width: `${Math.max(2, (x.amount / max) * 100)}%`, height: 5, backgroundColor: colour }} /></View>
    </View>
  ));
};
const Hero = ({ big, bigColour, sub, sub2, cells }) => {
  const t = useTheme();
  const H = useExpensesLook().hero;
  return (
  <View style={{ backgroundColor: H.bg, borderRadius: 24, paddingHorizontal: 18, paddingVertical: 16, marginBottom: 16 }}>
    <Text style={{ color: H.dim, fontSize: t.fs(10.5), fontWeight: '700', letterSpacing: 0.7, textTransform: 'uppercase' }}>{tr(big.label)}</Text>
    <CountText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ color: bigColour || H.ink, fontSize: t.fs(34), fontWeight: '800', letterSpacing: -0.8, fontVariant: ['tabular-nums'], marginTop: 2 }} text={String(big.value)} />
    {!!sub && <Text style={{ color: H.dim, fontSize: t.fs(12.5), marginTop: 2 }}>{sub}</Text>}
    {!!sub2 && <Text style={{ color: H.ink, fontSize: t.fs(12.5), fontWeight: '600', marginTop: 3 }}>{sub2}</Text>}
    {!!cells && (
      <View style={{ flexDirection: 'row', marginTop: 10, paddingTop: 9, borderTopWidth: 1, borderTopColor: H.hair }}>
        {cells.map((c, i) => <View key={c.label} style={{ flex: 1, paddingLeft: i ? 10 : 0, borderLeftWidth: i ? 1 : 0, borderLeftColor: H.hair }}><Text style={{ color: H.dim, fontSize: t.fs(10.5) }}>{c.label}</Text><Text style={{ color: c.colour || H.ink, fontSize: t.fs(16), fontWeight: '800', fontVariant: ['tabular-nums'] }}>{c.value}</Text></View>)}
      </View>
    )}
  </View>
);
};

/** What each line of the Transactions tab looks like. */
const FLOW_SYMBOL = { 'You lent': '📤', 'You borrowed': '📥', 'Paid back to you': '💰', 'You paid back': '💸', 'You paid (settled)': '💸', 'Paid you (settled)': '💰', 'Shared bill · owes you': '🧾', 'Shared bill · you owe': '🧾' };
const TAB_ICONS = { overview: 'layers', receivables: 'arrowLeft', payables: 'arrowRight', transactions: 'receipt' };
const BAR_ICONS = { overview: 'overview', receivables: 'moneyIn', payables: 'moneyOut', transactions: 'list' };   // the floating bar's line icons (src/tabIcons.js)
/**
 * The bottom bar of Loans. In the iOS look it is the same floating pill bar as Expenses and Settings (src/iosChrome.js IosTabBar):
 * the Dashboard icon, Overview, Receivables, Payables, Transactions, and the round + above it on the right for a new loan. The older
 * flat bar (icons over small names, the + in the middle) stays for the other looks.
 */
function LoanTabBar({ tab, onTab, onAdd, onHome }) {
  const t = useTheme();
  const k = t.iosTok;
  const insets = useSafeAreaInsets();
  if (t.ios && !t.bento) {
    const tabs = [...(onHome ? [DASHBOARD_TAB] : []), ...TABS.map(([key, label]) => ({ key, label, icon: BAR_ICONS[key] })), { key: '__add', label: 'Add a loan', center: true }];
    return (
      <View style={{ height: 58 + Math.max(insets.bottom, 6) + 8 }}>
        <IosTabBar tabs={tabs} value={tab} onChange={(key) => (key === '__dashboard' ? onHome && onHome() : key === '__add' ? onAdd() : onTab(key))} />
      </View>
    );
  }
  const item = ([key, label]) => (
    <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: tab === key }} accessibilityLabel={tr(label)} onPress={() => onTab(key)}
      style={{ flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center' }}>
      <UiGlyph name={TAB_ICONS[key]} size={22} color={tab === key ? k.blue : k.secondary} />
      <Text numberOfLines={1} style={{ color: tab === key ? k.blue : k.secondary, fontSize: t.fs(10.5), fontWeight: tab === key ? '700' : '500', marginTop: 2 }}>{tr(label)}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: -8 }}>
      {onHome ? (
        <Pressable accessibilityRole="button" accessibilityLabel={tr('Dashboard')} accessibilityHint={tr('Hold to jump to another section')} onPress={onHome} onLongPress={openJump} style={{ flex: 0.8, minHeight: 46, alignItems: 'center', justifyContent: 'center' }}>
          <TabIcon name="hub" size={22} color={k.secondary} />
          <Text numberOfLines={1} style={{ color: k.secondary, fontSize: t.fs(10.5), fontWeight: '500', marginTop: 2 }}>{tr('Dashboard')}</Text>
        </Pressable>
      ) : null}
      {TABS.slice(0, 2).map(item)}
      <View style={{ flex: 1, alignItems: 'center' }}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr('Add a loan')} onPress={onAdd} style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: k.blue, alignItems: 'center', justifyContent: 'center', marginTop: -22 }}>
          <UiGlyph name="plus" size={26} color={k.onBlue} />
        </Pressable>
      </View>
      {TABS.slice(2).map(item)}
    </View>
  );
}

export default function LoansSheet({ visible, onClose, data, update, inline = false, onHome }) {
  const t = useTheme();
  const L = useExpensesLook();
  const k = t.iosTok;
  const H = L.hero;
  const now = new Date();
  const todayKey = dayKeyOf(now);
  const [tab, setTab] = useState('overview');
  const [openGroups, setOpenGroups] = useState({});   // the person groups that are open, by key
  const toggleGroup = (key) => setOpenGroups((m) => ({ ...m, [key]: !m[key] }));
  // Soft pass: the rows fade up once, 45 ms apart, when the list first shows (src/kit/StaggerList.js).
  const groupedList = (rows, tag = false, sect = '') => groupByPerson(rows).map((it, i) => (it.type === 'group'
    ? <StaggerItem key={it.key} index={i}><PersonGroup g={it} first={!i} index={i} open={!!openGroups[sect + it.key]} onToggle={() => toggleGroup(sect + it.key)} onOpen={setOpenId} onPay={startPay} onEmi={payEmi} tag={tag} /></StaggerItem>
    : <StaggerItem key={`${it.r.kind}${it.r.id || it.r.person}${i}`} index={i}><Row r={it.r} first={!i} index={i} onOpen={setOpenId} onPay={startPay} onEmi={payEmi} tag={tag} /></StaggerItem>));
  const [payShow, setPayShow] = useState('all');   // Payables: which rows (chips)
  const [paySort, setPaySort] = useState('big');   // Payables: their order (chips)
  const [addPick, setAddPick] = useState(false);   // the + in the bottom bar: money I gave, or money I took
  const [filter, setFilter] = useState('all');
  const [form, setForm] = useState(null);       // add / edit a loan (text fields), or null
  const [openId, setOpenId] = useState(null);   // the loan whose details are open
  const [wrong, setWrong] = useState(null);     // a step of the story to remove: { step, title, meta, dir, person }
  const [tone, setTone] = useState('polite');     // the wording of the reminder (polite / short / firm)
  const [payFor, setPayFor] = useState(null);   // { id, amount, date, account }
  const v = useMemo(() => loansView(data, now), [data]);   // eslint-disable-line react-hooks/exhaustive-deps
  const accounts = (data.expenses?.accounts || []).filter((a) => a.kind !== 'payable' && a.kind !== 'credit card');
  const loan = openId ? (data.loans?.items || []).find((x) => x.id === openId) : null;
  const led = loan ? ledger(makeLoan(loan, loan.id), todayKey) : null;

  const save = (fn) => update((db) => fn(db));
  // Entries in "Loan given" / "Loan" that are not in Loans yet, offered on Overview and Receivables (src/loanActions.js).
  const unlinkedBanner = () => {
    const n = unlinkedLoanEntries(data).length;
    if (!n) return null;
    return (
      <View style={{ backgroundColor: blend(k.icons.orange, 0.14, k.group), borderRadius: 14, padding: 12, marginBottom: 10 }}>
        <Text style={{ color: k.label, fontSize: t.fs(14), fontWeight: '700' }}>{trf(n === 1 ? '{n} entry in Loan given is not in Loans' : '{n} entries in Loan given are not in Loans', { n })}</Text>
        <Text style={{ color: k.secondary, fontSize: t.fs(12), marginVertical: 4 }}>{tr('Add them here so they count in who owes you. Each stays in the same account on the same day.')}</Text>
        <ChipRow wrap><Chip tone="good" label="Add to Loans" onPress={() => saveWithUndo((db) => loansFromEntries(db).db, trf('Added {n} to Loans', { n }))} /></ChipRow>
      </View>
    );
  };

  const undo = useUndo();
  // A removal happens at once and can be undone for a few seconds (the loans and the accounts come back as they were).
  const saveWithUndo = (fn, message) => {
    const prev = { loans: data.loans, expenses: data.expenses };
    update((db) => fn(db));
    undo.show(message, { undo: () => update((db) => ({ ...db, loans: prev.loans, expenses: prev.expenses })) });
  };
  // "Got paid" / "I paid" on a row, or "Add a payment" in the loan: the amount starts as everything still owed, the account as the loan's.
  const startPay = (l) => {
    const item = (data.loans?.items || []).find((x) => x.id === (l.id || l));
    if (!item) return;
    const owed = ledger(makeLoan(item, item.id), todayKey).totalDue;
    // A fixed-EMI loan starts at one EMI (never more than is owed); "Full amount" still fills everything.
    const start = hasEmi(item) && !l.full ? Math.min(Number(item.emi), owed > 0 ? owed : Number(item.emi)) : owed;
    setPayFor({ id: item.id, amount: start > 0 ? String(Math.round(start * 100) / 100) : '', date: todayKey, account: item.account || '' });
  };
  // "Pay EMI" / "Got EMI": this month's EMI (never more than is still owed) on today, through the loan's account; Undo after.
  const payEmi = (r) => {
    const item = (data.loans?.items || []).find((x) => x.id === r.id);
    if (!item || !r.emiPlan) return;
    const owed = ledger(makeLoan(item, item.id), todayKey).totalDue;
    const amount = Math.round(Math.min(r.emiPlan.emi, owed > 0 ? owed : r.emiPlan.emi) * 100) / 100;
    saveWithUndo((db) => addPayment(db, item.id, { amount, date: todayKey, account: item.account || '', note: 'EMI' }).db || db,
      trf(item.dir === 'borrowed' ? 'EMI {amt} paid · {name}' : 'EMI {amt} received · {name}', { amt: inr(amount), name: item.person }));
  };
  const openAdd = (dir = 'lent') => setForm({ id: null, dir, person: '', principal: '', rate: '0', unit: 'year', type: 'simple', start: todayKey, due: '', account: accounts[0] ? accounts[0].id : '', note: '', repay: 'flex', emi: '', emiDay: '5', emiMonths: '' });
  const openEdit = (l) => setForm({ id: l.id, dir: l.dir, person: l.person, principal: toStr(l.principal), rate: toStr(l.rate), unit: l.unit || 'year', type: l.type || 'simple', start: l.start, due: l.due || '', account: l.account || '', note: l.note || '' , repay: hasEmi(l) ? 'emi' : 'flex', emi: hasEmi(l) ? toStr(l.emi) : '', emiDay: String(l.emiDay || 5), emiMonths: l.emiMonths ? String(l.emiMonths) : '', emiFrom: l.emiFrom || '' });
  // No fixed EMI: the EMI fields are not saved. Fixed EMI: the amount and the day are needed.
  const formToSave = () => (form.repay === 'emi' ? form : { ...form, emi: '', emiDay: '', emiMonths: '', emiFrom: '' });
  const saveForm = () => {
    if (form.repay === 'emi' && !(Number(form.emi) > 0)) return alertTr('Cannot save', 'Enter the EMI amount.');
    if (form.repay === 'emi' && !(Number(form.emiDay) >= 1 && Number(form.emiDay) <= 31)) return alertTr('Cannot save', 'Pick the EMI day (1 to 31).');
    const f = formToSave();
    const r = saveLoan(data, f, form.id);
    if (r.error) return alertTr('Cannot save', r.error);
    save((db) => saveLoan(db, f, form.id).db || db);
    setForm(null);
    return undefined;
  };

  const T = v.totals;
  const flowsShown = v.flows.filter((f) => (filter === 'in' ? f.amount > 0 : filter === 'out' ? f.amount < 0 : true));
  const byDay = [];
  for (const f of flowsShown) { const last = byDay[byDay.length - 1]; if (last && last.at === f.at) last.rows.push(f); else byDay.push({ at: f.at, rows: [f] }); }

  return (
    <>
      <Sheet visible={visible} onClose={onClose} title="Loans" full inline={inline} dismissable={!inline} footer={<LoanTabBar tab={tab} onTab={setTab} onAdd={() => setAddPick(true)} onHome={inline ? onHome : undefined} />}>
        <UndoRow undo={undo} />

        {tab === 'overview' && (
          <>
            <Hero big={{ label: 'Net position', value: `${T.net < 0 ? '−' : ''}${inr(Math.abs(T.net))}` }} bigColour={T.net < 0 ? H.over : H.live}
              sub={T.net < 0 ? trf('You owe {amt} more than you are owed.', { amt: inr(Math.abs(T.net)) }) : T.net > 0 ? trf('You are owed {amt} more than you owe.', { amt: inr(T.net) }) : tr('Even.')}
              cells={[{ label: tr('I will get'), value: inr(T.get), colour: H.live }, { label: tr('I have to pay'), value: inr(T.pay), colour: H.over }]} />
            {unlinkedBanner()}
            {v.dueSoon.length > 0 && (<><Head title="Due soon" /><Card>{v.dueSoon.slice(0, 5).map((r, i) => <Row key={r.id} r={r} first={!i} index={i} onOpen={setOpenId} onPay={startPay} />)}</Card></>)}
            {v.whoOwes.length > 0 && (<><Head title="Who owes you" /><Card><Bars list={v.whoOwes.map((x) => ({ ...x, label: `👤 ${x.label}` }))} colour={k.green} /></Card></>)}
            {v.youOwe.length > 0 && (<><Head title="You owe" /><Card><Bars list={v.youOwe.slice(0, 8).map((x) => ({ ...x, label: `${bankMark(x.label, 'credit card').bg ? '💳' : '👤'} ${x.label}` }))} colour={k.red} /></Card></>)}
            <Head title="Last 6 months" />
            <Card>
              {/* No money lent, borrowed or paid back in six months: say so, not an empty box of bare month names. */}
              {!v.months.some((m) => m.in || m.out) && <Text style={{ color: k.secondary, fontSize: t.fs(13), textAlign: 'center', marginTop: 12 }}>{tr('No loan money moved in the last 6 months.')}</Text>}
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: v.months.some((m) => m.in || m.out) ? 110 : 24, gap: 6, marginTop: 10 }}>
                {v.months.map((m) => {
                  const max = Math.max(1, ...v.months.map((x) => Math.max(x.in, x.out)));
                  return (
                    <View key={m.mk} style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 2, height: '100%' }}>
                      <View style={{ width: '38%', height: Math.max(m.out ? 3 : 0, (m.out / max) * 100), borderRadius: 3, backgroundColor: k.icons.orange }} />
                      <View style={{ width: '38%', height: Math.max(m.in ? 3 : 0, (m.in / max) * 100), borderRadius: 3, backgroundColor: k.green }} />
                    </View>
                  );
                })}
              </View>
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>{v.months.map((m) => <Text key={m.mk} style={{ flex: 1, textAlign: 'center', color: k.secondary, fontSize: t.fs(10.5) }}>{m.label}</Text>)}</View>
              <Text style={{ color: k.secondary, fontSize: t.fs(11.5), marginVertical: 8 }}><Text style={{ color: k.icons.orange }}>■ </Text>{tr('Money out')}{'   '}<Text style={{ color: k.green }}>■ </Text>{tr('Money in')}</Text>
            </Card>
          </>
        )}

        {tab === 'receivables' && (
          <>
            <Hero big={{ label: 'I will get', value: inr(T.get), }} bigColour={H.live} sub={trf(T.people === 1 ? '{n} person owes you' : '{n} people owe you', { n: T.people })} />
            {unlinkedBanner()}
            {v.receivable.length ? <Card>{groupedList(v.receivable)}</Card> : <Text style={{ color: k.secondary, textAlign: 'center', marginVertical: 20 }}>{tr('Nobody owes you. Tap ＋ I gave to add money you lent.')}</Text>}
          </>
        )}

        {tab === 'payables' && (() => {
          // Sections: Fixed monthly EMI, No fixed EMI (loans and shared bills), Credit cards; the chips filter and sort them (src/loanEmiCore.js).
          const P = payablesShown(v.payable, v.cards, payShow, paySort, todayKey);
          const E = emisThisMonth(v.payable, todayKey);
          const shortD = (key) => parseKey(key).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
          const emiLine = E.next ? `${E.amount > 0 ? trf('EMIs this month: {amt}', { amt: inr(E.amount) }) : tr('No EMIs left this month')} · ${trf('next {d}', { d: shortD(E.next) })}` : '';
          const anything = v.payable.length || v.cards.length;
          return (
          <>
            <Hero big={{ label: 'I have to pay', value: inr(T.pay) }} bigColour={H.over} sub={`${tr('Loans and shared bills')}: ${T.payLoans} · ${tr('Credit cards')}: ${T.payCards}`} sub2={emiLine} />
            {!!anything && (
              <View style={{ marginBottom: 10 }}>
                <ChipRow wrap style={{ marginBottom: 6 }}>{PAY_SHOW.map(([key, label]) => <Chip key={key} label={label} selected={payShow === key} onPress={() => setPayShow(key)} />)}</ChipRow>
                <ChipRow wrap>{PAY_SORT.map(([key, label]) => <Chip key={key} small label={label} selected={paySort === key} onPress={() => setPaySort(key)} />)}</ChipRow>
              </View>
            )}
            {P.emi.length > 0 && (<><SectionHead title="Fixed monthly EMI" right={P.perMonth > 0 ? trf('{amt} a month', { amt: inr(P.perMonth) }) : ''} /><Card>{groupedList(P.emi, true, 'e:')}</Card></>)}
            {P.flex.length > 0 && (<><SectionHead title="No fixed EMI" /><Card>{groupedList(P.flex, true, 'f:')}</Card></>)}
            {P.cards.length > 0 && (<><SectionHead title="Credit cards" /><Card>{P.cards.map((r, i) => <Row key={r.id} r={r} first={!i} index={i} onOpen={setOpenId} onPay={startPay} />)}</Card><Text style={{ color: k.secondary, fontSize: t.fs(12), lineHeight: t.fs(16), marginTop: -6, marginBottom: 12, marginHorizontal: 4 }}>{tr('What you still owe on each card. Pay a card in Daily Expenses and the amount here comes down.')}</Text></>)}
            {!!anything && !P.count && <Text style={{ color: k.secondary, textAlign: 'center', marginVertical: 20 }}>{tr('Nothing here for this filter.')}</Text>}
            {!anything && <Text style={{ color: k.secondary, textAlign: 'center', marginVertical: 20 }}>{tr('You owe nothing. Tap ＋ I took to add money you borrowed.')}</Text>}
          </>
          );
        })()}

        {tab === 'transactions' && (
          <>
            <ChipRow style={{ marginBottom: 4 }}>{[['all', 'All'], ['in', 'Money in'], ['out', 'Money out']].map(([key, label]) => <Chip key={key} label={label} selected={filter === key} onPress={() => setFilter(key)} />)}</ChipRow>
            {!byDay.length && <Text style={{ color: k.secondary, textAlign: 'center', marginVertical: 20 }}>{tr('No loan or shared-bill entries yet.')}</Text>}
            {byDay.map((d) => (
              <View key={d.at}>
                <Head title={parseKey(d.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} />
                <Card>
                  {d.rows.map((f, i) => (
                    <View key={f.key} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingVertical: 6 }}>
                      {!!i && <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 38, right: 0, height: 1, backgroundColor: k.sep }} />}
                      <IconPop enter={i} style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: k.fill, alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
                        <Text style={{ fontSize: t.fs(15) }}>{FLOW_SYMBOL[f.label] || (f.amount > 0 ? '💰' : f.amount < 0 ? '💸' : '🧾')}</Text>
                      </IconPop>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text numberOfLines={1} style={{ color: k.label, fontSize: t.fs(14), fontWeight: '700' }}>{f.person}</Text>
                        <Text numberOfLines={1} style={{ color: k.secondary, fontSize: t.fs(11.5) }}>{tr(f.label)}</Text>
                      </View>
                      <Text style={{ color: f.amount > 0 ? k.green : f.amount < 0 ? k.red : k.secondary, fontSize: t.fs(14), fontWeight: '800', fontVariant: ['tabular-nums'] }}>{f.amount ? `${f.amount > 0 ? '+' : '−'} ${inr(Math.abs(f.amount))}` : inr(f.owed || 0)}</Text>
                    </View>
                  ))}
                </Card>
              </View>
            ))}
          </>
        )}
      </Sheet>

      {/* The + in the bottom bar */}
      <Sheet visible={addPick} onClose={() => setAddPick(false)} title="Add a loan">
        <ChipRow wrap style={{ marginBottom: 6 }}>
          <Chip tone="blue" label="＋ I gave" onPress={() => { setAddPick(false); openAdd('lent'); }} />
          <Chip tone="blue" label="＋ I took" onPress={() => { setAddPick(false); openAdd('borrowed'); }} />
        </ChipRow>
        <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginTop: 4 }}>{tr('I gave: money you lent to someone. I took: money you borrowed.')}</Text>
      </Sheet>

      {/* One loan */}
      <Sheet visible={!!loan} onClose={() => setOpenId(null)} title={loan ? loan.person : ''} full>
        {!!loan && !!led && (
          <View>
            <UndoRow undo={undo} />
            <Hero big={{ label: loan.dir === 'borrowed' ? 'You owe' : 'They owe you', value: inr(led.totalDue) }} bigColour={loan.dir === 'borrowed' ? H.over : H.live}
              sub={`${loan.dir === 'borrowed' ? tr('I took') : tr('I gave')} ${inr(loan.principal)} · ${dmy(loan.start)}${loan.due ? ` · ${tr('due')} ${dmy(loan.due)}` : ''}`}
              cells={[{ label: tr('Still to pay back'), value: inr(led.outstanding) }, { label: tr('Interest due'), value: inr(led.interestDue) }, { label: tr('Paid so far'), value: inr(led.paid) }]} />
            {Number(loan.rate) > 0 && <Text style={{ color: k.secondary, fontSize: t.fs(12), marginBottom: 8 }}>{rateText(makeLoan(loan, loan.id))}</Text>}
            {(() => {
              // A fixed monthly EMI: how much, which day, and where it stands.
              const row = [...v.payable, ...v.receivable].find((x) => x.kind === 'loan' && x.id === loan.id);
              if (!row || !row.emiPlan) return null;
              const w = rowWords(row);
              return (
                <View accessible style={{ backgroundColor: blend(k.blue, k.dark ? 0.2 : 0.08, k.group), borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 10 }}>
                  <Text style={{ color: k.blue, fontSize: t.fs(13), fontWeight: '700' }}>{`${tr('Fixed monthly EMI')} · ${inr(w.emi)} ${tr(w.top)}`}</Text>
                  <Text style={{ color: w.late ? k.red : k.secondary, fontSize: t.fs(12.5), fontWeight: w.late ? '600' : '400', marginTop: 2 }}>{w.bottom}</Text>
                </View>
              );
            })()}
            <ChipRow wrap style={{ marginBottom: 8 }}>
              <Chip selected label="＋ Add a payment" onPress={() => startPay(loan)} />
              <Chip tone="blue" label="Edit" onPress={() => { openEdit(loan); setOpenId(null); }} />
              <Chip tone={loan.closed ? 'blue' : 'good'} label={loan.closed ? 'Open again' : 'Mark settled'} onPress={() => save((db) => setClosed(db, loan.id, !loan.closed))} />
            </ChipRow>
            {loan.dir !== 'borrowed' && !loan.closed && (
              <View style={{ backgroundColor: k.fill, borderRadius: 14, padding: 12, marginBottom: 10 }}>
                <Text style={{ color: k.secondary, fontSize: t.fs(11), fontWeight: '700', letterSpacing: 0.6 }}>{tr('REMINDER MESSAGE')}</Text>
                <Text selectable style={{ color: k.label, fontSize: t.fs(14), lineHeight: t.fs(20), marginVertical: 8 }}>{reminderMessage(loan, now, tone)}</Text>
                <ChipRow wrap>
                  {REMIND_TONES.map(([key, label]) => <Chip key={key} label={label} selected={tone === key} onPress={() => setTone(key)} />)}
                  <Chip tone="good" label="Send reminder" onPress={() => { Share.share({ message: reminderMessage(loan, now, tone) }).then((r) => { if (!r || r.action !== 'dismissedAction') save((db) => markReminded(db, loan.id)); }).catch(() => {}); }} />
                </ChipRow>
                {remindedAgo(loan, now) != null ? <Text style={{ color: k.secondary, fontSize: t.fs(12), marginTop: 6 }}>{remindedAgo(loan, now) === 0 ? tr('Reminded today') : trf('Reminded {n} days ago', { n: remindedAgo(loan, now) })}</Text> : null}
              </View>
            )}
            <Timeline items={data.loans?.items || []} person={loan.person} dir={loan.dir} accounts={data.expenses?.accounts || []} onRemove={(step, title, meta) => setWrong({ step, title, meta, dir: loan.dir, person: loan.person })} />
            <Head title="Payments" />
            <Card>
              {!paymentsWithIds(loan).length && <Text style={{ color: k.secondary, paddingVertical: 12 }}>{tr('No payments yet.')}</Text>}
              {paymentsWithIds(loan).map((p, i) => (
                <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingVertical: 6 }}>
                  {!!i && <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1, backgroundColor: k.sep }} />}
                  <View style={{ flex: 1 }}><Text style={{ color: k.label, fontSize: t.fs(14), fontWeight: '700' }}>{dmy(p.date)}</Text>{!!p.note && <Text numberOfLines={1} style={{ color: k.secondary, fontSize: t.fs(11.5) }}>{p.note}</Text>}</View>
                  <Text style={{ color: k.label, fontSize: t.fs(14), fontWeight: '800', fontVariant: ['tabular-nums'] }}>{inr(p.amount)}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel={`${tr('Remove payment')} ${inr(p.amount)}`} hitSlop={8} onPress={() => saveWithUndo((db) => dropPayment(db, loan.id, p.id), 'Payment removed')} style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: k.red, fontSize: t.fs(16) }}>✕</Text></Pressable>
                </View>
              ))}
            </Card>
            <Pressable accessibilityRole="button" onPress={() => { saveWithUndo((db) => deleteLoan(db, loan.id), trf('Deleted the loan with {name}', { name: loan.person })); setOpenId(null); }} style={{ paddingVertical: 14, alignItems: 'center' }}>
              <Text style={{ color: k.red, fontSize: t.fs(15), fontWeight: '600' }}>{tr('Delete this loan')}</Text>
            </Pressable>
          </View>
        )}
      </Sheet>

      {/* Remove a wrong step of the story (a loan or a payment), from the × on the step. */}
      <Sheet visible={!!wrong} onClose={() => setWrong(null)} title="Remove this?">
        {!!wrong && (() => {
          const st = wrong.step;
          const gave = st.kind === 'gave';
          const fromEx = cameFromExpenses(st);
          const done = (fn, msg) => {
            const closing = gave && st.loanId === openId;
            setWrong(null);
            saveWithUndo(fn, msg);
            if (closing) setOpenId(null);
          };
          return (
            <View>
              <View style={{ ...panel(t), paddingHorizontal: 14, paddingVertical: 10, marginBottom: 10 }}>
                <Text style={{ color: k.label, fontSize: t.fs(15), fontWeight: '700' }}>{wrong.title}</Text>
                <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginTop: 2 }}>{wrong.meta}</Text>
              </View>
              <Text style={{ color: k.secondary, fontSize: t.fs(13), marginBottom: 12, marginHorizontal: 4 }}>
                {gave
                  ? (st.paidCount ? trf('This removes the whole loan of {amt}, and its {n} payments go with it.', { amt: inr(st.amount), n: st.paidCount }) : trf('This removes the whole loan of {amt}.', { amt: inr(st.amount) }))
                  : st.cleared > 1 ? trf('This payment was shared over {n} loans; it comes off all of them.', { n: st.cleared })
                    : fromEx ? tr('This payment was matched from Daily Expenses. If it was not a loan payment, put it back there to pick its category.') : tr('This removes the payment from the loan.')}
              </Text>
              <ChipRow wrap>
                {gave
                  ? <Chip tone="bad" label="Remove the loan" onPress={() => done((db) => removeStep(db, st), trf('Deleted the loan with {name}', { name: wrong.person }))} />
                  : <Chip tone="bad" label="Remove the payment" onPress={() => done((db) => removeStep(db, st), 'Payment removed')} />}
                {fromEx && <Chip tone="blue" label="Back to Daily Expenses" onPress={() => done((db) => backToExpenses(db, st, wrong.dir), 'Moved back to Daily Expenses to review')} />}
                <Chip label="Keep it" onPress={() => setWrong(null)} />
              </ChipRow>
            </View>
          );
        })()}
      </Sheet>

      {/* A payment */}
      <Sheet visible={!!payFor} onClose={() => setPayFor(null)} title="Add a payment">
        {!!payFor && (
          <View>
            <Field label={`${tr('Amount')} (₹)`} keyboardType="decimal-pad" value={payFor.amount} onChangeText={(x) => setPayFor({ ...payFor, amount: x.replace(/[^0-9.]/g, '') })} placeholder="0" />
            <DateTimeField label="Date" mode="date" maximumDate={new Date()} value={keyIso(payFor.date)} onChange={(x) => x && setPayFor({ ...payFor, date: dayKeyOf(new Date(x)) })} />
            <ChipRow style={{ marginBottom: 6 }}><Chip tone="blue" label="Full amount" onPress={() => startPay({ ...payFor, full: true })} /></ChipRow>
            <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 6 }}>{tr('Through account')}</Text>
            <ChipRow wrap style={{ marginBottom: 10 }}>{accounts.map((a) => <Chip key={a.id} label={a.name} selected={payFor.account === a.id} onPress={() => setPayFor({ ...payFor, account: a.id })} />)}</ChipRow>
            <IosButton title="Save payment" disabled={!(Number(payFor.amount) > 0)} onPress={() => {
              const r = addPayment(data, payFor.id, payFor);
              if (r.error) return alertTr('Cannot save', r.error);
              save((db) => addPayment(db, payFor.id, payFor).db || db);
              setPayFor(null);
              return undefined;
            }} />
          </View>
        )}
      </Sheet>

      {/* Add / edit a loan */}
      <Sheet visible={!!form} onClose={() => setForm(null)} title={form && form.id ? 'Edit loan' : 'Add a loan'} full>
        {!!form && (
          <View>
            <ChipRow wrap style={{ marginBottom: 6 }}>
              <Chip label="I gave" selected={form.dir === 'lent'} onPress={() => setForm({ ...form, dir: 'lent' })} />
              <Chip label="I took" selected={form.dir === 'borrowed'} onPress={() => setForm({ ...form, dir: 'borrowed' })} />
            </ChipRow>
            <Field label={form.dir === 'lent' ? 'Gave to' : 'Took from'} value={form.person} onChangeText={(x) => setForm({ ...form, person: x })} />
            <Field label="Amount (₹)" keyboardType="decimal-pad" value={form.principal} onChangeText={(x) => setForm({ ...form, principal: x.replace(/[^0-9.]/g, '') })} />
            <Field label={form.unit === 'year' ? 'Interest (% a year, 0 for none)' : 'Interest (₹ per ₹100 a month, 0 for none)'} keyboardType="decimal-pad" value={form.rate} onChangeText={(x) => setForm({ ...form, rate: x.replace(/[^0-9.]/g, '') })} />
            <ChipRow wrap style={{ marginBottom: 8 }}>
              <Chip label="% a year" selected={form.unit === 'year'} onPress={() => setForm({ ...form, unit: 'year' })} />
              <Chip label="₹ per ₹100 a month" selected={form.unit === 'month'} onPress={() => setForm({ ...form, unit: 'month' })} />
              <Chip label="Simple" selected={form.type === 'simple'} onPress={() => setForm({ ...form, type: 'simple' })} />
              <Chip label="Compound" selected={form.type === 'compound'} onPress={() => setForm({ ...form, type: 'compound' })} />
            </ChipRow>
            <DateTimeField label={form.dir === 'lent' ? 'Given on' : 'Taken on'} mode="date" value={keyIso(form.start)} onChange={(x) => x && setForm({ ...form, start: dayKeyOf(new Date(x)) })} />
            {form.due ? <DateTimeField label="Due date" mode="date" value={keyIso(form.due)} onChange={(x) => x && setForm({ ...form, due: dayKeyOf(new Date(x)) })} /> : null}
            <ChipRow wrap style={{ marginBottom: 8 }}>
              <Chip tone="blue" label={form.due ? 'No due date' : '＋ Due date'} onPress={() => setForm({ ...form, due: form.due ? '' : dayKeyOf(new Date(now.getFullYear(), now.getMonth() + 1, now.getDate(), 12)) })} />
            </ChipRow>
            {/* Paid back by a fixed monthly EMI, or whenever (src/loanEmiCore.js). */}
            <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 6 }}>{tr(form.dir === 'lent' ? 'How do they pay it back?' : 'How do you pay it back?')}</Text>
            <ChipRow wrap style={{ marginBottom: 8 }}>
              <Chip label="No fixed EMI" selected={form.repay !== 'emi'} onPress={() => setForm({ ...form, repay: 'flex' })} />
              <Chip label="Fixed monthly EMI" selected={form.repay === 'emi'} onPress={() => setForm({ ...form, repay: 'emi' })} />
            </ChipRow>
            {form.repay === 'emi' && (
              <View>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}><Field label="EMI amount (₹)" keyboardType="decimal-pad" value={form.emi} onChangeText={(x) => setForm({ ...form, emi: x.replace(/[^0-9.]/g, '') })} /></View>
                  <View style={{ flex: 1 }}><Field label="Months (optional)" keyboardType="number-pad" value={form.emiMonths} onChangeText={(x) => setForm({ ...form, emiMonths: x.replace(/[^0-9]/g, '').slice(0, 3) })} /></View>
                </View>
                <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 6 }}>{tr('EMI day each month')}</Text>
                <ChipRow wrap style={{ marginBottom: 6 }}>
                  {['1', '5', '10', '15', '20', '25'].map((d) => <Chip key={d} label={ordinalDay(d)} selected={String(form.emiDay) === d} onPress={() => setForm({ ...form, emiDay: d, emiFrom: '' })} />)}
                  <Chip label="Other…" selected={!['1', '5', '10', '15', '20', '25'].includes(String(form.emiDay))} onPress={() => setForm({ ...form, emiDay: '', emiFrom: '' })} />
                </ChipRow>
                {!['1', '5', '10', '15', '20', '25'].includes(String(form.emiDay)) && (
                  <Field label="EMI day (1 to 31)" keyboardType="number-pad" value={String(form.emiDay)} onChangeText={(x) => setForm({ ...form, emiDay: x.replace(/[^0-9]/g, '').slice(0, 2) })} />
                )}
                {(() => {
                  const day = Math.min(31, Math.max(1, Number(form.emiDay) || 1));
                  const sample = { start: form.start, emiDay: day, emiFrom: form.emiFrom };
                  const first = firstEmi(sample, todayKey);
                  const months = Number(form.emiMonths) || 0;
                  const f0 = parseKey(first);
                  const last = months > 0 ? new Date(f0.getFullYear(), f0.getMonth() + months - 1, Math.min(day, new Date(f0.getFullYear(), f0.getMonth() + months, 0).getDate())) : null;
                  return (
                    <Text style={{ color: k.secondary, fontSize: t.fs(12), lineHeight: t.fs(16), marginBottom: 10 }}>
                      {`${trf('First EMI {d}', { d: dmy(first) })}${last ? ` · ${trf('last {d}', { d: dmy(dayKeyOf(last)) })}` : ''}. ${tr('Any payment you add counts towards the EMIs; "Pay EMI" adds one in a tap.')}`}
                    </Text>
                  );
                })()}
              </View>
            )}
            <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 6 }}>{tr('The money goes through')}</Text>
            <ChipRow wrap style={{ marginBottom: 10 }}>{accounts.map((a) => <Chip key={a.id} label={a.name} selected={form.account === a.id} onPress={() => setForm({ ...form, account: a.id })} />)}</ChipRow>
            <Field label="Note (optional)" value={form.note} onChangeText={(x) => setForm({ ...form, note: x })} />
            <IosButton title="Save" onPress={saveForm} />
          </View>
        )}
      </Sheet>
    </>
  );
}
