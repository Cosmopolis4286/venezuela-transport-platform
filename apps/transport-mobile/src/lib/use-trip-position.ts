import { LIVE_POSITION_EVERY_SECONDS } from '@vtp/shared-types';
import { useAuth } from '@vtp/mobile-core';
import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

export type TripPositionState = 'idle' | 'asking' | 'sharing' | 'denied' | 'unavailable';

/**
 * While the trip is in course and the driver shares (ADR-062), sends where the car is to the API
 * every few seconds, so passengers see it on the map. Only with the app open (foreground
 * permission). Without signal the next position simply goes when it returns; nothing is queued.
 */
export function useTripPosition(tripId: string, active: boolean): TripPositionState {
  const { api } = useAuth();
  const [state, setState] = useState<Exclude<TripPositionState, 'idle'>>('asking');

  useEffect(() => {
    if (!active) return;
    let subscription: Location.LocationSubscription | undefined;
    let cancelled = false;
    let lastSent = 0;
    const send = (position: Location.LocationObject) => {
      if (Date.now() - lastSent < LIVE_POSITION_EVERY_SECONDS * 1000) return;
      lastSent = Date.now();
      void api
        .request(`/me/driving/${encodeURIComponent(tripId)}/position`, {
          method: 'PUT',
          body: {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          },
        })
        .catch(() => undefined);
    };
    void (async () => {
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (cancelled) return;
        if (permission.status !== 'granted') {
          setState('denied');
          return;
        }
        subscription = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.Balanced,
            timeInterval: LIVE_POSITION_EVERY_SECONDS * 1000,
            distanceInterval: 20,
          },
          send,
        );
        if (cancelled) subscription.remove();
        else setState('sharing');
      } catch {
        if (!cancelled) setState('unavailable');
      }
    })();
    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [active, api, tripId]);

  return active ? state : 'idle';
}
