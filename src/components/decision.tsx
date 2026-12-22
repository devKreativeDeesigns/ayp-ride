/**
 * The primitives a rider decides on, shared by every surface that shows a job.
 *
 * Values are the boards' own — `npm run design:extract` on `Main.dc.html`,
 * `JobOffer.dc.html`, `OrderRequest.dc.html` and `ActiveDelivery.dc.html` —
 * and live in `src/theme/tokens.ts`. Nothing here inlines a hex.
 *
 * These exist because the same three questions are asked on the home sheet, the
 * offer detail, the jobs board and the ride screen, and before this they were
 * answered in four different layouts. A rider who learns to read one card
 * should be able to read all of them.
 */
import type { ReactNode } from "react";
import { Pressable, View, Text, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "@/theme";
import { Body, CardTitle, MetaLabel, Row } from "@/components/kit";

/**
 * The paired decision tile: what the job pays, beside what it costs to reach.
 *
 * Equal weight is the point. A rider judging on fare alone takes a GH₵18 job
 * nine minutes away over a GH₵14 job two minutes away and earns less per hour;
 * the boards put the two side by side so the trade is visible without
 * arithmetic. The surge reason rides *inside* the fare tile, because it
 * explains that number and no other.
 */
export function DecisionTiles({
  netGhs,
  surgeLabel,
  pickupMinutes,
  pickupKm,
  tripLabel,
}: {
  netGhs: string;
  surgeLabel?: string;
  pickupMinutes: number | null;
  pickupKm: string;
  tripLabel?: string;
}) {
  const t = useTheme();
  return (
    <View style={{ gap: 7 }}>
      <Row gap={9} style={{ alignItems: "stretch" }}>
        <View
          style={{
            flex: 1,
            gap: 3,
            padding: 12,
            borderRadius: t.radius.card,
            backgroundColor: t.category.deliveryTint,
          }}
        >
          <MetaLabel color={t.category.delivery}>FARE</MetaLabel>
          <Row gap={4} style={{ alignItems: "baseline" }}>
            <Text
              style={{
                fontFamily: t.fontFamily.montserratSemiBold,
                fontSize: t.fontSize.body,
                color: t.category.delivery,
              }}
            >
              GH₵
            </Text>
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: t.fontSize.display,
                color: t.category.delivery,
              }}
            >
              {netGhs}
            </Text>
          </Row>
          {surgeLabel ? (
            <View
              style={{
                alignSelf: "flex-start",
                paddingVertical: 3,
                paddingHorizontal: 8,
                borderRadius: t.radius.pill,
                backgroundColor: t.warnTint,
              }}
            >
              <Text
                style={{
                  fontFamily: t.fontFamily.montserratSemiBold,
                  fontSize: t.fontSize.xs,
                  letterSpacing: 0.4,
                  color: t.warn,
                }}
              >
                {surgeLabel.toUpperCase()}
              </Text>
            </View>
          ) : null}
        </View>

        <View
          style={{
            flex: 1,
            gap: 3,
            padding: 12,
            borderRadius: t.radius.card,
            backgroundColor: t.okTint,
          }}
        >
          <MetaLabel color={t.ok}>PICKUP</MetaLabel>
          <Text
            style={{
              fontFamily: t.fontFamily.montserratExtraBold,
              fontSize: t.fontSize.heading,
              color: t.ok,
            }}
          >
            {/*
              Minutes first, and only when the server sends them. An ETA this
              app invented from a distance would be a promise about Accra
              traffic that nothing behind it can keep.
            */}
            {pickupMinutes === null ? `${pickupKm} km` : `${pickupMinutes} min`}
          </Text>
          {pickupMinutes === null ? null : <Body>{pickupKm} km away</Body>}
        </View>
      </Row>
      {tripLabel ? <MetaLabel>{tripLabel.toUpperCase()}</MetaLabel> : null}
    </View>
  );
}

/**
 * Pickup over drop-off, joined by a rail: green ring, connector, pink pin.
 *
 * One component for all four surfaces. A rider, a counter and a dispatcher
 * looking at the same delivery should see the same two addresses in the same
 * order with the same marks — this is the cheapest way to guarantee it.
 */
export function RouteRail({
  pickupLabel,
  pickupAddress,
  dropoffLabel,
  dropoffAddress,
  footnote,
}: {
  pickupLabel: string;
  pickupAddress: string;
  dropoffLabel: string;
  dropoffAddress: string;
  footnote?: string;
}) {
  const t = useTheme();
  return (
    <View style={{ gap: 2 }}>
      <Row gap={10} style={{ alignItems: "flex-start" }}>
        <View style={{ alignItems: "center", width: 14, paddingTop: 4 }}>
          <View
            style={{
              width: 11,
              height: 11,
              borderRadius: 11,
              borderWidth: 3,
              borderColor: t.ok,
              backgroundColor: t.canvas,
            }}
          />
          <View style={{ width: 2, flex: 1, minHeight: 22, backgroundColor: t.divider }} />
        </View>
        <View style={{ flex: 1, gap: 1, paddingBottom: 10 }}>
          <MetaLabel>{pickupLabel.toUpperCase()}</MetaLabel>
          <Body style={{ color: t.ink }}>{pickupAddress}</Body>
        </View>
      </Row>

      <Row gap={10} style={{ alignItems: "flex-start" }}>
        <View style={{ alignItems: "center", width: 14 }}>
          <View
            style={{
              width: 11,
              height: 11,
              borderRadius: 3,
              backgroundColor: t.brand.pool,
            }}
          />
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <MetaLabel>{dropoffLabel.toUpperCase()}</MetaLabel>
          <Body style={{ color: t.ink }}>{dropoffAddress}</Body>
        </View>
      </Row>

      {footnote ? (
        <View style={{ paddingTop: 7 }}>
          <MetaLabel>{footnote.toUpperCase()}</MetaLabel>
        </View>
      ) : null}
    </View>
  );
}

/**
 * The offer countdown: a bar that empties, with the number coloured to match.
 *
 * The bar is what a rider actually reads — at arm's length, on a bike, a
 * depleting bar is legible and "14s" is not. It turns `bad` under ten seconds
 * rather than counting down in one colour, so the last moments look different
 * from the first without anybody having to read a digit.
 *
 * `total` is the offer's own window, so the bar is full when the offer arrives
 * however long that window is — a hardcoded 30 would show a 45-second offer
 * starting two-thirds empty.
 */
export function Countdown({
  seconds,
  total,
  label = "Auto-declines in",
}: {
  seconds: number;
  total: number;
  label?: string;
}) {
  const t = useTheme();
  const safeTotal = total > 0 ? total : 1;
  const fraction = Math.max(0, Math.min(1, seconds / safeTotal));
  const urgent = seconds <= 10;
  const colour = urgent ? t.bad : t.brand.blue;

  return (
    <View style={{ gap: 5 }}>
      <Row style={{ justifyContent: "space-between" }}>
        <MetaLabel color={colour}>{label.toUpperCase()}</MetaLabel>
        <Text
          style={{
            fontFamily: t.fontFamily.montserratExtraBold,
            fontSize: t.fontSize.label,
            color: colour,
          }}
        >
          {seconds}s
        </Text>
      </Row>
      <View
        style={{
          height: 6,
          borderRadius: t.radius.sm,
          backgroundColor: urgent ? t.badTint : t.surfaceSunken,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            width: `${fraction * 100}%`,
            height: "100%",
            borderRadius: t.radius.sm,
            backgroundColor: colour,
          }}
        />
      </View>
    </View>
  );
}

/**
 * The status hero: a tinted card with a badge, a counterparty and an amount.
 *
 * For the states a rider must not misread — `paid_to_pharmacy` above all, where
 * the money exists and is not theirs yet. A pill in a table row is not enough
 * weight for "someone else is holding your wages"; this is.
 */
export function StatusHero({
  tone,
  badge,
  title,
  note,
  counterparty,
  amountLabel,
  amountGhs,
  children,
}: {
  tone: "ok" | "warn" | "bad" | "info";
  badge: string;
  title: string;
  note?: string;
  counterparty?: string;
  amountLabel?: string;
  amountGhs?: string;
  children?: ReactNode;
}) {
  const t = useTheme();
  const palette = {
    ok: { fg: t.ok, bg: t.okTint },
    warn: { fg: t.warn, bg: t.warnTint },
    bad: { fg: t.bad, bg: t.badTint },
    info: { fg: t.category.delivery, bg: t.category.deliveryTint },
  }[tone];

  return (
    <View
      style={{
        gap: 10,
        padding: 15,
        borderRadius: t.radius.panel,
        backgroundColor: palette.bg,
      }}
    >
      <Row gap={10}>
        <View
          style={{
            width: 34,
            height: 34,
            borderRadius: 34,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: palette.fg,
          }}
        >
          <Text
            style={{
              fontFamily: t.fontFamily.montserratExtraBold,
              fontSize: t.fontSize.body,
              color: t.canvas,
            }}
          >
            {badge}
          </Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text
            style={{
              fontFamily: t.fontFamily.montserratExtraBold,
              fontSize: t.fontSize.title,
              color: palette.fg,
            }}
          >
            {title}
          </Text>
          {counterparty ? <MetaLabel color={palette.fg}>{counterparty.toUpperCase()}</MetaLabel> : null}
        </View>
        {amountGhs ? (
          <View style={{ alignItems: "flex-end" }}>
            {amountLabel ? <MetaLabel color={palette.fg}>{amountLabel.toUpperCase()}</MetaLabel> : null}
            <Text
              style={{
                fontFamily: t.fontFamily.montserratExtraBold,
                fontSize: t.fontSize.headingLg,
                color: palette.fg,
              }}
            >
              GH₵ {amountGhs}
            </Text>
          </View>
        ) : null}
      </Row>
      {note ? <Body style={{ color: palette.fg }}>{note}</Body> : null}
      {children}
    </View>
  );
}

/**
 * The ride's stage rail — board 09's `steps` loop.
 *
 * `steps` are **served** (`ActiveRide.steps`), so the rail follows the server's
 * sequence rather than a copy of it held here. An app holding its own stage
 * order is an app one release behind every change to it.
 */
export function StageRail({
  steps,
}: {
  steps: { key: string; label: string; done: boolean; current: boolean }[];
}) {
  const t = useTheme();
  if (!steps.length) return null;
  return (
    <Row gap={5} style={{ alignItems: "flex-start" }}>
      {steps.map((step) => (
        <View key={step.key} style={{ flex: 1, gap: 4 }}>
          <View
            style={{
              height: 4,
              borderRadius: t.radius.xs,
              backgroundColor: step.done
                ? t.stage.done
                : step.current
                  ? t.stage.current
                  : t.stage.todo,
            }}
          />
          <MetaLabel color={step.done || step.current ? t.stage.labelOn : t.stage.labelOff}>
            {step.label.toUpperCase()}
          </MetaLabel>
        </View>
      ))}
    </Row>
  );
}

/** A section heading with an action on the right, e.g. "LATEST ROWS · See all". */
export function SectionHeader({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  const t = useTheme();
  return (
    <Row style={{ justifyContent: "space-between" }}>
      <MetaLabel>{title.toUpperCase()}</MetaLabel>
      {action && onAction ? (
        <Text
          onPress={onAction}
          style={{
            fontFamily: t.fontFamily.montserratSemiBold,
            fontSize: t.fontSize.body,
            color: t.brand.blue,
          }}
        >
          {action}
        </Text>
      ) : null}
    </Row>
  );
}

export function CardTitleRow({ children }: { children: ReactNode }) {
  return <Row style={{ justifyContent: "space-between" }}>{children}</Row>;
}

export { CardTitle };

export type DecisionStyle = StyleProp<ViewStyle>;

/**
 * A single-choice reason list — board 10's decline step, and the same shape
 * board 21 uses to report a problem.
 *
 * The selected row is tinted and ringed rather than ticked: a rider reads this
 * one-handed, and a filled dot plus a blue field is legible at arm's length
 * where a checkmark is not. Each reason carries its own ink so the list is
 * scannable by colour before it is read.
 *
 * The labels are the **board's own five**, not something this app composed.
 * The backend takes `{ reason? }` as free text (backend contract §offers), so
 * there is no served list to render — and inventing warmer wording here would
 * put a sentence in front of the rider that the backend never agreed to.
 */
export function ReasonPicker<T extends string>({
  options,
  selected,
  onSelect,
}: {
  options: readonly { value: T; label: string; ink: string }[];
  selected: T | null;
  onSelect: (value: T) => void;
}) {
  const t = useTheme();
  return (
    <View style={{ gap: 8 }}>
      {options.map((option) => {
        const on = option.value === selected;
        return (
          <Pressable
            key={option.value}
            onPress={() => onSelect(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 11,
              paddingVertical: 13,
              paddingHorizontal: 14,
              borderRadius: 13,
              borderWidth: 1,
              backgroundColor: on ? t.category.deliveryTint : t.surface,
              // The board's own pair: #E8EAEE for the resting row line,
              // #D9DEE6 for the resting dot — `borderSoft` and `border`.
              borderColor: on ? t.brand.blue : t.borderSoft,
            }}
          >
            <View
              style={{
                width: 18,
                height: 18,
                borderRadius: 9,
                borderWidth: 2,
                borderColor: on ? t.brand.blue : t.border,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {on ? (
                <View
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: t.brand.blue,
                  }}
                />
              ) : null}
            </View>
            <Text
              style={{
                flex: 1,
                fontFamily: t.fontFamily.montserrat,
                fontSize: t.fontSize.bodyLg,
                color: on ? t.brand.blue : option.ink,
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
