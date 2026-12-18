/**
 * The furniture boards 07 (`AuthPhone`) and 08 (`AuthOtp`) share.
 *
 * Both open with the same blue plate — a 150° gradient from `#0A2E8F` through
 * `#1C3FFD` to `#0087F8`, rounded 34px at the bottom only, a back square and a
 * help pill across the top, the AYP RIDE mark beside the headline — and both
 * close with the same CTA: a 62px gradient bar with a white 52px knob holding
 * the arrow. The sign-in screen then overlaps a white sheet 24px up into the
 * plate; the code screen does not.
 *
 * Gradients are drawn with `react-native-svg` rather than by adding
 * `expo-linear-gradient`: the backdrops in `SplashChrome` already do it that
 * way, and one gradient technique in the app is worth more than a dependency.
 *
 * Every number here came out of the two boards with `npm run design:extract`.
 */
import type { ReactNode } from "react";
import { Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";
import { AypRideMark } from "@/components/brand/AypRideMark";
import { useTheme } from "@/theme";

/* ------------------------------------------------------------------ icons */

export function ChevronLeft({ colour = "#FFFFFF" }: { colour?: string }) {
  return (
    <Svg width={17} height={17} viewBox="0 0 24 24">
      <Path d="M15 5l-7 7 7 7" fill="none" stroke={colour} strokeWidth={2.2} strokeLinecap="round" />
    </Svg>
  );
}

export function CheckIcon({ size = 17, colour }: { size?: number; colour?: string }) {
  const t = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M5 13l4 4 10-10"
        fill="none"
        stroke={colour ?? t.ok}
        strokeWidth={2.8}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function ShieldIcon({ size = 15, colour }: { size?: number; colour?: string }) {
  const t = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M12 3l8 4v6c0 5-4 7-8 8-4-1-8-3-8-8V7z"
        fill="none"
        stroke={colour ?? t.ok}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
      <Path
        d="M9 12l2 2 4-4"
        fill="none"
        stroke={colour ?? t.ok}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function MessageIcon({ size = 15, colour = "#FFFFFF" }: { size?: number; colour?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M20 15a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z"
        fill="none"
        stroke={colour}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function MailIcon({ size = 18, colour }: { size?: number; colour?: string }) {
  const t = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect
        x={3}
        y={5}
        width={18}
        height={14}
        rx={3}
        fill="none"
        stroke={colour ?? t.faint}
        strokeWidth={1.9}
      />
      <Path
        d="M4 8l8 5 8-5"
        fill="none"
        stroke={colour ?? t.faint}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function PersonIcon({ size = 18, colour }: { size?: number; colour?: string }) {
  const t = useTheme();
  const stroke = colour ?? t.faint;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={12} cy={8.5} r={3.6} fill="none" stroke={stroke} strokeWidth={1.9} />
      <Path
        d="M5 20c0-3.6 3.1-5.5 7-5.5s7 1.9 7 5.5"
        fill="none"
        stroke={stroke}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
    </Svg>
  );
}

/**
 * The flag of Ghana, 24×17 with a 3px radius, as the board sizes it.
 *
 * The board draws it as a three-stop CSS gradient and so has **no black
 * star** — a plain red/gold/green tricolour is the flag of several other
 * countries, and this input is specifically claiming "+233". The star is
 * drawn here rather than left out.
 */
export function GhanaFlag({ width = 24 }: { width?: number }) {
  const height = Math.round((width / 24) * 17);
  return (
    <Svg width={width} height={height} viewBox="0 0 24 17">
      <Rect x={0} y={0} width={24} height={17} rx={3} fill="#FCD116" />
      <Path d="M3 0h18a3 3 0 0 1 3 3v2.667H0V3a3 3 0 0 1 3-3z" fill="#CE1126" />
      <Path d="M0 11.333h24V14a3 3 0 0 1-3 3H3a3 3 0 0 1-3-3z" fill="#006B3F" />
      <Path
        d="M12 5.9l.95 2.78 2.93.05-2.34 1.76.86 2.81L12 11.6l-2.4 1.7.86-2.81-2.34-1.76 2.93-.05z"
        fill="#000000"
      />
    </Svg>
  );
}

/* ----------------------------------------------------------------- header */

/** The blue plate. `height` is 282 on board 07 and 206 on board 08. */
export function AuthHeader({
  height = 282,
  onBack,
  helpLabel = "Need help?",
  onHelp,
  title,
  subtitle,
  mark = true,
  children,
}: {
  height?: number;
  onBack?: () => void;
  helpLabel?: string;
  onHelp?: () => void;
  title: string;
  subtitle?: string;
  /** Board 07 shows the mark beside the headline; board 08 does not. */
  mark?: boolean;
  /** The chip row along the bottom of the plate. */
  children?: ReactNode;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        height,
        borderBottomLeftRadius: 34,
        borderBottomRightRadius: 34,
        overflow: "hidden",
        backgroundColor: t.brand.blueDeeper,
      }}
    >
      <Svg
        style={{ position: "absolute", inset: 0 }}
        width="100%"
        height="100%"
        viewBox={`0 0 390 ${height}`}
        preserveAspectRatio="xMidYMid slice"
      >
        <Defs>
          <LinearGradient id="authPlate" x1="0" y1="0" x2="0.62" y2="1">
            <Stop offset="0" stopColor="#0A2E8F" />
            <Stop offset="0.58" stopColor="#1C3FFD" />
            <Stop offset="1" stopColor="#0087F8" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="390" height={height} fill="url(#authPlate)" />
        <Circle cx="330" cy="40" r="110" fill="#FFFFFF" opacity={0.07} />
        <Circle cx="36" cy={height - 32} r="78" fill="#FFFFFF" opacity={0.07} />
        <Path
          d={`M-10 ${height - 86} C 70 ${height - 86} 96 ${height - 150} 180 ${height - 150} S 300 ${height - 212} 400 ${height - 212}`}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={2}
          strokeLinecap="round"
          opacity={0.14}
        />
      </Svg>

      <View style={{ flex: 1, paddingHorizontal: 24, paddingTop: 20, paddingBottom: 22 }}>
        <View
          style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
        >
          {onBack ? (
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              hitSlop={8}
              style={{
                width: 36,
                height: 36,
                borderRadius: 12,
                backgroundColor: "rgba(255,255,255,0.18)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ChevronLeft />
            </Pressable>
          ) : (
            <View style={{ width: 36, height: 36 }} />
          )}

          {onHelp ? (
            <Pressable
              onPress={onHelp}
              accessibilityRole="button"
              style={{
                paddingHorizontal: 13,
                paddingVertical: 8,
                borderRadius: 12,
                backgroundColor: "rgba(255,255,255,0.18)",
              }}
            >
              <Text
                style={{
                  fontFamily: t.fontFamily.montserrat,
                  fontSize: 12,
                  color: "#FFFFFF",
                }}
              >
                {helpLabel}
              </Text>
            </Pressable>
          ) : null}
        </View>

        <View
          style={{
            flex: 1,
            flexDirection: mark ? "row" : "column",
            alignItems: mark ? "center" : "flex-start",
            justifyContent: "center",
            gap: mark ? 15 : 0,
            marginTop: 4,
          }}
        >
          {mark ? <AypRideMark size={92} /> : null}
          <View style={{ flex: mark ? 1 : undefined, minWidth: 0 }}>
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: 29,
                lineHeight: 32,
                letterSpacing: -0.8,
                color: "#FFFFFF",
              }}
            >
              {title}
            </Text>
            {subtitle ? (
              <Text
                style={{
                  marginTop: 8,
                  fontFamily: t.fontFamily.montserrat,
                  fontSize: 12,
                  lineHeight: 18,
                  color: "#CFE2FF",
                }}
              >
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>

        {children}
      </View>
    </View>
  );
}

/**
 * The three chips along the bottom of board 07's plate.
 *
 * The board fills them with platform statistics (`1,284 riders`, `42
 * pharmacies`, `4.9 avg rating`). Those are **mock data on a design board**,
 * not figures this app has ever been told, so shipping them would put three
 * invented numbers on the first screen a rider sees. The shape is the board's;
 * the content is three things that are true without asking the server.
 */
export function AuthProofRow({ items }: { items: { value: string; label: string }[] }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      {items.map((item) => (
        <View
          key={item.label}
          style={{
            flex: 1,
            paddingHorizontal: 10,
            paddingVertical: 8,
            borderRadius: 13,
            backgroundColor: "rgba(255,255,255,0.14)",
          }}
        >
          {/* One line each, shrinking rather than wrapping: a chip that wraps
              grows the row and pushes it under the sheet's rounded top. */}
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            style={{
              fontFamily: t.fontFamily.montserratExtraBold,
              fontSize: 15,
              color: "#FFFFFF",
            }}
          >
            {item.value}
          </Text>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
            style={{
              marginTop: 2,
              fontFamily: t.fontFamily.montserrat,
              fontSize: 9,
              letterSpacing: 0.3,
              color: "#CFE2FF",
            }}
          >
            {item.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/* ------------------------------------------------------------------ sheet */

/** The white sheet, overlapping the plate by 24px as the board has it. */
export function AuthSheet({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  return (
    <View
      style={[
        {
          flex: 1,
          marginTop: -24,
          backgroundColor: t.surface,
          borderTopLeftRadius: 30,
          borderTopRightRadius: 30,
          paddingHorizontal: 20,
          paddingTop: 18,
          paddingBottom: 18,
          gap: 12,
          ...t.shadow.sheet,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** The segmented control at the top of the sheet. */
export function AuthTabs<T extends string>({
  value,
  options,
  onChange,
  /**
   * The smaller build, for a control that sits *under* the main tabs. Two
   * identical segmented bars stacked read as one broken control — the channel
   * switch is a setting on the form, not a second way of choosing a screen.
   */
  compact = false,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  compact?: boolean;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        gap: compact ? 4 : 5,
        padding: compact ? 3 : 4,
        borderRadius: compact ? 13 : 15,
        backgroundColor: t.surfaceSunken,
      }}
    >
      {options.map((option) => {
        const on = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={{
              flex: 1,
              minHeight: compact ? 34 : 40,
              borderRadius: compact ? 11 : 12,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: on ? t.surface : "transparent",
              ...(on ? t.shadow.card : null),
            }}
          >
            <Text
              style={{
                fontFamily: compact && !on ? t.fontFamily.montserrat : t.fontFamily.montserrat,
                fontSize: compact ? 12 : 13,
                color: on ? (compact ? t.brand.blue : t.ink) : t.muted,
              }}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function FieldLabel({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <Text
      style={{
        fontFamily: t.fontFamily.montserrat,
        fontSize: 11,
        letterSpacing: 0.4,
        color: t.muted,
      }}
    >
      {children}
    </Text>
  );
}

/** The bordered input shell: 16px radius, blue 1.5px border when it is live. */
export function FieldShell({
  children,
  active,
  tone = "idle",
  paddingLeft = 12,
  paddingRight = 6,
}: {
  children: ReactNode;
  active?: boolean;
  tone?: "idle" | "bad";
  paddingLeft?: number;
  paddingRight?: number;
}) {
  const t = useTheme();
  const border = tone === "bad" ? t.bad : active ? t.brand.blue : t.borderSoft;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        marginTop: 7,
        paddingLeft,
        paddingRight,
        borderRadius: 16,
        borderWidth: 1.5,
        borderColor: border,
        backgroundColor: t.surface,
        ...(active && tone !== "bad"
          ? {
              shadowColor: t.brand.blue,
              shadowOpacity: 0.14,
              shadowRadius: 14,
              shadowOffset: { width: 0, height: 4 },
              elevation: 3,
            }
          : null),
      }}
    >
      {children}
    </View>
  );
}

/** The green tick that appears once a field holds something usable. */
export function FieldTick({ show }: { show: boolean }) {
  const t = useTheme();
  if (!show) return null;
  return (
    <View
      style={{
        width: 34,
        height: 34,
        borderRadius: 11,
        marginRight: 4,
        backgroundColor: t.okTint,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <CheckIcon />
    </View>
  );
}

/**
 * The wide CTA: a gradient bar with a white knob on the right.
 *
 * `tone="done"` is board 08's completed state (green into blue); `disabled`
 * is its flat grey one, which the board draws rather than hiding the button —
 * a rider needs to see what they are working towards.
 */
export function AuthCta({
  label,
  onPress,
  disabled,
  busy,
  icon = "arrow",
  tone = "blue",
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  icon?: "arrow" | "check";
  tone?: "blue" | "done";
}) {
  const t = useTheme();
  const off = disabled || busy;
  const from = tone === "done" ? t.ok : t.brand.blue;
  const to = tone === "done" ? t.brand.blue : t.brand.blueDeep;
  const knobInk = tone === "done" ? t.ok : t.brand.blueDeep;

  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      accessibilityLabel={label}
      style={{
        height: 62,
        borderRadius: 20,
        padding: 5,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        overflow: "hidden",
        backgroundColor: off ? t.surfaceSunken : from,
      }}
    >
      {off ? null : (
        <Svg style={{ position: "absolute", inset: 0 }} width="100%" height="100%">
          <Defs>
            <LinearGradient id={`cta-${tone}`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={from} />
              <Stop offset="1" stopColor={to} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill={`url(#cta-${tone})`} />
        </Svg>
      )}
      <Text
        style={{
          flex: 1,
          paddingLeft: 14,
          fontFamily: t.fontFamily.montserratExtraBold,
          fontSize: 16,
          color: off ? t.faint : "#FFFFFF",
        }}
      >
        {label}
      </Text>
      <View
        style={{
          width: 52,
          height: 52,
          borderRadius: 16,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: off ? t.border : "#FFFFFF",
        }}
      >
        <Svg width={22} height={22} viewBox="0 0 24 24">
          {icon === "check" ? (
            <Path
              d="M5 13l4 4 10-10"
              fill="none"
              stroke={off ? t.faint : knobInk}
              strokeWidth={2.8}
              strokeLinecap="round"
            />
          ) : (
            <>
              <Path
                d="M5 12h12"
                fill="none"
                stroke={off ? t.faint : knobInk}
                strokeWidth={2.8}
                strokeLinecap="round"
              />
              <Path
                d="M12 5l7 7-7 7"
                fill="none"
                stroke={off ? t.faint : knobInk}
                strokeWidth={2.8}
                strokeLinecap="round"
              />
            </>
          )}
        </Svg>
      </View>
    </Pressable>
  );
}

/** The small shielded footnote under the CTA. */
export function AuthNote({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 9 }}>
      <View style={{ marginTop: 2 }}>
        <ShieldIcon />
      </View>
      <Text
        style={{
          flex: 1,
          fontFamily: t.fontFamily.montserrat,
          fontSize: 10,
          lineHeight: 15,
          color: t.muted,
        }}
      >
        {children}
      </Text>
    </View>
  );
}
