/**
 * The live icons of the bottom bar (src/LiveTabIcon.js): what each icon does when its tab is chosen, and the small repeat it keeps
 * while it is the chosen one. Pure, so the tests can check it. Every motion is a set of keyframes spread evenly over `ms`:
 *   ty / tx   how far the icon rises / moves sideways (points)    rot   the turn (degrees)    sc   the size (1 = normal)
 * All arrays of one kind have the same length. `every` is the quiet time between repeats (0 = no repeat).
 *
 *   hop    Home: a hop and a settle      wobble  Work: the clipboard tilts to each side      slide  Money: the line climbs
 *   beat   Health: a heartbeat (lub-dub) turn   Tools: a quarter turn of the grid           spin   Settings: the gear turns round
 *   sweep  a clock's hand swings         rise    a chart lifts                                pop    anything else: a small pop
 */
export const MOTIONS = Object.freeze({
  hop: { ms: 560, every: 3400, ty: [0, -5, 0, -1.5, 0], sc: [1, 1.12, 1, 1.04, 1] },
  wobble: { ms: 560, every: 3600, rot: [0, -12, 10, -6, 0], sc: [1, 1.08, 1.08, 1.04, 1] },
  slide: { ms: 560, every: 3000, tx: [0, 3, 0], ty: [0, -3, 0], sc: [1, 1.14, 1] },
  beat: { ms: 640, every: 1700, sc: [1, 1.3, 1, 1.22, 1] },
  turn: { ms: 560, every: 3800, rot: [0, 45, 90], sc: [1, 1.18, 1] },
  spin: { ms: 900, every: 3000, rot: [0, 180, 360], sc: [1, 1.1, 1] },
  sweep: { ms: 560, every: 3600, rot: [0, -14, 14, 0], sc: [1, 1.06, 1.06, 1] },
  rise: { ms: 520, every: 3600, ty: [0, -3, 0], sc: [1, 1.1, 1] },
  pop: { ms: 480, every: 3800, sc: [1, 1.2, 1, 1.06, 1] },
});

/** Which motion an icon name (src/tabIcons.js) uses. */
export const KIND_OF_ICON = Object.freeze({
  dashboard: 'hop', register: 'wobble', trend: 'slide', heart: 'beat', grid: 'turn', config: 'spin', gear: 'spin',
  clock: 'sweep', overview: 'sweep', chart: 'rise', done: 'pop', holidays: 'wobble', list: 'pop', book: 'pop', target: 'pop', person: 'hop', flask: 'wobble', filter: 'pop', bin: 'wobble',
});

export const kindOfIcon = (name) => KIND_OF_ICON[name] || 'pop';
export const motionOf = (name) => MOTIONS[kindOfIcon(name)];

/** The even keyframe positions (0 to 1) for `n` values. */
export const frameInput = (n) => Array.from({ length: n }, (_, i) => (n < 2 ? 0 : i / (n - 1)));

/** The value of one property (ty, tx, rot or sc) at progress p (0 to 1), by straight lines between its keyframes; the resting value when the motion lacks it. */
export function valueAt(motion, prop, p) {
  const a = motion && motion[prop];
  if (!a) return prop === 'sc' ? 1 : 0;
  const x = Math.min(1, Math.max(0, p)) * (a.length - 1);
  const i = Math.min(a.length - 2, Math.floor(x));
  return a[i] + (a[i + 1] - a[i]) * (x - i);
}
