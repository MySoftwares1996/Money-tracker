import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { softSpring, SOFT_X3 } from '../../src/kit/softMotionCore.js';
import { SPRING, SHEET_IN_MS, SHEET_OUT_MS, BACKDROP_IN_MS, RISE_PX, SOFT_PRESS, CHIP_FADE_MS } from '../../src/kit/tokens.js';
import { PRESS_SCALE, STAGGER_STEP_MS, motionPlan } from '../../src/iosMotionCore.js';
import { SWITCH, BUTTON, MENU } from '../../src/kit/glassMotionCore.js';

const crit = ({ tension, friction }) => { const k = (tension - 30) * 3.62 + 194; const c = (friction - 8) * 3 + 25; return c / (2 * Math.sqrt(k)); };
const files = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : p.endsWith('.js') ? [p] : []; });

export async function run({ ck, section }) {
  section('Softer ×3: every movement glides and stops softly');
  ck('softSpring takes the bounce out and slows the spring to 70%', softSpring(14, 8).bounciness === 0 && softSpring(14, 8).speed === 10 && softSpring(40, 8).speed === 28);
  ck('softSpring never goes below speed 8, and a bad number falls back', softSpring(4, 9).speed === SOFT_X3.minSpeed && softSpring('x', 3).speed === 8);
  ck('the shared springs (sheets, toasts, swipes) have no bounce', SPRING.soft.bounciness === 0 && SPRING.snappy.bounciness === 0 && SPRING.soft.speed < 14);
  ck('no spring in the app bounces any more', files('src').every((f) => !/bounciness:\s*[1-9]/.test(readFileSync(f, 'utf8'))));
  ck('the switch, the glass button and the menu settle with no wobble', crit(SWITCH) >= 1 && crit(BUTTON) >= 1 && crit(MENU) >= 1);
  ck('a press dips less (98% for a button, 98.5% for a card) and the button grows less', PRESS_SCALE === 0.98 && SOFT_PRESS.scale === 0.985 && BUTTON.PRESS_GROW === 1.02);
  ck('sheets rise over 420 ms, close over 300 ms, the background fades over 320 ms', SHEET_IN_MS === 420 && SHEET_OUT_MS === 300 && BACKDROP_IN_MS === 320);
  ck('rows glide up 8 points over 380 ms, 40 ms apart', motionPlan().riseDistance === 8 && motionPlan().riseMs === 380 && STAGGER_STEP_MS === 40 && RISE_PX === 10);
  ck('chips fade their colour more slowly', CHIP_FADE_MS === 280);
  ck('reduce motion still turns all of it off', motionPlan({ reduce: true }).animate === false && motionPlan({ reduce: true }).fadeMs === 0);
  ck('a press going down stays quick (the app still answers the finger at once)', /toValue < 1 \? \{ speed: 40, bounciness: 0 \}/.test(readFileSync('src/iosMotion.js', 'utf8')));
}
