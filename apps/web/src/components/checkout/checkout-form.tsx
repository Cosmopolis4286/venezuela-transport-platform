'use client';

import {
  IDENTITY_DOCUMENT_TYPES,
  formatMoney,
  withServiceFee,
  type Currency,
  type IdentityDocumentType,
  type Locale,
  type VesRate,
} from '@vtp/shared-types';
import { Users, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Money, RateNote } from '@/components/checkout/money';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Field } from '@/components/ui/label';
import { Input, Select } from '@/components/ui/input';
import { pickSeats, reserveSeats } from '@/app/[lang]/(inner)/reservar/actions';
import {
  cleanDocument,
  cleanName,
  cleanPhone,
  fill,
  phoneError,
  suggestSeats,
  tidyName,
  allValid,
  validatePassengers,
  type PassengerErrorCode,
  type SavedTraveler,
  type SeatGrid,
} from '@/lib/checkout';
import type { Messages } from '@/i18n/messages';
import { forgetTravelers, rememberTravelers, useSavedTravelers } from '@/lib/saved-travelers';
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
  /** Seats other people are filling in the form for (ADR-175). */
  picked: string[];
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
  rate,
  t,
}: {
  trip: CheckoutTrip;
  lang: string;
  locale: Locale;
  maxSeats: number;
  needsTerms: boolean;
  /** BCV rate in force, to show bolívares next to dollars; null when there is none. */
  rate: VesRate | null;
  t: Messages['checkout'];
}) {
  const open = trip.grid === null;
  const [seats, setSeats] = useState<string[]>([]);
  const [count, setCount] = useState(1);
  // Seats are kept for this browser a few minutes while the form is filled (ADR-175).
  const [holder, setHolder] = useState('');
  // One key per purchase attempt: a double tap or a retry returns the same booking (ADR-182).
  const [attemptKey, setAttemptKey] = useState('');
  useEffect(() => {
    // Made in the browser: a random value rendered on the server would not match on hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAttemptKey(crypto.randomUUID());
  }, []);
  const [heldUntil, setHeldUntil] = useState<number | null>(null);
  const [lost, setLost] = useState<string[]>([]);
  const [lostNote, setLostNote] = useState('');
  const [renew, setRenew] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const confirmed = useRef<string[]>([]);
  // Made on the first click, never while rendering, so server and browser agree.
  const startHolder = () => setHolder((token) => token || crypto.randomUUID());
  // What was typed stays with its seat, so choosing another seat never erases a person.
  const [people, setPeople] = useState<Record<string, Person>>({});
  const keys = open ? Array.from({ length: count }, (_, i) => `#${i}`) : seats;
  const personOf = (key: string) => people[key] ?? BLANK;
  const change = (key: string, patch: Partial<Person>) =>
    setPeople((all) => ({ ...all, [key]: { ...(all[key] ?? BLANK), ...patch } }));
  const toggle = (seat: string) => {
    startHolder();
    setSeats((chosen) =>
      chosen.includes(seat)
        ? chosen.filter((s) => s !== seat)
        : chosen.length < maxSeats
          ? [...chosen, seat]
          : chosen,
    );
  };
  useEffect(() => {
    if (open || !holder || (seats.length === 0 && confirmed.current.length === 0)) return;
    const wait = setTimeout(async () => {
      const answer = await pickSeats({
        scheduleId: trip.scheduleId,
        serviceDate: trip.serviceDate,
        fromStopId: trip.fromStopId,
        toStopId: trip.toStopId,
        holder,
        seats,
      });
      if (answer.ok) {
        confirmed.current = seats;
        setHeldUntil(answer.result.expiresAt ? Date.parse(answer.result.expiresAt) : null);
        return;
      }
      if (!answer.taken) return;
      // Someone else has one of them: keep what was already ours and tell which was lost.
      const gone = seats.filter((seat) => !confirmed.current.includes(seat));
      setLost((all) => [...all, ...gone]);
      setLostNote(fill(t.seatLost, { n: gone.join(', ') }));
      setSeats(confirmed.current);
    }, 400);
    return () => clearTimeout(wait);
    // The trip never changes while the form is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seats, holder, renew]);
  useEffect(() => {
    if (heldUntil === null) return;
    const tick = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= heldUntil) {
        setHeldUntil(null);
        setRenew((n) => n + 1);
      }
    }, 15_000);
    return () => clearInterval(tick);
  }, [heldUntil]);
  const heldMinutes = heldUntil === null ? 0 : Math.max(1, Math.ceil((heldUntil - now) / 60_000));
  const fares = (Number(trip.fare.amount) * keys.length).toFixed(2);
  const { fee, total } = withServiceFee(fares, trip.serviceFeeRate);

  // Messages show once a field was left, or when a submit was blocked; never while still typing it.
  const [touched, setTouched] = useState<Record<string, true>>({});
  const [attempted, setAttempted] = useState(false);
  const [phone, setPhone] = useState('');
  const [together, setTogether] = useState(2);
  const [togetherNote, setTogetherNote] = useState('');
  const saved = useSavedTravelers();
  // Ticked by default once something was saved before: the list keeps itself current.
  const [rememberChoice, setRememberChoice] = useState<boolean | null>(null);
  const remember = rememberChoice ?? saved.length > 0;
  const [forgotten, setForgotten] = useState(false);
  const errors = validatePassengers(keys.map(personOf));
  const phoneInvalid = phoneError(phone);
  // What is remembered is only ever data that already passed the checks above.
  const peopleKey = JSON.stringify(keys.map(personOf));
  useEffect(() => {
    if (!remember || keys.length === 0) return;
    const list = JSON.parse(peopleKey) as Person[];
    if (allValid(validatePassengers(list))) rememberTravelers(list);
    // `keys` only matters through `peopleKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remember, peopleKey]);
  const touch = (name: string) => setTouched((all) => ({ ...all, [name]: true }));
  const errorText: Record<PassengerErrorCode, string> = {
    nameShort: t.errNameShort,
    nameInvalid: t.errNameInvalid,
    documentVe: t.errDocumentVe,
    documentPassport: t.errDocumentPassport,
    documentDuplicate: t.errDocumentDuplicate,
  };
  const checked = (key: string, field: 'firstName' | 'lastName' | 'documentNumber') => {
    const code = errors[keys.indexOf(key)]?.[field];
    const name = `${key}.${field}`;
    return {
      error: code ? errorText[code] : undefined,
      show: attempted || touched[name] === true,
      onBlur: () => touch(name),
      onInvalid: () => setAttempted(true),
    };
  };

  const price = (amount: string, align?: 'left' | 'right') => (
    <Money
      amount={amount}
      currency={trip.fare.currency}
      rate={rate}
      locale={locale}
      usdHint={t.usdHint}
      align={align}
    />
  );

  return (
    <ActionForm
      action={reserveSeats}
      hidden={{
        lang,
        scheduleId: trip.scheduleId,
        serviceDate: trip.serviceDate,
        fromStopId: trip.fromStopId,
        toStopId: trip.toStopId,
        ...(holder && !open ? { pickToken: holder } : {}),
        ...(attemptKey ? { idempotencyKey: attemptKey } : {}),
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
          <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-muted/30 p-3">
            <p className="flex w-full items-center gap-2 text-sm font-medium sm:w-auto">
              <Users className="h-4 w-4" aria-hidden />
              {t.togetherTitle}
            </p>
            <Select
              aria-label={t.togetherCount}
              value={together}
              onChange={(event) => setTogether(Number(event.target.value))}
              className="w-20"
            >
              {Array.from({ length: Math.max(0, maxSeats - 1) }, (_, i) => (
                <option key={i + 2} value={i + 2}>
                  {i + 2}
                </option>
              ))}
            </Select>
            <button
              type="button"
              className="h-10 rounded-md border bg-background px-3 text-sm font-medium hover:bg-accent"
              onClick={() => {
                const grid = trip.grid;
                if (!grid) return;
                const result = suggestSeats(
                  grid,
                  [...trip.taken, ...trip.picked, ...lost],
                  together,
                );
                startHolder();
                setSeats(result.seats);
                setTogetherNote(
                  result.seats.length === 0
                    ? t.needSeats
                    : result.together
                      ? fill(t.togetherDone, { seats: result.seats.join(', ') })
                      : fill(t.togetherNone, { n: together }),
                );
              }}
            >
              {t.togetherButton}
            </button>
            <p role="status" className="w-full text-xs text-muted-foreground">
              {togetherNote}
            </p>
          </div>
          <SeatMap
            grid={trip.grid}
            taken={[...trip.taken, ...trip.picked.filter((s) => !seats.includes(s)), ...lost]}
            selected={seats}
            onToggle={toggle}
            t={t}
          />
          <div aria-live="polite" className="flex flex-wrap items-center gap-2 text-sm">
            {seats.length === 0 ? (
              <span className="text-muted-foreground">{t.seatsNone}</span>
            ) : (
              <>
                <span className="font-medium">{fill(t.seatsChosen, { seats: '' }).trim()}</span>
                {seats.map((seat) => (
                  <button
                    key={seat}
                    type="button"
                    onClick={() => toggle(seat)}
                    aria-label={fill(t.removeSeat, { n: seat })}
                    className="inline-flex items-center gap-1 rounded-full border bg-muted px-2.5 py-1 text-xs font-medium hover:bg-accent"
                  >
                    {seat}
                    <X className="h-3 w-3" aria-hidden />
                  </button>
                ))}
              </>
            )}
          </div>
          <p role="status" className="text-xs text-muted-foreground">
            {lostNote}
            {heldUntil !== null && seats.length
              ? ` ${fill(t.seatHeld, { minutes: heldMinutes })}`
              : ''}
          </p>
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
                <SavedPicker
                  saved={saved}
                  used={keys.map(personOf)}
                  label={t.savedUse}
                  onPick={(traveler) => change(key, traveler)}
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={t.firstName} htmlFor={`${id}-first`} hint={t.nameHint}>
                    <CheckedInput
                      id={`${id}-first`}
                      name="firstName"
                      required
                      autoComplete="given-name"
                      value={person.firstName}
                      onChange={(event) =>
                        change(key, { firstName: cleanName(event.target.value) })
                      }
                      {...checked(key, 'firstName')}
                      onBlur={() => {
                        change(key, { firstName: tidyName(person.firstName) });
                        touch(`${key}.firstName`);
                      }}
                    />
                  </Field>
                  <Field label={t.lastName} htmlFor={`${id}-last`}>
                    <CheckedInput
                      id={`${id}-last`}
                      name="lastName"
                      required
                      autoComplete="family-name"
                      value={person.lastName}
                      onChange={(event) => change(key, { lastName: cleanName(event.target.value) })}
                      {...checked(key, 'lastName')}
                      onBlur={() => {
                        change(key, { lastName: tidyName(person.lastName) });
                        touch(`${key}.lastName`);
                      }}
                    />
                  </Field>
                  <Field label={t.documentType} htmlFor={`${id}-type`}>
                    <Select
                      id={`${id}-type`}
                      name="documentType"
                      value={person.documentType}
                      onChange={(event) => {
                        const documentType = event.target.value as IdentityDocumentType;
                        change(key, {
                          documentType,
                          documentNumber: cleanDocument(documentType, person.documentNumber),
                        });
                      }}
                    >
                      {IDENTITY_DOCUMENT_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {type === 'P' ? t.passport : type}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label={t.documentNumber} htmlFor={`${id}-number`} hint={t.documentHint}>
                    <CheckedInput
                      id={`${id}-number`}
                      name="documentNumber"
                      required
                      inputMode={person.documentType === 'P' ? 'text' : 'numeric'}
                      autoComplete="off"
                      autoCapitalize="characters"
                      value={person.documentNumber}
                      onChange={(event) =>
                        change(key, {
                          documentNumber: cleanDocument(person.documentType, event.target.value),
                        })
                      }
                      {...checked(key, 'documentNumber')}
                    />
                  </Field>
                </div>
              </fieldset>
            );
          })}
          <Field
            label={t.contactPhone}
            htmlFor="contactPhone"
            hint={`${t.contactHint} ${t.phoneHint}`}
          >
            <CheckedInput
              id="contactPhone"
              name="contactPhone"
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={(event) => setPhone(cleanPhone(event.target.value))}
              error={phoneInvalid ? t.errPhone : undefined}
              show={attempted || touched.phone === true}
              onBlur={() => touch('phone')}
              onInvalid={() => setAttempted(true)}
            />
          </Field>
          <div className="flex flex-col gap-1 text-sm">
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={remember}
                onChange={(event) => setRememberChoice(event.target.checked)}
                className="mt-1 h-4 w-4"
              />
              <span>{t.rememberLabel}</span>
            </label>
            <p className="pl-7 text-xs text-muted-foreground">{t.rememberHint}</p>
            {saved.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  forgetTravelers();
                  setRememberChoice(false);
                  setForgotten(true);
                }}
                className="w-fit pl-7 text-xs underline underline-offset-4"
              >
                {t.savedForget}
              </button>
            ) : null}
            {forgotten && saved.length === 0 ? (
              <p role="status" className="pl-7 text-xs text-muted-foreground">
                {t.savedForgotten}
              </p>
            ) : null}
          </div>
        </section>
      ) : null}

      <section className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-4 text-sm">
        <h2 className="font-semibold">{t.summaryTitle}</h2>
        <Row
          label={fill(t.fares, {
            n: keys.length,
            price: formatMoney(trip.fare.amount, trip.fare.currency, locale),
          })}
          value={price(fares)}
        />
        {Number(fee) > 0 ? (
          <Row
            label={fill(t.serviceFee, { rate: Number(trip.serviceFeeRate).toLocaleString(locale) })}
            value={price(fee)}
          />
        ) : null}
        <Row label={t.total} value={price(total)} strong />
        <RateNote
          rate={trip.fare.currency === 'USD' ? rate : null}
          locale={locale}
          note={t.rateNote}
          approx={t.rateApprox}
          missing={trip.fare.currency === 'USD' ? t.rateMissing : ''}
        />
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

      {keys.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t.needSeats}
        </p>
      ) : attempted && (!allValid(errors) || phoneInvalid) ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {t.fixErrors}
        </p>
      ) : null}

      {/* On a phone the total and the button stay in view while the person fills the form. */}
      <div className="sticky bottom-0 z-10 -mx-4 flex items-center justify-between gap-4 border-t bg-background/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
        <div className="flex flex-col text-sm sm:hidden">
          <span className="text-xs text-muted-foreground">{t.total}</span>
          <span className="font-semibold">{price(total, 'left')}</span>
        </div>
        <SubmitButton size="lg" disabled={keys.length === 0} className="flex-1 sm:flex-none">
          {t.reserve}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

function Row({
  label,
  value,
  strong,
}: {
  label: string;
  value: React.ReactNode;
  strong?: boolean;
}) {
  return (
    <div
      className={cn('flex items-start justify-between gap-4', strong && 'text-base font-semibold')}
    >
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

/** An input with its message under it; the message also blocks the native submit (and says why). */
function CheckedInput({
  error,
  show,
  className,
  id,
  ...props
}: React.ComponentProps<typeof Input> & { error?: string; show: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.setCustomValidity(error ?? '');
  }, [error]);
  const visible = show && error !== undefined;
  return (
    <>
      <Input
        {...props}
        id={id}
        ref={ref}
        aria-invalid={visible || undefined}
        aria-describedby={visible ? `${id}-error` : undefined}
        className={cn(visible && 'border-destructive focus-visible:ring-destructive', className)}
      />
      {visible ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </>
  );
}

/** One-tap fill from the people this browser remembers (skipping those already on the form). */
function SavedPicker({
  saved,
  used,
  label,
  onPick,
}: {
  saved: SavedTraveler[];
  used: Person[];
  label: string;
  onPick: (traveler: Person) => void;
}) {
  const open = saved.filter(
    (traveler) =>
      !used.some(
        (person) =>
          person.documentType === traveler.documentType &&
          person.documentNumber === traveler.documentNumber,
      ),
  );
  if (open.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="text-muted-foreground">{label}</span>
      {open.map((traveler) => (
        <button
          key={`${traveler.documentType}${traveler.documentNumber}`}
          type="button"
          onClick={() => onPick(traveler)}
          className="rounded-full border bg-background px-2.5 py-1 font-medium hover:bg-accent"
        >
          {traveler.firstName} {traveler.lastName}
        </button>
      ))}
    </div>
  );
}
