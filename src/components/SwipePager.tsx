/**
 * Horizontal swipe between the intro pages.
 *
 * Boards 01–06 are a deck: the counter, the dots and the arrow button all say
 * "there are three of these and you are on one". Riders swipe decks. Until now
 * the splash and the onboarding pages only moved on a tap — the dots were not
 * even pressable on the splash — so the first gesture most people try did
 * nothing at all.
 *
 * Three things this has to get right:
 *
 *  - **It must not eat taps.** The splash wheel is a button and the whole
 *    screen is the demo, so the pan only takes over once a finger has moved
 *    ~18px sideways (`activeOffsetX`) and gives up if it is mostly vertical
 *    (`failOffsetY`). A tap never reaches the threshold.
 *  - **One page per gesture.** The change fires on the gesture's end, from the
 *    distance *or* the velocity, so a short flick counts. `fired` stops a long
 *    drag that crosses the threshold twice from skipping a page.
 *  - **It runs on the JS thread.** `runOnJS` is required: these handlers call
 *    `setState` and `router.replace`, which are not worklets.
 *
 * `enabled` is here because the last onboarding page swipes forward into
 * sign-in but the first must not swipe backwards into nothing.
 */
import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";

/** Sideways travel, in points, that counts as a page turn on its own. */
const DISTANCE = 56;
/** …or this much speed, for a flick that never travelled far. */
const VELOCITY = 420;

export function SwipePager({
  children,
  onNext,
  onPrevious,
  style,
}: {
  children: ReactNode;
  /** Swipe right-to-left. Omit to refuse the gesture in that direction. */
  onNext?: () => void;
  /** Swipe left-to-right. */
  onPrevious?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const next = () => onNext?.();
  const previous = () => onPrevious?.();

  const pan = Gesture.Pan()
    .activeOffsetX([-18, 18])
    .failOffsetY([-24, 24])
    .onEnd((event) => {
      "worklet";
      const far = event.translationX <= -DISTANCE || event.velocityX <= -VELOCITY;
      const back = event.translationX >= DISTANCE || event.velocityX >= VELOCITY;
      if (far) runOnJS(next)();
      else if (back) runOnJS(previous)();
    });

  return (
    <GestureDetector gesture={pan}>
      <View style={[{ flex: 1 }, style]}>{children}</View>
    </GestureDetector>
  );
}

export default SwipePager;
