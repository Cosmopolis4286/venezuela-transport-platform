import { StyleSheet } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';

export interface MapPoint {
  latitude: number;
  longitude: number;
  title: string;
}

const PADDING = 0.8;
const MIN_DELTA = 0.02;

/**
 * Where a trip goes: both stops and the road the route follows when the company loaded it
 * (ADR-301); without it, only the straight line between them. Apple Maps on iOS, Google Maps
 * on Android.
 */
export function TripMap({
  origin,
  destination,
  label,
  color,
  line,
}: {
  origin: MapPoint;
  destination: MapPoint;
  label: string;
  color: string;
  /** The road the route follows (ADR-301); without it, the straight line between the stops. */
  line?: { latitude: number; longitude: number }[];
}) {
  const road = line && line.length > 1 ? line : null;
  const region = road
    ? boundsRegion(road)
    : {
        latitude: (origin.latitude + destination.latitude) / 2,
        longitude: (origin.longitude + destination.longitude) / 2,
        latitudeDelta: Math.max(
          MIN_DELTA,
          Math.abs(origin.latitude - destination.latitude) * (1 + PADDING),
        ),
        longitudeDelta: Math.max(
          MIN_DELTA,
          Math.abs(origin.longitude - destination.longitude) * (1 + PADDING),
        ),
      };
  return (
    <MapView
      style={styles.map}
      initialRegion={region}
      accessibilityLabel={label}
      scrollEnabled={false}
      zoomEnabled={false}
      rotateEnabled={false}
      pitchEnabled={false}
      toolbarEnabled={false}
    >
      <Polyline
        coordinates={road ?? [origin, destination]}
        strokeColor={color}
        strokeWidth={road ? 4 : 3}
        lineDashPattern={road ? undefined : [8, 6]}
      />
      <Marker coordinate={origin} title={origin.title} pinColor="#14213d" />
      <Marker coordinate={destination} title={destination.title} pinColor="#0f766e" />
    </MapView>
  );
}

/** The region that shows the whole road with some room around it. */
function boundsRegion(points: { latitude: number; longitude: number }[]) {
  const lats = points.map((p) => p.latitude);
  const lngs = points.map((p) => p.longitude);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: Math.max(MIN_DELTA, (maxLat - minLat) * (1 + PADDING)),
    longitudeDelta: Math.max(MIN_DELTA, (maxLng - minLng) * (1 + PADDING)),
  };
}

const styles = StyleSheet.create({
  map: { width: '100%', height: 150, borderRadius: 12 },
});
