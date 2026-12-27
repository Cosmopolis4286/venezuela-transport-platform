'use client';

import { insideVenezuela, type StopSummary } from '@vtp/shared-types';
import { LocateFixed } from 'lucide-react';
import { useMemo, useState } from 'react';
import { proposeLocality } from '@/app/(site)/portal/(general)/driving/localidades/actions';
import { LocationMap, type MapPoint } from '@/components/map/location-map';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { VENEZUELA_STATE_NAMES } from '@/lib/venezuela';

/** A stop that already exists closer than this to the marked point is offered instead. */
const NEAR_KM = 3;

const km = (a: MapPoint, b: MapPoint) => {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(rad(a.latitude)) *
      Math.cos(rad(b.latitude)) *
      Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

/**
 * «Mi localidad no está» (ADR-316): the driver marks the place on a map (coordinates, not text),
 * names it, and VTP reviews it. The stops the catalog already has are on the map and the ones
 * close to the point are listed, so a duplicate is noticed before it is sent.
 */
export function LocalityForm({ stops }: { stops: StopSummary[] }) {
  const [point, setPoint] = useState<MapPoint | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const placed = useMemo(
    () =>
      stops.flatMap((s) =>
        typeof s.latitude === 'number' && typeof s.longitude === 'number'
          ? [{ ...s, latitude: s.latitude, longitude: s.longitude }]
          : [],
      ),
    [stops],
  );
  const near = useMemo(
    () =>
      point
        ? placed
            .map((s) => ({ stop: s, km: km(point, s) }))
            .filter((s) => s.km <= NEAR_KM)
            .sort((a, b) => a.km - b.km)
            .slice(0, 4)
        : [],
    [placed, point],
  );
  const outside = point ? !insideVenezuela(point.latitude, point.longitude) : false;

  const locate = () => {
    setGeoError(null);
    if (!navigator.geolocation) {
      setGeoError('Este navegador no da la ubicación. Márcala en el mapa.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setPoint({ latitude: position.coords.latitude, longitude: position.coords.longitude });
        setLocating(false);
      },
      () => {
        setGeoError('No pudimos ver tu ubicación. Márcala en el mapa.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  return (
    <ActionForm
      action={proposeLocality}
      resetOnSuccess
      className="flex flex-col gap-4"
      hidden={{
        latitude: point ? point.latitude.toFixed(6) : '',
        longitude: point ? point.longitude.toFixed(6) : '',
      }}
    >
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">1. Marca el lugar en el mapa</p>
          <Button type="button" variant="outline" size="sm" onClick={locate} disabled={locating}>
            <LocateFixed aria-hidden /> {locating ? 'Buscando…' : 'Usar mi ubicación'}
          </Button>
        </div>
        <LocationMap
          value={point}
          onChange={setPoint}
          stops={placed.map((s) => ({
            id: s.id,
            latitude: s.latitude,
            longitude: s.longitude,
            label: `${s.name} · ${s.city}`,
          }))}
          label="Mapa para marcar la localidad: toca el lugar o arrastra el pin"
        />
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {point
            ? `Marcado: ${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`
            : 'Toca el mapa donde queda la localidad. Los puntos verdes son los lugares que VTP ya tiene.'}
        </p>
        {geoError ? <Alert variant="destructive">{geoError}</Alert> : null}
        {outside ? (
          <Alert variant="destructive">Ese punto no está en Venezuela. Muévelo en el mapa.</Alert>
        ) : null}
        {near.length ? (
          <Alert>
            Cerca ya hay:{' '}
            {near.map((n) => `${n.stop.name} · ${n.stop.city} (${n.km.toFixed(1)} km)`).join('; ')}.
            Si es el mismo lugar, no hace falta proponerlo: búscalo por su nombre.
          </Alert>
        ) : null}
      </div>

      <p className="text-sm font-medium">2. Dinos cómo se llama</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre de la localidad" htmlFor="loc-name">
          <Input
            id="loc-name"
            name="name"
            required
            minLength={2}
            maxLength={120}
            placeholder="Ej.: El Palmar"
          />
        </Field>
        <Field label="Ciudad o pueblo" htmlFor="loc-city">
          <Input
            id="loc-city"
            name="city"
            required
            minLength={2}
            maxLength={80}
            placeholder="Ej.: El Callao"
          />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Estado" htmlFor="loc-state">
          <Select id="loc-state" name="state" required defaultValue="">
            <option value="" disabled>
              Elige el estado
            </option>
            {VENEZUELA_STATE_NAMES.map((state) => (
              <option key={state} value={state}>
                {state}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Referencia (opcional)"
          htmlFor="loc-address"
          hint="Una calle, la plaza, la parada de los carros."
        >
          <Input id="loc-address" name="address" maxLength={200} />
        </Field>
      </div>
      <Field
        label="¿Para qué la necesitas? (opcional)"
        htmlFor="loc-note"
        hint="Por ejemplo: «salgo el sábado con pasajeros de Puerto Ordaz»."
      >
        <Textarea id="loc-note" name="note" rows={2} maxLength={300} />
      </Field>
      <div>
        <SubmitButton disabled={!point || outside}>Enviar a revisión</SubmitButton>
      </div>
    </ActionForm>
  );
}
