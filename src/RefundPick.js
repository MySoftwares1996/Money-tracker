/**
 * On a credit marked "Refund": choose by hand which payment it gives back. The refund then becomes a negative spend in that payment's
 * category (expenseSmart.asRefundOf), so that category and Spent go down, instead of counting as income. Without a choice, saving
 * still offers the best guess when there is one.
 */
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useTheme } from './theme';
import { tr, trf } from './i18n';
import { IosGroup, IosRow } from './iosKit';
import { Sheet, Small } from './ui';
import { Chip, ChipRow } from './kit';
import { rupees } from './loanCore';
import { refundCandidates } from './expenseSmart';

const day = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export default function RefundPick({ txns, refund, value, onChange }) {
  const t = useTheme();
  const k = t.iosTok;
  const [open, setOpen] = useState(false);
  const list = useMemo(() => refundCandidates(txns, refund), [txns, refund.id, refund.amount, refund.at, refund.party]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!list.length && !value) return null;
  return (
    <>
      <IosGroup>
        <IosRow icon="undo" tint="green" title="Which payment is this refund for?" subtitle={value ? `${value.party || tr('Payment')} · ${rupees(value.amount)} · ${day(value.at)}` : 'Pick it, and the amount is taken off that payment, not counted as income.'}
          value={value ? tr('Change') : tr('Choose')} valueColor={k.blue} onPress={() => setOpen(true)} a11y={{ label: tr('Which payment is this refund for?') }} />
      </IosGroup>
      <Sheet visible={open} onClose={() => setOpen(false)} title={tr('Refund of which payment?')}>
        <View>
          <Small style={{ marginBottom: 10 }}>{trf('Choose the payment this {amount} gives back.', { amount: rupees(refund.amount) })}</Small>
          <IosGroup>
            {list.map((r) => (
              <IosRow key={r.txn.id} icon="undo" tint={value && value.id === r.txn.id ? 'green' : 'blue'} title={r.txn.party || tr('Payment')}
                subtitle={`${day(r.txn.at)}${r.txn.category ? ` · ${r.txn.category}` : ''}${r.left + 0.005 < r.txn.amount ? ` · ${trf('{left} not yet refunded', { left: rupees(r.left) })}` : ''}`}
                value={rupees(r.txn.amount)} onPress={() => { onChange(r.txn); setOpen(false); }} />
            ))}
          </IosGroup>
          {value ? <ChipRow style={{ justifyContent: 'center', marginTop: 10 }}><Chip label="No payment: count as income" tone="blue" onPress={() => { onChange(null); setOpen(false); }} /></ChipRow> : null}
        </View>
      </Sheet>
    </>
  );
}
