/**
 * The home screen's bottom sheet — the one a rider can actually move.
 *
 * Board 09 draws a sheet over a full-bleed map, and a sheet that cannot be
 * moved is a panel pretending to be a sheet. This one has three snap points
 * (collapsed · mid · expanded), tracks the finger 1:1, rubber-bands past both
 * ends and settles with a spring, and projects the release velocity so a flick
 * carries further than a nudge.
 *
 * ## Why core `Animated` and `PanResponder`, not Reanimated
 *
 * The same two React Compiler rules that shaped `SwipeAction.tsx`, for the same
 * reasons — read that file's header before changing this one:
 *
 * 1. **Reanimated shared values are refused.** `sharedValue.value = …` inside a
 *    gesture callback is "this value cannot be modified", because the callback
 *    is written in the render scope. `Animated.Value` is driven through
 *    `setValue`, a method call, so it passes.
 * 2. **Refs are refused.** Reading `ref.current` during render is rejected, so
 *    there are no refs here at all: one plain mutable object is created once by
 *    a `useState` initializer and every mutable field is reached through a
 *    method. Effects call those methods; render never reads them.
 *
 * ## The snap points are measured, not guessed
 *
 * The expanded height is the content's own height, capped at a fraction of the
 * window — so the sheet is exactly as tall as what is in it and no screen ever
 * has to scroll inside a sheet it is also dragging. `collapsed` and `mid` are
 * fixed heights chosen so that the status row and the swipe control are both
 * reachable without moving anything: going online must never be behind a drag.
 *
 * Everything below the fold stays **mounted** rather than being rendered only
 * when expanded. Mounting on expand would change the content height, which
 * changes the expanded snap point, which is a layout loop — and the rider would
 * watch the sheet grow a second time after it had already settled.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Animated, PanResponder, View, useWindowDimensions } from "react-native";
import { useTheme } from "@/theme";
// One reduce-motion listener for the whole home screen, and it lives beside the
// radar it was written for. Duplicating the subscription here would mean two
// listeners answering the same system setting.
import { useReduceMotion } from "@/components/useReduceMotion";

/** How much of the window the sheet may take when fully open. */
const MAX_RATIO = 0.86;
/** Visible height at the two fixed snaps. Measured against board 09's sheet. */
const PEEK = 232;
const MID = 404;
/** Vertical travel before the gesture is ours, so a tap is not a drag. */
const CLAIM = 6;
/**
 * How far a release is carried by its own velocity, in milliseconds of flight.
 * Without it the sheet lands on whatever snap the finger happened to stop
 * nearest, and a deliberate flick dies halfway.
 */
const PROJECT_MS = 170;
/** Travel past either end, as a fraction of the finger's. */
const BAND = 0.3;

/**
 * The gesture's mutable state, reachable only through methods.
 *
 * The compiler freezes what a hook returns, so `control.state.offset = …` is
 * "this value cannot be modified" even inside an effect. A method call is not a
 * property write, which is the same reason `x.setValue(…)` passes where
 * `x.value = …` does not.
 */
function createSheetControl() {
  const y = new Animated.Value(0);
  const state = {
    /** The sheet's own height — the expanded snap. */
    height: 0,
    /** Visible heights, ascending. Translate target is `height - visible`. */
    snaps: [] as number[],
    /** Where the sheet rests now, as a translateY. */
    offset: 0,
    /**
     * The same rest, as a **visible height**.
     *
     * Kept because the two are not interchangeable across a re-measure: the
     * sheet grows when its content does (the radius payload arrives, say), and
     * holding the translate through that would add every new pixel to what is
     * on screen — the sheet would open itself a second time while the rider
     * was reading it. The snap is what is preserved, not the offset.
     */
    visible: 0,
    /** Which snap that is. Preserved across a re-measure; `visible` is not. */
    index: 1,
    /** Where this drag started. */
    start: 0,
    placed: false,
    reduced: false,
  };

  const furthest = () => Math.max(0, state.height - (state.snaps[0] ?? state.height));

  const band = (value: number) => {
    const max = furthest();
    if (value < 0) return value * BAND;
    if (value > max) return max + (value - max) * BAND;
    return value;
  };

  /** Spring to a translateY, or jump there when motion is reduced. */
  const settle = (target: number) => {
    state.offset = target;
    state.visible = state.height - target;
    state.index = Math.max(
      0,
      state.snaps.reduce(
        (best, snap, at) =>
          Math.abs(snap - state.visible) < Math.abs((state.snaps[best] ?? 0) - state.visible)
            ? at
            : best,
        0,
      ),
    );
    if (state.reduced) {
      y.setValue(target);
      return;
    }
    Animated.spring(y, {
      toValue: target,
      useNativeDriver: true,
      damping: 24,
      stiffness: 220,
      mass: 0.85,
      overshootClamping: false,
    }).start();
  };

  const nearest = (projected: number) => {
    const targets = state.snaps.map((visible) => state.height - visible);
    return targets.reduce(
      (best, target) => (Math.abs(target - projected) < Math.abs(best - projected) ? target : best),
      targets[0] ?? 0,
    );
  };

  /** A snap index, as a translateY. */
  const atIndex = (index: number) =>
    state.height -
    (state.snaps[Math.min(state.snaps.length - 1, Math.max(0, index))] ?? state.height);

  const responder = PanResponder.create({
    // A tap anywhere inside the sheet must still reach the control under it,
    // so the responder is claimed on movement only — and only when the finger
    // is travelling further up or down than sideways, which is what leaves the
    // swipe-to-confirm track and the radius slider their own horizontal drags.
    onMoveShouldSetPanResponder: (_event, gesture) =>
      state.height > 0 && Math.abs(gesture.dy) > CLAIM && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderTerminationRequest: () => false,

    onPanResponderGrant: () => {
      state.start = state.offset;
    },

    onPanResponderMove: (_event, gesture) => {
      y.setValue(band(state.start + gesture.dy));
    },

    onPanResponderRelease: (_event, gesture) => {
      settle(nearest(state.start + gesture.dy + gesture.vy * PROJECT_MS));
    },

    onPanResponderTerminate: () => {
      settle(state.offset);
    },
  });

  return {
    y,
    responder,
    setReduced: (value: boolean) => {
      state.reduced = value;
    },
    /**
     * Teach the control the measured geometry. On the first call it also places
     * the sheet, springing it up from off-screen — the one piece of motion here
     * that is not the rider's own finger.
     */
    setGeometry: (height: number, snaps: number[], initial: number) => {
      const held = state.index;
      state.height = height;
      state.snaps = snaps;
      if (!state.placed) {
        state.placed = true;
        y.setValue(height);
        settle(height - initial);
        return;
      }
      // Hold the snap the rider left it on — by index, not by height. A sheet
      // sitting fully open must stay fully open when its content grows, and
      // the nearest *height* to the old one would be the middle snap by then.
      settle(Math.min(atIndex(held), furthest()));
    },
    /** Step between snaps, for the handle's accessibility actions. */
    step: (direction: 1 | -1) => {
      settle(atIndex(state.index + direction));
    },
  };
}

export function RiderSheet({
  children,
  /** Which snap the sheet opens on. */
  initial = "mid",
}: {
  children: ReactNode;
  initial?: "collapsed" | "mid" | "expanded";
}) {
  const t = useTheme();
  const window = useWindowDimensions();
  const [control] = useState(createSheetControl);
  const [contentHeight, setContentHeight] = useState(0);
  const reduced = useReduceMotion();

  const ceiling = Math.round(window.height * MAX_RATIO);
  const height = Math.min(ceiling, Math.max(MID, contentHeight));
  // Ascending, de-duplicated: on a short sheet `mid` and `expanded` collapse
  // into one snap rather than becoming two that look identical and feel broken.
  const snaps = [PEEK, Math.min(MID, height), height].filter(
    (value, index, all) => all.indexOf(value) === index,
  );
  const initialVisible =
    initial === "collapsed" ? snaps[0] : initial === "expanded" ? height : Math.min(MID, height);

  useEffect(() => {
    control.setReduced(reduced);
  }, [control, reduced]);

  useEffect(() => {
    if (height > 0) control.setGeometry(height, snaps, initialVisible);
    // `snaps` is derived from `height`, and an array literal is a new identity
    // on every render; depending on it would re-settle the sheet forever.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [control, height, initialVisible]);

  return (
    <Animated.View
      {...control.responder.panHandlers}
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        height,
        transform: [{ translateY: control.y }],
        // Board 09's sheet corner, and its shadow — which points **up**.
        borderTopLeftRadius: t.radius.hero,
        borderTopRightRadius: t.radius.hero,
        backgroundColor: t.surface,
        ...t.shadow.sheet,
      }}
    >
      <View
        style={{
          borderTopLeftRadius: t.radius.hero,
          borderTopRightRadius: t.radius.hero,
          overflow: "hidden",
          flex: 1,
        }}
      >
        {/* The grab handle. 40×4 on the board, in a 26pt band so a thumb has
            something to find without aiming. */}
        <View
          accessibilityRole="adjustable"
          accessibilityLabel="Rider panel"
          accessibilityHint="Drag up or down to show more or less"
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(event) => {
            control.step(event.nativeEvent.actionName === "increment" ? 1 : -1);
          }}
          style={{ paddingTop: 11, paddingBottom: 11, alignItems: "center" }}
        >
          <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: t.border }} />
        </View>

        <View
          onLayout={(event) => {
            // 26 for the handle band above, 10 for the sheet's own bottom air.
            setContentHeight(Math.ceil(event.nativeEvent.layout.height) + 36);
          }}
        >
          {children}
        </View>
      </View>
    </Animated.View>
  );
}
