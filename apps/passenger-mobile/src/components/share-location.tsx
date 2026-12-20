import { Body, Button } from '@vtp/mobile-core';
import * as Location from 'expo-location';
import { useState } from 'react';
import { useT } from '@/i18n/use-t';

export interface Coordinates {
  latitude: number;
  longitude: number;
}

/**
 * Lets the passenger send where they are with a taxi request (ADR-165); only the driver of the
 * ride sees it, on the map. Optional: the written address is what counts.
 */
export function ShareLocation({
  value,
  onChange,
}: {
  value: Coordinates | null;
  onChange: (coords: Coordinates | null) => void;
}) {
  const { t } = useT();
  const [denied, setDenied] = useState(false);
  const share = async () => {
    setDenied(false);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setDenied(true);
        return;
      }
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      onChange({ latitude: position.coords.latitude, longitude: position.coords.longitude });
    } catch {
      setDenied(true);
    }
  };
  return (
    <>
      <Button
        title={t.taxi.shareLocation}
        variant="secondary"
        onPress={share}
        disabled={value !== null}
      />
      {value ? <Body muted>{t.taxi.shareLocationDone}</Body> : null}
      {denied ? <Body muted>{t.taxi.shareLocationDenied}</Body> : null}
    </>
  );
}
