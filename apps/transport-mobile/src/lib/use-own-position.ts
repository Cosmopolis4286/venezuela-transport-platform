import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

export interface OwnPosition {
  latitude: number;
  longitude: number;
}

/**
 * Where this phone is, to draw the driver on the map of the ride they are doing. Only while
 * `enabled` and with the foreground permission already granted for going online: this never asks
 * for it. It is not sent anywhere (the position the API receives comes from `useDriverLocation`).
 */
export function useOwnPosition(enabled: boolean): OwnPosition | null {
  const [position, setPosition] = useState<OwnPosition | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let subscription: Location.LocationSubscription | undefined;
    void (async () => {
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (cancelled || status !== 'granted') return;
        subscription = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, timeInterval: 4000, distanceInterval: 10 },
          (next) =>
            setPosition({ latitude: next.coords.latitude, longitude: next.coords.longitude }),
        );
        if (cancelled) subscription.remove();
      } catch {
        // No GPS: the map shows only the passenger.
      }
    })();
    return () => {
      cancelled = true;
      subscription?.remove();
      setPosition(null);
    };
  }, [enabled]);

  return enabled ? position : null;
}
