/**
 * The map behind boards 09 and 12.
 *
 * `react-native-maps` has been a dependency since the first commit and was
 * never imported, so both boards rendered their sheet content over a blank
 * canvas. This is the map itself.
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
 * Markers for the rider, the pickup and the drop-off, from coordinates the
 * server sends. **No route line.** We have two points and no polyline, and the
 * straight line between them is not the road: drawing it would tell a rider
 * the drop is 2 km away when the one-way system makes it 5. Board 09 draws a
 * real route because its mock has one. When the backend serves a polyline this
 * is where it goes.
 */
import { useEffect, useMemo, useState } from "react";
import { Platform, Text, View } from "react-native";
import Constants from "expo-constants";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";
import * as Location from "expo-location";
import { useTheme } from "@/theme";
import { Body, MetaLabel } from "@/components/kit";
import type { Coordinates } from "@/lib/riderOffersApi";

/** Accra, so a map with nothing else to show opens where the rider is. */
const FALLBACK = { latitude: 5.6037, longitude: -0.187 };

export function mapsUsable(): boolean {
  if (Platform.OS !== "android") return true;
  return Constants.expoConfig?.extra?.androidMapsConfigured === true;
}

export function RiderMap({
  pickup,
  dropoff,
  height = 220,
  onPosition,
}: {
  pickup?: Coordinates | null;
  dropoff?: Coordinates | null;
  height?: number;
  /** Called with each fix, so a screen can ping it without owning the watcher. */
  onPosition?: (position: Coordinates & { accuracy_m?: number }) => void;
}) {
  const t = useTheme();
  const [me, setMe] = useState<Coordinates | null>(null);
  const [denied, setDenied] = useState(false);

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

  const region = useMemo(() => {
    const centre = me ?? pickup ?? dropoff ?? FALLBACK;
    return { ...centre, latitudeDelta: 0.045, longitudeDelta: 0.045 };
  }, [me, pickup, dropoff]);

  if (!mapsUsable()) {
    return (
      <Panel height={height}>
        <MetaLabel>MAP UNAVAILABLE ON THIS BUILD</MetaLabel>
        <Body>
          This build has no Google Maps key, so the map is turned off rather
          than crashing. Addresses and distances below are unaffected.
        </Body>
      </Panel>
    );
  }

  return (
    <View
      style={{
        height,
        borderRadius: t.radius.panel,
        overflow: "hidden",
        backgroundColor: t.surfaceSunken,
      }}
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
        {pickup ? (
          <Marker coordinate={pickup} title="Pick up" pinColor={t.ok} />
        ) : null}
        {dropoff ? (
          <Marker coordinate={dropoff} title="Drop off" pinColor={t.brand.pool} />
        ) : null}
      </MapView>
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

function Panel({ height, children }: { height: number; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View
      style={{
        height,
        gap: 6,
        padding: 15,
        justifyContent: "center",
        borderRadius: t.radius.panel,
        backgroundColor: t.surfaceSunken,
      }}
    >
      {children}
    </View>
  );
}
