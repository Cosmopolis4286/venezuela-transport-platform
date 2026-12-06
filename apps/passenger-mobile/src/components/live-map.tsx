import { StyleSheet } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

export interface LiveMarker {
  id: string;
  latitude: number;
  longitude: number;
  title: string;
  description?: string;
}

const PADDING = 0.6;
const MIN_DELTA = 0.02;

/**
 * Real-time map of the cars (ADR-062). The screens that use it reload every few seconds, so the
 * markers move. Apple Maps on iOS, Google Maps on Android (key in `GOOGLE_MAPS_ANDROID_API_KEY`).
 */
export function LiveMap({ markers, label }: { markers: LiveMarker[]; label: string }) {
  if (markers.length === 0) return null;
  const lats = markers.map((m) => m.latitude);
  const lngs = markers.map((m) => m.longitude);
  const region = {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
    longitude: (Math.min(...lngs) + Math.max(...lngs)) / 2,
    latitudeDelta: Math.max(MIN_DELTA, (Math.max(...lats) - Math.min(...lats)) * (1 + PADDING)),
    longitudeDelta: Math.max(MIN_DELTA, (Math.max(...lngs) - Math.min(...lngs)) * (1 + PADDING)),
  };
  return (
    <MapView style={styles.map} region={region} accessibilityLabel={label}>
      {markers.map((m) => (
        <Marker
          key={m.id}
          coordinate={{ latitude: m.latitude, longitude: m.longitude }}
          title={m.title}
          description={m.description}
          pinColor="#2563eb"
        />
      ))}
    </MapView>
  );
}

const styles = StyleSheet.create({
  map: { width: '100%', height: 260, borderRadius: 12 },
});
