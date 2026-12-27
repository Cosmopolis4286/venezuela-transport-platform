import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Circle, Marker, type MapPressEvent } from 'react-native-maps';
import { useColors } from '../ui/theme';

export interface PickedPoint {
  latitude: number;
  longitude: number;
}

/** Venezuela, to open the map over the country when nothing is chosen yet. */
const VENEZUELA = { latitude: 7.1, longitude: -66.2, latitudeDelta: 11, longitudeDelta: 11 };
const CLOSE = 0.05;

/**
 * A map to mark a place with coordinates (ADR-322): tap it or drag the pin. The stops VTP already
 * has show as small circles. When `value` changes from outside (the phone's location) the map moves
 * to it. Apple Maps on iOS, Google Maps on Android.
 */
export function LocationPicker({
  value,
  onChange,
  known = [],
  label,
  height = 300,
}: {
  value: PickedPoint | null;
  onChange: (point: PickedPoint) => void;
  known?: (PickedPoint & { id: string })[];
  label: string;
  height?: number;
}) {
  const colors = useColors();
  const map = useRef<MapView>(null);
  useEffect(() => {
    if (value) {
      map.current?.animateToRegion({ ...value, latitudeDelta: CLOSE, longitudeDelta: CLOSE }, 500);
    }
  }, [value?.latitude, value?.longitude]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={[styles.wrap, { height }]}>
      <MapView
        ref={map}
        style={styles.map}
        initialRegion={
          value ? { ...value, latitudeDelta: CLOSE, longitudeDelta: CLOSE } : VENEZUELA
        }
        accessibilityLabel={label}
        onPress={(event: MapPressEvent) => onChange(event.nativeEvent.coordinate)}
      >
        {known.map((stop) => (
          <Circle
            key={stop.id}
            center={stop}
            radius={150}
            strokeColor="#0f766e"
            fillColor="rgba(20,184,166,0.5)"
          />
        ))}
        {value ? (
          <Marker
            coordinate={value}
            draggable
            pinColor={colors.brand}
            onDragEnd={(event) => onChange(event.nativeEvent.coordinate)}
          />
        ) : null}
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', borderRadius: 12, overflow: 'hidden' },
  map: { width: '100%', height: '100%' },
});
