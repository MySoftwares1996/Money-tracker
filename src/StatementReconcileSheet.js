/**
 * Settings > Organise > Reconcile a statement (also Transactions > ⋯): check the PhonePe statement PDF against the entries.
 * Pick the PDF, choose once which account each bank account / card of the statement is ("Paid from"), and every line is shown as
 * Missing (tap to add it with its category, or Add / Add all: they wait in "Bank messages to review"), To check (matched under another
 * name or on another day), Matched, or the other way round Only in the app. The rules are src/statementReconcile.js, the PDF reading
 * src/pdfText.js and src/phonepeStatement.js; nothing leaves the phone.
 */
import React, { useMemo, useState } from 'react';
import { View, Text, ActivityIndicator, Pressable } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { Sheet } from './ui';
import { Btn } from './iosMoney';
import { IosGroup, IosRow } from './iosKit';
import { Chip, ChipRow } from './kit/Chip';
import { useUndo, UndoRow } from './kit/Undo';
import { useTheme } from './theme';
import { tr, trf } from './i18n';
import { inr } from './store';
import { pickDocument } from './pickDocument';
import { fromBase64 } from './vaultCrypto';
import { pdfTextAsync, PdfLockedError } from './pdfText';
import { parsePhonePeStatement, looksLikePhonePe } from './phonepeStatement';
import {
  reconcileStatement, applyReconcile, reconcileTotals, rowParty, statementSources, sourceAccounts, chooseSourceAccount, strayEntries,
  undoMoves, toCheck, entryFromRow, viaLabel,
} from './statementReconcile';
import { pageOf, nextLimit } from './pageCore';
import { quiet } from './errorLog';

const PAGE = 40;
const time = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const when = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const day = (ymd) => (ymd ? new Date(`${ymd}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const dayKey = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const dayTitle = (iso) => new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const isCash = (a) => a.kind === 'cash' || /^cash$/i.test(a.name || '');
const isCard = (a) => /credit/i.test(a.kind || '') || (/\bcard\b|\bcc\b/i.test(a.name || '') && !/debit/i.test(a.name || ''));

/** Items in groups by day, in their order: [{ key, title, items }]. */
function byDay(items, at) {
  const out = [];
  for (const it of items) {
    const k = dayKey(at(it));
    const last = out[out.length - 1];
    if (last && last.key === k) last.items.push(it); else out.push({ key: k, title: dayTitle(at(it)), items: [it] });
  }
  return out;
}

/** The PDF's bytes -> the statement, or { error } in words. `onPage(done, total)` follows the reading. */
export async function readStatement(bytes, onPage) {
  let text;
  try { text = await pdfTextAsync(bytes, { onPage }); } catch (e) {
    if (e instanceof PdfLockedError) return { error: 'This PDF has a password. In PhonePe, download the statement again without a password, then choose it here.' };
    return { error: 'This file could not be read as a PDF.' };
  }
  if (!looksLikePhonePe(text.pages)) return { error: 'This does not look like a PhonePe statement. In PhonePe: History > Download statement, then choose that PDF.' };
  const stmt = parsePhonePeStatement(text.pages);
  if (!stmt.rows.length) return { error: 'No transactions were found in this statement.' };
  return { stmt };
}

export default function StatementReconcileSheet({ visible, onClose, data, update, onOpenEntry, onAddOne, onReview }) {
  const t = useTheme();
  const k = t.iosTok;
  const orange = k.icons?.orange || k.red;
  const [state, setState] = useState({ step: 'start' });       // start | reading | error | done
  const [tab, setTab] = useState('missing');
  const [limit, setLimit] = useState(PAGE);
  const [openSrc, setOpenSrc] = useState(null);                 // the "Paid from" row whose chips are open ('' = none, null = the unchosen ones)
  const [srcOpen, setSrcOpen] = useState(false);                // the folded "Paid from" opened again
  const [justAdded, setJustAdded] = useState(0);
  const undo = useUndo();
  const txns = data.expenses?.txns;
  const accounts = data.expenses?.accounts;
  const stmt = state.stmt;
  const result = useMemo(() => (stmt ? reconcileStatement(stmt, txns || [], { accounts: accounts || [] }) : null), [stmt, txns, accounts]);
  const totals = useMemo(() => (result ? reconcileTotals(result, stmt.rows) : null), [result, stmt]);
  const checks = useMemo(() => (result ? toCheck(result) : []), [result]);
  // Where the statement's money came from (a bank account, a card used through UPI) and the account each one is in the app.
  const sources = useMemo(() => (stmt ? statementSources(stmt) : []), [stmt]);
  const stmtMap = data.settings?.stmtAccountMap;
  const accountFor = useMemo(() => (stmt ? sourceAccounts(stmt, accounts || [], stmtMap || {}) : {}), [stmt, accounts, stmtMap]);
  const live = (accounts || []).filter((a) => a && a.id && !isCash(a) && !a.archived);
  const accName = (id) => (accounts || []).find((a) => a.id === id)?.name || '';
  const unset = sources.filter((src) => !accountFor[src.via]);
  const strayTotal = sources.reduce((n, src) => n + (accountFor[src.via] ? strayEntries(txns, src.via, accountFor[src.via]).length : 0), 0);

  const showTab = (key) => { setTab(key); setLimit(PAGE); };

  // Choosing an account is remembered and moves the added entries still waiting for review. Undo puts back only those entries' account.
  const choose = (via, id) => {
    const moving = strayEntries(txns, via, id).length;          // counted now: the update below runs later
    let moves = [];
    update((db) => { const out = chooseSourceAccount(db, via, id); moves = out.moves; return out.db; });
    setOpenSrc(null);
    if (moving) undo.show(trf('{n} added entries moved to {acc}', { n: moving, acc: accName(id) }), { undo: () => update((db) => undoMoves(db, moves)) });
  };

  const pickPdf = async () => {
    try {
      const res = await pickDocument({ type: ['application/pdf'], copyToCacheDirectory: true, multiple: false });
      const asset = res && !res.canceled && res.assets && res.assets[0];
      if (!asset) return;
      setState({ step: 'reading', name: asset.name, done: 0, total: 0 });
      const b64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: 'base64' });
      const out = await readStatement(fromBase64(b64), (done, total) => setState((s) => (s.step === 'reading' ? { ...s, done, total } : s)));
      if (out.error) { setState({ step: 'error', error: out.error, name: asset.name }); return; }
      setState({ step: 'done', stmt: out.stmt, name: asset.name });
      setTab('missing'); setLimit(PAGE); setOpenSrc(null); setSrcOpen(false); setJustAdded(0);
    } catch (e) {
      quiet('reconcile')(e);
      setState({ step: 'error', error: 'The file could not be opened. Try choosing it again.' });
    }
  };

  // Adding a line also saves the UTR on the entries it matched, so the next statement finds them for sure. Undo takes the new ones away.
  const add = (rows, message) => {
    if (!result) return;
    let ids = [];
    update((db) => {
      const before = new Set((db.expenses?.txns || []).map((x) => x.id));
      const out = applyReconcile(db, result, { add: rows, accountFor });
      ids = (out.db.expenses?.txns || []).filter((x) => !before.has(x.id)).map((x) => x.id);
      return out.db;
    });
    setJustAdded((n) => n + rows.length);
    undo.show(message, { undo: () => { setJustAdded(0); update((db) => ({ ...db, expenses: { ...db.expenses, txns: (db.expenses?.txns || []).filter((x) => !ids.includes(x.id)) } })); } });
  };
  // A missing line opened in the entry form, filled in, to save with its category at once.
  const addWithForm = (r) => onAddOne && onAddOne(entryFromRow(r, { txns: txns || [], accounts: accounts || [], accountMap: data.settings?.smsAccountMap || {}, accountFor }));
  // Leaving (or choosing another statement) saves the UTR on the matched entries, so the next check of them is sure.
  const saveStamps = () => { if (result && result.matched.some((m) => !m.sure && !m.loose)) update((db) => applyReconcile(db, result).db); };
  const close = () => { saveStamps(); onClose(); };

  const missing = result ? result.missing : [];
  const plus = (dir) => (dir === 'credit' ? '+' : '−');
  const tone = (dir) => (dir === 'credit' ? k.green : k.label);
  // The account a line goes on (the "Paid from" card names the source), or which source still needs one.
  const goesOn = (r) => (r.via ? (accountFor[r.via] ? `→ ${accName(accountFor[r.via])}` : `${viaLabel(r.via)} · ${tr('account not chosen')}`) : '');
  const matchNote = (m) => [m.loose ? tr('different name, check it') : '', m.days ? (m.days === 1 ? tr('saved a day apart') : trf('saved {n} days apart', { n: m.days })) : '', m.txn.needsReview ? tr('waiting for review') : ''].filter(Boolean);

  const list = tab === 'missing' ? missing : tab === 'check' ? checks : tab === 'matched' ? result?.matched || [] : result?.onlyApp || [];
  const page = pageOf(list, limit);
  const atOf = (it) => (tab === 'only' ? it.at : tab === 'missing' ? it.at : it.row.at);
  const groups = byDay(page.shown, atOf);
  const card = { backgroundColor: k.group, borderRadius: k.radius, borderWidth: k.dark ? 0 : 1, borderColor: k.sep };
  const inApp = result ? stmt.rows.length - missing.length : 0;

  const renderRow = (it) => {
    if (tab === 'missing') {
      return (
        <IosRow key={`${it.utr}-${it.line}`} compact title={rowParty(it)} value={`${plus(it.dir)}${inr(it.amount)}`} valueColor={tone(it.dir)}
          subtitle={[time(it.at), goesOn(it)].filter(Boolean).join(' · ')} subtitleColor={it.via && !accountFor[it.via] ? orange : undefined}
          onPress={onAddOne ? () => addWithForm(it) : undefined}
          a11y={{ label: `${rowParty(it)}, ${plus(it.dir)}${inr(it.amount)}, ${when(it.at)}. ${tr('Open to add it with a category')}` }}
          right={<Chip small tone="blue" label="Add" accessibilityLabel={`${tr('Add')} ${rowParty(it)} ${inr(it.amount)} ${tr('to review')}`} onPress={() => add([it], tr('Added to review'))} />} />
      );
    }
    if (tab === 'only') {
      return (
        <IosRow key={it.id} compact title={it.party || tr('Entry')} value={`${it.type === 'income' ? '+' : '−'}${inr(Math.abs(Number(it.amount) || 0))}`} valueColor={it.type === 'income' ? k.green : k.label}
          subtitle={[time(it.at), it.mode, accName(it.account), it.category].filter(Boolean).join(' · ')}
          onPress={onOpenEntry ? () => onOpenEntry(it) : undefined} />
      );
    }
    const note = matchNote(it);
    return (
      <IosRow key={`${it.row.utr}-${it.row.line}`} compact title={rowParty(it.row)} value={`${plus(it.row.dir)}${inr(it.row.amount)}`} valueColor={tone(it.row.dir)}
        subtitle={[...note, `${tr('in the app')}: ${it.txn.party || tr('Entry')}`, time(it.row.at)].join(' · ')}
        subtitleColor={it.days || it.loose ? orange : undefined}
        onPress={onOpenEntry ? () => onOpenEntry(it.txn) : undefined} />
    );
  };

  return (
    <Sheet visible={visible} onClose={close} title="Reconcile a statement" full>
      <View>
        <UndoRow undo={undo} />

        {state.step !== 'done' && (
          <>
            <Text style={{ color: k.label, fontSize: t.fs(15), marginBottom: 12 }}>
              {tr('Check your PhonePe statement against your entries: what is missing from the app, what is matched, and what is only in the app.')}
            </Text>
            <View style={[card, { padding: 14, marginBottom: 14, gap: 8 }]}>
              {['In PhonePe: History > Download statement.', 'Choose the dates and download the PDF.', 'Choose that PDF here. It is read on this phone only.'].map((s, i) => (
                <View key={s} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                  <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: k.blue, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: k.onBlue || '#fff', fontSize: t.fs(12), fontWeight: '700' }}>{i + 1}</Text>
                  </View>
                  <Text style={{ flex: 1, color: k.label, fontSize: t.fs(14) }}>{tr(s)}</Text>
                </View>
              ))}
            </View>
            {state.step === 'reading' ? (
              <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14 }}>
                <ActivityIndicator color={k.blue} />
                <Text style={{ color: k.label, fontSize: t.fs(14) }}>{state.total ? trf('Reading page {n} of {all}', { n: state.done, all: state.total }) : `${tr('Reading')} ${state.name || ''}`}</Text>
              </View>
            ) : (
              <Btn title="Choose the statement PDF" icon="download" onPress={pickPdf} />
            )}
            {state.step === 'error' && <Text accessibilityLiveRegion="polite" style={{ color: k.red, fontSize: t.fs(13.5), marginTop: 12 }}>{tr(state.error)}</Text>}
          </>
        )}

        {state.step === 'done' && result && (
          <>
            {/* Summary: how much of the statement is in the app. */}
            <View style={[card, { padding: 14, marginBottom: 10 }]}>
              <Text style={{ color: k.secondary, fontSize: t.fs(12) }}>{`PhonePe · ${day(result.period.from)} – ${day(result.period.to)}`}</Text>
              <Text style={{ color: k.label, fontSize: t.fs(17), fontWeight: '700', marginTop: 4 }}>
                {missing.length ? trf('{n} of {all} are in the app', { n: inApp, all: stmt.rows.length }) : trf('All {all} are in the app', { all: stmt.rows.length })}
              </Text>
              <View accessibilityElementsHidden importantForAccessibility="no" style={{ height: 6, borderRadius: 3, backgroundColor: k.fill, marginTop: 8, overflow: 'hidden' }}>
                <View style={{ width: `${Math.round((inApp / Math.max(1, stmt.rows.length)) * 100)}%`, height: 6, borderRadius: 3, backgroundColor: missing.length ? k.blue : k.green }} />
              </View>
              <Text style={{ color: k.secondary, fontSize: t.fs(13), marginTop: 8 }}>{`${tr('Paid')} ${inr(totals.out)} · ${tr('Received')} ${inr(totals.in)}`}</Text>
              {missing.length > 0 && (
                <Text style={{ color: k.secondary, fontSize: t.fs(13), marginTop: 2 }}>
                  {`${tr('Not in the app')}: ${inr(totals.missingOut)}${totals.missingIn ? ` · +${inr(totals.missingIn)}` : ''}`}
                </Text>
              )}
              {stmt.problems > 0 && <Text style={{ color: orange, fontSize: t.fs(12), marginTop: 4 }}>{trf('{n} lines could not be read and are left out.', { n: stmt.problems })}</Text>}
            </View>

            {/* Paid from: the account each bank account / card of the statement is in the app. Folds to one line once all are chosen. */}
            {sources.length > 0 && (unset.length || srcOpen || strayTotal ? (
              <View style={[card, { paddingHorizontal: 14, paddingVertical: 6, marginBottom: 10 }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: 6 }}>
                  <Text style={{ flex: 1, color: k.secondary, fontSize: t.fs(12) }}>{tr('Paid from')}</Text>
                  {!unset.length && !strayTotal && <Chip small label="Done" onPress={() => { setSrcOpen(false); setOpenSrc(''); }} />}
                </View>
                {unset.length > 0 && <Text style={{ color: orange, fontSize: t.fs(12), marginTop: 2 }}>{tr('Choose the account for each, so the entries you add go on it.')}</Text>}
                {sources.map((src, i) => {
                  const id = accountFor[src.via];
                  const open = openSrc === src.via || (!id && openSrc == null);
                  const stray = id ? strayEntries(txns, src.via, id).length : 0;
                  // A card's chips show your card accounts first, a bank account's the others first.
                  const order = live.slice().sort((a, b) => (isCard(b) === src.card) - (isCard(a) === src.card));
                  return (
                    <View key={src.via} style={{ borderTopWidth: i ? 0.5 : 0, borderTopColor: k.sep, paddingVertical: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text numberOfLines={1} style={{ color: k.label, fontSize: t.fs(14.5), fontWeight: '600' }}>{src.label}</Text>
                          <Text numberOfLines={1} style={{ color: k.secondary, fontSize: t.fs(12) }}>{`${trf('{n} payments', { n: src.count })}${src.out ? ` · ${inr(src.out)}` : ''}${src.in ? ` · +${inr(src.in)}` : ''}`}</Text>
                        </View>
                        {id ? <Chip small label={`${accName(id)} ▾`} accessibilityLabel={`${src.label}: ${accName(id)}. ${tr('Change')}`} onPress={() => setOpenSrc(openSrc === src.via ? '' : src.via)} />
                          : <Text style={{ color: orange, fontSize: t.fs(12.5) }}>{tr('Not chosen')}</Text>}
                      </View>
                      {stray > 0 && (
                        <ChipRow wrap style={{ marginTop: 6 }}>
                          <Chip small tone="blue" label={trf('Move {n} added entries here', { n: stray })} accessibilityLabel={trf('Move {n} added entries to {acc}', { n: stray, acc: accName(id) })} onPress={() => choose(src.via, id)} />
                        </ChipRow>
                      )}
                      {open && (
                        <ChipRow wrap style={{ marginTop: 8 }}>
                          {order.map((a) => <Chip key={a.id} small label={a.name} selected={a.id === id} accessibilityLabel={`${src.label}: ${a.name}`} onPress={() => choose(src.via, a.id)} />)}
                        </ChipRow>
                      )}
                    </View>
                  );
                })}
              </View>
            ) : (
              <Pressable accessibilityRole="button" accessibilityLabel={`${tr('Paid from')}: ${sources.map((s) => `${s.label} ${accName(accountFor[s.via])}`).join(', ')}. ${tr('Change')}`}
                onPress={() => { setSrcOpen(true); setOpenSrc(''); }} style={[card, { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, minHeight: 44, marginBottom: 10 }]}>
                <Text style={{ color: k.secondary, fontSize: t.fs(12) }}>{`${tr('Paid from')}  `}</Text>
                <Text numberOfLines={1} style={{ flex: 1, color: k.label, fontSize: t.fs(13.5) }}>{[...new Set(sources.map((s) => accName(accountFor[s.via])))].join(', ')}</Text>
                <Text style={{ color: k.blue, fontSize: t.fs(13.5) }}>{tr('Change')}</Text>
              </Pressable>
            ))}

            <ChipRow wrap style={{ marginBottom: 8 }}>
              <Chip label={`${tr('Missing')} ${missing.length}`} selected={tab === 'missing'} onPress={() => showTab('missing')} />
              {checks.length > 0 && <Chip label={`${tr('To check')} ${checks.length}`} selected={tab === 'check'} onPress={() => showTab('check')} />}
              <Chip label={`${tr('Matched')} ${result.matched.length}`} selected={tab === 'matched'} onPress={() => showTab('matched')} />
              <Chip label={`${tr('Only in app')} ${result.onlyApp.length}`} selected={tab === 'only'} onPress={() => showTab('only')} />
            </ChipRow>

            {tab === 'missing' && missing.length > 0 && (
              <>
                <ChipRow wrap style={{ marginBottom: 6 }}>
                  <Chip tone="blue" icon="＋" label={trf('Add all {n}', { n: missing.length })} onPress={() => add(missing, trf('Added {n} entries to review', { n: missing.length }))} />
                  {justAdded > 0 && onReview && <Chip tone="blue" label="Review now" onPress={onReview} />}
                </ChipRow>
                <Text style={{ color: k.secondary, fontSize: t.fs(12), marginBottom: 6 }}>{tr('Tap a line to add it with its category now. Add puts it in "Bank messages to review" for later.')}</Text>
              </>
            )}
            {tab === 'missing' && !missing.length && (
              <View style={{ alignItems: 'center', marginVertical: 18, gap: 10 }}>
                <Text style={{ color: k.secondary, textAlign: 'center', fontSize: t.fs(14) }}>{tr('Nothing missing: every line of the statement is in the app.')}</Text>
                {justAdded > 0 && onReview && <Chip tone="blue" label="Review now" onPress={onReview} />}
              </View>
            )}
            {tab === 'check' && <Text style={{ color: k.secondary, fontSize: t.fs(12), marginBottom: 6 }}>{tr('Matched by amount, but under another name or on another day. Tap one to open the entry and check it.')}</Text>}
            {tab === 'only' && (result.onlyApp.length
              ? <Text style={{ color: k.secondary, fontSize: t.fs(12), marginBottom: 6 }}>{tr('UPI entries in these dates that the statement does not have: paid another way, saved twice, or a wrong amount. Tap one to check it.')}</Text>
              : <Text style={{ color: k.secondary, textAlign: 'center', marginVertical: 20, fontSize: t.fs(14) }}>{tr('Every UPI entry in these dates is in the statement.')}</Text>)}

            {groups.map((g) => <IosGroup key={g.key} title={g.title}>{g.items.map(renderRow)}</IosGroup>)}
            {page.more && (
              <ChipRow wrap style={{ marginTop: 4 }}>
                <Chip label={trf('Show more ({n} left)', { n: page.left })} onPress={() => setLimit((n) => nextLimit(n, list.length, PAGE))} />
              </ChipRow>
            )}

            <ChipRow wrap style={{ marginTop: 14 }}>
              <Chip label="Choose another statement" onPress={() => { saveStamps(); setState({ step: 'start' }); }} />
            </ChipRow>
          </>
        )}
      </View>
    </Sheet>
  );
}
