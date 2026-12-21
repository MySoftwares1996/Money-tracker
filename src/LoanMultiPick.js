/**
 * "Several loans": one payment that clears more than one loan (three loans to the same friend paid back in one UPI transfer).
 * Tick the loans; the money is shared out oldest loan first, each up to what it owes (src/repayMatch.js splitAcross), and every row
 * shows its share before anything is saved. `onDone(target)` gets the { kind: 'multi' } target that adoptEntry records.
 */
import React, { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useTheme } from './theme';
import { tr, trf } from './i18n';
import { IosGroup, IosRow } from './iosKit';
import { Small } from './ui';
import { Btn } from './iosMoney';
import { Chip, ChipRow } from './kit';
import { rupees } from './loanCore';
import { splitAcross, multiTarget, firstPicks } from './repayMatch';
import { groupRowTitle } from './loanGroups';

export default function LoanMultiPick({ targets, amount, incoming, party, onDone, onBack }) {
  const t = useTheme();
  const k = t.iosTok;
  const loans = useMemo(() => targets.filter((x) => x.kind === 'loan'), [targets]);
  const [picked, setPicked] = useState(() => new Set(firstPicks(loans, party)));
  const chosen = loans.filter((l) => picked.has(l.loanId));
  const shares = splitAcross(amount, chosen);
  const shareOf = (id) => (shares.find((s) => s.loanId === id) || {}).pay || 0;
  const owed = chosen.reduce((n, l) => n + l.owed, 0);
  const left = Math.round((owed - amount) * 100) / 100;
  const toggle = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const word = incoming ? 'to get' : 'to pay';
  return (
    <View>
      <Small style={{ marginBottom: 10 }}>{trf('Tick the loans this {amount} pays. The oldest loan is paid first.', { amount: rupees(amount) })}</Small>
      <IosGroup>
        {loans.map((l) => {
          const on = picked.has(l.loanId);
          const pay = shareOf(l.loanId);
          const clears = on && pay >= l.owed - 0.004;
          return (
            <IosRow key={l.loanId} title={l.person} tick={on} onPress={() => toggle(l.loanId)}
              subtitle={`${groupRowTitle({ start: l.start, dir: incoming ? 'lent' : 'borrowed' })} · ${rupees(l.owed)} ${tr(word)}`}
              value={on ? (pay > 0 ? `${clears ? '✓ ' : ''}${rupees(pay)}` : tr('nothing left')) : undefined} valueColor={clears ? k.green : k.blue}
              a11y={{ label: `${l.person}, ${rupees(l.owed)} ${tr(word)}${on ? `, ${tr('ticked')}, ${rupees(pay)}` : ''}` }} />
          );
        })}
      </IosGroup>
      {chosen.length ? (
        <View style={{ backgroundColor: k.group, borderRadius: 14, padding: 14, marginTop: 4 }}>
          <Text style={{ color: k.secondary, fontSize: t.fs(14) }}>{trf('{n} loans · owed {amount}', { n: chosen.length, amount: rupees(owed) })}</Text>
          <Text style={{ color: left < -0.004 ? k.icons.orange : k.green, fontSize: t.fs(18), fontWeight: '700', marginTop: 2 }}>
            {left > 0.004 ? trf(incoming ? '{amount} still to get after this' : '{amount} still to pay after this', { amount: rupees(left) })
              : left < -0.004 ? trf('{amount} more than owed (kept on the last loan)', { amount: rupees(-left) }) : tr('All of them cleared')}
          </Text>
        </View>
      ) : null}
      <Btn title={chosen.length ? trf('Use these {n} loans', { n: chosen.length }) : tr('Tick at least one loan')} disabled={!chosen.length}
        onPress={() => chosen.length && onDone(multiTarget(chosen))} style={{ marginTop: 12 }} />
      <ChipRow style={{ justifyContent: 'center', marginTop: 10 }}><Chip label="Back" onPress={onBack} /></ChipRow>
    </View>
  );
}
