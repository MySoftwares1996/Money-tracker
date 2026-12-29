import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, AppState, Vibration, Animated } from 'react-native';
import { quiet } from '../errorLog';
import { alertTr } from '../alertTr';
import { copyCleared } from '../vaultDevice';
import { dueSoonCards } from '../shell/dashboardCore';
import { CARDS_UNPROTECTED_MESSAGE } from '../vaultSafetyCore';
import { useIdleLock, useAutoHide } from '../useVaultSession';
import { idleSeconds, hideSeconds, clipSeconds, waitText } from '../securityCore';
import { LockCircle, FlipText, CopyBtn, CopyToast, useCardsTimes } from '../CardsMotion';
import { lockPhase, unlockSequenceMs, RELOCK_NOTE_MS } from '../cardsMotionCore';
import SecurityPage from '../SecurityPage';
import { Screen, Small, Field, Sheet, PageHeader, FadeInUp } from '../ui';
import { useScreenActions } from '../screenBar';
import { IosPage, IosGroup, IosRow, IosSearchBar } from '../iosKit';
import { MBtn } from '../iosDaily';
import { useTheme, blend } from '../theme';
import { springExpand } from '../iosMotion';
import { Chip, ChipRow } from '../kit';
import WalletStack from '../CardsWallet';
import { walletFilter, walletKinds, nextTap } from '../cardsWalletCore';
import { tr, trf } from '../i18n';
import { useStore } from '../store';
import { getPassphrase } from '../cloudBackup';
import useOpenParam from '../useOpenParam';
import BillDates, { dayWord } from '../CardBillDates';
import DayPick from '../CardDayPick';
import Which from '../CardWhich';
import { rankCards, topCards, bankNames, walletOrder } from '../cardPlanCore';
import { fmtDay } from '../CardBillDates';
import { loadCards, saveCard, deleteCard, importCards } from '../cards';
import { vaultGraceMin, locksOnLeaving, locksAfterAbsence } from '../vaultCore';
import { checkPassphrase, MIN_PASSPHRASE } from '../vaultCrypto';
import { exportCards, pickCardsFile, openCardsFile } from '../cardsFile';
import { getCardsBackupPass, setCardsBackupPass, clearCardsBackupPass, pendingCards, openPendingCards, dropPendingCards } from '../cardsBackup';
import { cardsBackupLine, passwordProblem, CARDS_PASS_MIN } from '../cardsBackupCore';
import { usePal, Btn, OptionChips as Chips } from '../iosMoney';
import { NETWORKS, detectNetwork, cardLabel, typeWord, maskNumber, groupNumber, expiryState, cardWarnings, checkCard, findSameNumber, filterCards, typingExpiry } from '../cardsCore';

const BLANK = { id: null, bank: '', type: 'debit', network: '', number: '', name: '', expiry: '', cvv: '', helpline: '', link: '', notes: '', statementDay: 0, dueDay: 0 };

/** A round 44 pt button: soft blue for Show / Hide, solid blue for Copy. */
function RoundBtn({ glyph, label, onPress, strong }) {
  const t = useTheme();
  const K = usePal();
  const group = t.ios ? t.iosTok.group : t.surface;
  const onBar = t.ios ? t.iosTok.onBlue : t.onAccent || group;
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: strong ? K.bar : blend(K.bar, 0.14, group), opacity: pressed ? 0.6 : 1 })}>
      <Text style={{ color: strong ? onBar : K.bar, fontSize: t.fs(strong ? 20 : 19) }}>{glyph}</Text>
    </Pressable>
  );
}

/**
 * Cards: the card numbers and other card details you want kept locked, and nothing else. A list, a page for one card (the number and the CVV
 * show only when you tap Show, and copy clears itself), add / edit, delete, and an encrypted export / import file. Opens with the phone's
 * fingerprint, face or PIN and locks again when you leave. No other tool reads these cards.
 */
export default function Cards({ navigation, route }) {
  const t = useTheme();
  const K = usePal();
  const { data } = useStore();
  const graceMin = vaultGraceMin(data.settings);
  const hideSec = hideSeconds(data.settings);
  const clipSec = clipSeconds(data.settings);
  const graceRef = useRef(graceMin);
  graceRef.current = graceMin;
  const leftAt = useRef(0);
  const external = useRef(false);                   // the file picker / share sheet is open: leaving the app for it is not a reason to lock
  const [unlocked, setUnlocked] = useState(false);
  const [checking, setChecking] = useState(false);
  const [unprotected, setUnprotected] = useState(false);
  const [note, setNote] = useState('');
  const [waitUntil, setWaitUntil] = useState(0);        // after wrong unlocks: the time the next try may be made
  const [, setTick] = useState(0);
  const [secOpen, setSecOpen] = useState(false);
  const [cards, setCards] = useState([]);
  const [query, setQuery] = useState('');
  const [detail, setDetail] = useState(null);       // card id
  const [form, setForm] = useState(null);           // the add / edit sheet
  const [saving, setSaving] = useState(false);
  const [dayPick, setDayPick] = useState(null);       // { scope: 'form' | 'card', key: 'statementDay' | 'dueDay' }: the day-of-month chooser
  const [whichOpen, setWhichOpen] = useState(false);   // 'Which card to use'
  const [shown, setShown] = useState({});           // card id -> { num, cvv } revealed
  const [copied, setCopied] = useState(null);
  const [toast, setToast] = useState(null);           // { id, text }: the note that slides up after a copy
  const [celebrate, setCelebrate] = useState(false);  // the lock has opened: the tick is drawn before the list takes over
  const [relocked, setRelocked] = useState(false);     // the app locked itself: "Locked again"
  const [shakeKey, setShakeKey] = useState(0);         // changes after a wrong unlock (a gentle shake)
  const [leaving, setLeaving] = useState(null);        // card id sliding out after a delete
  const [expandedId, setExpandedId] = useState(null);   // iOS look: the face that is open in the Wallet stack
  const [kind, setKind] = useState('all');              // iOS look: the chips All / Credit / Debit
  const [scrolling, setScrolling] = useState(false);    // the page is being scrolled (the stack's breathing waits)
  const scrollY = useRef(new Animated.Value(0)).current;
  const times = useCardsTimes();
  const timesRef = useRef(times);
  timesRef.current = times;
  const unlockedRef = useRef(false);
  const rowsPlay = useRef(false);                       // the list slides in one by one right after an unlock
  const seqTimer = useRef(null);
  const relockTimer = useRef(null);
  const delRef = useRef(null);
  const [exp, setExp] = useState(null);
  const [imp, setImp] = useState(null);
  const [busy, setBusy] = useState(null);
  // Cards in the app backups (src/cardsBackup.js): is a cards backup password set, cards from a restored backup waiting, the sheets.
  const [hasBackupPass, setHasBackupPass] = useState(false);
  const [waitingCards, setWaitingCards] = useState(null);
  const [bpass, setBpass] = useState(null);    // { pass, confirm, show }: set or change the cards backup password
  const [rpass, setRpass] = useState(null);    // { pass, show }: open the cards waiting from a backup
  const refreshBackup = useCallback(async () => { setHasBackupPass(!!(await getCardsBackupPass())); setWaitingCards(await pendingCards()); }, []);
  useEffect(() => { refreshBackup(); }, [refreshBackup]);
  const copiedTimer = useRef(null);
  // (no secure-screen call: Cards open without a lock)   // screenshots, recordings and the recent-apps picture are blank here (Security can switch it off)
  const wanted = useRef(null);
  const [wantTick, setWantTick] = useState(0);
  useOpenParam(route, navigation, (id) => { wanted.current = id; setWantTick((n) => n + 1); });

  const reload = useCallback(async () => {
    try { const l = await loadCards(); setCards(l); return l; }
    catch (e) { alertTr('Could not read your saved cards', e?.message || 'Try again in a moment.'); return null; }
  }, []);

  // Cards open straight away: no fingerprint, face or PIN is asked (the phone's lock prompt crashed the app on some phones).
  const unlock = useCallback(async () => {
    setRelocked(false); setNote(''); setWaitUntil(0);
    const l = await reload();
    if (l) setUnlocked(true);
  }, [reload]);

  // A wait after wrong unlocks is kept across restarts: read it when the screen opens and count it down on the locked page.
  useEffect(() => {
    if (waitUntil <= Date.now()) return undefined;
    const id = setInterval(() => { if (Date.now() >= waitUntil) { setWaitUntil(0); clearInterval(id); } setTick((n) => n + 1); }, 1000);
    return () => clearInterval(id);
  }, [waitUntil]);

  useEffect(() => { unlock(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const lockNow = useCallback(() => {
    // Cards no longer lock: nothing to do when the app is left or idle.
    setToast(null); setLeaving(null);
    setUnlocked(false); setCards([]); setShown({}); setExpandedId(null); setDetail(null); setForm(null); setExp(null); setImp(null); setCopied(null); setSecOpen(false); setDayPick(null); setWhichOpen(false);
  }, []);
  unlockedRef.current = unlocked;
  useEffect(() => () => { clearTimeout(seqTimer.current); clearTimeout(relockTimer.current); clearTimeout(delRef.current); }, []);
  useEffect(() => { if (!unlocked) return undefined; const id = setTimeout(() => { rowsPlay.current = false; }, 2500); return () => clearTimeout(id); }, [unlocked]);
  // Locks itself after no touch (30 s unless chosen otherwise) and hides a shown number or CVV after a few seconds.
  const idle = useIdleLock({ unlocked, onLock: lockNow, idleSec: idleSeconds(data.settings), hold: () => external.current });
  const anyShown = Object.values(shown).some((v) => v && (v.num || v.cvv));
  useAutoHide({ any: anyShown, shownKey: JSON.stringify(shown), hideSec, hide: () => setShown({}) });

  // Back to the lock when the app leaves the screen, at once or after the grace time chosen in Settings (as the Password Manager does).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        const was = leftAt.current;
        leftAt.current = 0;
        if (locksAfterAbsence(was, Date.now(), graceRef.current, false)) lockNow();
        return;
      }
      if (external.current) return;
      if (locksOnLeaving(graceRef.current)) { lockNow(); return; }
      if (!leftAt.current) leftAt.current = Date.now();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => () => clearTimeout(copiedTimer.current), []);
  // the open face goes back when the search or the filter no longer shows it
  useEffect(() => { if (expandedId && !walletFilter(filterCards(cards, query), kind).some((c) => c.id === expandedId)) setExpandedId(null); }, [cards, query, kind, expandedId]);
  useEffect(() => {
    if (unlocked && wanted.current && cards.some((c) => c.id === wanted.current)) { setDetail(wanted.current); wanted.current = null; }
  }, [unlocked, cards, wantTick]);

  const copy = async (text, what, key) => {
    try {
      idle.bump();
      await copyCleared(text, clipSec * 1000);      // the phone clears the clipboard itself where this build can (src/vaultDevice.js)
      try { Vibration.vibrate(15); } catch { /* no vibrator */ }
      setCopied({ key, what, at: Date.now() });
      setToast({ id: Date.now(), text: trf('✓ {what} copied. Cleared in {n} seconds.', { what: tr(what), n: clipSec }) });
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(null), clipSec * 1000);
    } catch (e) { quiet('Cards')(e); alertTr('Could not copy'); }
  };
  const toggleShown = (id, k) => setShown((s) => ({ ...s, [id]: { ...(s[id] || {}), [k]: !(s[id] || {})[k] } }));
  // The Wallet stack (iOS look): a first tap opens a face, a second tap (or Open) the card page, a tap elsewhere puts it back.
  const bumpRef = useRef(idle.bump);
  bumpRef.current = idle.bump;
  const onWalletTap = useCallback((id) => {
    bumpRef.current();
    const r = nextTap(expandedId, id);
    if (r.open) { setDetail(id); return; }
    springExpand();
    setExpandedId(id);
    setShown({});
  }, [expandedId]);
  const onWalletCollapse = useCallback(() => { if (expandedId != null) { springExpand(); setExpandedId(null); setShown({}); } }, [expandedId]);
  const onWalletOpen = useCallback((id) => { bumpRef.current(); setDetail(id); }, []);
  const onWalletNum = useCallback((id) => { bumpRef.current(); toggleShown(id, 'num'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const onWalletCopy = useCallback((c, what) => (what === 'cvv' ? copy(c.cvv, 'CVV', `${c.id}:cvv`) : copy(c.number, 'Card number', `${c.id}:num`)), [clipSec]); // eslint-disable-line react-hooks/exhaustive-deps
  const onWalletDay = useCallback((c, key) => { bumpRef.current(); setDayPick({ scope: 'card', key, id: c.id }); }, []);
  // "Which card to use", right on the list: the credit card with the most days before the money is due is marked for today.
  const plan = useMemo(() => rankCards(cards, new Date()), [cards, unlocked]); // eslint-disable-line react-hooks/exhaustive-deps
  const pills = useMemo(() => {
    const out = {};
    const top = new Set(topCards(plan.ranked).map((x) => x.card.id));   // every card tied for the most days is marked
    plan.ranked.forEach((x) => { const best = top.has(x.card.id); out[x.card.id] = { best, text: best ? trf('Use today · {n} days', { n: x.days }) : trf('{n} days', { n: x.days }) }; });
    return out;
  }, [plan]);
  // No card opens by itself: the stack stays closed until you tap a face.
  const onWalletGone = useCallback((id) => finishDelete(id), []); // eslint-disable-line react-hooks/exhaustive-deps

  // A bill day chosen: in the add / edit form it is part of the form; on a card's page it is saved on that card at once.
  const pickDay = async (n) => {
    const pick = dayPick;
    setDayPick(null);
    if (!pick) return;
    if (pick.scope === 'form') { setForm((f) => ({ ...f, [pick.key]: n })); return; }
    const card = cards.find((c) => c.id === (pick.id || detail));
    if (!card) return;
    try { await saveCard({ ...card, [pick.key]: n }); await reload(); } catch (e) { alertTr('Could not save', e?.message || 'Try again'); }
  };
  const startAdd = () => setForm({ ...BLANK });
  const startEdit = (c) => setForm({ ...BLANK, ...c });
  const setF = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const doSave = async () => {
    if (saving) return;
    const prev = form.id ? cards.find((c) => c.id === form.id) : null;
    const problem = checkCard(form, new Date(), prev);
    if (problem) return alertTr(problem);
    const same = findSameNumber(cards, form.number, form.id);
    if (same) return alertTr('Already saved', trf('{card} already has this number. Edit that one instead.', { card: cardLabel(same) }));
    setSaving(true);
    try {
      const saved = await saveCard(form);
      await reload();
      setForm(null); setDetail(saved.id);
    } catch (e) { alertTr('Could not save', e?.message || 'Try again'); } finally { setSaving(false); }
  };
  // The card slides out of the list, then it is removed (at once when the phone asks for reduced motion).
  const finishDelete = async (id) => {
    if (delRef.current === null) return;
    clearTimeout(delRef.current); delRef.current = null;
    try { await deleteCard(id); } catch (e) { alertTr('Could not delete', e?.message || 'Try again'); }
    setLeaving(null);
    await reload();
  };
  const doDelete = (c) => alertTr('Delete this card?', `${cardLabel(c)}. ${tr('Its details are removed from this phone.')}`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => {
      setDetail(null);
      setLeaving(c.id);
      delRef.current = setTimeout(() => finishDelete(c.id), (timesRef.current.outMs || 0) + 500);   // a safety net if the row never reports it is gone
    } },
  ]);

  /* ---------- encrypted export / import ---------- */
  const progress = (what) => (p) => setBusy({ what, pct: Math.round(p * 100) });
  const doExport = async () => {
    if (busy) return;
    const problem = checkPassphrase(exp.pass);
    if (problem) return alertTr(problem);
    if (exp.pass !== exp.confirm) return alertTr('The two passphrases are different');
    setBusy({ what: 'Encrypting', pct: 0 });
    external.current = true;
    try {
      await exportCards(cards, exp.pass, progress('Encrypting'));
      setExp(null);
      alertTr('Exported', 'Keep the file somewhere safe. Without the passphrase it cannot be opened, and nobody can recover the passphrase for you.');
    } catch (e) { alertTr('Could not export', e?.message || 'Try again'); } finally { external.current = false; setBusy(null); }
  };
  const startImport = async () => {
    if (busy) return;
    external.current = true;
    try { const text = await pickCardsFile(); if (text) setImp({ text, pass: '', show: false }); }
    catch (e) { alertTr('Could not use that file', e?.message || 'Try another file'); } finally { external.current = false; }
  };
  const doImport = async () => {
    if (busy || !imp.pass) return;
    setBusy({ what: 'Opening', pct: 0 });
    const stats = { saved: 0, skipped: 0 };
    let failure = null;
    try {
      const incoming = await openCardsFile(imp.text, imp.pass, progress('Opening'));
      await importCards(cards, incoming, new Date(), stats);
    } catch (e) { failure = e; } finally {
      await reload();
      if (stats.saved || !failure) setImp(null);
      setBusy(null);
    }
    if (failure) alertTr('Could not import', stats.saved ? trf('{n} added before it stopped. {msg}', { n: stats.saved, msg: failure?.message || tr('Try again') }) : (failure?.message || 'Try again'));
    else alertTr('Imported', trf(stats.skipped ? '{n} added, {old} already saved (left as they are).' : '{n} added.', { n: stats.saved, old: stats.skipped }));
  };

  const saveBackupPass = async () => {
    const problem = passwordProblem(bpass.pass, bpass.confirm);
    if (problem) return alertTr(problem);
    try { await setCardsBackupPass(bpass.pass); } catch (e) { return alertTr('Could not save', e?.message || 'Try again'); }
    setBpass(null);
    await refreshBackup();
    return alertTr('Cards will be in your backups', 'From the next backup on, your cards go in it, locked with this password. Write the password down somewhere safe: a new phone needs it to bring the cards back, and nobody can recover it for you.');
  };
  const turnOffBackup = () => alertTr('Stop putting cards in backups?', 'New backups will not have your cards. Backups made before keep them, locked with the old password.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Stop', style: 'destructive', onPress: async () => { await clearCardsBackupPass().catch(() => {}); setBpass(null); await refreshBackup(); } },
  ]);
  const restoreWaiting = async () => {
    if (busy || !rpass.pass) return;
    setBusy({ what: 'Opening', pct: 0 });
    try {
      const r = await openPendingCards(rpass.pass);
      setRpass(null);
      await reload(); await refreshBackup();
      alertTr('Cards restored', trf(r.skipped ? '{n} added, {old} already saved (left as they are).' : '{n} added.', { n: r.added, old: r.skipped }));
    } catch (e) { alertTr('Could not open them', /Wrong passphrase/.test(String(e?.message)) ? tr('That is not the cards backup password, or the backup is damaged.') : (e?.message || tr('Try again'))); } finally { setBusy(null); }
  };
  const skipWaiting = () => alertTr('Leave these cards out?', 'They will not be added. The backup file still has them if you restore it again.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Leave out', style: 'destructive', onPress: async () => { await dropPendingCards().catch(() => {}); setRpass(null); await refreshBackup(); } },
  ]);

  useScreenActions({ primary: unlocked ? { label: '＋ Add card', onPress: startAdd } : null });

  /* ---------- the locked page ---------- */
  if (!unlocked) {
    const waiting = waitUntil > Date.now();
    return (
      <Screen scroll={false}>
        {!t.ios && <PageHeader kicker="Tools" title="Cards" />}
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <FadeInUp style={{ alignItems: 'center' }}>
            <View style={{ marginBottom: 16 }}>
              <LockCircle phase={lockPhase({ celebrating: celebrate, checking, relocked })} shakeKey={shakeKey} size={112}
                bg={blend(t.ios ? t.iosTok.blue : K.bar, 0.14, t.bg)} lockColor={t.ios ? t.iosTok.blue : K.bar} okColor={K.green}
                onPress={unlock} disabled={checking || waiting || celebrate} label={tr('Unlock')} />
            </View>
            <Text style={{ color: celebrate ? K.green : K.text, fontSize: t.fs(20), fontWeight: '700', marginBottom: 6 }}>{tr(celebrate ? 'Unlocked' : relocked ? 'Locked again' : 'Cards are locked')}</Text>
            {celebrate ? null : unprotected ? (
              <Text style={{ color: K.red, fontSize: t.fs(14), textAlign: 'center', marginBottom: 22 }}>{tr(CARDS_UNPROTECTED_MESSAGE)}</Text>
            ) : waiting ? (
              <Text style={{ color: K.red, fontSize: t.fs(14), textAlign: 'center', marginBottom: 22 }}>{trf('Too many wrong tries. Try again in {t}.', { t: waitText(waitUntil - Date.now()) })}</Text>
            ) : note ? (
              <Text accessibilityLiveRegion="polite" style={{ color: K.red, fontSize: t.fs(14), textAlign: 'center', marginBottom: 22 }}>{tr(note)}</Text>
            ) : (
              <Text style={{ color: K.dim, fontSize: t.fs(14), textAlign: 'center', marginBottom: 22 }}>
                {tr('Use your fingerprint, face or phone PIN to open them.')}
                {`\n\n${graceMin ? trf('They lock again when you come back after {n} minutes away.', { n: graceMin }) : tr('They lock again as soon as you leave the app.')}`}
              </Text>
            )}
            {!celebrate && <MBtn title={checking ? 'Checking…' : unprotected ? 'Try again' : 'Unlock'} onPress={unlock} disabled={checking || waiting} style={{ minWidth: 200, paddingVertical: 14 }} />}
            {!celebrate && (
              <Pressable onPress={() => setSecOpen(true)} accessibilityRole="button" hitSlop={10} style={{ marginTop: 14, minHeight: 44, justifyContent: 'center' }}>
                <Text style={{ color: t.ios ? t.iosTok.blue : K.bar, fontSize: t.fs(16) }}>{tr('Security')}</Text>
              </Pressable>
            )}
          </FadeInUp>
        </View>
        <SecurityPage visible={secOpen} onClose={() => setSecOpen(false)} tool="cards" getPassphrase={getPassphrase} />
      </Screen>
    );
  }

  const list = filterCards(cards, query);
  const kinds = walletKinds(list);                       // iOS look: the chip counts follow the search
  const stackList = walletFilter(walletOrder(list, plan.ranked), kind);   // by days only: the most days first
  const open = detail ? cards.find((c) => c.id === detail) : null;
  const warnings = form ? cardWarnings(form) : [];
  const sh = open ? (shown[open.id] || {}) : {};
  // One white block per detail: a small grey label above, the value below, and only round Show / Copy buttons on the right.
  const group = t.ios ? t.iosTok.group : t.surface;
  const block = (label, text, key, opts = {}) => (
    <View key={key} style={{ flex: opts.half ? 1 : undefined, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: group, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 10 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: K.dim, fontSize: t.fs(12.5), marginBottom: 2 }}>{tr(label)}</Text>
        {opts.hide
          ? <FlipText text={text} revealed={!!opts.revealed} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: K.text, fontSize: t.fs(19), fontWeight: '600' }} />
          : <Text numberOfLines={opts.lines || 1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: opts.blue ? K.bar : K.text, fontSize: t.fs(opts.small ? 16 : 19), fontWeight: opts.small ? '400' : '600' }}>{text}</Text>}
      </View>
      {opts.hide && <RoundBtn glyph={opts.revealed ? '🙈' : '👁'} label={`${tr(opts.revealed ? 'Hide' : 'Show')} ${tr(label)}`} onPress={() => toggleShown(open.id, key)} />}
      {!!opts.copy && <CopyBtn label={`${tr('Copy')} ${tr(label)}`} active={copied?.key === `${open.id}:${key}`} at={copied?.at} countMs={clipSec * 1000} onPress={() => copy(opts.copy, label, `${open.id}:${key}`)} />}
    </View>
  );

  return (
    <View style={{ flex: 1 }} {...idle.touchProps}>
    <IosPage onScrollY={(y) => scrollY.setValue(y)} onScrollBegin={() => setScrolling(true)} onScrollEnd={() => setScrolling(false)}>
      {cards.length === 0 && <Small style={{ marginBottom: 12 }}>{tr('Add a card to keep its number, expiry and CVV locked on this phone. Nothing here is shared with any other tool.')}</Small>}
      {(() => {
        const next = dueSoonCards(data)[0];
        if (!next || next.days > 30 || cards.length === 0) return null;
        const when = next.days < 0 ? 'Overdue' : next.days === 0 ? 'Due today' : next.days === 1 ? 'Due tomorrow' : `Due in ${next.days} days`;
        const warm = next.days <= 3;
        return (
          <View style={{ borderRadius: 16, padding: 14, marginBottom: 12, backgroundColor: blend(warm ? t.iosTok.orange || t.iosTok.blue : t.iosTok.blue, 0.12, t.bg), flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: K.dim, fontSize: t.fs(11), fontWeight: '700' }}>{tr('NEXT BILL')}</Text>
              <Text numberOfLines={1} style={{ color: K.text, fontSize: t.fs(15), fontWeight: '700' }}>{next.name}</Text>
              <Text style={{ color: K.dim, fontSize: t.fs(12) }}>{`${tr(when)} · ₹${Math.round(next.amount).toLocaleString('en-IN')}`}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`${tr('Pay')} ${next.name}`} hitSlop={6}
              onPress={() => navigation.navigate('AddTransaction', { prefill: { type: 'transfer', toAccount: next.id, amount: next.amount, billPay: true, party: `${next.name} bill` } })}
              style={{ height: 34, borderRadius: 17, paddingHorizontal: 18, backgroundColor: t.iosTok.blue, justifyContent: 'center' }}>
              <Text style={{ color: t.iosTok.onBlue || K.white || '#fff', fontSize: t.fs(14), fontWeight: '700' }}>{tr('Pay now')}</Text>
            </Pressable>
          </View>
        );
      })()}
      {stackList.length > 0 && (
        <WalletStack cards={stackList} expandedId={expandedId} onTap={onWalletTap} onOpen={onWalletOpen} onCollapse={onWalletCollapse}
          revealNum={!!(expandedId && (shown[expandedId] || {}).num)} onToggleNum={onWalletNum} onCopyNum={onWalletCopy} onPickDay={onWalletDay} pills={pills}
          copied={copied} firstPlay={rowsPlay.current} scrollY={scrollY} scrolling={scrolling} leavingId={leaving} onGone={onWalletGone} />
      )}
      {cards.length > 0 && stackList.length === 0 && <Small style={{ marginHorizontal: 6, marginBottom: 12 }}>{tr('No match.')}</Small>}
      {cards.length > 0 && <View style={{ marginBottom: 10 }}><IosSearchBar value={query} onChange={setQuery} count={list.length} placeholder="Search bank or last four digits" /></View>}
      {cards.length > 0 && (
        <>
          <ChipRow style={{ marginBottom: 6 }}>
            {[['all', 'All'], ['credit', 'Credit'], ['debit', 'Debit']].map(([k, label]) => (
              <Chip key={k} label={[tr(label), ` ${kinds[k]}`]} accessibilityLabel={`${tr(label)}, ${kinds[k]}`} selected={kind === k} onPress={() => { springExpand(); setKind(k); setExpandedId(null); }} />
            ))}
          </ChipRow>
          {cards.some((c) => c.type === 'credit') && (
            <IosGroup style={{ marginBottom: 12 }}>
              {plan.ranked.length > 1 && (() => { const tops = topCards(plan.ranked); const one = tops.length === 1; return <IosRow title={trf('Use {card} today', { card: bankNames(tops) })} subtitle={one ? trf('{n} days before the money is due (pay by {due})', { n: tops[0].days, due: fmtDay(tops[0].due) }) : trf('{n} days before the money is due, the same for each', { n: tops[0].days })} icon="💡" tint="green" onPress={() => onWalletTap(tops[0].card.id)} />; })()}
              <IosRow title="Which card to use" subtitle="Compare your credit cards by the days before the money is due" onPress={() => setWhichOpen(true)} chevron />
            </IosGroup>
          )}
        </>
      )}
      {!!waitingCards && (
        <IosGroup style={{ marginBottom: 12 }}>
          <IosRow title={trf(waitingCards.count === 1 ? '{n} card from your backup is waiting' : '{n} cards from your backup are waiting', { n: waitingCards.count })}
            subtitle="Enter your cards backup password to bring them back" onPress={() => setRpass({ pass: '', show: false })} chevron />
        </IosGroup>
      )}
      <IosGroup>
        <IosRow title="Security" subtitle="Lock, protection and backup" onPress={() => setSecOpen(true)} chevron />
        <IosRow title="Cards in backups" subtitle={cardsBackupLine(hasBackupPass, cards.length)} onPress={() => setBpass({ pass: '', confirm: '', show: false })} chevron />
      </IosGroup>
      <Small style={{ marginHorizontal: 6, marginBottom: 12 }}>{tr('🔒 Locked when you leave the app. Numbers never show in this list.')}</Small>

      <Sheet visible={!!open} onClose={() => setDetail(null)} title={open ? cardLabel(open) : ''} full footer={toast ? <CopyToast key={toast.id} text={toast.text} onGone={() => setToast(null)} /> : undefined}>
        {!!open && (
          <View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
              {[open.bank, tr(typeWord(open.type)), open.network].filter(Boolean).map((x) => (
                <Text key={x} numberOfLines={1} style={{ color: K.text, fontSize: t.fs(12), backgroundColor: K.fill, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3, marginRight: 6, overflow: 'hidden' }}>{x}</Text>
              ))}
            </View>
            <BillDates card={open} onStatement={() => setDayPick({ scope: 'card', key: 'statementDay' })} onDue={() => setDayPick({ scope: 'card', key: 'dueDay' })} />
            {block('Card number', sh.num ? groupNumber(open.number) : maskNumber(open.number), 'num', { hide: true, revealed: !!sh.num, copy: open.number })}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {!!open.expiry && block('Expires', open.expiry, 'exp', { half: true, copy: open.expiry })}
              {block('CVV', sh.cvv ? (open.cvv || '—') : (open.cvv ? '•'.repeat(open.cvv.length) : '—'), 'cvv', { half: true, hide: !!open.cvv, revealed: !!sh.cvv, copy: open.cvv || '' })}
            </View>
            {!!open.name && block('Name on card', open.name, 'name', { copy: open.name })}
            {!!open.helpline && block('Helpline', open.helpline, 'help', { copy: open.helpline, blue: true })}
            {!!open.link && block('Website', open.link, 'link', { copy: open.link, blue: true, small: true })}
            {!!open.notes && block('Notes', open.notes, 'notes', { copy: open.notes, small: true, lines: 4 })}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
              <Pressable onPress={() => startEdit(open)} accessibilityRole="button" accessibilityLabel={tr('Edit')} style={({ pressed }) => ({ flex: 1, minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: group, opacity: pressed ? 0.6 : 1 })}><Text style={{ color: K.bar, fontSize: t.fs(17), fontWeight: '600' }}>{tr('Edit')}</Text></Pressable>
              <Pressable onPress={() => doDelete(open)} accessibilityRole="button" accessibilityLabel={tr('Delete card')} style={({ pressed }) => ({ flex: 1, minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: group, opacity: pressed ? 0.6 : 1 })}><Text style={{ color: K.red, fontSize: t.fs(17), fontWeight: '600' }}>{tr('Delete')}</Text></Pressable>
            </View>
            <Small style={{ marginTop: 10 }}>{trf('Shown values hide after {h} seconds. Copied text is cleared after {n} seconds.', { h: hideSec, n: clipSec })}</Small>
          </View>
        )}
      </Sheet>

      <Sheet visible={!!form} onClose={() => !saving && setForm(null)} title={form?.id ? 'Edit card' : 'New card'} dismissable={!saving} full>
        {!!form && (
          <View>
            <Field label="Bank" value={form.bank} onChangeText={setF('bank')} autoCapitalize="words" />
            <Chips label="Type" options={['Debit', 'Credit']} value={form.type === 'credit' ? 'Credit' : 'Debit'} onChange={(v) => setF('type')(v === 'Credit' ? 'credit' : 'debit')} />
            <Field label="Card number" value={groupNumber(form.number)} onChangeText={(v) => setForm((f) => ({ ...f, number: v.replace(/\D/g, '').slice(0, 19), network: f.network && f.network !== 'Other' ? f.network : (detectNetwork(v) || f.network) }))} keyboardType="number-pad" live />
            <Chips label="Network" options={NETWORKS} value={form.network || detectNetwork(form.number) || 'Other'} onChange={setF('network')} />
            <Field label="Name on card" value={form.name} onChangeText={setF('name')} autoCapitalize="characters" />
            <Field label="Expiry (MM/YY)" value={form.expiry} onChangeText={(v) => setF('expiry')(typingExpiry(v))} keyboardType="number-pad" live />
            <Field label="CVV (optional)" value={form.cvv} onChangeText={(v) => setF('cvv')(v.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" secureTextEntry />
            <Field label="Helpline (optional)" value={form.helpline} onChangeText={setF('helpline')} keyboardType="phone-pad" />
            <Field label="Website (optional)" value={form.link} onChangeText={setF('link')} autoCapitalize="none" autoCorrect={false} />
            {form.type === 'credit' && (
              <IosGroup title="Bill dates (credit cards, optional)" footer="Only the day numbers are saved, inside the locked Cards storage. No reminders, no link to Expenses.">
                <IosRow title="Statement day each month" value={dayWord(form.statementDay)} onPress={() => setDayPick({ scope: 'form', key: 'statementDay' })} chevron />
                <IosRow title="Due day each month" value={dayWord(form.dueDay)} onPress={() => setDayPick({ scope: 'form', key: 'dueDay' })} chevron />
              </IosGroup>
            )}
            <Field label="Notes (optional)" value={form.notes} onChangeText={setF('notes')} multiline />
            {warnings.map((w) => <Small key={w} style={{ marginBottom: 8 }}>{tr(w)}</Small>)}
            <Btn title={saving ? 'Saving…' : 'Save'} onPress={doSave} disabled={saving} style={{ marginTop: 6 }} />
          </View>
        )}
      </Sheet>

      <DayPick visible={!!dayPick} onClose={() => setDayPick(null)} title={dayPick?.key === 'dueDay' ? 'Due day each month' : 'Statement day each month'}
        value={dayPick ? (dayPick.scope === 'form' ? form?.[dayPick.key] : cards.find((c) => c.id === (dayPick.id || detail))?.[dayPick.key]) || 0 : 0} onPick={pickDay} />
      <Which visible={whichOpen} onClose={() => setWhichOpen(false)} cards={cards} onOpenCard={(id) => { setWhichOpen(false); if (id) setDetail(id); }} />

      <Sheet visible={!!exp} onClose={() => !busy && setExp(null)} title="Export encrypted file" dismissable={!busy} full>
        {!!exp && (
          <View>
            <Small style={{ marginBottom: 12 }}>{trf('Choose a passphrase of at least {n} characters, longer is better. You will need it to open the file, and it cannot be recovered if you forget it.', { n: MIN_PASSPHRASE })}</Small>
            <Field label="Passphrase" value={exp.pass} onChangeText={(v) => setExp({ ...exp, pass: v })} secureTextEntry={!exp.show} autoCapitalize="none" autoCorrect={false} />
            <Field label="Passphrase again" value={exp.confirm} onChangeText={(v) => setExp({ ...exp, confirm: v })} secureTextEntry={!exp.show} autoCapitalize="none" autoCorrect={false} />
            <Btn title={exp.show ? 'Hide passphrase' : 'Show passphrase'} kind="soft" onPress={() => setExp({ ...exp, show: !exp.show })} style={{ marginBottom: 14 }} />
            <Btn title={busy ? `${tr(busy.what)}… ${busy.pct}%` : 'Export'} onPress={doExport} disabled={!!busy} />
          </View>
        )}
      </Sheet>
      <Sheet visible={!!imp} onClose={() => !busy && setImp(null)} title="Import encrypted file" dismissable={!busy} full>
        {!!imp && (
          <View>
            <Small style={{ marginBottom: 12 }}>Enter the passphrase this file was exported with. Cards you already have (same number) are left as they are; the rest are added.</Small>
            <Field label="Passphrase" value={imp.pass} onChangeText={(v) => setImp({ ...imp, pass: v })} secureTextEntry={!imp.show} autoCapitalize="none" autoCorrect={false} />
            <Btn title={imp.show ? 'Hide passphrase' : 'Show passphrase'} kind="soft" onPress={() => setImp({ ...imp, show: !imp.show })} style={{ marginBottom: 14 }} />
            <Btn title={busy ? `${tr(busy.what)}… ${busy.pct}%` : 'Import'} onPress={doImport} disabled={!!busy || !imp.pass} />
          </View>
        )}
      </Sheet>
      <Sheet visible={!!bpass} onClose={() => setBpass(null)} title="Cards in backups" full>
        {!!bpass && (
          <View>
            <Small style={{ marginBottom: 12 }}>{trf('Your app backups go to a folder or Google Drive as a normal file, so card numbers and CVVs never go in readable. They go in locked with this password (at least {n} characters). This phone remembers it, so every backup includes your cards without asking. A new phone asks for it once.', { n: CARDS_PASS_MIN })}</Small>
            {hasBackupPass && <Small style={{ marginBottom: 12, fontWeight: '600' }}>{tr('A password is set. Type a new one to change it: backups made from now on use the new one.')}</Small>}
            <Field label="Cards backup password" value={bpass.pass} onChangeText={(v) => setBpass({ ...bpass, pass: v })} secureTextEntry={!bpass.show} autoCapitalize="none" autoCorrect={false} />
            <Field label="Password again" value={bpass.confirm} onChangeText={(v) => setBpass({ ...bpass, confirm: v })} secureTextEntry={!bpass.show} autoCapitalize="none" autoCorrect={false} />
            <Btn title={bpass.show ? 'Hide password' : 'Show password'} kind="soft" onPress={() => setBpass({ ...bpass, show: !bpass.show })} style={{ marginBottom: 14 }} />
            <Btn title={hasBackupPass ? 'Change password' : 'Save password'} onPress={saveBackupPass} disabled={!bpass.pass} />
            {hasBackupPass && <Btn title="Stop putting cards in backups" kind="soft" onPress={turnOffBackup} style={{ marginTop: 10 }} />}
          </View>
        )}
      </Sheet>
      <Sheet visible={!!rpass} onClose={() => !busy && setRpass(null)} title="Cards from your backup" dismissable={!busy} full>
        {!!rpass && (
          <View>
            <Small style={{ marginBottom: 12 }}>{tr('Enter the cards backup password you set on your old phone. Cards you already have (same number) are left as they are; the rest are added, and this phone keeps the password for its own backups.')}</Small>
            <Field label="Cards backup password" value={rpass.pass} onChangeText={(v) => setRpass({ ...rpass, pass: v })} secureTextEntry={!rpass.show} autoCapitalize="none" autoCorrect={false} />
            <Btn title={rpass.show ? 'Hide password' : 'Show password'} kind="soft" onPress={() => setRpass({ ...rpass, show: !rpass.show })} style={{ marginBottom: 14 }} />
            <Btn title={busy ? `${tr(busy.what)}… ${busy.pct}%` : 'Restore cards'} onPress={restoreWaiting} disabled={!!busy || !rpass.pass} />
            <Btn title="Leave them out" kind="soft" onPress={skipWaiting} disabled={!!busy} style={{ marginTop: 10 }} />
          </View>
        )}
      </Sheet>
      <SecurityPage visible={secOpen} onClose={() => setSecOpen(false)} tool="cards" getPassphrase={getPassphrase}
        extra={(
          <>
            <IosRow title="Export encrypted file" onPress={() => { setSecOpen(false); setExp({ pass: '', confirm: '', show: false }); }} chevron disabled={!cards.length} />
            <IosRow title="Import encrypted file" onPress={() => { setSecOpen(false); startImport(); }} chevron />
          </>
        )} />
      <View style={{ height: 84 }} />
    </IosPage>
    {/* The round + that adds a card (the bottom bar a tool sheet draws is not on this page, so the button is on the page itself). */}
    {!form && !detail && !exp && !imp && !secOpen && !bpass && !rpass && (
      <Pressable accessibilityRole="button" accessibilityLabel={tr('Add card')} onPress={startAdd} hitSlop={6}
        style={({ pressed }) => ({ position: 'absolute', right: 20, bottom: 28, width: 58, height: 58, borderRadius: 29, backgroundColor: t.iosTok.blue, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1, boxShadow: '0 6px 16px rgba(0,0,0,0.25)' })}>
        <Text style={{ color: t.iosTok.onBlue || '#fff', fontSize: t.fs(32), lineHeight: t.fs(34), fontWeight: '400' }}>+</Text>
      </Pressable>
    )}
    </View>
  );
}
