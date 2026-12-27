'use client';

import { onDemandFaresVersion, type OnDemandFare, type StopSummary } from '@vtp/shared-types';
import { Plus, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';

type ZoneStop = StopSummary & { area: string };

interface Row {
  /** Stable id: also the `N` of the field names (`a:N`, `amount:N`…), so removing a row keeps the rest. */
  key: number;
  fare: OnDemandFare | null;
}

/**
 * The line's fares by stretch. Each stretch is its own group (so a screen reader says «Tramo 2»
 * with every field), rows are added with a button and removed with another; a removed row is
 * simply not sent. Saved with `saveStretchFares`, which reads the rows by their `N`.
 */
export function FareRows({ fares, stops }: { fares: OnDemandFare[]; stops: ZoneStop[] }) {
  const next = useRef(fares.length + 1);
  const [rows, setRows] = useState<Row[]>(() =>
    fares.length
      ? fares.map((fare, key) => ({ key, fare }))
      : // With no fares yet, one empty row shows what to fill in.
        [{ key: 0, fare: null }],
  );
  // Fixed when the form is shown (the page remounts it after a save): the fares being edited.
  const [version] = useState(() =>
    onDemandFaresVersion(
      fares.map((f) => ({
        stopIds: [f.stops[0].id, f.stops[1].id] as [string, string],
        mode: f.mode,
        amount: f.amount,
        currency: f.currency,
      })),
    ),
  );
  const areas = [...new Set(stops.map((s) => s.area))];
  const add = () => setRows((current) => [...current, { key: next.current++, fare: null }]);
  const remove = (key: number) => setRows((current) => current.filter((r) => r.key !== key));
  return (
    <div className="flex flex-col gap-3">
      <input type="hidden" name="existing" value={fares.length} />
      <input type="hidden" name="version" value={version} />
      <p id="fare-format-hint" className="sr-only">
        La tarifa lleva solo números, hasta dos decimales. Ejemplo: 4,00.
      </p>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Sin tramos. Agrega uno, o guarda así para quitar todas las tarifas.
        </p>
      ) : null}
      {rows.map(({ key, fare }, index) => (
        <fieldset
          key={key}
          className="grid min-w-0 items-end gap-2 lg:grid-cols-[1fr_1fr_8rem_6rem_auto]"
        >
          <legend className="sr-only">Tramo {index + 1}</legend>
          <Field label="Entre" htmlFor={`a-${key}`}>
            <StopChoice
              id={`a-${key}`}
              name={`a:${key}`}
              areas={areas}
              stops={stops}
              value={fare?.stops[0].id}
            />
          </Field>
          <Field label="y" htmlFor={`b-${key}`}>
            <StopChoice
              id={`b-${key}`}
              name={`b:${key}`}
              areas={areas}
              stops={stops}
              value={fare?.stops[1].id}
            />
          </Field>
          <Field label="Tarifa" htmlFor={`amount-${key}`}>
            <Input
              id={`amount-${key}`}
              name={`amount:${key}`}
              inputMode="decimal"
              defaultValue={fare?.amount ?? ''}
              placeholder="4,00"
              pattern="\d{1,9}([.,]\d{1,2})?"
              aria-describedby="fare-format-hint"
              title="Solo números, hasta dos decimales. Ejemplo: 4,00"
            />
          </Field>
          <Field label="Moneda" htmlFor={`currency-${key}`}>
            <Select
              id={`currency-${key}`}
              name={`currency:${key}`}
              defaultValue={fare?.currency ?? 'USD'}
            >
              <option value="USD">US$</option>
              <option value="VES">Bs.</option>
            </Select>
          </Field>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => remove(key)}
            aria-label={`Quitar el tramo ${index + 1}`}
            className="h-10 w-10 text-muted-foreground hover:text-destructive"
          >
            <X aria-hidden />
          </Button>
        </fieldset>
      ))}
      <div>
        <Button type="button" variant="ghost" size="sm" onClick={add}>
          <Plus aria-hidden /> Agregar tramo
        </Button>
      </div>
      {/* Saving replaces all the fares: removing most of them has to be confirmed. */}
      {rows.length * 2 < fares.length ? (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="confirmShrink" />
          Confirmo quitar las tarifas ({fares.length - rows.length} de {fares.length})
        </label>
      ) : null}
      {/* Fares far from the official one of their stretch must be confirmed (a typing slip). */}
      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        <input type="checkbox" name="confirmFarFromOfficial" />
        Confirmo estas tarifas aunque se aparten más de 50 % de la oficial (solo si la página lo
        pide)
      </label>
    </div>
  );
}

function StopChoice({
  id,
  name,
  areas,
  stops,
  value,
}: {
  id: string;
  name: string;
  areas: string[];
  stops: ZoneStop[];
  value?: string;
}) {
  return (
    <Select id={id} name={name} defaultValue={value ?? ''}>
      <option value="">Elige una parada</option>
      {areas.map((area) => (
        <optgroup key={area} label={area}>
          {stops
            .filter((s) => s.area === area)
            .map((s) => (
              <option key={`${area}:${s.id}`} value={s.id}>
                {s.city} · {s.name}
              </option>
            ))}
        </optgroup>
      ))}
    </Select>
  );
}
