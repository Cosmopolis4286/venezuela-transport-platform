import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import MapView, { AnimatedRegion, Marker, Polyline, type MapMarkerProps } from 'react-native-maps';
import { useColors } from '../ui/theme';
import { fitRegion, nextHeading } from './map-geometry';

export interface LiveMarker {
  id: string;
  latitude: number;
  longitude: number;
  title: string;
  description?: string;
  /** A fixed point (a pickup): a pin that does not move or turn. Default: a car. */
  pin?: string;
}

const PADDING = 0.6;
const MIN_DELTA = 0.01;
/** The marker glides to each new position instead of jumping. */
const GLIDE_MS = 900;

/** `Marker.Animated` takes an animated coordinate and children; its typings leave both out. */
const AnimatedMarker = Marker.Animated as unknown as ComponentType<
  Omit<MapMarkerProps, 'coordinate'> & { coordinate: AnimatedRegion; children?: ReactNode }
>;

/** One car: glides to each new position and turns to where it went (heading from the last move). */
function CarMarker({ marker, color }: { marker: LiveMarker; color: string }) {
  const point = { latitude: marker.latitude, longitude: marker.longitude };
  const [animated] = useState(
    () => new AnimatedRegion({ ...point, latitudeDelta: 0, longitudeDelta: 0 }),
  );
  const [facing, setFacing] = useState({ position: point, heading: 0 });
  if (
    facing.position.latitude !== point.latitude ||
    facing.position.longitude !== point.longitude
  ) {
    setFacing({ position: point, heading: nextHeading(facing, point) });
  }
  useEffect(() => {
    void (animated.timing as unknown as (config: object) => { start: () => void })({
      latitude: marker.latitude,
      longitude: marker.longitude,
      latitudeDelta: 0,
      longitudeDelta: 0,
      duration: GLIDE_MS,
      useNativeDriver: false,
    }).start();
  }, [animated, marker.latitude, marker.longitude]);
  return (
    <AnimatedMarker
      coordinate={animated}
      title={marker.title}
      description={marker.description}
      flat
      anchor={{ x: 0.5, y: 0.5 }}
      rotation={facing.heading}
      tracksViewChanges={false}
    >
      <View style={[styles.car, { backgroundColor: color }]}>
        <Ionicons name="arrow-up" size={16} color="#ffffff" />
      </View>
    </AnimatedMarker>
  );
}

/**
 * Real-time map of the cars (ADR-062). The screens that use it reload every few seconds: each car
 * glides to its new place and turns to where it goes. The map follows them until the person moves
 * or zooms it; «Center» follows again. Apple Maps on iOS, Google Maps on Android (key in
 * `GOOGLE_MAPS_ANDROID_API_KEY`).
 */
export function LiveMap({
  markers,
  label,
  centerLabel,
  line,
  height = 260,
}: {
  markers: LiveMarker[];
  /** The road the route follows (ADR-301), drawn under the markers; the map is framed on the markers. */
  line?: { latitude: number; longitude: number }[];
  label: string;
  /** The accessibility label of the «Center» button (the app's language). */
  centerLabel: string;
  height?: number;
}) {
  const colors = useColors();
  const map = useRef<MapView>(null);
  const [following, setFollowing] = useState(true);
  // The first look only; later the map is moved by `animateToRegion`, never by props, so a person
  // who panned or zoomed is not pulled back at every update.
  const initial = useMemo(() => fitRegion(markers, PADDING, MIN_DELTA), []); // eslint-disable-line react-hooks/exhaustive-deps

  // The screens rebuild `markers` at every render: only a real change of place moves anything.
  const signature = markers
    .map((m) => `${m.id}:${m.latitude}:${m.longitude}:${m.pin ?? ''}`)
    .join('|');
  const latest = useRef(markers);
  useEffect(() => {
    latest.current = markers;
  });
  // The map follows the cars until the person moves it.
  useEffect(() => {
    if (following && latest.current.length > 0) {
      map.current?.animateToRegion(fitRegion(latest.current, PADDING, MIN_DELTA), 600);
    }
  }, [signature, following]);

  return (
    <View style={[styles.wrap, { height }]}>
      <MapView
        ref={map}
        style={styles.map}
        initialRegion={initial}
        accessibilityLabel={label}
        onPanDrag={() => setFollowing(false)}
        onRegionChangeComplete={(_, details) => {
          if (details?.isGesture) setFollowing(false);
        }}
      >
        {line && line.length > 1 ? (
          <Polyline coordinates={line} strokeColor={colors.brand} strokeWidth={4} />
        ) : null}
        {markers.map((m) => {
          if (m.pin) {
            return (
              <Marker
                key={m.id}
                coordinate={{ latitude: m.latitude, longitude: m.longitude }}
                title={m.title}
                description={m.description}
                pinColor={m.pin}
              />
            );
          }
          return <CarMarker key={m.id} marker={m} color={colors.brand} />;
        })}
      </MapView>
      {!following ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={centerLabel}
          onPress={() => setFollowing(true)}
          style={[styles.center, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <Ionicons name="locate" size={22} color={colors.brand} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', borderRadius: 12, overflow: 'hidden' },
  map: { width: '100%', height: '100%' },
  car: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
