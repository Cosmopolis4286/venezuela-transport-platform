'use client';

import {
  MAX_TAXI_PASSENGERS,
  TAXI_DIRECTION_LABELS,
  TAXI_DIRECTIONS,
  type TaxiDirection,
  type TaxiTerminal,
} from '@vtp/shared-types';
import { useState } from 'react';
import { requestTaxi } from '@/app/(site)/portal/(general)/taxi/actions';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/** What the address field means depends on the direction of the ride. */
const ADDRESS: Record<TaxiDirection, { label: string; hint: string; placeholder: string }> = {
  from_terminal: {
    label: '¿A dónde vas?',
    hint: 'El taxi te recoge en el terminal y te lleva a esta dirección.',
    placeholder: 'Ej.: Av. Bolívar, edificio Sol, frente a la plaza',
  },
  to_terminal: {
    label: '¿Dónde te recogen?',
    hint: 'El taxi te recoge aquí y te lleva al terminal. Da una referencia que se encuentre fácil.',
    placeholder: 'Ej.: Calle 5, casa azul, al lado de la panadería',
  },
};

/** «Pedir taxi al terminal»: where, which way, address and how many people. */
export function TaxiRequestForm({
  terminals,
  initialTerminal,
  phone,
}: {
  terminals: TaxiTerminal[];
  initialTerminal?: string;
  phone?: string;
}) {
  const [direction, setDirection] = useState<TaxiDirection>('from_terminal');
  const copy = ADDRESS[direction];
  return (
    <ActionForm action={requestTaxi} className="flex flex-col gap-4">
      <Field label="Terminal" htmlFor="taxi-terminal">
        <Select
          id="taxi-terminal"
          name="terminalStopId"
          required
          defaultValue={terminals.some((t) => t.id === initialTerminal) ? initialTerminal : ''}
        >
          <option value="">Elige el terminal</option>
          {terminals.map((terminal) => (
            <option key={terminal.id} value={terminal.id}>
              {terminal.name} · {terminal.city}
            </option>
          ))}
        </Select>
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">¿Hacia dónde?</legend>
        <div className="grid grid-cols-2 gap-2">
          {TAXI_DIRECTIONS.map((value) => (
            <label
              key={value}
              className={cn(
                'flex cursor-pointer items-center justify-center rounded-lg border px-3 py-3 text-sm font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
                direction === value
                  ? 'border-primary bg-primary/5 text-primary'
                  : 'hover:bg-accent',
              )}
            >
              <input
                type="radio"
                name="direction"
                value={value}
                checked={direction === value}
                onChange={() => setDirection(value)}
                className="sr-only"
              />
              {TAXI_DIRECTION_LABELS[value]}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label={copy.label} htmlFor="taxi-address" hint={copy.hint}>
        <Input
          id="taxi-address"
          name="address"
          required
          minLength={5}
          maxLength={200}
          placeholder={copy.placeholder}
          autoComplete="street-address"
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Pasajeros" htmlFor="taxi-passengers">
          <Select id="taxi-passengers" name="passengers" defaultValue="1">
            {Array.from({ length: MAX_TAXI_PASSENGERS }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? 'persona' : 'personas'}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Teléfono de contacto"
          htmlFor="taxi-phone"
          hint="El conductor lo ve cuando acepta tu viaje."
        >
          <Input
            id="taxi-phone"
            name="contactPhone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            defaultValue={phone}
            placeholder="0414-1234567"
          />
        </Field>
      </div>
      <Field label="Algo que el conductor deba saber (opcional)" htmlFor="taxi-notes">
        <Textarea
          id="taxi-notes"
          name="notes"
          rows={2}
          maxLength={200}
          placeholder="Ej.: llevo dos maletas"
        />
      </Field>
      <div>
        <SubmitButton>Pedir taxi</SubmitButton>
      </div>
    </ActionForm>
  );
}
