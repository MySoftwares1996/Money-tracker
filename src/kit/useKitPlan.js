/**
 * The one question every kit component asks first: what may move right now? It is the app's iOS motion plan (src/iosMotion.js
 * useMotionPlan: the phone's reduce-motion switch unless "Always show animations" is chosen in Settings, Smooth and soft mode, and
 * whether this screen is in front) plus `smooth` for the tokens. With `animate` false every component shows its end state at once.
 */
import { useMotionPlan } from '../iosMotion';
import { isSmooth } from '../smoothMode';

export function useKitPlan() {
  const plan = useMotionPlan();
  return { ...plan, smooth: !!isSmooth() };
}
