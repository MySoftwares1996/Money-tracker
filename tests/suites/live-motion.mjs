import { smoothFrom, isSmooth } from '../../src/smoothMode.js';
import { motionModeFrom, getMotionMode, effectiveReduce } from '../../src/motionMode.js';
import { motionPlan } from '../../src/iosMotionCore.js';
import { DEFAULT_DB } from '../../src/storeCore.js';

export async function run({ ck, section }) {
  section('Live motion: always in full');
  ck('smooth and soft mode is retired: off, whatever was saved', smoothFrom({ smoothMode: true }) === false && smoothFrom({}) === false && isSmooth() === false);
  ck('a new install saves smoothMode off and motion "always"', DEFAULT_DB.settings.smoothMode === false && DEFAULT_DB.settings.motionMode === 'always');
  ck('animations default to always; "follow the phone" only when chosen', motionModeFrom({}) === 'always' && motionModeFrom({ motionMode: 'follow' }) === 'follow' && motionModeFrom({ motionMode: 'always' }) === 'always' && getMotionMode() === 'always');
  ck('the phone\'s Remove animations does not flatten the app by default', effectiveReduce(true) === false && effectiveReduce(true, 'follow') === true);
  const plan = motionPlan({ reduce: effectiveReduce(true), smooth: smoothFrom({ smoothMode: true }), focused: true });
  ck('the plan plays the full motion: springs, 800 ms count-up and bar, 380 ms soft rise', plan.animate && plan.spring && plan.countMs === 800 && plan.ringMs === 800 && plan.riseMs === 380);
}
