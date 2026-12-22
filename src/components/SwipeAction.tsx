/**
 * Swipe to confirm — the boards' control for every irreversible action.
 *
 * Boards 09 and 10 do not draw a button for going online or accepting a job.
 * They draw a track with a knob: "Swipe to go online", "Swipe to accept". That
 * is not decoration. This control is used one-handed, on a bike, in the rain,
 * with the phone on a mount. A tap target gets pressed by accident; a drag
 * across 60% of a track does not, and accepting a job you did not mean to
 * accept costs a rider a real trip across Accra.
 *
 * ## Two compiler rules shaped this file, and both are right
 *
 * `reactCompiler: true` is on, and it rejected two earlier drafts:
 *
 * 1. **Reanimated shared values.** `sharedValue.value = …` inside a gesture
 *    callback is "this value cannot be modified" — the callback is written in
 *    the render scope, and a `'worklet'` directive does not change its mind.
 *    Core `Animated.Value` is driven through methods, so it passes. Reanimated
 *    stays where this repo already uses it: inside effects, on the splash.
 * 2. **Refs.** Reading `ref.current` during render is refused, and so is
 *    handing refs to a call in a `useState` initializer. So there are **no
 *    refs here at all**: one plain mutable object is created once by a state
 *    initializer and carries everything the gesture needs. Effects write to it;
 *    render never reads it. Same shape as `RiderAuthContext` keeping its tokens
 *    in a module-scoped value.
 *
 * ## What it has to get right
 *
 * - **It fires once.** `fired` latches for the life of the gesture, so a drag
 *   that crosses and recrosses the threshold confirms once.
 * - **It does not steal the scroll.** The responder is claimed only once the
 *   finger has moved further sideways than down.
 * - **It springs back when released short**, so a refusal is visible.
 * - **It resets when the caller finishes, including on failure** — otherwise a
 *   failed accept leaves the knob stranded at the end of the track.
 */
import { useEffect, useState } from "react";
import { Animated, PanResponder, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { useTheme } from "@/theme";

/** Fraction of the track that counts as a confirm. */
const THRESHOLD = 0.6;
const KNOB = 46;
const TRACK_HEIGHT = 56;
/** Sideways travel before the gesture is ours, so a vertical scroll is not. */
const CLAIM = 8;

/**
 * The gesture's mutable state, reachable only through methods.
 *
 * The compiler freezes whatever a hook returns, so `control.state.locked = …`
 * is "this value cannot be modified" even inside an effect. A **method call**
 * is not a property write, and the compiler allows it — the same reason
 * `x.setValue(…)` passes where `x.value = …` does not. So everything mutable
 * lives in this closure and the component only ever calls `setLocked`,
 * `setConfirm`, `setWidth` and `reset`.
 */
function createSwipeControl() {
  const x = new Animated.Value(0);
  const state = { width: 0, fired: false, locked: false, confirm: () => {} };

  const home = () =>
    Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();

  const travel = () => Math.max(1, state.width - KNOB - 8);

  const responder = PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) =>
      !state.locked && gesture.dx > CLAIM && Math.abs(gesture.dx) > Math.abs(gesture.dy),

    onPanResponderMove: (_event, gesture) => {
      if (state.locked || state.fired) return;
      x.setValue(Math.max(0, Math.min(travel(), gesture.dx)));
    },

    onPanResponderRelease: (_event, gesture) => {
      if (!state.locked && !state.fired && gesture.dx >= travel() * THRESHOLD) {
        state.fired = true;
        Animated.timing(x, {
          toValue: travel(),
          duration: 120,
          useNativeDriver: true,
        }).start();
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        state.confirm();
        return;
      }
      home();
    },

    onPanResponderTerminate: home,
  });

  return {
    x,
    responder,
    setLocked: (value: boolean) => {
      state.locked = value;
    },
    setConfirm: (value: () => void) => {
      state.confirm = value;
    },
    setWidth: (value: number) => {
      state.width = value;
    },
    /** Unlatch and bring the knob home — called when the caller settles. */
    reset: () => {
      state.fired = false;
      home();
    },
  };
}

export function SwipeAction({
  label,
  busyLabel = "One moment…",
  onConfirm,
  busy = false,
  disabled = false,
  tone = "brand",
}: {
  label: string;
  busyLabel?: string;
  onConfirm: () => void;
  busy?: boolean;
  disabled?: boolean;
  tone?: "brand" | "ok" | "neutral";
}) {
  const t = useTheme();
  const [control] = useState(createSwipeControl);

  // The responder is built once, so without this it would call the first
  // render's `onConfirm` forever and never learn that the caller is busy.
  useEffect(() => {
    control.setLocked(disabled || busy);
    control.setConfirm(onConfirm);
  }, [control, disabled, busy, onConfirm]);

  // Home when the caller settles — on failure too, so a refused accept does
  // not leave the knob parked at the end of the track.
  useEffect(() => {
    if (!busy) control.reset();
  }, [busy, control]);

  const colour = tone === "ok" ? t.ok : tone === "neutral" ? t.muted : t.brand.blue;
  const trackBg =
    tone === "ok" ? t.okTint : tone === "neutral" ? t.surfaceSunken : t.category.deliveryTint;

  return (
    <View
      {...control.responder.panHandlers}
      onLayout={(event) => {
        control.setWidth(event.nativeEvent.layout.width);
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Swipe right to confirm"
      accessibilityState={{ disabled: disabled || busy }}
      style={{
        height: TRACK_HEIGHT,
        borderRadius: TRACK_HEIGHT / 2,
        backgroundColor: trackBg,
        justifyContent: "center",
        opacity: disabled ? 0.5 : 1,
        overflow: "hidden",
      }}
    >
      <Text
        style={{
          textAlign: "center",
          fontFamily: t.fontFamily.montserratExtraBold,
          fontSize: t.fontSize.label,
          color: colour,
        }}
      >
        {busy ? busyLabel : label}
      </Text>
      <Animated.View
        style={{
          position: "absolute",
          left: 4,
          width: KNOB,
          height: KNOB,
          borderRadius: KNOB / 2,
          backgroundColor: colour,
          alignItems: "center",
          justifyContent: "center",
          transform: [{ translateX: control.x }],
        }}
      >
        <Text
          style={{
            fontFamily: t.fontFamily.montserratExtraBold,
            fontSize: t.fontSize.titleLg,
            color: t.brand.onBrand,
          }}
        >
          ›
        </Text>
      </Animated.View>
    </View>
  );
}
