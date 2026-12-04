/**
 * The small sheet a Transactions row's pill opens (iOS look): "Count as an expense" (flips it at once, the totals follow), the entry's bank / account,
 * and "Do the same for <name> next time" (remembers it in the merchant rules). Changes are saved as they are made; Done only closes.
 */
import React from 'react';
import { View, Text } from 'react-native';
import { useTheme } from './theme';
import { Sheet, OptionPicker, Btn } from './ui';
import { GlassSwitch as Switch } from './glass';
import { useExpensesLook } from './expensesLook';
import { tr, trf } from './i18n';
import { SOURCES } from './optionSources';
import { inr } from './store';
import { countsAsExpense, flagWord } from './txnFlagCore';

const Row = ({ children }) => {
  const L = useExpensesLook();
  return <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, borderBottomWidth: 0.5, borderBottomColor: L.hair }}>{children}</View>;
};

export default function TxnFlagSheet({ entry, remembered = false, onClose, onChange }) {
  const t = useTheme();
  const L = useExpensesLook();
  const x = entry || null;
  const isSpend = !!x && x.type === 'spend';
  const word = x ? flagWord(x) : '';
  const canRemember = !!x && !!x.category && word.length >= 2;
  return (
    <Sheet visible={!!x} onClose={onClose} title={x ? `${word || tr('Unknown')} · ${inr(Math.abs(Number(x.amount) || 0))}` : ''}>
      {!!x && (
        <View>
          {isSpend && (
            <Row>
              <Text style={{ flex: 1, color: L.ink, fontSize: t.fs(15) }}>{tr('Count as an expense')}</Text>
              <Switch accessibilityLabel={tr('Count as an expense')} value={countsAsExpense(x)} onValueChange={(v) => onChange({ isExpense: v })} />
            </Row>
          )}
          {x.type !== 'transfer' && (
            <View style={{ paddingVertical: 4 }}>
              <OptionPicker label="Bank / account" source={SOURCES.account} value={x.account || null} onChange={(v) => v && onChange({ account: v })} />
            </View>
          )}
          {canRemember && (
            <Row>
              <Text style={{ flex: 1, color: L.ink, fontSize: t.fs(14.5) }}>{trf('Do the same for "{name}" next time', { name: word })}</Text>
              <Switch accessibilityLabel={tr('Do the same next time')} value={remembered} onValueChange={(v) => onChange({}, v)} />
            </Row>
          )}
          <Btn title="Done" onPress={onClose} style={{ marginTop: 12 }} />
        </View>
      )}
    </Sheet>
  );
}
