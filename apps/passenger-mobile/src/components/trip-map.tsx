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
 * Where a trip goes: both stops and a line between them (VenRuta's route map). It is not the road,
 * only the straight line, so it is labelled as a map of the stops. Apple Maps on iOS, Google Maps
 * on Android.
 */
export function TripMap({
  origin,
  destination,
  label,
  color,
}: {
  origin: MapPoint;
  destination: MapPoint;
  label: string;
  color: string;
}) {
  const region = {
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
        coordinates={[origin, destination]}
        strokeColor={color}
        strokeWidth={3}
        lineDashPattern={[8, 6]}
      />
      <Marker coordinate={origin} title={origin.title} pinColor="#14213d" />
      <Marker coordinate={destination} title={destination.title} pinColor="#0f766e" />
    </MapView>
  );
}

const styles = StyleSheet.create({
  map: { width: '100%', height: 150, borderRadius: 12 },
});
