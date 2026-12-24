/**
 * Whether the rider has asked the system to reduce motion.
 *
 * Resolved asynchronously and kept in state rather than read during render —
 * an impure call in a render body is refused by the React Compiler, and this
 * one returns a promise in any case.
 *
 * **It lives in its own module because four unrelated things answer to it**:
 * the map's radar, the home sheet, the home screen's pulsing online dot and
 * the alerts list's read-state crossfade. It started inside `RiderMap.tsx`,
 * which meant a screen with no map on it imported the map component to ask an
 * accessibility question — and the next person to need it would reasonably
 * have written a second listener instead.
 *
 * Anything that moves should ask. The rule in this app is that a reduced
 * animation **snaps to its finished state** and never to its starting one:
 * nothing may start hidden waiting for an animation that will not run.
 */
import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

export function useReduceMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => {
      if (alive) setReduced(on);
    });
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", (on) => {
      setReduced(on);
    });
    return () => {
      alive = false;
      subscription.remove();
    };
  }, []);
  return reduced;
}
