import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import { backTab, isLeaving, markLeaving } from './stepBackCore';

export { backTab, markLeaving };

/**
 * Back inside a tool: from a page (a person, a list) it closes that page; from any tab other than the first it
 * goes to the first tab; from the first tab it leaves the tool. At most two presses - it used to step back
 * through every tab visited. The Home button (App.js) leaves at once.
 *
 * Both hooks listen for 'beforeRemove', which react-navigation fires for every way of leaving a screen.
 */

/**
 * A tab state: [tab, setTab]. Back from another tab returns to the first one (`initial`).
 * `onRestore(tab)` runs when Back changes the tab, for screens that reset something on a tab change.
 */
export function useTabHistory(initial, onRestore) {
  const navigation = useNavigation();
  const [tab, setTabState] = useState(initial);
  const current = useRef(initial);
  const first = useRef(initial);
  const restore = useRef(onRestore);
  restore.current = onRestore;

  const setTab = useCallback((next) => {
    current.current = next;
    setTabState(next);
  }, []);

  useEffect(() => navigation.addListener('beforeRemove', (e) => {
    if (isLeaving()) return;
    const to = backTab(current.current, first.current);
    if (to == null) return;                          // first tab: leave the tool as usual
    e.preventDefault();
    current.current = to;
    setTabState(to);
    restore.current?.(to);
  }), [navigation]);

  return [tab, setTab];
}

/** While `active` (a page inside a tool is open), Back runs `onBack` - close that page - instead of leaving. */
export function useBackStep(active, onBack) {
  const navigation = useNavigation();
  const handler = useRef(onBack);
  handler.current = onBack;
  useEffect(() => {
    if (!active) return undefined;
    return navigation.addListener('beforeRemove', (e) => {
      if (isLeaving()) return;
      e.preventDefault();
      handler.current?.();
    });
  }, [navigation, active]);
}
