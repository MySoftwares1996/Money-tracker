import { useCallback, useEffect, useRef } from 'react';
import { idleExpired } from './securityCore';

/**
 * Two small timers the Cards and Passwords screens share (the rules are in securityCore.js):
 *  - useIdleLock: locks the tool after `idleSec` seconds with no touch while it is open. `touchProps` goes on the screen's root View
 *    (every touch inside moves the clock on) and `bump()` can be called by anything else that counts as use (typing, copying).
 *    `hold()` returning true (a file picker or the share sheet is open) counts as use too.
 *  - useAutoHide: hides whatever was shown (a card number, a CVV, a password) `hideSec` seconds after the last time something was shown.
 */
export function useIdleLock({ unlocked, onLock, idleSec, hold }) {
  const last = useRef(Date.now());
  const lockRef = useRef(onLock);
  lockRef.current = onLock;
  const holdRef = useRef(hold);
  holdRef.current = hold;
  const secRef = useRef(idleSec);
  secRef.current = idleSec;
  const bump = useCallback(() => { last.current = Date.now(); }, []);
  useEffect(() => {
    if (!unlocked) return undefined;
    last.current = Date.now();
    const id = setInterval(() => {
      if (holdRef.current && holdRef.current()) { last.current = Date.now(); return; }       // the file picker or share sheet is open: that is use, not idleness
      if (idleExpired(last.current, Date.now(), secRef.current)) lockRef.current();
    }, 1000);
    return () => clearInterval(id);
  }, [unlocked]);
  return { bump, touchProps: { onTouchStart: bump } };
}

/** `shownKey` changes every time something is shown or hidden; `any` says whether something is shown now. */
export function useAutoHide({ any, shownKey, hideSec, hide }) {
  const hideRef = useRef(hide);
  hideRef.current = hide;
  useEffect(() => {
    if (!any) return undefined;
    const id = setTimeout(() => hideRef.current(), Number(hideSec) * 1000);
    return () => clearTimeout(id);
  }, [any, shownKey, hideSec]);
}
