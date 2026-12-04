/**
 * Small line icons for the app's own buttons, rows, card headers and badges, drawn like the dock's icons
 * (src/tabIcons.js: one stroke, rounded joins) so they sit in the glass look instead of emoji, which look different on
 * every phone. <UiIcon> puts one on a small tinted glass tile (a row's leading icon); <UiGlyph> draws it bare (inside a
 * button, next to a label). Emoji stay where they are content: user categories, chat, release notes, notification text.
 */
import React from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect, Circle, Line } from 'react-native-svg';
import TabIcon, { hasTabIcon } from './tabIcons';
import { useTheme } from './theme';
import { rgba } from './colour';
import { tintGlass, rimStyle } from './glassCore';

const S = (c) => ({ stroke: c, strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' });

const SHAPES = {
  close: (c) => <Path d="M6.5 6.5l11 11M17.5 6.5l-11 11" {...S(c)} strokeWidth={2.1} />,
  search: (c) => (<><Circle cx={10.6} cy={10.6} r={6.2} {...S(c)} /><Path d="M15.3 15.3 20 20" {...S(c)} strokeWidth={2.1} /></>),
  pin: (c) => (<><Path d="M12 21s-6.4-6-6.4-11a6.4 6.4 0 0 1 12.8 0c0 5-6.4 11-6.4 11z" {...S(c)} /><Circle cx={12} cy={10} r={2.3} {...S(c)} /></>),
  calendar: (c) => (<><Rect x={3.8} y={5.2} width={16.4} height={15} rx={2.6} {...S(c)} /><Path d="M3.8 9.8h16.4M8 3.4v3.2M16 3.4v3.2" {...S(c)} /><Circle cx={12} cy={14.6} r={1.2} fill={c} /></>),
  flag: (c) => (<><Path d="M5.5 21V4" {...S(c)} /><Path d="M5.5 4.6h11.2l-2.2 3.9 2.2 3.9H5.5" {...S(c)} /></>),
  plate: (c) => (<><Circle cx={12} cy={12} r={5.6} {...S(c)} /><Path d="M3.6 4v5.2a1.6 1.6 0 0 0 3.2 0V4M5.2 4v16M20.4 4c-1.8 0-2.8 2.4-2.8 6h2.8v10" {...S(c)} /></>),
  save: (c) => (<><Path d="M5 4h11.2L20 7.8V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" {...S(c)} /><Path d="M8 4v5h7V4M7.6 20v-6h8.8v6" {...S(c)} /></>),
  handshake: (c) => (<><Path d="M2.8 11.4 6.6 7.6l3.2 1.6 2.6-1.6 3.4.2 4.4 3.6" {...S(c)} /><Path d="M6.6 12.8l3.8 3.8a1.2 1.2 0 0 0 1.7 0l4.8-4.8-3.4-3.6-3 2.2a1.4 1.4 0 0 1-2-2" {...S(c)} /><Path d="M9 15.2l-1 1M11 17.2l-1 1" {...S(c)} /></>),
  bell: (c) => (<><Path d="M6.2 16.6V11a5.8 5.8 0 0 1 11.6 0v5.6l1.6 1.8H4.6z" {...S(c)} /><Path d="M10 20.4a2.2 2.2 0 0 0 4 0" {...S(c)} /></>),
  globe: (c) => (<><Circle cx={12} cy={12} r={8.4} {...S(c)} /><Path d="M3.8 12h16.4M12 3.6c2.4 2.4 3.4 5.2 3.4 8.4s-1 6-3.4 8.4c-2.4-2.4-3.4-5.2-3.4-8.4s1-6 3.4-8.4z" {...S(c)} /></>),
  textSize: (c) => (<><Path d="M3.6 18.6 8.4 6.4l4.8 12.2M5.4 14.2h6" {...S(c)} /><Path d="M14.6 18.6l3-7.2 3 7.2M15.6 16.2h4" {...S(c)} /></>),
  cloud: (c) => <Path d="M7.2 18.4h10.2a3.8 3.8 0 0 0 .6-7.6 5.6 5.6 0 0 0-10.8-1A4.4 4.4 0 0 0 7.2 18.4z" {...S(c)} />,
  wifi: (c) => (<><Path d="M3.4 9.4a12.4 12.4 0 0 1 17.2 0M6.4 12.6a8 8 0 0 1 11.2 0M9.4 15.8a3.6 3.6 0 0 1 5.2 0" {...S(c)} /><Circle cx={12} cy={19} r={1.2} fill={c} /></>),
  shield: (c) => (<><Path d="M12 3.4 19 6v5.6c0 4.4-3 7.8-7 9-4-1.2-7-4.6-7-9V6z" {...S(c)} /><Path d="m9 12 2.2 2.2L15.2 10" {...S(c)} /></>),
  info: (c) => (<><Circle cx={12} cy={12} r={8.4} {...S(c)} /><Path d="M12 11v5.4" {...S(c)} strokeWidth={2} /><Circle cx={12} cy={7.9} r={1.1} fill={c} /></>),
  warning: (c) => (<><Path d="M12 4 21 19.4H3z" {...S(c)} /><Path d="M12 10v4.4" {...S(c)} strokeWidth={2} /><Circle cx={12} cy={16.9} r={1.1} fill={c} /></>),
  check: (c) => (<><Circle cx={12} cy={12} r={8.4} {...S(c)} /><Path d="m8.2 12.3 2.6 2.6 5-5.4" {...S(c)} strokeWidth={2} /></>),
  moon: (c) => <Path d="M19.4 14.6A7.8 7.8 0 0 1 9.4 4.6a7.8 7.8 0 1 0 10 10z" {...S(c)} />,
  sun: (c) => (<><Circle cx={12} cy={12} r={4} {...S(c)} /><Path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4" {...S(c)} /></>),
  sunrise: (c) => (<><Path d="M7.6 16a4.4 4.4 0 0 1 8.8 0M3 19.4h18M12 4.4v4M4.8 10.4l1.6 1.2M19.2 10.4l-1.6 1.2" {...S(c)} /></>),
  contrast: (c) => (<><Circle cx={12} cy={12} r={8.4} {...S(c)} /><Path d="M12 3.6a8.4 8.4 0 0 1 0 16.8z" fill={c} /></>),
  gear: (c) => (<><Circle cx={12} cy={12} r={3.2} {...S(c)} /><Path d="M12 3.5v2.6M12 17.9v2.6M3.5 12h2.6M17.9 12h2.6M6 6l1.9 1.9M16.1 16.1L18 18M6 18l1.9-1.9M16.1 7.9L18 6" {...S(c)} /></>),
  person: (c) => (<><Circle cx={12} cy={8} r={3.6} {...S(c)} /><Path d="M4.8 20.2a7.2 7.2 0 0 1 14.4 0" {...S(c)} /></>),
  ruler: (c) => (<><Rect x={3} y={8} width={18} height={8} rx={1.6} {...S(c)} /><Path d="M7 8v3M10.4 8v4.4M13.8 8v3M17.2 8v4.4" {...S(c)} /></>),
  scale: (c) => (<><Path d="M12 4v16M7 20h10M5 7.4h14M5 7.4 2.6 13a2.6 2.6 0 0 0 4.8 0zM19 7.4 16.6 13a2.6 2.6 0 0 0 4.8 0z" {...S(c)} /></>),
  steps: (c) => (<><Path d="M7.6 13.6c-1.6 0-2.6-1.6-2.6-4s1-5 2.8-5 2.6 2.4 2.4 5-1 4-2.6 4zM6 16.4h3.6M16.4 18c-1.6 0-2.6-1.6-2.6-4s1-5 2.8-5 2.6 2.4 2.4 5-1 4-2.6 4zM14.8 20.8h3.6" {...S(c)} /></>),
  drop: (c) => <Path d="M12 3.4s-6.2 6.6-6.2 11a6.2 6.2 0 0 0 12.4 0c0-4.4-6.2-11-6.2-11z" {...S(c)} />,
  phone: (c) => (<><Rect x={6.6} y={2.8} width={10.8} height={18.4} rx={2.6} {...S(c)} /><Path d="M10.6 18h2.8" {...S(c)} /></>),
  call: (c) => <Path d="M5 4.4h3.4l1.6 4-2.2 1.4a10.6 10.6 0 0 0 6.4 6.4l1.4-2.2 4 1.6V19a1.6 1.6 0 0 1-1.8 1.6A15.4 15.4 0 0 1 3.4 6.2 1.6 1.6 0 0 1 5 4.4z" {...S(c)} />,
  mail: (c) => (<><Rect x={3.2} y={5.4} width={17.6} height={13.2} rx={2.2} {...S(c)} /><Path d="m3.8 6.6 8.2 6.4 8.2-6.4" {...S(c)} /></>),
  lock: (c) => (<><Rect x={4.8} y={10.4} width={14.4} height={10} rx={2.2} {...S(c)} /><Path d="M8 10.4V7.6a4 4 0 0 1 8 0v2.8" {...S(c)} /><Circle cx={12} cy={15.4} r={1.3} fill={c} /></>),
  fingerprint: (c) => (<><Path d="M6.2 9.4a6.4 6.4 0 0 1 11.6 0M5.4 14.2c.6-1.4.6-2.6.6-3.4M8.8 19.6c1.4-2 2-4.4 2-6.6a1.2 1.2 0 0 1 2.4 0c0 2.6-.6 5.2-2 7.4M12.6 20.4c1.4-1.8 2.6-4.8 2.6-7.4a3.2 3.2 0 0 0-6.4 0c0 1.8-.6 3.8-1.6 5.2M17.6 17.6c.4-1.4.6-3 .6-4.6" {...S(c)} /></>),
  keypad: (c) => (<>{[6, 12, 18].flatMap((x) => [6, 12, 18].map((y) => <Circle key={`${x}${y}`} cx={x} cy={y} r={1.6} fill={c} />))}</>),
  sos: (c) => (<><Circle cx={12} cy={12} r={8.4} {...S(c)} /><Circle cx={12} cy={12} r={3.6} {...S(c)} /><Path d="M6 6l3.4 3.4M18 6l-3.4 3.4M6 18l3.4-3.4M18 18l-3.4-3.4" {...S(c)} /></>),
  medical: (c) => (<><Rect x={3.6} y={3.6} width={16.8} height={16.8} rx={4} {...S(c)} /><Path d="M12 8v8M8 12h8" {...S(c)} strokeWidth={2.1} /></>),
  pill: (c) => (<><Rect x={3.2} y={8.4} width={17.6} height={7.2} rx={3.6} transform="rotate(-40 12 12)" {...S(c)} /><Path d="M12 7.6v8.8" {...S(c)} transform="rotate(-40 12 12)" /></>),
  layers: (c) => (<><Path d="M12 4 21 8.6 12 13.2 3 8.6z" {...S(c)} /><Path d="m3 12.6 9 4.6 9-4.6M3 16.4 12 21l9-4.6" {...S(c)} /></>),
  image: (c) => (<><Rect x={3.4} y={4.6} width={17.2} height={14.8} rx={2.4} {...S(c)} /><Circle cx={8.6} cy={9.4} r={1.6} {...S(c)} /><Path d="m4 17.4 5-5 3.6 3.6 2.6-2.6 4.6 4.6" {...S(c)} /></>),
  music: (c) => (<><Path d="M9.4 17.4V5.6l10-2v11.8" {...S(c)} /><Circle cx={7} cy={17.4} r={2.4} {...S(c)} /><Circle cx={17} cy={15.4} r={2.4} {...S(c)} /></>),
  doc: (c) => (<><Path d="M6.4 3.4h7.4l4.8 4.8V19.6a1 1 0 0 1-1 1H6.4a1 1 0 0 1-1-1V4.4a1 1 0 0 1 1-1z" {...S(c)} /><Path d="M13.6 3.6v4.8h4.8M8.6 12.6h6.8M8.6 16h5" {...S(c)} /></>),
  note: (c) => (<><Path d="M14.6 4.6 19.4 9.4 9 19.8H4.2V15z" {...S(c)} /><Path d="m12.4 6.8 4.8 4.8" {...S(c)} /></>),
  money: (c) => (<><Rect x={2.8} y={6.4} width={18.4} height={11.2} rx={2.2} {...S(c)} /><Circle cx={12} cy={12} r={2.6} {...S(c)} /><Path d="M6 9.6v4.8M18 9.6v4.8" {...S(c)} /></>),
  card: (c) => (<><Rect x={2.8} y={5.4} width={18.4} height={13.2} rx={2.2} {...S(c)} /><Path d="M2.8 9.8h18.4M6.4 15h3.6" {...S(c)} /></>),
  receipt: (c) => (<><Path d="M5.6 3.4h12.8v17.2l-2.1-1.4-2.1 1.4-2.2-1.4-2.1 1.4-2.2-1.4-2.1 1.4z" {...S(c)} /><Path d="M9 8.4h6M9 11.8h6M9 15.2h3.6" {...S(c)} /></>),
  bank: (c) => (<><Path d="M3.4 9 12 4l8.6 5M4.4 20h15.2M6 9.6v7.6M10 9.6v7.6M14 9.6v7.6M18 9.6v7.6" {...S(c)} /></>),
  battery: (c) => (<><Rect x={2.8} y={7.4} width={16} height={9.2} rx={2} {...S(c)} /><Path d="M21.2 10.6v2.8M5.8 10.4v3.2M9 10.4v3.2" {...S(c)} /></>),
  wrench: (c) => <Path d="M14.6 4a4.6 4.6 0 0 0-4.4 6l-6 6a1.8 1.8 0 0 0 2.6 2.6l6-6a4.6 4.6 0 0 0 6-4.4l-2.8 2.8-2.6-.6-.6-2.6z" {...S(c)} />,
  chat: (c) => <Path d="M4 6.4a2.4 2.4 0 0 1 2.4-2.4h11.2A2.4 2.4 0 0 1 20 6.4v7.2a2.4 2.4 0 0 1-2.4 2.4H10l-4.4 3.8V16H6.4A2.4 2.4 0 0 1 4 13.6z" {...S(c)} />,
  refresh: (c) => (<><Path d="M19.4 11A7.6 7.6 0 0 0 5.6 7.4M4.6 13a7.6 7.6 0 0 0 13.8 3.6" {...S(c)} /><Path d="M5.2 3.6v4.2h4.2M18.8 20.4v-4.2h-4.2" {...S(c)} /></>),
  sparkle: (c) => <Path d="M12 3.4l1.8 5.4 5.4 1.8-5.4 1.8L12 17.8l-1.8-5.4L4.8 10.6l5.4-1.8zM18.4 15.6l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" {...S(c)} />,
  share: (c) => (<><Path d="M12 15V3.8M7.8 8 12 3.8 16.2 8" {...S(c)} /><Path d="M5 12.4v6.2a1.6 1.6 0 0 0 1.6 1.6h10.8a1.6 1.6 0 0 0 1.6-1.6v-6.2" {...S(c)} /></>),
  download: (c) => (<><Path d="M12 3.8V15M7.8 10.8 12 15l4.2-4.2" {...S(c)} /><Path d="M5 19.6h14" {...S(c)} /></>),
  folder: (c) => <Path d="M3.4 6.4a1.6 1.6 0 0 1 1.6-1.6h4.4l2 2.2h7.6a1.6 1.6 0 0 1 1.6 1.6v9.8a1.6 1.6 0 0 1-1.6 1.6H5a1.6 1.6 0 0 1-1.6-1.6z" {...S(c)} />,
  login: (c) => (<><Path d="M13.6 4h4.8a1.6 1.6 0 0 1 1.6 1.6v12.8a1.6 1.6 0 0 1-1.6 1.6h-4.8" {...S(c)} /><Path d="M3.8 12h10.4M10.6 8.2 14.4 12l-3.8 3.8" {...S(c)} /></>),
  logout: (c) => (<><Path d="M10.4 4H5.6A1.6 1.6 0 0 0 4 5.6v12.8A1.6 1.6 0 0 0 5.6 20h4.8" {...S(c)} /><Path d="M9.6 12H20M16.4 8.2 20.2 12l-3.8 3.8" {...S(c)} /></>),
  undo: (c) => (<><Path d="M9 5 4.6 9.4 9 13.8" {...S(c)} /><Path d="M4.8 9.4h9.4a5.2 5.2 0 0 1 0 10.4H9.6" {...S(c)} /></>),
  scissors: (c) => (<><Circle cx={6.4} cy={7} r={2.6} {...S(c)} /><Circle cx={6.4} cy={17} r={2.6} {...S(c)} /><Path d="M8.6 8.4 20 17.4M8.6 15.6 20 6.6" {...S(c)} /></>),
  plus: (c) => <Path d="M12 5v14M5 12h14" {...S(c)} strokeWidth={2.1} />,
  repeat: (c) => (<><Path d="M4.4 11V9.4a2.6 2.6 0 0 1 2.6-2.6h12.2M16.2 3.8l3 3-3 3M19.6 13v1.6a2.6 2.6 0 0 1-2.6 2.6H4.8M7.8 20.2l-3-3 3-3" {...S(c)} /></>),
  flame: (c) => <Path d="M12 21a6 6 0 0 0 6-6c0-4-3-6-3.6-9.6C12.4 7 11.4 9 11.6 11.2 10.2 10.6 9.4 9.4 9.2 8 7.2 9.8 6 12.2 6 15a6 6 0 0 0 6 6z" {...S(c)} />,
  pencil: (c) => (<><Path d="M15.4 4.4l4.2 4.2L8.4 19.8H4.2v-4.2z" {...S(c)} /><Path d="m13.2 6.6 4.2 4.2" {...S(c)} /></>),
  bolt: (c) => <Path d="M13 3 5.4 13.4h6L10.6 21l8-10.6h-6z" {...S(c)} />,
  bulb: (c) => (<><Path d="M9 17.2h6M9.8 20.4h4.4M8.8 14.4a6 6 0 1 1 6.4 0c-.6.4-.8 1-.8 1.6v1.2H9.6V16c0-.6-.2-1.2-.8-1.6z" {...S(c)} /></>),
  speaker: (c) => (<><Path d="M4 9.6h3.6l5-4.2v13.2l-5-4.2H4z" {...S(c)} /><Path d="M16 9a4.2 4.2 0 0 1 0 6M18.6 6.6a7.6 7.6 0 0 1 0 10.8" {...S(c)} /></>),
  gift: (c) => (<><Rect x={3.6} y={8.4} width={16.8} height={4} rx={1} {...S(c)} /><Path d="M5.2 12.4v7.2h13.6v-7.2M12 8.4v11.2M12 8.4C10.6 5 7 4.6 7 6.8s3.6 1.6 5 1.6c1.4 0 5 .6 5-1.6S13.4 5 12 8.4z" {...S(c)} /></>),
  activity: (c) => <Path d="M3 12.4h4l2.4-6 4.4 12 2.4-6H21" {...S(c)} />,
  stop: (c) => <Rect x={6} y={6} width={12} height={12} rx={2.4} fill={c} />,
  play: (c) => <Path d="M8 5.4v13.2L18.6 12z" fill={c} stroke={c} strokeWidth={1.2} strokeLinejoin="round" />,
  sort: (c) => <Path d="M8 4.4v15M4.6 7.8 8 4.4l3.4 3.4M16 19.6v-15M12.6 16.2l3.4 3.4 3.4-3.4" {...S(c)} />,
  menu: (c) => <Path d="M4.4 7h15.2M4.4 12h15.2M4.4 17h15.2" {...S(c)} />,
  tools: (c) => (<><Rect x={3.4} y={7.6} width={17.2} height={12} rx={2.2} {...S(c)} /><Path d="M9 7.6V5.8A1.4 1.4 0 0 1 10.4 4.4h3.2A1.4 1.4 0 0 1 15 5.8v1.8M3.4 12.6h17.2M10.4 12.6v1.8h3.2v-1.8" {...S(c)} /></>),
  milk: (c) => (<><Path d="M9 3.4h6M9.6 3.4v2.8L7.4 9.4v10.2a1 1 0 0 0 1 1h7.2a1 1 0 0 0 1-1V9.4l-2.2-3.2V3.4" {...S(c)} /><Path d="M7.4 12.4h9.2" {...S(c)} /></>),
  alarm: (c) => (<><Circle cx={12} cy={13} r={7} {...S(c)} /><Path d="M12 9.4V13l2.4 1.6M4.4 5.8l2.8-2.2M19.6 5.8l-2.8-2.2" {...S(c)} /></>),
  mic: (c) => (<><Rect x={9} y={3.4} width={6} height={11.2} rx={3} {...S(c)} /><Path d="M5.8 11.2a6.2 6.2 0 0 0 12.4 0M12 17.4v3.2" {...S(c)} /></>),
  arrowRight: (c) => <Path d="M4.6 12h14.4M13.6 6.6 19 12l-5.4 5.4" {...S(c)} strokeWidth={2} />,
  chevronLeft: (c) => <Path d="M14.6 5.4 8 12l6.6 6.6" {...S(c)} strokeWidth={2.2} />,
  arrowLeft: (c) => <Path d="M19.4 12H5M10.4 6.6 5 12l5.4 5.4" {...S(c)} strokeWidth={2} />,
  dot: (c) => <Circle cx={12} cy={12} r={5} fill={c} />,
};

/** The names drawn here, plus the dock's (tabIcons.js): both can be asked for by name. */
export const hasUiIcon = (name) => typeof name === 'string' && (!!SHAPES[name] || hasTabIcon(name));

/** One icon, bare: in a button, next to a label, in a small badge. */
export function UiGlyph({ name, size = 18, color }) {
  const t = useTheme();
  const c = color || t.text;
  if (!SHAPES[name]) return hasTabIcon(name) ? <TabIcon name={name} color={c} size={size} /> : null;
  return <Svg width={size} height={size} viewBox="0 0 24 24">{SHAPES[name](c)}</Svg>;
}

/**
 * One icon on a small tile of tinted glass (a row's leading icon, a card header's): the tone at a pale strength with
 * the glass rim, and the icon in the tone itself. `size` is the tile's side.
 */
export function UiIcon({ name, size = 32, tone }) {
  const t = useTheme();
  const c = tone || t.accent;
  return (
    <View style={{ width: size, height: size, borderRadius: Math.round(size * 0.32), alignItems: 'center', justifyContent: 'center', backgroundColor: tintGlass(t, rgba(c, 0.16)), ...rimStyle(t.glass.rim, 1) }}>
      <UiGlyph name={name} size={Math.round(size * 0.6)} color={c} />
    </View>
  );
}

export default UiIcon;
