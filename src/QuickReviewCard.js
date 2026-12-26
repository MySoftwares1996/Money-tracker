/**
 * One bank message waiting for a check, as a card: icon, name, date and account, the amount, then up to three category chips (the best
 * guess first, green with ✨) and "Other…". Tapping a chip saves it at once; Save keeps the best guess; swiping the card left also saves
 * the best guess. "Other…" (or tapping the card) opens Add transaction as before. Choices: src/quickReviewCore.js.
 */
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTheme, blend } from './theme';
import { useExpensesLook, cardBox } from './expensesLook';
import { Chip, ChipRow } from './kit/Chip';
import { SwipeRow } from './kit';
import { entrySymbol, categoryTint } from './categoryIcons';
import { inr } from './store';
import { tr } from './i18n';
import { idLikeParty, shortId } from './expenseSmart';

export default function QuickReviewCard({ row, choices = [], onSave, onOpen, savable, loan = null }) {
  const t = useTheme();
  const k = t.iosTok;
  const L = useExpensesLook();
  const plus = row.type === 'income' || Number(row.amount) < 0;
  const amount = `${plus ? '+' : '−'}${inr(Math.abs(Number(row.amount) || 0))}`;
  const tintKey = row.type === 'transfer' ? null : categoryTint(row.category || row.main);
  const tint = tintKey && k.icons && k.icons[tintKey] ? blend(k.icons[tintKey], k.dark ? 0.24 : 0.14, k.group) : L.chip;
  const when = new Date(row.at).toLocaleDateString([], { day: 'numeric', month: 'short' });
  const unnamed = idLikeParty(row.party);    // only a UPI code: say so, and show the code short (tap to open and give it a name)
  const title = unnamed ? tr('Unnamed UPI payee') : row.party;
  const meta = [when, row.mode, row.accountLast4 ? `••${row.accountLast4}` : '', unnamed ? `${tr('id')} ${shortId(row.party)}` : ''].filter(Boolean).join(' · ');
  const best = choices[0] || null;
  const filled = row.suggested && row.type === 'transfer';
  // A payment that looks like a loan repayment: matching it to the loan is the first choice (and what Save and the swipe do).
  const saveBest = () => (loan ? loan.onPress() : onSave(best));
  const swipes = !!(savable || loan);    // in a swipe row the holder draws the shadow (see below), not the card
  const card = (
    <View style={{ ...cardBox(L), ...(swipes ? { shadowOpacity: 0, elevation: 0 } : null), paddingHorizontal: 14, paddingVertical: 12 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${amount}. ${tr('Open')}`} onPress={onOpen} style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: tint, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
          <Text style={{ fontSize: t.fs(17), color: plus ? L.moneyIn : L.blue, fontWeight: '800' }}>{entrySymbol(row) || (plus ? '↙' : '↗')}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
          <Text numberOfLines={1} style={{ color: L.ink, fontSize: t.fs(15.5), fontWeight: '600' }}>{title}</Text>
          <Text numberOfLines={1} style={{ color: L.secondary, fontSize: t.fs(12.5), marginTop: 2 }}>{meta}</Text>
        </View>
        <Text style={{ color: plus ? L.moneyIn : L.ink, fontSize: t.fs(16), fontWeight: '700', fontVariant: ['tabular-nums'] }}>{amount}</Text>
      </Pressable>
      {filled && <Text style={{ color: L.blue, fontSize: t.fs(12.5), marginTop: 8 }}>{row.cardPay || (row.tags || []).includes('card payment') ? tr('💳 Card payment') : tr('💵 To Cash wallet')}</Text>}
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
        <ChipRow wrap style={{ flex: 1 }}>
          {!!loan && <Chip small tone="good" icon="🤝" label={loan.label} accessibilityLabel={`${tr('Match to the loan')}: ${loan.label}`} onPress={loan.onPress} />}
          {choices.map((c, i) => (
            <Chip key={c.key} small tone={i === 0 && c.best && !loan ? 'good' : 'plain'} icon={i === 0 && c.best && !loan ? '✨' : undefined} label={c.label}
              accessibilityLabel={`${tr('Save as')} ${c.label}`} onPress={() => onSave(c)} />
          ))}
          <Chip small label="Other…" accessibilityLabel={tr('Choose another category')} onPress={onOpen} />
        </ChipRow>
        {(savable || !!loan) && (
          <Pressable accessibilityRole="button" accessibilityLabel={loan ? `${tr('Match to the loan')}: ${loan.label}` : best ? `${tr('Save as')} ${best.label}` : tr('Save')} onPress={saveBest} hitSlop={8}
            style={{ marginLeft: 8, height: 30, paddingHorizontal: 14, borderRadius: 15, backgroundColor: k.blue, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' }}>
            <Text style={{ color: '#fff', fontSize: t.fs(13), fontWeight: '600' }}>{tr(loan ? 'Match' : 'Save')}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
  return (
    <View style={{ marginBottom: 10 }}>
      {/* The swipe row is clipped to the card's corners and the shadow sits on a holder outside it, so no square edge shows under the card. */}
      {savable || loan
        ? (
          <View style={{ ...cardBox(L), borderWidth: 0 }}>
            <SwipeRow label={title} actionLabel={loan ? 'Match' : 'Save'} tone="good" separator={false} last radius={cardBox(L).borderRadius} onCommit={saveBest}>{card}</SwipeRow>
          </View>
        )
        : card}
    </View>
  );
}
