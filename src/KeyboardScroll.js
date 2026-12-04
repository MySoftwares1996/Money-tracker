/**
 * A ScrollView that keeps the field you are typing in above the keyboard.
 *
 * Android now draws apps edge to edge, so the window no longer shrinks when the keyboard opens - the keyboard simply
 * covers the bottom of the screen, and a field down there was typed into blind. This works out how much of the scroll
 * area the keyboard covers, adds that much room at the bottom (so the last fields can scroll up), and scrolls the
 * focused field into view: when the keyboard opens, and again whenever you move to another field while it is open.
 * Where the system does still shrink the window, the covered part comes out as nothing and it does nothing.
 */
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ScrollView, View, Keyboard, Platform, TextInput } from 'react-native';

const GAP = 24;   // space left between the field and the top of the keyboard

/** The keyboard's top edge (screen coordinates) while it is open, else null. */
export function useKeyboardTop() {
  const [top, setTop] = useState(null);
  useEffect(() => {
    const showE = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideE = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s = Keyboard.addListener(showE, (e) => setTop(e?.endCoordinates?.screenY ?? null));
    const c = Keyboard.addListener('keyboardDidChangeFrame', (e) => { if (e?.endCoordinates?.height) setTop(e.endCoordinates.screenY); });
    const h = Keyboard.addListener(hideE, () => setTop(null));
    return () => { s.remove(); c.remove(); h.remove(); };
  }, []);
  return top;
}

const KeyboardScroll = forwardRef(function KeyboardScroll({ contentContainerStyle, onScroll, children, ...props }, ref) {
  const scroll = useRef(null);
  const box = useRef(null);
  const y = useRef(0);
  const kbTop = useKeyboardTop();
  const [covered, setCovered] = useState(0);
  useImperativeHandle(ref, () => scroll.current, []);

  // How much of this scroll area the keyboard hides - measured when the keyboard opens and again whenever the area
  // itself moves or resizes (a screen that lifts its own bottom bar above the keyboard leaves nothing covered).
  const measure = useCallback(() => {
    if (kbTop == null) { setCovered(0); return; }
    box.current?.measureInWindow?.((_x, top, _w, h) => setCovered(Math.max(0, Math.round(top + h - kbTop))));
  }, [kbTop]);
  useEffect(() => { measure(); }, [measure]);

  const reveal = useCallback(() => {
    if (kbTop == null) return;
    const input = TextInput.State?.currentlyFocusedInput?.();
    if (!input?.measureInWindow) return;
    input.measureInWindow((_x, top, _w, h) => {
      const bottom = top + h;
      const limit = kbTop - GAP;
      if (bottom > limit) scroll.current?.scrollTo({ y: y.current + (bottom - limit), animated: true });
      else if (top < 80) scroll.current?.scrollTo({ y: Math.max(0, y.current - (80 - top)), animated: true });
    });
  }, [kbTop]);

  // On opening (after the room is added), and on moving between fields while the keyboard stays open.
  useEffect(() => {
    if (kbTop == null) return undefined;
    const first = setTimeout(reveal, 60);
    let last = TextInput.State?.currentlyFocusedInput?.();
    const watch = setInterval(() => {
      const now = TextInput.State?.currentlyFocusedInput?.();
      if (now && now !== last) { last = now; setTimeout(reveal, 30); }
    }, 250);
    return () => { clearTimeout(first); clearInterval(watch); };
  }, [kbTop, covered, reveal]);

  const base = Array.isArray(contentContainerStyle) ? Object.assign({}, ...contentContainerStyle) : (contentContainerStyle || {});
  const pad = (Number(base.paddingBottom) || Number(base.paddingVertical) || Number(base.padding) || 0) + covered;

  return (
    <View ref={box} style={{ flex: 1 }} collapsable={false} onLayout={measure}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        {...props}
        onScroll={(e) => { y.current = e.nativeEvent.contentOffset.y; onScroll?.(e); }}
        contentContainerStyle={[contentContainerStyle, covered ? { paddingBottom: pad } : null]}
      >
        {children}
      </ScrollView>
    </View>
  );
});

export default KeyboardScroll;
