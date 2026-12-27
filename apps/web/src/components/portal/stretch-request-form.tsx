'use client';

import {
  formatMoney,
  MAX_TAXI_PASSENGERS,
  TRANSPORT_MODE_LABELS,
  type StretchOption,
} from '@vtp/shared-types';
import { useState } from 'react';
import { requestStretch } from '@/app/(site)/portal/(general)/taxi/actions';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/**
 * «Moto o taxi por tramo»: the vehicle (with the fares of the lines that ride the stretch), now or
 * later, a phone for the driver and, if wanted, where to be picked up near the origin stop.
 */
export function StretchRequestForm({
  fromStopId,
  toStopId,
  options,
  days,
  phone,
  phoneRequired,
}: {
  fromStopId: string;
  toStopId: string;
  options: StretchOption[];
  /** The next days to choose from, `value` as `YYYY-MM-DD`. */
  days: { value: string; label: string }[];
  phone?: string;
  /** The account has no verified phone: the driver can only call the one typed here. */
  phoneRequired: boolean;
}) {
  const [mode, setMode] = useState(options[0]!.mode);
  const [when, setWhen] = useState<'now' | 'later'>('now');
  return (
    <ActionForm
      action={requestStretch}
      hidden={{ fromStopId, toStopId }}
      className="flex flex-col gap-4"
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Vehículo</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {options.map((option) => (
            <label
              key={option.mode}
              className={cn(
                'flex cursor-pointer flex-col gap-0.5 rounded-lg border px-4 py-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
                mode === option.mode ? 'border-primary bg-primary/5' : 'hover:bg-accent',
              )}
            >
              <input
                type="radio"
                name="mode"
                value={option.mode}
                checked={mode === option.mode}
                onChange={() => setMode(option.mode)}
                className="sr-only"
              />
              <span className="font-medium">{TRANSPORT_MODE_LABELS[option.mode]}</span>
              <span className="text-sm text-muted-foreground">
                {option.minFare === option.maxFare
                  ? formatMoney(option.minFare, option.currency)
                  : `${formatMoney(option.minFare, option.currency)} – ${formatMoney(option.maxFare, option.currency)}`}{' '}
                · {option.lines} {option.lines === 1 ? 'línea' : 'líneas'}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">¿Cuándo?</legend>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ['now', 'Ahora'],
              ['later', 'Para más tarde'],
            ] as const
          ).map(([value, label]) => (
            <label
              key={value}
              className={cn(
                'flex cursor-pointer items-center justify-center rounded-lg border px-3 py-3 text-sm font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
                when === value ? 'border-primary bg-primary/5 text-primary' : 'hover:bg-accent',
              )}
            >
              <input
                type="radio"
                name="when"
                value={value}
                checked={when === value}
                onChange={() => setWhen(value)}
                className="sr-only"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      {when === 'later' ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Día" htmlFor="stretch-day">
            <Select id="stretch-day" name="day" defaultValue={days[0]?.value}>
              {days.map((day) => (
                <option key={day.value} value={day.value}>
                  {day.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Hora (HH:MM)" htmlFor="stretch-time">
            <Input
              id="stretch-time"
              name="time"
              required
              inputMode="numeric"
              pattern="([01][0-9]|2[0-3]):[0-5][0-9]"
              placeholder="06:30"
              maxLength={5}
            />
          </Field>
        </div>
      ) : null}

      <Field
        label="¿Dónde te buscamos? (opcional)"
        htmlFor="stretch-address"
        hint="Cerca de la parada de origen. Si lo dejas vacío, te esperan en la parada."
      >
        <Input
          id="stretch-address"
          name="address"
          minLength={5}
          maxLength={200}
          placeholder="Ej.: Calle 5, casa azul, al lado de la panadería"
          autoComplete="street-address"
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        {mode === 'car' ? (
          <Field label="Pasajeros" htmlFor="stretch-passengers">
            <Select id="stretch-passengers" name="passengers" defaultValue="1">
              {Array.from({ length: MAX_TAXI_PASSENGERS }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? 'persona' : 'personas'}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field
          label={phoneRequired ? 'Tu teléfono' : 'Teléfono de contacto'}
          htmlFor="stretch-phone"
          hint="El conductor lo ve cuando acepta tu viaje y te llama si no te encuentra."
        >
          <Input
            id="stretch-phone"
            name="contactPhone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            required={phoneRequired}
            defaultValue={phone}
            placeholder="0414-1234567"
          />
        </Field>
      </div>
      <Field label="Algo que el conductor deba saber (opcional)" htmlFor="stretch-notes">
        <Textarea
          id="stretch-notes"
          name="notes"
          rows={2}
          maxLength={200}
          placeholder="Ej.: llevo dos maletas"
        />
      </Field>
      <p className="text-sm text-muted-foreground">
        La primera línea que tome el viaje cobra su tarifa del tramo; le pagas al conductor.
      </p>
      <div>
        <SubmitButton>Pedir {mode === 'motorcycle' ? 'la moto' : 'el taxi'}</SubmitButton>
      </div>
    </ActionForm>
  );
}
