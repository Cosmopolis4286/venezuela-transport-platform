import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import MapView, { AnimatedRegion, Marker, Polyline, type MapMarkerProps } from 'react-native-maps';
import { useColors } from '../ui/theme';
import { clusterMarkers, fitRegion, nextHeading } from './map-geometry';
import { Text } from '../ui/text';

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
/** Past this many cars on the map they group by zoom (a route with many vehicles). */
const CLUSTER_FROM = 12;
/** The map is split in about this many cells across: cars of one cell show as one number. */
const CLUSTER_CELLS = 6;
/** Zoomed in beyond this, cars are never grouped. */
const CLUSTER_MIN_CELL = 0.0005;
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
  // How much of the map is shown, to group the cars by zoom; follows the map, not the markers.
  const [zoom, setZoom] = useState<number | null>(null);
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

  // Many cars: the ones close together at this zoom show as one number (tap to zoom in).
  const crowd = useMemo(() => {
    const cars = markers.filter((m) => !m.pin);
    const cell = (zoom ?? initial.latitudeDelta) / CLUSTER_CELLS;
    if (cars.length < CLUSTER_FROM || cell < CLUSTER_MIN_CELL) {
      return { markers, clusters: [] };
    }
    const { singles, clusters } = clusterMarkers(cars, cell);
    return { markers: [...markers.filter((m) => m.pin), ...singles], clusters };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, zoom, initial.latitudeDelta]);

  return (
    <View style={[styles.wrap, { height }]}>
      <MapView
        ref={map}
        style={styles.map}
        initialRegion={initial}
        accessibilityLabel={label}
        onPanDrag={() => setFollowing(false)}
        onRegionChangeComplete={(region, details) => {
          if (details?.isGesture) setFollowing(false);
          // Only a real change of zoom regroups the cars (not every small move).
          setZoom((current) =>
            current !== null && Math.abs(region.latitudeDelta - current) / current < 0.15
              ? current
              : region.latitudeDelta,
          );
        }}
      >
        {line && line.length > 1 ? (
          <Polyline coordinates={line} strokeColor={colors.brand} strokeWidth={4} />
        ) : null}
        {crowd.clusters.map((cluster) => (
          <Marker
            key={`cluster:${cluster.key}`}
            coordinate={{ latitude: cluster.latitude, longitude: cluster.longitude }}
            tracksViewChanges={false}
            onPress={() => {
              setFollowing(false);
              map.current?.animateToRegion(fitRegion(cluster.members, PADDING, MIN_DELTA / 2), 500);
            }}
          >
            <View style={[styles.cluster, { backgroundColor: colors.brand }]}>
              <Text style={styles.clusterText}>{cluster.members.length}</Text>
            </View>
          </Marker>
        ))}
        {crowd.markers.map((m) => {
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
  cluster: {
    minWidth: 34,
    height: 34,
    paddingHorizontal: 6,
    borderRadius: 17,
    borderWidth: 2,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clusterText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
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
