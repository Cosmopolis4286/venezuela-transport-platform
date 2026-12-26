import { Body, Button, Card, Field } from '@vtp/mobile-core';
import type { Stop } from '@vtp/shared-types';
import * as Location from 'expo-location';
import { useState } from 'react';
import { useT } from '@/i18n/use-t';
import { filterStops, nearestStop, STOP_LIST_PREVIEW } from '@/lib/nearest-stop';

/**
 * Chooses one stop of a short list (a zone's stops): a few options and a search box, so the list
 * does not grow with the corridor. With `nearMe` it can fill itself with the stop closest to the
 * passenger; the distance is worked out on the phone and the position is never sent (ADR-064).
 */
export function StopSelect({
  label,
  stops,
  value,
  onChange,
  exclude,
  nearMe = false,
}: {
  label: string;
  stops: Stop[];
  value: string;
  onChange: (id: string) => void;
  /** A stop that cannot be chosen (the other end of the ride). */
  exclude?: string;
  nearMe?: boolean;
}) {
  const { t } = useT();
  const [query, setQuery] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const chosen = stops.find((s) => s.id === value);
  const options = filterStops(
    stops.filter((s) => s.id !== exclude),
    query,
  );
  const searchable = stops.length > STOP_LIST_PREVIEW;

  const locate = async () => {
    setNote(null);
    setBusy(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) return setNote(t.home.nearDenied);
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const best = nearestStop(
        stops.filter((s) => s.id !== exclude),
        position.coords,
      );
      if (!best) return setNote(t.home.nearNone);
      onChange(best.stop.id);
      setQuery('');
      setNote(t.home.nearest(best.stop.name, Math.round(best.km * 10) / 10));
    } catch {
      setNote(t.home.nearDenied);
    } finally {
      setBusy(false);
    }
  };

  if (chosen) {
    return (
      <Card>
        <Body muted>{label}</Body>
        <Body>
          {chosen.name} · {chosen.city}
        </Body>
        {note ? <Body muted>{note}</Body> : null}
        <Button
          variant="link"
          title={t.ride.stopChange}
          onPress={() => {
            setNote(null);
            onChange('');
          }}
        />
      </Card>
    );
  }
  return (
    <Card>
      <Body muted>{label}</Body>
      {nearMe ? (
        <>
          <Button
            variant="secondary"
            title={t.home.nearMe}
            loading={busy}
            disabled={busy || stops.length === 0}
            onPress={() => void locate()}
          />
          <Body muted>{note ?? t.home.nearPrivacy}</Body>
        </>
      ) : null}
      {searchable ? (
        <Field
          label={t.ride.stopSearch}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          maxLength={60}
        />
      ) : null}
      {options.map((stop) => (
        <Button
          key={stop.id}
          variant="secondary"
          title={`${stop.name} · ${stop.city}`}
          onPress={() => {
            onChange(stop.id);
            setQuery('');
            setNote(null);
          }}
        />
      ))}
      {options.length === 0 ? <Body muted>{t.ride.stopNone}</Body> : null}
      {searchable && !query.trim() && stops.length > STOP_LIST_PREVIEW ? (
        <Body muted>{t.ride.stopMore}</Body>
      ) : null}
    </Card>
  );
}
