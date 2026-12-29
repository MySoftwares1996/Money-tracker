/**
 * On a NEW entry (income or spend) in Add transaction: "Is this a loan?". Pick the loan or person it settles, or make it a new loan, and
 * saving the entry does that (src/repayMatch.js adoptEntry, or a new loan from src/loanActions.js): the bank balance is the same and the
 * money is never counted twice. An entry already saved gets the same choice from RepayMatchSheet.js.
 */
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useTheme } from './theme';
import { tr } from './i18n';
import { useStore } from './store';
import { IosGroup, IosRow } from './iosKit';
import { Sheet, Small } from './ui';
import { Chip, ChipRow } from './kit';
import { rupees } from './loanCore';
import { repaymentTargets, loanPromptWanted } from './repayMatch';
import { groupRowTitle } from './loanGroups';
import LoanMultiPick from './LoanMultiPick';

/** `draft`: { type: 'income'|'spend', amount, at, account, party }; `value`: the chosen target or null; `onChange(target|null)`. */
export default function LoanPick({ draft, value, onChange }) {
  const t = useTheme();
  const k = t.iosTok;
  const { data } = useStore();
  const [open, setOpen] = useState(false);
  const [many, setMany] = useState(false);      // "Several loans": one payment over more than one loan (src/LoanMultiPick.js)
  const incoming = draft.type === 'income';
  const targets = useMemo(() => repaymentTargets(data, { ...draft, id: 'draft' }, new Date()), [data.expenses?.txns, data.expenses?.settlements, data.loans, draft.type, draft.amount]); // eslint-disable-line react-hooks/exhaustive-deps
  const label = value ? (value.kind === 'newloan' ? tr(incoming ? 'New loan · I took' : 'New loan · I gave') : value.kind === 'multi' ? `${value.person} · ${value.parts.length} ${tr('loans')}` : value.person) : tr('No');
  const pick = (x) => { onChange(x); setOpen(false); setMany(false); };
  const loanCount = targets.filter((x) => x.kind === 'loan').length;
  // Only when it may be a loan (a loan word, a person a loan is open with, ₹1,000 or more): not for a ₹250 tea.
  if (!loanPromptWanted({ amount: draft.amount, party: draft.party, category: draft.category, main: draft.main, picked: value, targets })) return null;
  return (
    <>
      <IosGroup>
        <IosRow icon="handshake" tint="green" title="Is this a loan?" subtitle={incoming ? 'Someone paying you back, or money you borrowed.' : 'Paying back a loan, or money you lent.'}
          value={label} valueColor={value ? k.blue : k.secondary} onPress={() => setOpen(true)} a11y={{ label: `${tr('Is this a loan?')} ${label}` }} />
      </IosGroup>
      <Sheet visible={open} onClose={() => { setOpen(false); setMany(false); }} title={many ? 'Several loans' : 'Is this a loan?'}>
        {many ? <LoanMultiPick targets={targets} amount={Number(draft.amount) || 0} incoming={incoming} party={draft.party} onDone={pick} onBack={() => setMany(false)} /> : (
        <View>
          <Small style={{ marginBottom: 10 }}>{tr('Saving it then records it in Loans. Your bank balance is the same and the money is not counted twice.')}</Small>
          <IosGroup>
            {targets.map((x) => (
              <IosRow key={`${x.kind}:${x.loanId || x.person}`} icon={incoming ? 'arrowRight' : 'arrowLeft'} tint={incoming ? 'green' : 'orange'} title={x.person}
                subtitle={x.kind === 'shared' ? tr(incoming ? 'Shared bills · owes you' : 'Shared bills · you owe') : `${tr('Loan')} · ${groupRowTitle({ start: x.start, dir: incoming ? 'lent' : 'borrowed' })}`} value={rupees(x.owed)} onPress={() => pick(x)} />
            ))}
            <IosRow icon="plus" tint="blue" title={incoming ? 'New loan: I took this money' : 'New loan: I gave this money'} subtitle="The name in the entry becomes the person." onPress={() => pick({ kind: 'newloan' })} />
          </IosGroup>
          <ChipRow style={{ justifyContent: 'center', marginTop: 10 }}>
            {loanCount > 1 ? <Chip label={`☑ ${tr('Several loans')}`} tone="blue" onPress={() => setMany(true)} /> : null}
            <Chip label="Not a loan" onPress={() => pick(null)} />
          </ChipRow>
        </View>
        )}
      </Sheet>
    </>
  );
}
