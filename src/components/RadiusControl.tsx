/**
 * How far the rider will ride for a bag — the slider on the home sheet.
 *
 * This is not a preference with a cosmetic effect. `max_pickup_km` is a hard
 * filter in two places on the backend: a job further out is never offered and
 * never appears on the open board. That is why the map draws the ring beside
 * it, and why the sentence under the slider is the **served** one — it is the
 * backend explaining its own filter, and this app must not paraphrase it.
 *
 * ## Every bound here is served
 *
 * `min_km`, `max_km` and `step_km` come back with the value. Nothing in this
 * file hardcodes 1, 20 or 0.5: a slider pinned to a range the serializer would
 * reject is a rider pushing a control that cannot save.
 *
 * `platform_km` is drawn as a marker on the track rather than as another
 * number, because the comparison is the point — a rider sitting on 3 km while
 * the dispatcher offers at 6 km has halved their own work and nothing in this
 * app has ever told them so.
 *
 * ## There is no "follow the platform" any more
 *
 * This control used to carry a *Follow the platform instead* link that sent
 * `null` and got back "Following the platform's radius again." It is gone, and
 * nothing here sends `null`. The reason is that it made the single most
 * consequential number on the sheet ambiguous: a rider reading "6.0 km" could
 * not tell whether that was their own answer or the dispatcher's, the figure
 * moved under them whenever support retuned dispatch, and a rider who had
 * deliberately narrowed to 3 km could undo it with one tap and no confirmation.
 * The marker on the track already says what the dispatcher is offering at —
 * that is a comparison, and a comparison is what a rider needs. The radius
 * itself is theirs.
 *
 * `is_set` is still served and still means "this rider has answered"; it is now
 * only ever false before their first save.
 *
 * ## Controlled, on purpose
 *
 * The component holds **no value state**. `km` is what to draw and the parent
 * owns it, because the parent also draws the ring on the map and the two must
 * never disagree. The gesture reports a new value on each *step* crossed (so a
 * drag is at most a few dozen renders, not one per pixel) and commits once on
 * release — `setRadius` is a write to the dispatcher's filter, not something to
 * fire per frame.
 *
 * The gesture follows `SwipeAction.tsx`'s shape for the React Compiler's sake:
 * one mutable object created by a `useState` initializer, every field behind a
 * method, effects writing to it and render never reading it.
 */
import { useEffect, useState } from "react";
import { PanResponder, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme";
import { Body, MetaLabel, Pill } from "@/components/kit";
import type { RiderRadius } from "@/lib/riderRadiusApi";

const KNOB = 26;
const TRACK = 8;
/** Sideways travel before the gesture is ours, so the sheet keeps its drag. */
const CLAIM = 4;

/** Two decimals: `min + index * step` accumulates binary float dust otherwise. */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function createSliderControl() {
  const state = {
    width: 0,
    min: 0,
    max: 1,
    step: 0.5,
    from: 0,
    last: 0,
    onPreview: (_km: number) => {},
    onCommit: (_km: number) => {},
    locked: false,
  };

  const travel = () => Math.max(1, state.width - KNOB);

  /** Snap to the served step, by index, so the value is always sendable. */
  const quantise = (km: number) => {
    const steps = Math.max(1, Math.round((state.max - state.min) / state.step));
    const index = Math.round(((km - state.min) / (state.max - state.min)) * steps);
    return round2(state.min + Math.min(steps, Math.max(0, index)) * state.step);
  };

  const at = (dx: number) => {
    const fraction = (state.from - state.min) / Math.max(0.0001, state.max - state.min);
    const next = fraction + dx / travel();
    return quantise(state.min + Math.min(1, Math.max(0, next)) * (state.max - state.min));
  };

  const responder = PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) =>
      !state.locked && Math.abs(gesture.dx) > CLAIM && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderTerminationRequest: () => false,

    onPanResponderMove: (_event, gesture) => {
      const km = at(gesture.dx);
      if (km === state.last) return;
      state.last = km;
      state.onPreview(km);
    },

    onPanResponderRelease: (_event, gesture) => {
      state.onCommit(at(gesture.dx));
    },
  });

  return {
    responder,
    setWidth: (value: number) => {
      state.width = value;
    },
    setLocked: (value: boolean) => {
      state.locked = value;
    },
    /** The bounds and the value the next drag starts from. */
    setRange: (min: number, max: number, step: number, from: number) => {
      state.min = min;
      state.max = max;
      state.step = step;
      state.from = from;
      state.last = from;
    },
    setHandlers: (onPreview: (km: number) => void, onCommit: (km: number) => void) => {
      state.onPreview = onPreview;
      state.onCommit = onCommit;
    },
    nudge: (direction: 1 | -1) => {
      const km = quantise(state.from + direction * state.step);
      if (km === state.from) return;
      state.onPreview(km);
      state.onCommit(km);
    },
  };
}

export function RadiusControl({
  value,
  km,
  saving = false,
  savedNote = "",
  onPreview,
  onCommit,
}: {
  /** The served payload: bounds, tone, and the copy under the track. */
  value: RiderRadius;
  /** What to draw — the parent's preview while dragging, else `value.km`. */
  km: number;
  saving?: boolean;
  /** `saved_note`, shown after a successful save. Served; rendered verbatim. */
  savedNote?: string;
  onPreview: (km: number) => void;
  onCommit: (km: number) => void;
}) {
  const t = useTheme();
  const [control] = useState(createSliderControl);
  const [width, setWidth] = useState(0);

  // A served `step_km` of 0 would divide by zero on every drag; a served range
  // with no span would put the knob at NaN. Both fall back rather than crash.
  const step = value.step_km > 0 ? value.step_km : 0.5;
  const min = value.min_km;
  const max = value.max_km > value.min_km ? value.max_km : value.min_km + step;
  const shown = Math.min(max, Math.max(min, km));
  const fraction = (shown - min) / (max - min);
  const platformFraction =
    value.platform_km > 0 ? Math.min(1, Math.max(0, (value.platform_km - min) / (max - min))) : null;
  const travel = Math.max(1, width - KNOB);

  useEffect(() => {
    control.setRange(min, max, step, shown);
  }, [control, min, max, step, shown]);

  useEffect(() => {
    control.setHandlers(onPreview, onCommit);
    control.setLocked(saving);
  }, [control, onPreview, onCommit, saving]);

  return (
    <View style={{ gap: 9 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 9 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <MetaLabel>HOW FAR YOU RIDE FOR A PICK-UP</MetaLabel>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: t.fontSize.display,
                letterSpacing: -0.8,
                color: t.ink,
                fontVariant: ["tabular-nums"],
              }}
            >
              {shown.toFixed(1)}
            </Text>
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: t.fontSize.bodyLg,
                color: t.faint,
              }}
            >
              km
            </Text>
          </View>
        </View>
        <View style={{ alignItems: "flex-end", gap: 4 }}>
          {/* The band is the backend's verdict on the number, not ours. */}
          {value.tone ? <Pill label={value.tone.toUpperCase()} tone="info" /> : null}
          {saving ? <MetaLabel color={t.brand.blue}>SAVING…</MetaLabel> : null}
        </View>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <StepButton
          icon="remove"
          label="Ride a shorter distance"
          disabled={saving || shown <= min}
          onPress={() => control.nudge(-1)}
        />

        <View
          {...control.responder.panHandlers}
          onLayout={(event) => {
            const next = Math.round(event.nativeEvent.layout.width);
            control.setWidth(next);
            setWidth(next);
          }}
          accessibilityRole="adjustable"
          accessibilityLabel="How far you ride for a pick-up"
          accessibilityValue={{
            min: Math.round(min),
            max: Math.round(max),
            now: Math.round(shown),
            text: `${shown.toFixed(1)} kilometres`,
          }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(event) => {
            control.nudge(event.nativeEvent.actionName === "increment" ? 1 : -1);
          }}
          // 40 to the eye, 48 to the thumb. The track is thin by design and
          // this is the one control on the sheet a rider drags rather than
          // taps.
          hitSlop={{ top: 4, bottom: 4, left: 8, right: 8 }}
          style={{ flex: 1, height: 40, justifyContent: "center" }}
        >
          <View
            style={{
              height: TRACK,
              borderRadius: TRACK / 2,
              backgroundColor: t.surfaceSunken,
              overflow: "hidden",
            }}
          >
            <View
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                bottom: 0,
                width: `${fraction * 100}%`,
                backgroundColor: t.brand.blue,
              }}
            />
          </View>

          {/* Where the dispatcher itself offers from, on the rider's own
              scale. A number beside a number is a comparison nobody makes. */}
          {platformFraction === null ? null : (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: platformFraction * travel + KNOB / 2 - 1,
                top: 11,
                bottom: 11,
                width: 2,
                borderRadius: 1,
                backgroundColor: t.brand.pool,
                opacity: 0.85,
              }}
            />
          )}

          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              // Centred in the 40pt touch band, on the 8pt track inside it.
              top: (40 - KNOB) / 2,
              left: fraction * travel,
              width: KNOB,
              height: KNOB,
              borderRadius: KNOB / 2,
              backgroundColor: t.surface,
              borderWidth: 3,
              borderColor: t.brand.blue,
              ...t.shadow.card,
            }}
          />
        </View>

        <StepButton
          icon="add"
          label="Ride a longer distance"
          disabled={saving || shown >= max}
          onPress={() => control.nudge(1)}
        />
      </View>

      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <MetaLabel>{`${min.toFixed(1)} KM`}</MetaLabel>
        {value.platform_label ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <View style={{ width: 2, height: 10, borderRadius: 1, backgroundColor: t.brand.pool }} />
            {/* Served. The dispatcher's own radius, in its own words. */}
            <MetaLabel>{value.platform_label.toUpperCase()}</MetaLabel>
          </View>
        ) : null}
        <MetaLabel>{`${max.toFixed(1)} KM`}</MetaLabel>
      </View>

      {value.tone_note ? <Body>{value.tone_note}</Body> : null}
      {/* The sentence that says a request from further out is never sent,
          rather than declined on the rider's behalf. Served, verbatim. */}
      {value.note ? <Body style={{ color: t.faint }}>{value.note}</Body> : null}
      {savedNote ? <Body style={{ color: t.ok }}>{savedNote}</Body> : null}
    </View>
  );
}

function StepButton({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={({ pressed }) => ({
        width: 34,
        height: 34,
        borderRadius: t.radius.tile,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: t.surfaceSunken,
        opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
      })}
    >
      <Ionicons name={icon} size={17} color={t.ink} />
    </Pressable>
  );
}
