/**
 * A bank's symbol, drawn (not its name): a simple mark in the bank's colours for HDFC, ICICI, Axis, SBI, Yes, RBL and Federal (src/bankMarks.js has
 * the colours); a bank without one gets 🏦, a card from an unknown bank 💳. `card` adds a small credit-card badge in the corner, so a card shows
 * its bank's symbol AND that it is a credit card. These are simple drawings made for this app, not the banks' official artwork.
 */
import React from 'react';
import { View, Text } from 'react-native';
import Svg, { Path, Rect, Circle } from 'react-native-svg';
import { useTheme } from './theme';
import { bankMark } from './bankMarks';

function Shape({ m }) {
  const f = m.fg; const b = m.bg; const a = m.accent || m.fg;
  switch (m.logo) {
    case 'hdfc': return (<><Rect x="4.5" y="4.5" width="15" height="15" fill={a} /><Rect x="10.9" y="4.5" width="2.2" height="15" fill={f} /><Rect x="4.5" y="10.9" width="15" height="2.2" fill={f} /></>);
    case 'icici': return (<><Circle cx="12" cy="12" r="7.4" fill="none" stroke={f} strokeWidth="2" /><Circle cx="12" cy="8.6" r="1.5" fill={f} /><Rect x="10.9" y="11" width="2.2" height="6" rx="0.6" fill={f} /></>);
    case 'axis': return (<><Path d="M12 4.2 L20 20 H15.7 L12 12.4 L8.3 20 H4 Z" fill={f} /><Rect x="9" y="15.2" width="6" height="1.8" fill={b} /></>);
    case 'sbi': return (<><Circle cx="12" cy="12" r="8" fill={f} /><Circle cx="12" cy="10.4" r="2.5" fill={b} /><Path d="M10.5 12.3 H13.5 L14.4 18.4 H9.6 Z" fill={b} /></>);
    case 'yes': return (<Path d="M4.6 4.6 H9 L12 10 L15 4.6 H19.4 L13.9 13 V19.4 H10.1 V13 Z" fill={f} />);
    case 'rbl': return (<Path fillRule="evenodd" d="M7 4.4 H13.6 A4.3 4.3 0 0 1 14.6 12.8 L18 19.6 H13.9 L11 13.4 H10.6 V19.6 H7 Z M10.6 7.5 V10.5 H13.3 A1.5 1.5 0 0 0 13.3 7.5 Z" fill={f} />);
    case 'fed': return (<><Rect x="6.5" y="4.6" width="3.4" height="14.8" fill={f} /><Rect x="6.5" y="4.6" width="11" height="3.2" fill={f} /><Rect x="6.5" y="10.4" width="7.6" height="3" fill={f} /></>);
    default: return null;
  }
}

/** `name` the account's name, `kind` ('credit card', 'bank', 'cash'...), `card` true for a credit card; `size` in dp. */
export default function BankLogo({ name, kind = '', card = false, size = 28 }) {
  const t = useTheme();
  const k = t.iosTok;
  const m = bankMark(name, card ? 'credit card' : kind);
  const radius = Math.round(size * 0.28);
  const body = m.logo
    ? <Svg width={size} height={size} viewBox="0 0 24 24"><Shape m={m} /></Svg>
    : <Text style={{ fontSize: t.fs(size * 0.55) }}>{m.emoji || (card ? '💳' : '🏦')}</Text>;
  return (
    <View accessible={false} style={{ width: size, height: size, borderRadius: radius, backgroundColor: m.logo ? m.bg : k.fill, alignItems: 'center', justifyContent: 'center' }}>
      {body}
      {card && !!m.logo && (
        <View style={{ position: 'absolute', right: -size * 0.16, bottom: -size * 0.16, width: size * 0.5, height: size * 0.5, borderRadius: size * 0.14, backgroundColor: k.group, borderWidth: 1, borderColor: k.sep, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: t.fs(size * 0.3) }}>💳</Text>
        </View>
      )}
    </View>
  );
}
