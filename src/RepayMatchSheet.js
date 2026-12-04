/**
 * On an existing entry (income or spend) in Daily Expenses: "Is this someone paying you back?" / "Is this a payment to someone you owe?".
 * Matches the entry to a loan or a shared-bill person (src/repayMatch.js): pick who, see what is left, then the entry becomes the
 * repayment (bank balance unchanged, not counted twice). After it, Undo puts the entry back; Done leaves the screen.
 */
import React, { useMemo, useState } from 'react';
import { View, Text } from 'react-native';
import { useTheme } from './theme';
import { tr, trf } from './i18n';
import { useStore } from './store';
import { IosGroup, IosRow } from './iosKit';
import { Sheet, Small } from './ui';
import { Btn } from './iosMoney';
import { Chip, ChipRow } from './kit';
import { rupees } from './loanCore';
import { repaymentTargets, adoptEntry, undoAdopt, isIncoming } from './repayMatch';

export default function RepayMatch({ txn, onLeave }) {
  const t = useTheme();
  const k = t.iosTok;
  const { data, update } = useStore();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState(null);
  const [done, setDone] = useState(null);      // { undo, person, left, paid } after the match
  const incoming = !!txn && isIncoming(txn);
  const targets = useMemo(() => repaymentTargets(data, txn, new Date()), [data.expenses?.txns, data.expenses?.settlements, data.loans, txn?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!txn || (!targets.length && !done)) return null;
  const preview = target ? adoptEntry(data, txn.id, target) : null;
  const close = () => { setOpen(false); setTarget(null); if (done) onLeave && onLeave(); };
  const mark = () => {
    const r = adoptEntry(data, txn.id, target);
    if (!r.undo) return;
    update((db) => adoptEntry(db, txn.id, target).db);
    setDone({ undo: r.undo, person: target.person, left: r.left, paid: r.paid });
  };
  const undo = () => { update((db) => undoAdopt(db, done.undo)); setDone(null); setTarget(null); setOpen(false); };
  const word = incoming ? 'to get' : 'to pay';
  return (
    <>
      <IosGroup>
        <IosRow icon="arrowRight" tint="blue" title={incoming ? 'Is this someone paying you back?' : 'Is this a payment to someone you owe?'}
          subtitle={incoming ? 'Match it to a loan or to shared bills, and it settles there.' : 'Match it to a loan you took or to shared bills, and it settles there.'}
          value={tr('Match')} valueColor={k.blue} onPress={() => setOpen(true)} a11y={{ label: tr(incoming ? 'Is this someone paying you back?' : 'Is this a payment to someone you owe?') }} />
      </IosGroup>
      <Sheet visible={open} onClose={close} title={done ? trf(incoming ? 'Marked as paid by {name}' : 'Marked as paid to {name}', { name: done.person }) : target ? trf(incoming ? 'Mark {amount} as paid by {name}?' : 'Mark {amount} as paid to {name}?', { amount: rupees(txn.amount), name: target.person }) : tr(incoming ? 'Who paid you back?' : 'Whom did you pay?')}>
        <View>
          {done ? (
            <>
              <Text style={{ color: k.label, fontSize: t.fs(17), marginBottom: 6 }}>{done.left > 0.004 ? trf(incoming ? '{amount} still to get' : '{amount} still to pay', { amount: rupees(done.left) }) : done.left < -0.004 ? trf('Paid {amount} more than was owed', { amount: rupees(-done.left) }) : tr('Fully paid')}</Text>
              <Small style={{ marginBottom: 12 }}>{tr('It now shows in Loans. Your bank balance did not change.')}</Small>
              <Btn title="Done" onPress={close} />
              <ChipRow style={{ justifyContent: 'center', marginTop: 10 }}><Chip label="Undo" tone="blue" onPress={undo} /></ChipRow>
            </>
          ) : target ? (
            <>
              <Small style={{ marginBottom: 10 }}>{tr('This entry becomes the payment in Loans. Your bank balance does not change, and the money is not counted twice.')}</Small>
              <View style={{ backgroundColor: k.group, borderRadius: 14, padding: 14, marginBottom: 6 }}>
                <Text style={{ color: k.secondary, fontSize: t.fs(14) }}>{tr(incoming ? 'Owed to you' : 'You owe')}</Text>
                <Text style={{ color: k.label, fontSize: t.fs(20), fontWeight: '700', marginBottom: 6 }}>{rupees(target.owed)}</Text>
                <Text style={{ color: k.secondary, fontSize: t.fs(14) }}>{tr('This payment')}</Text>
                <Text style={{ color: k.label, fontSize: t.fs(20), fontWeight: '700', marginBottom: 6 }}>{`− ${rupees(txn.amount)}`}</Text>
                <Text style={{ color: k.secondary, fontSize: t.fs(14) }}>{tr(preview && preview.left < -0.004 ? 'Paid more than owed' : incoming ? 'Still to get' : 'Still to pay')}</Text>
                <Text style={{ color: k.green, fontSize: t.fs(20), fontWeight: '700' }}>{rupees(preview ? preview.left : 0)}</Text>
              </View>
              <Btn title="Mark as paid" onPress={mark} style={{ marginTop: 10 }} />
              <ChipRow style={{ justifyContent: 'center', marginTop: 10 }}><Chip label="Back" onPress={() => setTarget(null)} /></ChipRow>
            </>
          ) : (
            <>
              <Small style={{ marginBottom: 10 }}>{trf('Choose the one this {amount} is for.', { amount: rupees(txn.amount) })}</Small>
              <IosGroup>
                {targets.map((x) => (
                  <IosRow key={`${x.kind}:${x.loanId || x.person}`} icon={incoming ? 'arrowRight' : 'arrowLeft'} tint={incoming ? 'green' : 'orange'} title={x.person}
                    subtitle={x.kind === 'shared' ? tr(incoming ? 'Shared bills · owes you' : 'Shared bills · you owe') : tr(incoming ? 'Loan · I gave' : 'Loan · I took')} value={rupees(x.owed)} onPress={() => setTarget(x)} />
                ))}
              </IosGroup>
            </>
          )}
        </View>
      </Sheet>
    </>
  );
}
