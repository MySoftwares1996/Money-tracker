/**
 * Daily Expenses > Accounts (iOS look): one compact row per account - a bank-coloured circle with the first letter, the name with what
 * was spent from it this month, the balance (and when it was last updated), and a small refresh (or a ＋ for cash).
 * The figures come from accountCardFigures in src/expensesHomeCore.js.
 */
import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { useTheme } from './theme';
import { tr, trf } from './i18n';
import { inr } from './store';
import { useExpensesLook } from './expensesLook';
import { initialOf } from './expensesHomeCore';
import { dueBadge, limitUsed } from './cardAccountCore';
import { blend } from './colour';
import { bankMark, markTextSize } from './bankMarks';
import BankLogo from './BankLogo';
import { StaggerItem } from './kit';
import { Chip } from './kit/Chip';
import { useIntroOnce, CountText } from './HomeMotion';
import { useCountUp } from './iosMotion';

const shortDay = (d) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

export function AccountCard({ name, kindLabel, spent, balance, updated, tint, isCash, canRefresh, onPress, onRefresh, onAdd, index = 0, card = null }) {
  const t = useTheme();
  const L = useExpensesLook();
  const intro = useIntroOnce('expenses-accounts');          // the figures count up once per start
  const panel = L.bank[tint % L.bank.length];
  const owing = card && card.setup ? card.owed > 0 : balance < 0;
  const mark = bankMark(name, card ? 'credit card' : isCash ? 'cash' : kindLabel);
  const usage = card ? limitUsed(card) : null;
  const badge = card && card.due ? dueBadge(card.daysToDue) : null;
  const badgeColour = badge ? (badge.tone === 'red' ? L.danger : badge.tone === 'amber' ? L.warn || t.iosTok.icons.orange : L.live || t.iosTok.green) : null;
  // Ledger: one 52 dp row of the group's list: a 28 dp coloured initial, the name with what was spent this month, the balance.
  return (
    <StaggerItem index={index}>
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52 }}>
      {index > 0 && <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 38, right: 0, height: 1, backgroundColor: L.hair }} />}
      <Pressable accessibilityRole="button" accessibilityLabel={`${name}. ${kindLabel}. ${tr('Spent this month')} ${inr(spent)}. ${tr('Balance')} ${inr(balance)}`} onPress={onPress}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingVertical: 6 }}>
        {mark.logo || mark.emoji || card ? (
          <View style={{ marginRight: 10 }}><BankLogo name={name} kind={isCash ? 'cash' : kindLabel} card={!!card} size={28} /></View>
        ) : (
          <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: panel, alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1} style={{ color: L.ink, fontSize: markTextSize(mark.text || initialOf(name), 28), fontWeight: '800', letterSpacing: -0.2 }}>{mark.text || initialOf(name)}</Text>
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: L.ink, fontSize: t.fs(14), fontWeight: '700' }}>{name}</Text>
          {usage ? (
            <>
              {/* A card with a limit: the bill and statement on one line, then how much of the limit is used (a bar), the due badge on the right. */}
              <Text numberOfLines={2} style={{ color: L.secondary, fontSize: t.fs(11.5), marginTop: 1 }}>
                {`${card.bill ? `${tr('Bill')} ${inr(card.bill.amount)} · ` : ''}${card.statement ? `${tr('Statement')} ${shortDay(card.bill ? card.bill.statement : card.statement)} · ${tr('next')} ${shortDay(card.statement)}` : `${tr('Spent')} ${inr(spent)} · ${kindLabel}`}`}
              </Text>
              <View accessibilityElementsHidden importantForAccessibility="no" style={{ height: 6, borderRadius: 3, backgroundColor: L.hair, marginTop: 7, overflow: 'hidden' }}>
                <View style={{ width: `${Math.round(usage.pct * 100)}%`, height: 6, borderRadius: 3, backgroundColor: usage.high ? L.danger : L.primary }} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 3 }}>
                <Text numberOfLines={1} style={{ color: L.secondary, fontSize: t.fs(11) }}>{`${tr('Used')} ${inr(usage.used)} ${tr('of')} ${inr(usage.limit)}`}</Text>
                <Text style={{ color: usage.high ? L.danger : L.secondary, fontSize: t.fs(11), fontWeight: usage.high ? '700' : '400' }}>{`${Math.round(usage.pct * 100)}%`}</Text>
              </View>
            </>
          ) : (
            <>
          <CountText play={intro} text={`${tr('Spent')} ${inr(spent)} · ${kindLabel}`} numberOfLines={1} style={{ color: L.secondary, fontSize: t.fs(11.5), marginTop: 1 }} />
            {!!card && card.setup && card.limit > 0 && <Text numberOfLines={1} style={{ color: L.secondary, fontSize: t.fs(11.5) }}>{`${tr('Limit')} ${inr(card.limit)} · ${tr('Available')} ${inr(card.available)}`}</Text>}
            {!!card && !!card.due && (
              <Text numberOfLines={1} style={{ color: card.owed > 0 && card.daysToDue <= 3 ? L.danger : L.secondary, fontSize: t.fs(11.5), fontWeight: card.owed > 0 && card.daysToDue <= 3 ? '700' : '400' }}>
                {`${card.bill ? `${tr('Bill')} ${inr(card.bill.amount)} · ` : card.statement ? `${tr('Statement')} ${shortDay(card.statement)} · ` : ''}${tr('Due')} ${shortDay(card.due)} · ${card.daysToDue === 0 ? tr('Due today') : trf('in {n} days', { n: card.daysToDue })}`}
              </Text>
            )}
            {!!card && !!card.due && !!card.bill && !!card.statement && (
              <Text numberOfLines={1} style={{ color: L.secondary, fontSize: t.fs(11.5) }}>{`${tr('Statement')} ${shortDay(card.bill.statement)} · ${tr('next')} ${shortDay(card.statement)}`}</Text>
            )}
            {!!card && !card.due && !!card.bill && !!card.statement && (
              <Text numberOfLines={1} style={{ color: L.secondary, fontSize: t.fs(11.5) }}>{`${tr('Bill paid')} · ${tr('Next statement')} ${shortDay(card.statement)}`}</Text>
            )}
              </>
          )}
        </View>
        <View style={{ alignItems: 'flex-end', marginLeft: 8 }}>
          {badge ? <View style={{ backgroundColor: blend(badgeColour, 0.16, L.card), borderRadius: 12, paddingHorizontal: 9, height: 22, justifyContent: 'center', marginBottom: 3 }}><Text numberOfLines={1} style={{ color: badgeColour, fontSize: t.fs(11), fontWeight: '700' }}>{tr(badge.text)}</Text></View> : null}
          <CountText play={intro} text={card && card.setup ? inr(card.owed) : inr(balance)} numberOfLines={1} style={{ color: owing ? L.danger : L.ink, fontSize: t.fs(14), fontWeight: '800', fontVariant: ['tabular-nums'] }} />
          {card && card.setup ? <Text numberOfLines={1} style={{ color: L.secondary, fontSize: t.fs(10.5) }}>{tr('To pay')}</Text> : !!updated && <Text numberOfLines={1} style={{ color: L.secondary, fontSize: t.fs(10.5) }}>{updated}</Text>}
        </View>
      </Pressable>
      {(canRefresh || isCash) && (
        <Pressable accessibilityRole="button" accessibilityLabel={isCash ? `${tr('Add')} ${name}` : `${tr('Update balance')}: ${name}`} onPress={isCash ? onAdd : onRefresh} hitSlop={6}
          style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: L.chip, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: L.primary, fontSize: t.fs(15), fontWeight: '800' }}>{isCash ? '＋' : '⟳'}</Text>
          </View>
        </Pressable>
      )}
    </View>
    </StaggerItem>
  );
}

/** The accounts of one kind as one grouped list card (hairlines between rows). */
export function AccountsGroupCard({ children }) {
  const L = useExpensesLook();
  return <View style={{ backgroundColor: L.card, borderRadius: L.radius, borderWidth: L.border ? 1 : 0, borderColor: L.border, paddingHorizontal: 12, marginBottom: 10 }}>{children}</View>;
}

/** The ink summary card of the Accounts tab: what is in the accounts, what is owed on cards, what was spent this month. */
export function AccountsSummary({ balance = 0, toPay = 0, spent = 0, count = 0, label }) {
  const t = useTheme();
  const L = useExpensesLook();
  const H = L.hero;
  const balShown = inr(useCountUp(Math.round(balance)));
  const owedShown = inr(useCountUp(Math.round(toPay)));
  const spentShown = inr(useCountUp(Math.round(spent)));
  const cell = (cap, val, first, danger) => (
    <View style={{ flex: 1, paddingLeft: first ? 0 : 10, borderLeftWidth: first ? 0 : 1, borderLeftColor: H.hair }}>
      <Text numberOfLines={1} style={{ color: H.dim, fontSize: t.fs(10.5) }}>{cap}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: danger ? H.over : H.ink, fontSize: t.fs(16), fontWeight: '800', marginTop: 1, fontVariant: ['tabular-nums'] }}>{val}</Text>
    </View>
  );
  return (
    <View accessible accessibilityLabel={`${tr('In your accounts')} ${inr(balance)}. ${tr('To pay on cards')} ${inr(toPay)}. ${tr('Spent')} ${inr(spent)}`} style={{ backgroundColor: H.bg, borderRadius: 22, paddingHorizontal: 18, paddingVertical: 12, marginBottom: 10 }}>
      <Text numberOfLines={1} style={{ color: H.dim, fontSize: t.fs(10.5), fontWeight: '700', letterSpacing: 0.7, textTransform: 'uppercase' }}>{`${count} ${tr(count === 1 ? 'account' : 'accounts')}${label ? ` · ${label}` : ''}`}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ color: H.ink, fontSize: t.fs(30), fontWeight: '800', letterSpacing: -0.6, marginTop: 2, fontVariant: ['tabular-nums'] }}>{balShown}</Text>
      <View style={{ flexDirection: 'row', marginTop: 10, paddingTop: 9, borderTopWidth: 1, borderTopColor: H.hair }}>
        {cell(tr('To pay on cards'), owedShown, true, toPay > 0)}
        {cell(tr('Spent this month'), spentShown, false, false)}
      </View>
    </View>
  );
}

/** "＋ Add bank" under a group: a small chip (30 dp, 44 dp to touch). */
export function AddAccountCard({ label, onPress }) {
  return <View style={{ flexDirection: 'row', marginBottom: 10 }}><Chip tone="blue" label={`＋ ${label}`} accessibilityLabel={label} onPress={onPress} /></View>;
}

export default AccountCard;
