import { useEffect, useRef } from 'react';

/**
 * "Open this item" from global search or a notification tap: the screen is navigated to with
 * { openId, at: Date.now() }. `open(id)` shows that item's detail or edit sheet; the param is then
 * cleared so going back and forth does not open it again. `at` lets the same id open twice in a row.
 */
export default function useOpenParam(route, navigation, open) {
  const id = route?.params?.openId;
  const at = route?.params?.at;
  const ref = useRef(open);
  ref.current = open;
  useEffect(() => {
    if (id == null || id === '') return;
    ref.current(id);
    navigation?.setParams?.({ openId: undefined });
  }, [id, at]); // eslint-disable-line react-hooks/exhaustive-deps
}
