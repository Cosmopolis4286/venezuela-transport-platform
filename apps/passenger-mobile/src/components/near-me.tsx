import { Body, Button, useApi } from '@vtp/mobile-core';
import type { Stop } from '@vtp/shared-types';
import * as Location from 'expo-location';
import { useState } from 'react';
import { useT } from '@/i18n/use-t';
import { nearestStop } from '@/lib/nearest-stop';
import { useSearch } from '@/lib/search-context';

/**
 * Fills the origin with the stop closest to the passenger. The distance is computed on the phone
 * from the public stop list, so the position is never sent to the API (ADR-064).
 */
export function NearMeButton() {
  const { t } = useT();
  const { setStop } = useSearch();
  const stops = useApi<Stop[]>('/stops', { auth: false, cache: true });
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const locate = async () => {
    setNote(null);
    setBusy(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) return setNote(t.home.nearDenied);
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const best = nearestStop(stops.data ?? [], position.coords);
      if (!best) return setNote(t.home.nearNone);
      setStop('from', best.stop);
      setNote(t.home.nearest(best.stop.name, Math.round(best.km * 10) / 10));
    } catch {
      setNote(t.home.nearDenied);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        variant="link"
        title={t.home.nearMe}
        onPress={() => void locate()}
        disabled={busy || !stops.data}
      />
      <Body muted>{note ?? t.home.nearPrivacy}</Body>
    </>
  );
}
