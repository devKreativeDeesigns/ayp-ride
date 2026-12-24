/**
 * The map behind boards 09 and 12.
 *
 * ## The Android guard is not optional
 *
 * Without a Google Maps API key the Android Maps SDK does not degrade — it
 * **aborts the app** at the first map view. `app.config.ts` therefore publishes
 * `extra.androidMapsConfigured`, and this component checks it before mounting
 * anything. A rider on a build with no key gets a plain panel and a sentence,
 * which is a working app; the alternative is a crash on the home screen.
 *
 * ## What is drawn, and what deliberately is not
 *
 * Markers for the pickup and the drop-off, from coordinates the server sends,
 * and — on home — the rider's own working radius. **No route line.** We have
 * two points and no polyline, and the straight line between them is not the
 * road: drawing it would tell a rider the drop is 2 km away when the one-way
 * system makes it 5. When the backend serves a polyline this is where it goes.
 *
 * ## The radius ring centres on the device, because nothing else can
 *
 * No rider payload carries the rider's coordinates — the backend is *told* them
 * by `/v1/rider/ping/`, it does not serve them back. So the ring is centred on
 * the same GPS fix this component already watches and pings with. With no fix
 * there is no ring: a circle drawn around Accra's centroid would be a confident
 * lie about which pharmacies are in range.
 *
 * ## The radar pulse runs only while the rider is online
 *
 * A sweep means "listening". When the rider is offline nothing is listening, so
 * the rings sit still at the edge of the radius instead — a radar that sweeps
 * over a radio that is switched off is decoration pretending to be information.
 * Under `AccessibilityInfo.isReduceMotionEnabled()` the rings are drawn at their
 * finished position and never animate at all.
 *
 * The pulse is a view overlay rather than an animated `Circle`: a map circle's
 * radius is a native prop with no animated driver behind it, so sweeping one
 * would mean re-rendering the map tens of times a second. The overlay is
 * centred because the region is, and its pixel size is derived from the same
 * span the region is built from — so the ring that expands lands exactly on the
 * ring that is drawn in metres.
 */
import { useEffect, useMemo, useState } from "react";
import {
  Animated,
  Easing,
  Platform,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Constants from "expo-constants";
import { useReduceMotion } from "@/components/useReduceMotion";
import MapView, { Circle, Marker, PROVIDER_GOOGLE } from "react-native-maps";
import * as Location from "expo-location";
import { useTheme } from "@/theme";
import { Body, MetaLabel } from "@/components/kit";
import type { Coordinates } from "@/lib/riderOffersApi";

/** Accra, so a map with nothing else to show opens where the rider is. */
const FALLBACK = { latitude: 5.6037, longitude: -0.187 };
/** Degrees of latitude per kilometre. Constant enough at Accra's latitude. */
const DEG_PER_KM = 1 / 111;
/** How much of the view the radius takes: 2.8 ⇒ the ring sits well inside it. */
const SPAN_FACTOR = 2.8;
/** One sweep, in milliseconds. Three rings, staggered a third of this apart. */
const SWEEP_MS = 2800;

export function mapsUsable(): boolean {
  if (Platform.OS !== "android") return true;
  return Constants.expoConfig?.extra?.androidMapsConfigured === true;
}

export function RiderMap({
  pickup,
  dropoff,
  height = 220,
  fill = false,
  onPosition,
  radiusKm = 0,
  platformKm = 0,
  platformLabel = "",
  online = false,
  style,
}: {
  pickup?: Coordinates | null;
  dropoff?: Coordinates | null;
  height?: number;
  /** Fill the parent instead of standing at `height`, with square corners. */
  fill?: boolean;
  /** Called with each fix, so a screen can ping it without owning the watcher. */
  onPosition?: (position: Coordinates & { accuracy_m?: number }) => void;
  /** The rider's own pick-up radius. 0 draws no ring. */
  radiusKm?: number;
  /** The dispatcher's own offer radius, drawn fainter. */
  platformKm?: number;
  /** Served copy for the platform ring. Rendered verbatim. */
  platformLabel?: string;
  /** Only an online rider is listening, so only then does the radar sweep. */
  online?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const reduceMotion = useReduceMotion();
  const [me, setMe] = useState<Coordinates | null>(null);
  const [denied, setDenied] = useState(false);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [sweep] = useState(() => [
    new Animated.Value(0),
    new Animated.Value(0),
    new Animated.Value(0),
  ]);

  useEffect(() => {
    let cancelled = false;
    let subscription: Location.LocationSubscription | null = null;

    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (cancelled) return;
      if (status !== "granted") {
        setDenied(true);
        return;
      }
      subscription = await Location.watchPositionAsync(
        // Balanced, every 10 s or 25 m. A rider's battery is their working day,
        // and the dispatcher does not need metre-accurate updates to route.
        { accuracy: Location.Accuracy.Balanced, timeInterval: 10_000, distanceInterval: 25 },
        (position) => {
          const next = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          };
          setMe(next);
          onPosition?.({ ...next, accuracy_m: position.coords.accuracy ?? undefined });
        },
      );
    })();

    return () => {
      cancelled = true;
      subscription?.remove();
    };
    // `onPosition` is intentionally not a dependency: a parent that passes an
    // inline arrow would otherwise tear down and re-create the watcher on every
    // render, which is both a battery drain and a stream of permission churn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** The ring is only honest when the view is centred on the rider's own fix. */
  const ringing = Boolean(me) && radiusKm > 0;
  const sweeping = ringing && online && !reduceMotion;

  useEffect(() => {
    if (!sweeping) {
      /*
        The finished position: full circle, held still. **1 in every
        non-sweeping case, not only under reduced motion.**

        This read `reduceMotion ? 1 : 0`, so an offline rider with Reduce
        Motion switched off got `0` — opacity 0 and scale 0.06, which is not a
        ring held still, it is no ring at all. Both this file's header and the
        comment that was here claimed the rings "sit still at the edge of the
        radius instead", and only the accessibility branch actually did it.
        Nothing starts hidden waiting for an animation to reveal it: offline is
        a resting state, not a pre-animation one.
      */
      sweep.forEach((value) => value.setValue(1));
      return;
    }
    const loops = sweep.map((value) =>
      Animated.loop(
        Animated.timing(value, {
          toValue: 1,
          duration: SWEEP_MS,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ),
    );
    // Stagger, not a looped sequence: a `delay` inside the loop would be
    // re-waited on every cycle and the three rings would drift apart.
    const stagger = Animated.stagger(SWEEP_MS / 3, loops);
    stagger.start();
    return () => {
      stagger.stop();
      loops.forEach((loop) => loop.stop());
      sweep.forEach((value) => value.setValue(0));
    };
  }, [sweeping, reduceMotion, sweep]);

  const span = useMemo(() => {
    if (radiusKm > 0) return Math.max(0.02, radiusKm * DEG_PER_KM * SPAN_FACTOR);
    return 0.045;
  }, [radiusKm]);

  const region = useMemo(() => {
    const centre = me ?? pickup ?? dropoff ?? FALLBACK;
    return { ...centre, latitudeDelta: span, longitudeDelta: span };
  }, [me, pickup, dropoff, span]);

  if (!mapsUsable()) {
    return (
      <Panel height={height} fill={fill} style={style}>
        <MetaLabel>MAP UNAVAILABLE ON THIS BUILD</MetaLabel>
        <Body>
          This build has no Google Maps key, so the map is turned off rather
          than crashing. Addresses and distances below are unaffected.
        </Body>
      </Panel>
    );
  }

  // Pixels per degree of latitude, from the span the region is built from. The
  // ring that sweeps therefore lands on the ring that is drawn in metres.
  const perDegree = box.height > 0 ? box.height / span : 0;
  const radiusPx = perDegree * radiusKm * DEG_PER_KM;
  const platformPx = perDegree * platformKm * DEG_PER_KM;

  return (
    <View
      onLayout={(event) => {
        setBox({
          width: Math.round(event.nativeEvent.layout.width),
          height: Math.round(event.nativeEvent.layout.height),
        });
      }}
      style={[
        fill
          ? { flex: 1, backgroundColor: t.surfaceSunken }
          : {
              height,
              borderRadius: t.radius.panel,
              overflow: "hidden",
              backgroundColor: t.surfaceSunken,
            },
        style,
      ]}
    >
      <MapView
        style={{ flex: 1 }}
        provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
        region={region}
        showsUserLocation={!denied}
        showsMyLocationButton={false}
        toolbarEnabled={false}
        accessibilityLabel="Map of your delivery"
      >
        {/* The dispatcher's own radius, under the rider's: drawn first so the
            rider's ring reads on top of it. */}
        {me && platformKm > 0 ? (
          <Circle
            center={me}
            radius={platformKm * 1000}
            strokeWidth={1.5}
            strokeColor={t.brand.pool}
            fillColor="rgba(222,85,250,0.05)"
          />
        ) : null}
        {me && radiusKm > 0 ? (
          <Circle
            center={me}
            radius={radiusKm * 1000}
            strokeWidth={2}
            strokeColor={t.brand.blue}
            fillColor="rgba(0,135,248,0.10)"
          />
        ) : null}
        {pickup ? <Marker coordinate={pickup} title="Pick up" pinColor={t.ok} /> : null}
        {/*
          Navy, not `brand.pool`: on this very map `brand.pool` already draws
          the platform's own dispatch radius, so a magenta pin and a magenta
          ring would be two unrelated facts in one colour.
        */}
        {dropoff ? (
          <Marker coordinate={dropoff} title="Drop off" pinColor={t.brand.blueDeeper} />
        ) : null}
      </MapView>

      {/* The radar. Centred because the region is, and inert when it would be
          telling the rider something that is not true. */}
      {ringing && radiusPx > 8 ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {sweep.map((value, index) => (
            <Animated.View
              key={index}
              style={{
                position: "absolute",
                width: radiusPx * 2,
                height: radiusPx * 2,
                borderRadius: radiusPx,
                borderWidth: 2,
                borderColor: t.brand.blue,
                opacity: value.interpolate({
                  inputRange: [0, 0.08, 1],
                  outputRange: sweeping ? [0, 0.5, 0] : [0, 0, 0.28],
                }),
                transform: [
                  {
                    scale: value.interpolate({ inputRange: [0, 1], outputRange: [0.06, 1] }),
                  },
                ],
              }}
            />
          ))}
          {/* The rider's own position, at the centre of their own ring. */}
          <View
            style={{
              width: 14,
              height: 14,
              borderRadius: 7,
              backgroundColor: t.brand.blue,
              borderWidth: 3,
              borderColor: t.brand.onBrand,
            }}
          />
        </View>
      ) : null}

      {/* Served copy for the second ring, pinned to the ring it names. */}
      {ringing && platformLabel && platformPx > 24 ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            alignSelf: "center",
            top: Math.max(10, box.height / 2 - platformPx - 12),
            paddingVertical: 4,
            paddingHorizontal: 9,
            borderRadius: 9,
            backgroundColor: t.surface,
            ...t.shadow.card,
          }}
        >
          <Text
            style={{
              fontFamily: t.fontFamily.montserratExtraBold,
              fontSize: t.fontSize.xs,
              letterSpacing: 0.3,
              color: t.brand.poolInk,
            }}
          >
            {platformLabel.toUpperCase()}
          </Text>
        </View>
      ) : null}

      {denied ? (
        <View
          style={{
            position: "absolute",
            left: 10,
            right: 10,
            bottom: 10,
            padding: 10,
            borderRadius: t.radius.lg,
            backgroundColor: t.warnTint,
          }}
        >
          <Text
            style={{
              fontFamily: t.fontFamily.montserratSemiBold,
              fontSize: t.fontSize.body,
              color: t.warn,
            }}
          >
            Location is off, so the map cannot follow you and the dispatcher
            cannot see where you are.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function Panel({
  height,
  fill,
  style,
  children,
}: {
  height: number;
  fill?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const t = useTheme();
  return (
    <View
      style={[
        {
          gap: 6,
          padding: 15,
          justifyContent: "center",
          backgroundColor: t.surfaceSunken,
        },
        fill ? { flex: 1 } : { height, borderRadius: t.radius.panel },
        style,
      ]}
    >
      {children}
    </View>
  );
}
