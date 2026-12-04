/**
 * The "glass" tool icons, as plain data (no React), so the tests and scripts/render-icons.mjs can read them too.
 * src/glassIcons.js draws them with react-native-svg.
 *
 * Every icon is a rounded-square tile with a top-to-bottom colour gradient, a light rim (brighter at the top left)
 * and a symbol made of layered see-through shapes: a frosted white body, a tinted glass accent with a soft glow behind
 * it, and a faint shadow under it. react-native-svg has no blur, so the glow and the frost are radial and linear
 * gradients over a few low-opacity layers. A dark theme gets the "tinted" tile: a grey-to-black gradient with the same
 * colourful symbol.
 *
 * All drawing happens on a 100 x 100 grid. A shape is [tag, attrs]: tag is path, circle, ellipse or rect, attrs use
 * react-native-svg's camelCase names, and a paint written '@name' is one of the gradients in glassDefs().
 * This file is the icons' palette: the one place their colours live (scripts/check.js allows hex colours here).
 */

/* ---------- the palette: each tool's tile (top, bottom) and its glass accent (light, deep) ---------- */
export const GLASS_TOOLS = {
  Notes: { tile: ['#FFE07A', '#F5A623'], acc: ['#FFF6C9', '#FFD36B'], mark: ['#FF9F43', '#E8710A'], draw: 'notes', emoji: '📝' },
  Scanner: { tile: ['#7FE6F2', '#1593C9'], acc: ['#E9FBFF', '#B8EEFA'], mark: ['#00E0FF', '#0088CC'], draw: 'scanner', emoji: '📄' },
  Expenses: { tile: ['#FF9A8B', '#E8384F'], acc: ['#FFF0EE', '#FFD0C9'], mark: ['#FFD95A', '#F5A300'], draw: 'wallet', emoji: '💸' },
  Investment: { tile: ['#6EE7B7', '#0E9F6E'], acc: ['#E8FFF5', '#B9F5DC'], mark: ['#FFFFFF', '#D1FAE5'], draw: 'growth', emoji: '📈' },
  Epfo: { tile: ['#8FA8FF', '#3346C7'], acc: ['#EEF2FF', '#C9D4FF'], mark: ['#FFD86B', '#F2A93B'], draw: 'bank', emoji: '🏛️' },
  Loans: { tile: ['#F5A3E8', '#B03FC4'], acc: ['#FFF0FC', '#F7CDEF'], mark: ['#FFD95A', '#F5A300'], draw: 'coins', emoji: '🤝' },
  Interest: { tile: ['#80E4D6', '#139A9A'], acc: ['#ECFFFC', '#BFF3EC'], mark: ['#FFFFFF', '#C8F5EE'], draw: 'percent', emoji: '％' },
  Insurance: { tile: ['#8CC8FF', '#2563EB'], acc: ['#EEF6FF', '#C7E0FF'], mark: ['#5CF2B0', '#16B87A'], draw: 'shield', emoji: '🛡️' },
  HealthDashboard: { tile: ['#9AD7FF', '#1E88E5'], acc: ['#F0F9FF', '#CBE9FF'], mark: ['#FF7A8A', '#E5384F'], draw: 'pulseCard', emoji: '📊' },
  Steps: { tile: ['#FFB27A', '#F0542D'], acc: ['#FFF3EA', '#FFD6BD'], mark: ['#FFFFFF', '#FFE2D1'], draw: 'steps', emoji: '👟' },
  Water: { tile: ['#A6F0FF', '#1C8CF0'], acc: ['#F2FCFF', '#C6ECFF'], mark: ['#4FC3FF', '#1268E8'], draw: 'drop', emoji: '💧' },
  Deliveries: { tile: ['#B8E4FF', '#2F6FDB'], acc: ['#FFFFFF', '#E3F1FF'], mark: ['#FFFFFF', '#DCEBFF'], draw: 'bottle', emoji: '🥛' },
  ScreenTime: { tile: ['#A5A8FF', '#4B3FD1'], acc: ['#F1F0FF', '#D3D1FF'], mark: ['#7CF0E0', '#22B8CF'], draw: 'phone', emoji: '📱' },
  HealthRecords: { tile: ['#FFFFFF', '#DDE3EC'], acc: ['#FFFFFF', '#E9EEF5'], mark: ['#FF6B6B', '#E02D3C'], draw: 'records', emoji: '🩺', light: true },
  HealthMeasures: { tile: ['#FFA3B5', '#E5306A'], acc: ['#FFF0F4', '#FFCCD8'], mark: ['#FFFFFF', '#FFD9E3'], draw: 'heart', emoji: '❤️' },
  Habits: { tile: ['#B4F07A', '#3DB54A'], acc: ['#F3FFE8', '#CFF5B4'], mark: ['#2FBF4F', '#118A33'], draw: 'target', emoji: '🎯' },
  Medicines: { tile: ['#FFFFFF', '#E3DEF2'], acc: ['#FFFFFF', '#EEE9FA'], mark: ['#FF7AA8', '#E0306E'], draw: 'capsule', emoji: '💊', light: true },
  Occasions: { tile: ['#FFA6D2', '#D9358C'], acc: ['#FFF1F8', '#FFD0E7'], mark: ['#FFD95A', '#F5A300'], draw: 'gift', emoji: '🎂' },
  Documents: { tile: ['#9DB4D9', '#3E5A8C'], acc: ['#F1F5FC', '#CFDBEE'], mark: ['#6EC6FF', '#2B7FE0'], draw: 'idCard', emoji: '🪪' },
  Shopkeeper: { tile: ['#FFD27A', '#E8920C'], acc: ['#FFF9EC', '#FFE6B8'], mark: ['#FF6B57', '#D9361F'], draw: 'shop', emoji: '🏪' },
  Vehicles: { tile: ['#FF9C9C', '#D7263D'], acc: ['#FFF0F0', '#FFD0D0'], mark: ['#3A3F4B', '#14171F'], draw: 'car', emoji: '🚗' },
  Alarms: { tile: ['#FFCF70', '#F2711C'], acc: ['#FFF8EA', '#FFE3B5'], mark: ['#FF5B5B', '#D92B2B'], draw: 'alarm', emoji: '⏰' },
  Reader: { tile: ['#FFFFFF', '#E1E6EE'], acc: ['#FFFFFF', '#EAF0F7'], mark: ['#4FC3FF', '#1D5FE8'], draw: 'reader', emoji: '🔎', light: true },
  Calculator: { tile: ['#B9C2D0', '#5B6577'], acc: ['#F6F8FB', '#DCE2EA'], mark: ['#FFB547', '#F27A1A'], draw: 'calculator', emoji: '🧮' },
  Passwords: { tile: ['#7FD8E8', '#16698C'], acc: ['#EEFBFF', '#C2EAF5'], mark: ['#FFD86B', '#F2A93B'], draw: 'lock', emoji: '🔐' },
  Settings: { tile: ['#D5DAE3', '#7D8697'], acc: ['#FBFCFE', '#E2E6ED'], mark: ['#8B6BFF', '#5B3FE0'], draw: 'gear', emoji: '⚙️' },
  LoanEmi: { tile: ['#B7A6FF', '#5B47D6'], acc: ['#F3F0FF', '#D8D0FF'], mark: ['#FFD95A', '#F5A300'], draw: 'calendarCoin', emoji: '🧮' },
  MutualFundCalc: { tile: ['#7EE0C0', '#118C7E'], acc: ['#ECFFF8', '#BDF2E0'], mark: ['#FFFFFF', '#D1FAE5'], draw: 'pie', emoji: '📊' },
  Brief: { tile: ['#FFD98A', '#F28C28'], acc: ['#FFF9EA', '#FFE7B8'], mark: ['#FFE45C', '#FFB703'], draw: 'sun', emoji: '🌅' },
  Search: { tile: ['#9FC2FF', '#3B6FE0'], acc: ['#F0F6FF', '#CFE0FF'], mark: ['#7CE0FF', '#2A9DF4'], draw: 'search', emoji: '🔍' },
};

/** Other screen names that should wear a tool's icon. */
const GLASS_ALIASES = { NoteEdit: 'Notes', AddTransaction: 'Expenses', ShopBalance: 'Shopkeeper', Masters: 'Shopkeeper', Scans: 'Scanner',
  // The newer tools borrow the glass tile of a neighbour (the app draws its own solid tiles now; this table serves the widgets).
  NetWorth: 'Investment', Goals: 'Habits', Warranty: 'Documents', Family: 'HealthRecords', EmergencyCard: 'HealthDashboard', CalendarView: 'Alarms', ExpiringSoon: 'Documents', Cards: 'Passwords', Timer: 'Alarms', WalkReminders: 'Steps', GoldSilver: 'Loans' };

/** The dark ("tinted") tile, as in a dark theme: a grey-to-black gradient with a silvery rim. */
const GLASS_DARK = { tile: ['#5C5D63', '#0B0B0D'], rim: '#9A9CA3' };

/** The app's launcher icon: a sky-to-indigo tile; `deep` is the adaptive icon's background colour. */
export const GLASS_LAUNCHER = { tile: ['#62C4FF', '#3B3FD8'], deep: '#3B3FD8', acc: ['#FFFFFF', '#DCE8FF'], ring: ['#2EC4B6', '#FFB703', '#FF6B57', '#8B6BFF'] };

const glassKey = (name) => (GLASS_TOOLS[name] ? name : GLASS_ALIASES[name] && GLASS_TOOLS[GLASS_ALIASES[name]] ? GLASS_ALIASES[name] : null);
export const hasGlassIcon = (name) => !!glassKey(name);

/* ---------- gradients ---------- */
const lin = (id, stops, x1 = 0, y1 = 0, x2 = 0, y2 = 1) => ({ id, type: 'linear', x1, y1, x2, y2, stops });
const rad = (id, stops, cx = 0.5, cy = 0.5, r = 0.5) => ({ id, type: 'radial', cx, cy, r, stops });

/** The gradients one icon uses. Stops are [offset, colour, opacity]. */
export function glassDefs(spec, dark) {
  const [top, bottom] = dark ? GLASS_DARK.tile : spec.tile;
  const [a1, a2] = spec.acc;
  // A white symbol would lose its colour on the dark tile: there it takes the tool's own colours instead.
  const [m1, m2] = dark && spec.mark[0] === '#FFFFFF' ? spec.tile : spec.mark;
  const light = !dark && spec.light;
  return [
    lin('tile', [[0, top, 1], [1, bottom, 1]]),
    lin('rim', dark
      ? [[0, '#FFFFFF', 0.85], [0.45, GLASS_DARK.rim, 0.35], [0.75, '#FFFFFF', 0.12], [1, '#FFFFFF', 0.7]]
      : light
        ? [[0, '#FFFFFF', 1], [0.5, '#C9D2E0', 0.9], [1, '#FFFFFF', 1]]
        : [[0, '#FFFFFF', 0.95], [0.45, top, 0.55], [0.75, bottom, 0.25], [1, '#FFFFFF', 0.75]], 0, 0, 1, 1),
    rad('sheen', [[0, '#FFFFFF', dark ? 0.32 : 0.42], [1, '#FFFFFF', 0]], 0.3, 0.05, 0.75),
    lin('floor', [[0, bottom, 0], [1, dark ? '#000000' : bottom, dark ? 0.6 : 0.35]], 0, 0.6, 0, 1),
    lin('frost', [[0, a1, dark ? 0.96 : 0.95], [1, dark ? '#D5D9E2' : a2, dark ? 0.85 : 0.72]], 0.2, 0, 0.6, 1),
    lin('edge', [[0, '#FFFFFF', 1], [1, '#FFFFFF', light ? 0.9 : 0.35]], 0, 0, 0.4, 1),
    lin('mark', [[0, m1, 0.98], [1, m2, 0.92]]),
    lin('markSoft', [[0, m1, 0.75], [1, m2, 0.55]]),
    rad('glow', [[0, m1, 0.6], [0.5, m1, 0.2], [1, m1, 0]]),
    rad('halo', [[0, '#FFFFFF', light ? 0 : 0.55], [1, '#FFFFFF', 0]]),
    lin('shade', [[0, light ? '#7A8599' : bottom, light ? 0.25 : 0.45], [1, light ? '#7A8599' : dark ? '#000000' : bottom, light ? 0.1 : 0.2]]),
  ];
}

/* ---------- shape helpers (100 x 100 grid) ---------- */
const P = (d, fill, more = {}) => ['path', { d, fill, ...more }];
const C = (cx, cy, r, fill, more = {}) => ['circle', { cx, cy, r, fill, ...more }];
const E = (cx, cy, rx, ry, fill, more = {}) => ['ellipse', { cx, cy, rx, ry, fill, ...more }];
const R = (x, y, width, height, rx, fill, more = {}) => ['rect', { x, y, width, height, rx, fill, ...more }];
const EDGE = { stroke: '@edge', strokeWidth: 1.1 };
/** A frosted body: a soft shadow below it, then the frosted fill with a bright rim. */
const frost = (node, dy = 2.4) => [[node[0], { ...node[1], fill: '@shade', transform: `translate(0 ${dy})` }], [node[0], { ...node[1], fill: '@frost', ...EDGE }]];
/** A glowing glass accent: a soft coloured glow behind it, then the accent itself. */
const glow = (cx, cy, r) => C(cx, cy, r, '@glow');
const line = (d, w = 4.5, stroke = '@mark', more = {}) => P(d, 'none', { stroke, strokeWidth: w, strokeLinecap: 'round', strokeLinejoin: 'round', ...more });

/** Rounded-corner polygon helper for a gear: n teeth between radii r1 (root) and r2 (tip). */
function gearPath(cx, cy, r1, r2, n) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const w = Math.PI / n;
    const at = (ang, r) => `${(cx + Math.cos(ang) * r).toFixed(2)} ${(cy + Math.sin(ang) * r).toFixed(2)}`;
    pts.push(at(a - w * 0.62, r1), at(a - w * 0.34, r2), at(a + w * 0.34, r2), at(a + w * 0.62, r1));
  }
  return `M${pts.join('L')}Z`;
}

/** Each symbol: a list of shapes, back to front. */
export const GLASS_SYMBOLS = {
  notes: () => [
    ...frost(R(26, 20, 42, 56, 8, 0)),
    line('M34 36h26M34 46h26M34 56h16', 3.4, '@markSoft'),
    glow(66, 58, 18),
    ['path', { d: 'M58 74 62 61 79 44a4.2 4.2 0 0 1 6 6L68 67z', fill: '@mark', stroke: '#FFFFFF', strokeOpacity: 0.7, strokeWidth: 1 }],
    P('M58 74 62 61 68 67z', '#FFFFFF', { opacity: 0.85 }),
  ],
  scanner: () => [
    ...frost(R(30, 22, 40, 52, 7, 0)),
    line('M37 36h26M37 44h26M37 52h18', 3, '@markSoft', { opacity: 0.7 }),
    line('M20 32v-6a6 6 0 0 1 6-6h6M68 20h6a6 6 0 0 1 6 6v6M80 68v6a6 6 0 0 1-6 6h-6M32 80h-6a6 6 0 0 1-6-6v-6', 4, '#FFFFFF', { opacity: 0.9 }),
    R(16, 55, 68, 12, 6, '@glow'),
    R(20, 58.5, 60, 5, 2.5, '@mark'),
  ],
  clock: () => [
    C(50, 50, 32, '@halo'),
    ...frost(C(50, 50, 27, 0)),
    C(50, 50, 21, 'none', { stroke: '@markSoft', strokeWidth: 1.2, opacity: 0.6 }),
    line('M50 34v16l10 7', 5, '@mark'),
    C(50, 50, 3.6, '@mark'),
    C(50, 30, 1.8, '@markSoft'), C(70, 50, 1.8, '@markSoft'), C(50, 70, 1.8, '@markSoft'), C(30, 50, 1.8, '@markSoft'),
  ],
  wallet: () => [
    glow(62, 34, 20),
    C(62, 34, 12, '@mark', { stroke: '#FFFFFF', strokeOpacity: 0.7, strokeWidth: 1 }),
    P('M57 34h10M62 29v10', 'none', { stroke: '#FFFFFF', strokeWidth: 2.4, strokeLinecap: 'round', opacity: 0.85 }),
    ...frost(R(20, 38, 60, 40, 10, 0)),
    R(56, 50, 24, 15, 7.5, '@markSoft'),
    C(64, 57.5, 3.2, '#FFFFFF', { opacity: 0.95 }),
  ],
  growth: () => [
    ...frost(R(22, 54, 13, 24, 5, 0)),
    ...frost(R(40, 44, 13, 34, 5, 0)),
    ...frost(R(58, 32, 13, 46, 5, 0)),
    glow(70, 28, 18),
    line('M20 50 38 34l12 9 22-21', 5.5, '#FFFFFF'),
    line('M60 21h13v13', 5.5, '#FFFFFF'),
  ],
  bank: () => [
    ...frost(P('M50 18 82 36H18z', 0)),
    ...frost(R(24, 40, 9, 28, 3, 0), 1.6),
    ...frost(R(39, 40, 9, 28, 3, 0), 1.6),
    ...frost(R(54, 40, 9, 28, 3, 0), 1.6),
    ...frost(R(69, 40, 9, 28, 3, 0), 1.6),
    ...frost(R(18, 71, 64, 9, 3.5, 0)),
    glow(50, 29, 10),
    C(50, 29, 4.5, '@mark'),
  ],
  receipt: () => [
    ...frost(P('M27 18h46v60l-7.7-5-7.6 5-7.7-5-7.7 5-7.6-5-7.7 5z', 0)),
    line('M36 33h28M36 43h28M36 53h16', 3.4, '@markSoft', { opacity: 0.75 }),
    glow(64, 60, 16),
    C(64, 60, 10, '@mark', { stroke: '#FFFFFF', strokeOpacity: 0.75, strokeWidth: 1 }),
    line('M59.5 60.5 63 64l6-7', 2.8, '#FFFFFF'),
  ],
  coins: () => [
    ...frost(C(40, 52, 22, 0)),
    C(40, 52, 15, 'none', { stroke: '@markSoft', strokeWidth: 1.5, opacity: 0.6 }),
    glow(62, 46, 26),
    C(62, 46, 19, '@mark', { opacity: 0.88, stroke: '#FFFFFF', strokeOpacity: 0.7, strokeWidth: 1.1 }),
    C(62, 46, 12.5, 'none', { stroke: '#FFFFFF', strokeOpacity: 0.6, strokeWidth: 1.5 }),
    line('M58 41h9M58 46h9M61 41c5 0 5 7 0 7l6 6', 2.4, '#FFFFFF'),
  ],
  percent: () => [
    ...frost(C(34, 34, 11, 0)),
    ...frost(C(66, 66, 11, 0)),
    glow(50, 50, 30),
    P('M69 23.5a4.6 4.6 0 0 1 7.5 5.3L31 76.5a4.6 4.6 0 0 1-7.5-5.3z', '@mark', { opacity: 0.9, stroke: '#FFFFFF', strokeOpacity: 0.7, strokeWidth: 1 }),
  ],
  shield: () => [
    C(50, 50, 32, '@halo'),
    ...frost(P('M50 17 77 27v20c0 17-11 29-27 36-16-7-27-19-27-36V27z', 0)),
    glow(50, 50, 20),
    line('M39 50l8 8 15-16', 6, '@mark'),
  ],
  pulseCard: () => [
    ...frost(R(18, 26, 64, 48, 10, 0)),
    R(26, 56, 7, 12, 2.5, '@markSoft', { opacity: 0.35 }),
    R(37, 50, 7, 18, 2.5, '@markSoft', { opacity: 0.35 }),
    R(48, 58, 7, 10, 2.5, '@markSoft', { opacity: 0.35 }),
    glow(52, 46, 24),
    line('M22 48h12l5-11 8 20 6-14 4 5h21', 4.4, '@mark'),
  ],
  steps: () => [
    ...frost(E(35, 50, 9.5, 15, 0, { transform: 'rotate(-14 35 50)' })),
    ...frost(C(28.5, 31, 3.4, 0), 1.4), ...frost(C(35, 28.5, 3.4, 0), 1.4), ...frost(C(41.5, 30, 3.2, 0), 1.4),
    glow(65, 58, 22),
    E(65, 62, 9.5, 15, '@mark', { transform: 'rotate(14 65 62)', opacity: 0.92, stroke: '#FFFFFF', strokeOpacity: 0.7, strokeWidth: 1 }),
    C(58.5, 42, 3.2, '@mark', { opacity: 0.92 }), C(65, 40, 3.4, '@mark', { opacity: 0.92 }), C(71.5, 42.5, 3.4, '@mark', { opacity: 0.92 }),
  ],
  drop: () => [
    E(50, 74, 28, 7, '@halo'),
    E(50, 74, 24, 5.5, 'none', { stroke: '#FFFFFF', strokeOpacity: 0.5, strokeWidth: 1.5 }),
    glow(50, 54, 26),
    P('M50 16C42 30 29 42 29 56a21 21 0 0 0 42 0c0-14-13-26-21-40z', '@frost', EDGE),
    P('M50 30c-6 10-14 18-14 27a14 14 0 0 0 28 0c0-9-8-17-14-27z', '@mark', { opacity: 0.85 }),
    P('M41 56a9 9 0 0 0 7 10', 'none', { stroke: '#FFFFFF', strokeWidth: 3.2, strokeLinecap: 'round', opacity: 0.85 }),
  ],
  bottle: () => [
    E(50, 80, 22, 5, '@halo'),
    glow(50, 56, 24),
    ...frost(P('M42 18h16v10c0 4 9 8 9 18v28a7 7 0 0 1-7 7H40a7 7 0 0 1-7-7V46c0-10 9-14 9-18z', 0)),
    P('M36 52h28v22a4 4 0 0 1-4 4H40a4 4 0 0 1-4-4z', '@mark', { opacity: 0.95, stroke: '#FFFFFF', strokeOpacity: 0.7, strokeWidth: 1 }),
    R(40, 13, 20, 8, 3, '#4FA3FF', { stroke: '#FFFFFF', strokeOpacity: 0.7, strokeWidth: 1 }),
    line('M40 58v12', 3, '#FFFFFF', { opacity: 0.9 }),
  ],
  phone: () => [
    ...frost(R(31, 16, 38, 68, 10, 0)),
    R(45, 21, 10, 3, 1.5, '@markSoft', { opacity: 0.6 }),
    glow(50, 52, 22),
    C(50, 52, 13, '@mark', { opacity: 0.9, stroke: '#FFFFFF', strokeOpacity: 0.7, strokeWidth: 1 }),
    line('M50 45v7l5 3.5', 3.2, '#FFFFFF'),
  ],
  records: () => [
    ...frost(R(25, 22, 50, 58, 9, 0)),
    R(39, 17, 22, 10, 4, '@mark', { opacity: 0.4 }),
    glow(50, 51, 20),
    P('M45 38h10v8h8v10h-8v8H45v-8h-8V46h8z', '@mark', { stroke: '#FFFFFF', strokeOpacity: 0.8, strokeWidth: 1, strokeLinejoin: 'round' }),
  ],
  heart: () => [
    C(50, 50, 32, '@halo'),
    ...frost(P('M50 78C25 62 18 47 22 36c4-11 20-14 28-2 8-12 24-9 28 2 4 11-3 26-28 42z', 0)),
    line('M22 51h14l5-9 7 16 6-12 3 5h21', 4.4, '@shade'),
    line('M22 50h14l5-9 7 16 6-12 3 5h21', 3.6, '#E5306A', { strokeOpacity: 0.85 }),
  ],
  target: () => [
    C(50, 50, 33, '@halo'),
    ...frost(C(50, 50, 28, 0)),
    C(50, 50, 18, '@mark', { opacity: 0.95 }),
    C(50, 50, 10, '@frost', EDGE),
    C(50, 50, 28, 'none', { stroke: '#FFFFFF', strokeOpacity: 0.6, strokeWidth: 1.2 }),
  ],
  capsule: () => [
    ['g', { transform: 'rotate(-40 50 50)' }, [
      ['rect', { x: 20, y: 38, width: 60, height: 24, rx: 12, fill: '@shade', transform: 'translate(0 2.4)' }],
      ['path', { d: 'M50 38H32a12 12 0 0 0 0 24h18z', fill: '@frost', ...EDGE }],
      ['path', { d: 'M50 38h18a12 12 0 0 1 0 24H50z', fill: '@mark', opacity: 0.9, stroke: '#FFFFFF', strokeOpacity: 0.7, strokeWidth: 1 }],
      ['path', { d: 'M30 44h14', fill: 'none', stroke: '#FFFFFF', strokeWidth: 3, strokeLinecap: 'round', opacity: 0.9 }],
    ]],
  ],
  gift: () => [
    ...frost(R(23, 44, 54, 34, 7, 0)),
    ...frost(R(19, 33, 62, 14, 6, 0)),
    glow(50, 50, 24),
    R(45, 33, 10, 45, 3, '@mark', { opacity: 0.88 }),
    P('M50 33c-4-10-18-14-18-5 0 5 10 5 18 5zM50 33c4-10 18-14 18-5 0 5-10 5-18 5z', '@mark', { stroke: '#FFFFFF', strokeOpacity: 0.7, strokeWidth: 1 }),
  ],
  idCard: () => [
    ...frost(R(16, 26, 68, 48, 9, 0)),
    glow(36, 47, 16),
    C(36, 44, 7, '@mark'),
    P('M24 62c1-7 6-10 12-10s11 3 12 10z', '@mark', { opacity: 0.9 }),
    line('M55 42h20M55 51h20M55 60h12', 3.4, '@markSoft', { opacity: 0.8 }),
  ],
  shop: () => [
    ...frost(R(23, 44, 54, 34, 5, 0)),
    R(43, 56, 14, 22, 3, '@markSoft', { opacity: 0.55 }),
    glow(50, 34, 26),
    P('M22 30l5-12h46l5 12v4a7 7 0 0 1-14 0 7 7 0 0 1-14 0 7 7 0 0 1-14 0 7 7 0 0 1-14 0z', '@mark', { opacity: 0.92, stroke: '#FFFFFF', strokeOpacity: 0.7, strokeWidth: 1 }),
    P('M36 18l-3 16M50 18v16M64 18l3 16', 'none', { stroke: '#FFFFFF', strokeWidth: 2, opacity: 0.6 }),
  ],
  car: () => [
    ...frost(P('M18 60v-8c0-4 2-6 6-7l6-12c2-4 5-6 9-6h22c4 0 7 2 9 6l6 12c4 1 6 3 6 7v8c0 3-2 5-5 5H23c-3 0-5-2-5-5z', 0)),
    P('M33 44l4-9c1-2 2-3 4-3h18c2 0 3 1 4 3l4 9z', '@markSoft', { opacity: 0.35 }),
    glow(32, 66, 12), glow(68, 66, 12),
    C(32, 66, 8, '@mark', { stroke: '#FFFFFF', strokeOpacity: 0.6, strokeWidth: 1 }), C(32, 66, 3, '#FFFFFF', { opacity: 0.85 }),
    C(68, 66, 8, '@mark', { stroke: '#FFFFFF', strokeOpacity: 0.6, strokeWidth: 1 }), C(68, 66, 3, '#FFFFFF', { opacity: 0.85 }),
  ],
  alarm: () => [
    glow(28, 26, 14), glow(72, 26, 14),
    P('M20 33a12 12 0 0 1 17-17z', '@mark', { opacity: 0.9 }),
    P('M80 33a12 12 0 0 0-17-17z', '@mark', { opacity: 0.9 }),
    line('M34 78l5-6M66 78l-5-6', 4.5, '#FFFFFF', { opacity: 0.85 }),
    ...frost(C(50, 52, 25, 0)),
    line('M50 39v13l8 5', 4.6, '@mark'),
  ],
  reader: () => [
    ...frost(R(22, 18, 44, 56, 8, 0)),
    line('M30 32h28M30 41h28M30 50h16', 3.4, '#9AA6B8', { opacity: 0.7 }),
    glow(60, 58, 22),
    C(58, 56, 14, '@mark', { opacity: 0.55, stroke: '@mark', strokeWidth: 4.5 }),
    C(58, 56, 9, '#FFFFFF', { opacity: 0.35 }),
    line('M68.5 66.5 80 78', 7, '@mark'),
  ],
  calculator: () => [
    ...frost(R(26, 16, 48, 68, 10, 0)),
    R(32, 22, 36, 14, 4, '@markSoft', { opacity: 0.3 }),
    ...[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => R(32 + c * 13, 42 + r * 12, 9.5, 8.5, 3, r === 2 && c === 2 ? '@mark' : '#8C96A8', { opacity: r === 2 && c === 2 ? 1 : 0.45 }))),
    glow(62, 37, 6),
  ],
  lock: () => [
    P('M36 46V36a14 14 0 0 1 28 0v10', 'none', { stroke: '@frost', strokeWidth: 7, strokeLinecap: 'round' }),
    ...frost(R(26, 44, 48, 36, 9, 0)),
    glow(50, 61, 16),
    C(50, 58, 5.5, '@mark'),
    R(47.5, 60, 5, 11, 2.5, '@mark'),
  ],
  gear: () => [
    ...frost(P(gearPath(50, 50, 24, 31, 9), 0)),
    glow(50, 50, 18),
    C(50, 50, 11, '@mark', { stroke: '#FFFFFF', strokeOpacity: 0.7, strokeWidth: 1 }),
    C(50, 50, 4.5, '#FFFFFF', { opacity: 0.9 }),
  ],
  calendarCoin: () => [
    ...frost(R(18, 24, 50, 48, 8, 0)),
    R(18, 24, 50, 12, 6, '@markSoft', { opacity: 0.0 }),
    line('M30 20v9M56 20v9', 4, '#FFFFFF'),
    ...[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => R(26 + c * 12, 42 + r * 9, 7, 5, 2, '#7A6FD6', { opacity: 0.4 }))),
    glow(66, 64, 20),
    C(66, 64, 13, '@mark', { stroke: '#FFFFFF', strokeOpacity: 0.7, strokeWidth: 1 }),
    line('M61.5 60h9M61.5 64h9M64 60c5 0 5 7 0 7l5 4', 2.2, '#FFFFFF'),
  ],
  pie: () => [
    ...frost(C(46, 54, 26, 0)),
    glow(58, 42, 22),
    P('M54 22a28 28 0 0 1 24 24H54z', '@mark', { stroke: '#FFFFFF', strokeOpacity: 0.8, strokeWidth: 1.1, opacity: 0.95 }),
    P('M46 54V30', 'none', { stroke: '#FFFFFF', strokeWidth: 1.5, opacity: 0.7 }),
    P('M46 54l18 14', 'none', { stroke: '#FFFFFF', strokeWidth: 1.5, opacity: 0.7 }),
  ],
  sun: () => [
    C(58, 42, 30, '@glow'),
    C(58, 42, 23, '@mark', { opacity: 0.45 }),
    C(58, 42, 17, '@mark', { stroke: '#FFFFFF', strokeOpacity: 0.6, strokeWidth: 1 }),
    ...frost(P('M22 76a13 13 0 0 1 3-25.6A17 17 0 0 1 57 46a12 12 0 0 1 21 8.5A11 11 0 0 1 76 76z', 0)),
  ],
  search: () => [
    glow(44, 44, 28),
    C(44, 44, 21, '@frost', { stroke: '#FFFFFF', strokeOpacity: 0.9, strokeWidth: 1.2 }),
    C(44, 44, 14, '@mark', { opacity: 0.55 }),
    C(38, 38, 5, '#FFFFFF', { opacity: 0.7 }),
    line('M60 60 78 78', 9, '@frost'),
  ],
  // the launcher icon's symbol: the logo's four-colour ring as glass arcs round a frosted check, and a small glass chart
  launcher: () => {
    const arc = (a0, a1, r = 30) => {
      const p = (a) => `${(50 + Math.cos(a) * r).toFixed(2)} ${(50 + Math.sin(a) * r).toFixed(2)}`;
      return `M${p(a0)}A${r} ${r} 0 0 1 ${p(a1)}`;
    };
    const q = Math.PI / 2;
    const arcs = [-q + 0.32, 0 + 0.32, q + 0.32, Math.PI + 0.32].map((s, i) => [s, s + q - 0.5, GLASS_LAUNCHER.ring[i]]);
    return [
      C(50, 50, 36, '@halo'),
      C(50, 50, 30, 'none', { stroke: '#FFFFFF', strokeOpacity: 0.2, strokeWidth: 13 }),
      C(50, 50, 36.5, 'none', { stroke: '#FFFFFF', strokeOpacity: 0.35, strokeWidth: 0.8 }),
      ...arcs.map(([a, b]) => P(arc(a, b), 'none', { stroke: '#1E2A80', strokeOpacity: 0.18, strokeWidth: 9, strokeLinecap: 'round', transform: 'translate(0 2)' })),
      ...arcs.map(([a, b, c]) => P(arc(a, b), 'none', { stroke: c, strokeOpacity: 0.95, strokeWidth: 9, strokeLinecap: 'round' })),
      ...arcs.map(([a, b]) => P(arc(a + 0.08, b - 0.08, 32.2), 'none', { stroke: '#FFFFFF', strokeOpacity: 0.55, strokeWidth: 1.6, strokeLinecap: 'round' })),
      C(50, 50, 19, '@frost', EDGE),
      line('M41 51l6.5 6.5L60 44', 6.5, '#4B4FE0', { strokeOpacity: 0.2, transform: 'translate(0 1.5)' }),
      line('M41 51l6.5 6.5L60 44', 6, '#4652E6'),
    ];
  },
};

/** The spec for a tool key (or alias), or null when it has none. */
export function glassSpec(name) {
  const key = glassKey(name);
  return key ? { key, ...GLASS_TOOLS[key] } : null;
}

/** Every layer of a tile, back to front: the tile, its sheen and floor, the rims, then the symbol. */
export function glassLayers(symbol, { light = false } = {}) {
  return [
    R(2, 2, 96, 96, 27, '@tile'),
    R(2, 2, 96, 96, 27, '@sheen'),
    R(2, 2, 96, 96, 27, '@floor'),
    R(3.6, 3.6, 92.8, 92.8, 25.6, 'none', { stroke: '@rim', strokeWidth: 3.2 }),
    R(6.4, 6.4, 87.2, 87.2, 23.2, 'none', { stroke: '#FFFFFF', strokeOpacity: light ? 0.6 : 0.18, strokeWidth: 1 }),
    ...GLASS_SYMBOLS[symbol](),
  ];
}

/* ---------- as an SVG string (scripts/render-icons.mjs, the preview sheet) ---------- */
const kebab = (k) => k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
const paint = (v, pre) => (typeof v === 'string' && v[0] === '@' ? `url(#${pre}${v.slice(1)})` : v === 0 ? 'none' : v);
function nodeSvg([tag, attrs, kids], pre) {
  const a = Object.entries(attrs).map(([k, v]) => `${kebab(k)}="${['fill', 'stroke'].includes(k) ? paint(v, pre) : v}"`).join(' ');
  return kids ? `<${tag} ${a}>${kids.map((n) => nodeSvg(n, pre)).join('')}</${tag}>` : `<${tag} ${a}/>`;
}
function defSvg(d, pre) {
  const stops = d.stops.map(([o, c, op]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${op}"/>`).join('');
  return d.type === 'linear'
    ? `<linearGradient id="${pre}${d.id}" x1="${d.x1}" y1="${d.y1}" x2="${d.x2}" y2="${d.y2}">${stops}</linearGradient>`
    : `<radialGradient id="${pre}${d.id}" cx="${d.cx}" cy="${d.cy}" r="${d.r}">${stops}</radialGradient>`;
}
/** SVG markup from gradient definitions and shapes (100 x 100 grid drawn at `size` px). */
function svgOf(defs, nodes, { size = 100, pre = 'g-' } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100"><defs>${defs.map((d) => defSvg(d, pre)).join('')}</defs>${nodes.map((n) => nodeSvg(n, pre)).join('')}</svg>`;
}

const LAUNCHER_SPEC = { ...GLASS_LAUNCHER, mark: GLASS_LAUNCHER.acc, draw: 'launcher' };
/**
 * The launcher icon's pieces (scripts/render-icons.mjs turns them into assets/*.png):
 * 'tile' the rounded glass tile (splash, previews), 'icon' a full-bleed square (the launcher masks its own corners),
 * 'foreground' the symbol alone inside Android's 66% safe zone, 'background' the gradient behind it.
 */
export function launcherSvg(kind = 'tile', { size = 100, dark = false } = {}) {
  const defs = glassDefs(LAUNCHER_SPEC, dark);
  const sym = GLASS_SYMBOLS.launcher();
  const bg = [R(0, 0, 100, 100, 0, '@tile'), R(0, 0, 100, 100, 0, '@sheen'), R(0, 0, 100, 100, 0, '@floor')];
  const nodes = {
    tile: glassLayers('launcher'),
    icon: [...bg, ['g', { transform: 'translate(50 50) scale(0.78) translate(-50 -50)' }, sym]],
    foreground: [['g', { transform: 'translate(50 50) scale(0.78) translate(-50 -50)' }, sym]],
    background: bg,
  }[kind];
  return svgOf(defs, nodes, { size, pre: `launcher-${kind}-` });
}

/** A tool's glass icon as SVG markup (null for an unknown key). `pre` keeps gradient ids apart when many share a page. */
export function glassSvg(name, { dark = false, size = 100, pre = `${name}${dark ? 'd' : 'l'}-` } = {}) {
  const spec = name === 'launcher' ? LAUNCHER_SPEC : glassSpec(name);
  if (!spec) return null;
  return svgOf(glassDefs(spec, dark), glassLayers(spec.draw, { light: !dark && spec.light }), { size, pre });
}
