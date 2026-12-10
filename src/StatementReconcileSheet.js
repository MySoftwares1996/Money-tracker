/**
 * Settings > Organise > Reconcile a statement (also Transactions > ⋯): check the PhonePe statement PDF against the entries.
 * Pick the PDF, and every line of it is shown as Matched (an entry is already here), Missing (add it: it waits in
 * "Bank messages to review" for a category) or, the other way round, Only in the app. The rules are src/statementReconcile.js,
 * the PDF reading src/pdfText.js and src/phonepeStatement.js; nothing leaves the phone.
 */
import React, { useMemo, useState } from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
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
import { pdfText, PdfLockedError } from './pdfText';
import { parsePhonePeStatement, looksLikePhonePe } from './phonepeStatement';
import { reconcileStatement, applyReconcile, reconcileTotals, rowParty, statementSources, sourceAccounts, chooseSourceAccount, strayEntries } from './statementReconcile';
import { quiet } from './errorLog';

const when = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const day = (ymd) => (ymd ? new Date(`${ymd}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/** The PDF's bytes -> the statement, or { error } in words. */
export function readStatement(bytes) {
  let text;
  try { text = pdfText(bytes); } catch (e) {
    if (e instanceof PdfLockedError) return { error: 'This PDF has a password. In PhonePe, download the statement again without a password, then choose it here.' };
    return { error: 'This file could not be read as a PDF.' };
  }
  if (!looksLikePhonePe(text.pages)) return { error: 'This does not look like a PhonePe statement. In PhonePe: History > Download statement, then choose that PDF.' };
  const stmt = parsePhonePeStatement(text.pages);
  if (!stmt.rows.length) return { error: 'No transactions were found in this statement.' };
  return { stmt };
}

export default function StatementReconcileSheet({ visible, onClose, data, update, onOpenEntry }) {
  const t = useTheme();
  const k = t.iosTok;
  const [state, setState] = useState({ step: 'start' });       // start | reading | error | done
  const [tab, setTab] = useState('missing');
  const undo = useUndo();
  const txns = data.expenses?.txns;
  const accounts = data.expenses?.accounts;
  const stmt = state.stmt;
  const result = useMemo(() => (stmt ? reconcileStatement(stmt, txns || [], { accounts: accounts || [] }) : null), [stmt, txns, accounts]);
  const totals = useMemo(() => (result ? reconcileTotals(result, stmt.rows) : null), [result, stmt]);
  // Where the statement's money came from (a bank account, a card used through UPI) and the account each one is in the app.
  const sources = useMemo(() => (stmt ? statementSources(stmt) : []), [stmt]);
  const stmtMap = data.settings?.stmtAccountMap;
  const accountFor = useMemo(() => (stmt ? sourceAccounts(stmt, accounts || [], stmtMap || {}) : {}), [stmt, accounts, stmtMap]);
  const [openSrc, setOpenSrc] = useState(null);
  const pickable = (accounts || []).filter((a) => a && a.id && a.kind !== 'cash' && !/^cash$/i.test(a.name || '') && !a.archived);
  const accName = (id) => (accounts || []).find((a) => a.id === id)?.name || '';
  const unset = sources.filter((src) => !accountFor[src.via]);
  // Choosing is remembered, and moves the added entries still waiting for review; Undo puts those entries back where they were.
  const choose = (via, id) => {
    let moved = 0; let prev = null;
    update((db) => { const out = chooseSourceAccount(db, via, id); moved = out.changed; prev = db.expenses?.txns; return out.db; });
    setOpenSrc(null);
    setTimeout(() => {
      if (moved && prev) undo.show(trf('{n} added entries moved to {acc}', { n: moved, acc: accName(id) }), { undo: () => update((db) => ({ ...db, expenses: { ...db.expenses, txns: prev } })) });
    }, 0);
  };

  const pickPdf = async () => {
    try {
      const res = await pickDocument({ type: ['application/pdf'], copyToCacheDirectory: true, multiple: false });
      const asset = res && !res.canceled && res.assets && res.assets[0];
      if (!asset) return;
      setState({ step: 'reading', name: asset.name });
      const b64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: 'base64' });
      await new Promise((r) => setTimeout(r, 30));            // the "Reading" line is drawn before the work starts
      const out = readStatement(fromBase64(b64));
      if (out.error) { setState({ step: 'error', error: out.error, name: asset.name }); return; }
      setState({ step: 'done', stmt: out.stmt, name: asset.name });
      setTab('missing');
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
    undo.show(message, { undo: () => update((db) => ({ ...db, expenses: { ...db.expenses, txns: (db.expenses?.txns || []).filter((x) => !ids.includes(x.id)) } })) });
  };
  const close = () => {
    if (result && result.matched.some((m) => !m.sure)) update((db) => applyReconcile(db, result).db);
    onClose();
  };

  const missing = result ? result.missing : [];
  const plus = (dir) => (dir === 'credit' ? '+' : '−');
  const tone = (dir) => (dir === 'credit' ? k.green : k.label);

  return (
    <Sheet visible={visible} onClose={close} title="Reconcile a statement" full>
      <View>
        <UndoRow undo={undo} />
        {state.step !== 'done' && (
          <>
            <Text style={{ color: k.secondary, fontSize: t.fs(14), marginBottom: 12 }}>
              {tr('Check your PhonePe statement against the entries here. Every payment is shown as matched, missing from the app, or in the app but not in the statement. The PDF is read on this phone only.')}
            </Text>
            <Text style={{ color: k.secondary, fontSize: t.fs(12.5), marginBottom: 14 }}>{tr('In PhonePe: History > Download statement > choose the dates > PDF.')}</Text>
            {state.step === 'reading' ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14 }}>
                <ActivityIndicator color={k.blue} />
                <Text style={{ color: k.label, fontSize: t.fs(14) }}>{`${tr('Reading')} ${state.name || ''}`}</Text>
              </View>
            ) : (
              <Btn title="Choose the statement PDF" icon="download" onPress={pickPdf} />
            )}
            {state.step === 'error' && <Text accessibilityLiveRegion="polite" style={{ color: k.red, fontSize: t.fs(13.5), marginTop: 12 }}>{tr(state.error)}</Text>}
          </>
        )}

        {state.step === 'done' && result && (
          <>
            <View style={{ backgroundColor: k.group, borderRadius: k.radius, borderWidth: k.dark ? 0 : 1, borderColor: k.sep, padding: 14, marginBottom: 10 }}>
              <Text style={{ color: k.secondary, fontSize: t.fs(12) }}>{`PhonePe · ${day(result.period.from)} – ${day(result.period.to)}`}</Text>
              <Text style={{ color: k.label, fontSize: t.fs(17), fontWeight: '700', marginTop: 4 }}>
                {missing.length ? trf('{n} of {all} are not in the app', { n: missing.length, all: stmt.rows.length }) : trf('All {all} are in the app', { all: stmt.rows.length })}
              </Text>
              <Text style={{ color: k.secondary, fontSize: t.fs(13), marginTop: 4 }}>
                {`${tr('Paid')} ${inr(totals.out)} · ${tr('Received')} ${inr(totals.in)}`}
              </Text>
              {missing.length > 0 && (
                <Text style={{ color: k.secondary, fontSize: t.fs(13), marginTop: 2 }}>
                  {`${tr('Missing')}: ${tr('paid')} ${inr(totals.missingOut)}${totals.missingIn ? ` · ${tr('received')} ${inr(totals.missingIn)}` : ''}`}
                </Text>
              )}
              {stmt.problems > 0 && <Text style={{ color: k.icons?.orange || k.red, fontSize: t.fs(12), marginTop: 4 }}>{trf('{n} lines could not be read and are left out.', { n: stmt.problems })}</Text>}
            </View>

            {sources.length > 0 && (
              <View style={{ backgroundColor: k.group, borderRadius: k.radius, borderWidth: k.dark ? 0 : 1, borderColor: k.sep, paddingHorizontal: 14, paddingVertical: 6, marginBottom: 10 }}>
                <Text style={{ color: k.secondary, fontSize: t.fs(12), paddingTop: 6 }}>{tr('Paid from')}</Text>
                {unset.length > 0 && <Text style={{ color: k.icons?.orange || k.red, fontSize: t.fs(12), marginTop: 2 }}>{tr('Choose the account for each, so the entries you add go on it.')}</Text>}
                {sources.map((src, i) => {
                  const id = accountFor[src.via];
                  const open = openSrc === src.via || (!id && openSrc == null);
                  const stray = id ? strayEntries(txns, src.via, id).length : 0;
                  return (
                    <View key={src.via} style={{ borderTopWidth: i ? 0.5 : 0, borderTopColor: k.sep, paddingVertical: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text numberOfLines={1} style={{ color: k.label, fontSize: t.fs(14.5), fontWeight: '600' }}>{src.label}</Text>
                          <Text numberOfLines={1} style={{ color: k.secondary, fontSize: t.fs(12) }}>{`${trf('{n} payments', { n: src.count })}${src.out ? ` · ${inr(src.out)}` : ''}${src.in ? ` · +${inr(src.in)}` : ''}`}</Text>
                        </View>
                        {id ? <Chip small selected={false} label={`${accName(id)} ▾`} accessibilityLabel={`${src.label}: ${accName(id)}. ${tr('Change')}`} onPress={() => setOpenSrc(openSrc === src.via ? '' : src.via)} />
                          : <Text style={{ color: k.icons?.orange || k.red, fontSize: t.fs(12.5) }}>{tr('Not chosen')}</Text>}
                      </View>
                      {stray > 0 && (
                        <ChipRow wrap style={{ marginTop: 6 }}>
                          <Chip small tone="blue" label={trf('Move {n} added entries here', { n: stray })} accessibilityLabel={trf('Move {n} added entries to {acc}', { n: stray, acc: accName(id) })} onPress={() => choose(src.via, id)} />
                        </ChipRow>
                      )}
                      {open && (
                        <ChipRow wrap style={{ marginTop: 8 }}>
                          {pickable.map((a) => <Chip key={a.id} small label={a.name} selected={a.id === id} accessibilityLabel={`${src.label}: ${a.name}`} onPress={() => choose(src.via, a.id)} />)}
                        </ChipRow>
                      )}
                    </View>
                  );
                })}
              </View>
            )}

            <ChipRow wrap style={{ marginBottom: 8 }}>
              <Chip label={`${tr('Missing')} ${missing.length}`} selected={tab === 'missing'} onPress={() => setTab('missing')} />
              <Chip label={`${tr('Matched')} ${result.matched.length}`} selected={tab === 'matched'} onPress={() => setTab('matched')} />
              <Chip label={`${tr('Only in app')} ${result.onlyApp.length}`} selected={tab === 'only'} onPress={() => setTab('only')} />
            </ChipRow>

            {tab === 'missing' && (
              missing.length ? (
                <>
                  <ChipRow wrap style={{ marginBottom: 8 }}>
                    <Chip tone="blue" icon="＋" label={trf('Add all {n}', { n: missing.length })} onPress={() => add(missing, trf('Added {n} entries to review', { n: missing.length }))} />
                  </ChipRow>
                  <Text style={{ color: k.secondary, fontSize: t.fs(12), marginBottom: 6 }}>{tr('Added lines wait in "Bank messages to review" for a category, like a bank message.')}</Text>
                  <IosGroup>
                    {missing.map((r) => (
                      <IosRow key={`${r.utr}-${r.line}`} compact title={rowParty(r)} value={`${plus(r.dir)}${inr(r.amount)}`} valueColor={tone(r.dir)}
                        subtitle={`${when(r.at)}${r.viaTail ? ` · ••${r.viaTail}` : ''}${r.utr ? ` · UTR ${r.utr}` : ''}`}
                        right={<Chip small tone="blue" label="Add" accessibilityLabel={`${tr('Add')} ${rowParty(r)} ${inr(r.amount)}`} onPress={() => add([r], tr('Added to review'))} />} />
                    ))}
                  </IosGroup>
                </>
              ) : <Text style={{ color: k.secondary, textAlign: 'center', marginVertical: 20, fontSize: t.fs(14) }}>{tr('Nothing missing: every line of the statement is in the app.')}</Text>
            )}

            {tab === 'matched' && (
              <IosGroup>
                {result.matched.map((m) => (
                  <IosRow key={`${m.row.utr}-${m.row.line}`} compact title={rowParty(m.row)} value={`${plus(m.row.dir)}${inr(m.row.amount)}`} valueColor={tone(m.row.dir)}
                    subtitle={`${[m.loose ? tr('different name, check it') : '', m.days ? (m.days === 1 ? tr('saved a day apart') : trf('saved {n} days apart', { n: m.days })) : '', m.txn.needsReview ? tr('waiting for review') : ''].filter(Boolean).map((x) => `${x} · `).join('')}${tr('in the app')}: ${m.txn.party || tr('Entry')} · ${when(m.row.at)}`}
                    subtitleColor={m.days || m.loose ? (k.icons?.orange || k.secondary) : undefined}
                    onPress={onOpenEntry ? () => onOpenEntry(m.txn) : undefined} />
                ))}
              </IosGroup>
            )}

            {tab === 'only' && (
              result.onlyApp.length ? (
                <>
                  <Text style={{ color: k.secondary, fontSize: t.fs(12), marginBottom: 6 }}>{tr('UPI entries in these dates that the statement does not have: paid another way, saved twice, or a wrong amount. Tap one to check it.')}</Text>
                  <IosGroup>
                    {result.onlyApp.map((x) => (
                      <IosRow key={x.id} compact title={x.party || tr('Entry')} value={`${x.type === 'income' ? '+' : '−'}${inr(Math.abs(Number(x.amount) || 0))}`} valueColor={x.type === 'income' ? k.green : k.label}
                        subtitle={`${when(x.at)}${x.mode ? ` · ${x.mode}` : ''}${x.category ? ` · ${x.category}` : ''}`}
                        onPress={onOpenEntry ? () => onOpenEntry(x) : undefined} />
                    ))}
                  </IosGroup>
                </>
              ) : <Text style={{ color: k.secondary, textAlign: 'center', marginVertical: 20, fontSize: t.fs(14) }}>{tr('Every UPI entry in these dates is in the statement.')}</Text>
            )}

            <ChipRow wrap style={{ marginTop: 12 }}>
              <Chip label="Choose another statement" onPress={() => setState({ step: 'start' })} />
            </ChipRow>
          </>
        )}
      </View>
    </Sheet>
  );
}
