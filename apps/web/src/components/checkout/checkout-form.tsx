'use client';

import {
  IDENTITY_DOCUMENT_TYPES,
  formatMoney,
  withServiceFee,
  type Currency,
  type IdentityDocumentType,
  type Locale,
} from '@vtp/shared-types';
import { useState } from 'react';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Field } from '@/components/ui/label';
import { Input, Select } from '@/components/ui/input';
import { reserveSeats } from '@/app/[lang]/(inner)/reservar/actions';
import { fill, type SeatGrid } from '@/lib/checkout';
import type { Messages } from '@/i18n/messages';
import { cn } from '@/lib/utils';

interface Person {
  firstName: string;
  lastName: string;
  documentType: IdentityDocumentType;
  documentNumber: string;
}

const BLANK: Person = { firstName: '', lastName: '', documentType: 'V', documentNumber: '' };

export interface CheckoutTrip {
  scheduleId: string;
  serviceDate: string;
  fromStopId: string;
  toStopId: string;
  /** Null on an open ticket (frequency service): no seats, only a number of passengers. */
  grid: SeatGrid | null;
  taken: string[];
  fare: { amount: string; currency: Currency };
  serviceFeeRate: string;
  headwayMinutes: number | null;
}

/**
 * Seats, passengers and the price: one form that holds the seats and sends the person to the
 * payment page. Texts arrive as strings (client components cannot receive message functions).
 */
export function CheckoutForm({
  trip,
  lang,
  locale,
  maxSeats,
  needsTerms,
  t,
}: {
  trip: CheckoutTrip;
  lang: string;
  locale: Locale;
  maxSeats: number;
  needsTerms: boolean;
  t: Messages['checkout'];
}) {
  const open = trip.grid === null;
  const [seats, setSeats] = useState<string[]>([]);
  const [count, setCount] = useState(1);
  // What was typed stays with its seat, so choosing another seat never erases a person.
  const [people, setPeople] = useState<Record<string, Person>>({});
  const keys = open ? Array.from({ length: count }, (_, i) => `#${i}`) : seats;
  const personOf = (key: string) => people[key] ?? BLANK;
  const change = (key: string, patch: Partial<Person>) =>
    setPeople((all) => ({ ...all, [key]: { ...(all[key] ?? BLANK), ...patch } }));
  const toggle = (seat: string) =>
    setSeats((chosen) =>
      chosen.includes(seat)
        ? chosen.filter((s) => s !== seat)
        : chosen.length < maxSeats
          ? [...chosen, seat]
          : chosen,
    );
  const fares = (Number(trip.fare.amount) * keys.length).toFixed(2);
  const { fee, total } = withServiceFee(fares, trip.serviceFeeRate);

  return (
    <ActionForm
      action={reserveSeats}
      hidden={{
        lang,
        scheduleId: trip.scheduleId,
        serviceDate: trip.serviceDate,
        fromStopId: trip.fromStopId,
        toStopId: trip.toStopId,
      }}
      className="gap-8"
    >
      {trip.grid === null ? (
        <section className="flex flex-col gap-3">
          <p className="rounded-lg border bg-muted/40 p-4 text-sm">
            {fill(t.openTicket, { minutes: trip.headwayMinutes ?? 0 })}
          </p>
          <Field label={t.howMany} htmlFor="count">
            <Select
              id="count"
              value={count}
              onChange={(event) => setCount(Number(event.target.value))}
              className="w-24"
            >
              {Array.from({ length: maxSeats }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </Select>
          </Field>
        </section>
      ) : (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t.chooseSeats}</h2>
          <p className="text-sm text-muted-foreground">
            {fill(t.chooseSeatsHint, { max: maxSeats })}
          </p>
          <SeatMap grid={trip.grid} taken={trip.taken} selected={seats} onToggle={toggle} t={t} />
        </section>
      )}

      {keys.length ? (
        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">{t.passengersTitle}</h2>
          {keys.map((key, index) => {
            const person = personOf(key);
            const id = `p${index}`;
            return (
              <fieldset key={key} className="flex flex-col gap-3 rounded-lg border p-4">
                <legend className="px-1 text-sm font-medium">
                  {open
                    ? fill(t.passengerOf, { n: index + 1 })
                    : fill(t.passengerSeat, { n: index + 1, seat: key })}
                </legend>
                {open ? null : <input type="hidden" name="seat" value={key} />}
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={t.firstName} htmlFor={`${id}-first`}>
                    <Input
                      id={`${id}-first`}
                      name="firstName"
                      required
                      autoComplete="given-name"
                      value={person.firstName}
                      onChange={(event) => change(key, { firstName: event.target.value })}
                    />
                  </Field>
                  <Field label={t.lastName} htmlFor={`${id}-last`}>
                    <Input
                      id={`${id}-last`}
                      name="lastName"
                      required
                      autoComplete="family-name"
                      value={person.lastName}
                      onChange={(event) => change(key, { lastName: event.target.value })}
                    />
                  </Field>
                  <Field label={t.documentType} htmlFor={`${id}-type`}>
                    <Select
                      id={`${id}-type`}
                      name="documentType"
                      value={person.documentType}
                      onChange={(event) =>
                        change(key, { documentType: event.target.value as IdentityDocumentType })
                      }
                    >
                      {IDENTITY_DOCUMENT_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {type === 'P' ? t.passport : type}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label={t.documentNumber} htmlFor={`${id}-number`} hint={t.documentHint}>
                    <Input
                      id={`${id}-number`}
                      name="documentNumber"
                      required
                      inputMode={person.documentType === 'P' ? 'text' : 'numeric'}
                      autoComplete="off"
                      value={person.documentNumber}
                      onChange={(event) => change(key, { documentNumber: event.target.value })}
                    />
                  </Field>
                </div>
              </fieldset>
            );
          })}
          <Field label={t.contactPhone} htmlFor="contactPhone" hint={t.contactHint}>
            <Input id="contactPhone" name="contactPhone" type="tel" autoComplete="tel" />
          </Field>
        </section>
      ) : null}

      <section className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-4 text-sm">
        <h2 className="font-semibold">{t.summaryTitle}</h2>
        <Row
          label={fill(t.fares, {
            n: keys.length,
            price: formatMoney(trip.fare.amount, trip.fare.currency, locale),
          })}
          value={formatMoney(fares, trip.fare.currency, locale)}
        />
        {Number(fee) > 0 ? (
          <Row
            label={fill(t.serviceFee, { rate: Number(trip.serviceFeeRate).toLocaleString(locale) })}
            value={formatMoney(fee, trip.fare.currency, locale)}
          />
        ) : null}
        <Row label={t.total} value={formatMoney(total, trip.fare.currency, locale)} strong />
        <p className="text-muted-foreground">{t.holdNote}</p>
      </section>

      {needsTerms ? (
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="acceptTerms" required className="mt-1 h-4 w-4" />
          <span>
            {t.accept}{' '}
            <a href={`/${lang}/legal/terminos`} target="_blank" className="underline">
              {t.terms}
            </a>{' '}
            {t.joiner}{' '}
            <a href={`/${lang}/legal/privacidad`} target="_blank" className="underline">
              {t.privacy}
            </a>
            .
          </span>
        </label>
      ) : null}

      <SubmitButton size="lg" disabled={keys.length === 0}>
        {t.reserve}
      </SubmitButton>
    </ActionForm>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn('flex justify-between gap-4', strong && 'text-base font-semibold')}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

/** Taken seats are disabled; a plain grid when the schedule has no seat map. */
function SeatMap({
  grid,
  taken,
  selected,
  onToggle,
  t,
}: {
  grid: SeatGrid;
  taken: string[];
  selected: string[];
  onToggle: (seat: string) => void;
  t: Messages['checkout'];
}) {
  const takenSet = new Set(taken);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        <Legend className="bg-background" label={t.seatFree} />
        <Legend className="border-primary bg-primary" label={t.seatSelected} />
        <Legend className="bg-muted" label={t.seatTaken} />
      </div>
      <div className="flex flex-wrap gap-6">
        {Array.from({ length: grid.decks }, (_, deck) => (
          <div key={deck} className="flex flex-col gap-2">
            {grid.decks > 1 ? (
              <p className="text-sm font-medium">{fill(t.deck, { n: deck + 1 })}</p>
            ) : null}
            <p className="text-center text-xs text-muted-foreground">{t.front}</p>
            <div className="flex flex-col gap-2 rounded-xl border bg-muted/30 p-3">
              {Array.from({ length: grid.rows }, (_, row) => (
                <div key={row} className="flex gap-2">
                  {Array.from({ length: grid.columns }, (_, column) => {
                    const seat = grid.seats.find(
                      (s) => s.deck === deck && s.row === row && s.column === column,
                    );
                    if (!seat) return <span key={column} className="h-11 w-11" />;
                    const isTaken = takenSet.has(seat.number);
                    const isSelected = selected.includes(seat.number);
                    return (
                      <button
                        key={column}
                        type="button"
                        disabled={isTaken}
                        aria-pressed={isSelected}
                        aria-label={fill(t.seatLabel, { n: seat.number })}
                        onClick={() => onToggle(seat.number)}
                        className={cn(
                          'h-11 w-11 rounded-md border text-sm font-medium transition-colors',
                          isTaken &&
                            'cursor-not-allowed bg-muted text-muted-foreground line-through',
                          !isTaken && !isSelected && 'bg-background hover:bg-accent',
                          isSelected && 'border-primary bg-primary text-primary-foreground',
                        )}
                      >
                        {seat.number}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-2">
      <span className={cn('h-4 w-4 rounded border', className)} />
      {label}
    </span>
  );
}
