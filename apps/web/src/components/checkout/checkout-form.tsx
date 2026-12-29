'use client';

import {
  IDENTITY_DOCUMENT_TYPES,
  MINOR_AGE,
  ageOn,
  formatMoney,
  minorsProblem,
  todayInVenezuela,
  withServiceFee,
  type Currency,
  type IdentityDocumentType,
  type Locale,
  type VesRate,
} from '@vtp/shared-types';
import { BadgeCheck, Bus, Car, Clock, Users, UserRound, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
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
  effectiveBody,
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
import { DriverCell, VehicleSeatMap } from '@/components/seats/vehicle-seat-map';

interface Person {
  firstName: string;
  lastName: string;
  documentType: IdentityDocumentType;
  documentNumber: string;
  /** Only for a passenger under 18 (ADR-247); empty for an adult. */
  birthDate?: string;
  minor?: boolean;
}

const today = () => todayInVenezuela();
/** The earliest birth date of a minor: 18 years back, plus a day. */
const yearsBack = (years: number) => {
  const d = new Date(`${todayInVenezuela()}T12:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() - years);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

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
  /** Pay every free seat to leave now or ride alone (ADR-220); null when not offered. */
  emptySeatsOffer: { seats: number; each: string; fares: string; percent: number } | null;
}

/**
 * Seats, passengers and the price: one form that holds the seats and sends the person to the
 * payment page. Texts arrive as strings (client components cannot receive message functions).
 */
export function CheckoutForm({
  trip,
  lang,
  portal = false,
  locale,
  maxSeats,
  needsTerms,
  rate,
  account,
  t,
}: {
  trip: CheckoutTrip;
  lang: string;
  /** Inside the portal (signed in): the payment page is the portal's, not the public one. */
  portal?: boolean;
  locale: Locale;
  maxSeats: number;
  needsTerms: boolean;
  /** BCV rate in force, to show bolívares next to dollars; null when there is none. */
  rate: VesRate | null;
  /** The signed-in account's own data, to fill the first passenger ("I am the passenger"). */
  account: { firstName: string; lastName: string; phone: string | null } | null;
  t: Messages['checkout'];
}) {
  const open = trip.grid === null;
  const [seats, setSeats] = useState<string[]>([]);
  const [count, setCount] = useState(1);
  // Seats are kept for this browser a few minutes while the form is filled (ADR-175).
  const [holder, setHolder] = useState('');
  // One key per purchase attempt: a double tap or a retry returns the same booking (ADR-183).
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
  const saved = useSavedTravelers();
  // The account holder is the first passenger unless they untick it. Derived, not copied into
  // `people`, so it follows the account and the remembered document without any effect.
  const [selfOn, setSelfOn] = useState(true);
  const selfPerson = useMemo<Person | null>(() => {
    if (!account?.firstName || !account.lastName) return null;
    const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
    const known = saved.find(
      (traveler) =>
        same(traveler.firstName, account.firstName) && same(traveler.lastName, account.lastName),
    );
    return {
      firstName: tidyName(cleanName(account.firstName)),
      lastName: tidyName(cleanName(account.lastName)),
      documentType: known?.documentType ?? 'V',
      documentNumber: known?.documentNumber ?? '',
    };
  }, [account, saved]);
  const selfKey = selfOn && selfPerson ? keys[0] : undefined;
  const baseOf = (key: string): Person => (key === selfKey && selfPerson ? selfPerson : BLANK);
  const personOf = (key: string) => people[key] ?? baseOf(key);
  const change = (key: string, patch: Partial<Person>) =>
    setPeople((all) => ({ ...all, [key]: { ...(all[key] ?? baseOf(key)), ...patch } }));
  const toggleSelf = (on: boolean) => {
    setSelfOn(on);
    const first = keys[0];
    if (first === undefined) return;
    // Back to what the account (or nothing) says, never to a half-edited mix.
    setPeople((all) => {
      const next = { ...all };
      delete next[first];
      return next;
    });
  };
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
  // The free seats left after the ones this person chose (ADR-220); the API counts them again.
  const [buyEmpty, setBuyEmpty] = useState(false);
  const emptyLeft =
    trip.emptySeatsOffer && !open ? Math.max(0, trip.emptySeatsOffer.seats - seats.length) : 0;
  const emptyOn = buyEmpty && emptyLeft > 0 && seats.length > 0;
  const emptyFares = emptyOn ? (Number(trip.emptySeatsOffer!.each) * emptyLeft).toFixed(2) : '0.00';
  const fares = (
    Number(trip.fare.amount) * keys.length +
    (emptyOn ? Number(emptyFares) : 0)
  ).toFixed(2);
  const { fee, total } = withServiceFee(fares, trip.serviceFeeRate);

  // Messages show once a field was left, or when a submit was blocked; never while still typing it.
  const [touched, setTouched] = useState<Record<string, true>>({});
  const [attempted, setAttempted] = useState(false);
  const [phone, setPhone] = useState(() => cleanPhone(account?.phone ?? ''));
  const [together, setTogether] = useState(2);
  const [togetherNote, setTogetherNote] = useState('');
  // Ticked by default once something was saved before: the list keeps itself current.
  // Passengers folded into a summary line (several passengers only).
  const [folds, setFolds] = useState<Record<string, boolean>>({});
  const [rememberChoice, setRememberChoice] = useState<boolean | null>(null);
  const remember = rememberChoice ?? saved.length > 0;
  const [forgotten, setForgotten] = useState(false);
  const errors = validatePassengers(keys.map(personOf));
  // Minors (ADR-247): the same rule the API applies, to say it before the person sends.
  const [minorAuth, setMinorAuth] = useState(false);
  const minorStop = minorsProblem(
    keys.map(personOf).map((p) => ({ birthDate: p.minor ? p.birthDate || null : null })),
    new Date(`${trip.serviceDate}T12:00:00-04:00`),
    minorAuth,
  );
  const phoneInvalid = phoneError(phone);
  // What is remembered is only ever data that already passed the checks above.
  const peopleKey = JSON.stringify(keys.map(personOf));
  useEffect(() => {
    if (!remember || keys.length === 0) return;
    const list = JSON.parse(peopleKey) as Person[];
    // A minor's data is never kept in the browser (ADR-247).
    if (allValid(validatePassengers(list)))
      rememberTravelers(list.filter((person) => !person.minor));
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
        ...(portal ? { portal: '1' } : {}),
        scheduleId: trip.scheduleId,
        serviceDate: trip.serviceDate,
        fromStopId: trip.fromStopId,
        toStopId: trip.toStopId,
        ...(holder && !open ? { pickToken: holder } : {}),
        ...(attemptKey ? { idempotencyKey: attemptKey } : {}),
        ...(emptyOn ? { buyEmptySeats: 'on', expectedEmptyFares: emptyFares } : {}),
      }}
      className="gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start"
    >
      <div className="flex min-w-0 flex-col gap-8">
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
            </p>
          </section>
        )}

        {emptyLeft > 0 && seats.length > 0 ? (
          <section className="flex flex-col gap-2 rounded-2xl border bg-card p-4 shadow-sm">
            <h2 className="text-base font-semibold">{t.emptySeatsTitle}</h2>
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                checked={buyEmpty}
                onChange={(event) => setBuyEmpty(event.target.checked)}
                className="mt-1 h-4 w-4"
              />
              <span className="flex flex-col gap-1">
                <span className="font-medium">
                  {t.emptySeatsLabel} ({emptyLeft})
                </span>
                <span className="text-xs text-muted-foreground">
                  {fill(t.emptySeatsHint, {
                    price: formatMoney(trip.emptySeatsOffer!.each, trip.fare.currency, locale),
                  })}
                </span>
              </span>
            </label>
          </section>
        ) : null}

        {keys.length ? (
          <section className="flex flex-col gap-4">
            <h2 className="text-lg font-semibold">{t.passengersTitle}</h2>
            {keys.map((key, index) => {
              const person = personOf(key);
              const id = `p${index}`;
              // With several passengers a finished one folds into a line; editing unfolds it.
              const complete =
                Object.keys(errors[index] ?? {}).length === 0 &&
                person.firstName.trim() !== '' &&
                person.documentNumber.trim() !== '' &&
                (!person.minor ||
                  (Boolean(person.birthDate) && ageOn(person.birthDate!) < MINOR_AGE));
              const folded = keys.length > 1 && complete && folds[key] === true;
              return (
                <fieldset
                  key={key}
                  className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-sm transition-shadow focus-within:shadow-md"
                >
                  <legend className="px-1 text-sm font-medium">
                    <span className="inline-flex items-center gap-2">
                      <span
                        aria-hidden
                        className="grid h-6 w-6 place-items-center rounded-full bg-navy text-xs font-semibold text-white"
                      >
                        {index + 1}
                      </span>
                      {open
                        ? fill(t.passengerOf, { n: index + 1 })
                        : fill(t.passengerSeat, { n: index + 1, seat: key })}
                    </span>
                  </legend>
                  {open ? null : <input type="hidden" name="seat" value={key} />}
                  {folded ? (
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="flex min-w-0 items-center gap-2">
                        <BadgeCheck className="h-4 w-4 shrink-0 text-teal" aria-hidden />
                        <span className="truncate font-medium">
                          {person.firstName} {person.lastName}
                        </span>
                        <span className="shrink-0 text-muted-foreground">
                          {person.documentType === 'P' ? t.passport : person.documentType}-
                          {person.documentNumber}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setFolds((all) => ({ ...all, [key]: false }))}
                        className="shrink-0 text-sm underline underline-offset-4"
                      >
                        {t.passengerEdit}
                      </button>
                    </div>
                  ) : null}
                  <div className={cn('flex flex-col gap-3', folded && 'hidden')}>
                    {index === 0 && selfPerson ? (
                      <div className="flex flex-col gap-1 rounded-xl bg-teal/10 px-3 py-2.5 text-sm">
                        <label className="flex cursor-pointer items-center gap-2.5 font-medium">
                          <input
                            type="checkbox"
                            checked={selfOn}
                            onChange={(event) => toggleSelf(event.target.checked)}
                            className="h-4 w-4"
                          />
                          <UserRound className="h-4 w-4 text-teal" aria-hidden />
                          {t.selfLabel}
                          {selfOn ? <BadgeCheck className="h-4 w-4 text-teal" aria-hidden /> : null}
                        </label>
                        {selfOn ? (
                          <p className="pl-6 text-xs text-muted-foreground">
                            {person.documentNumber ? t.selfHint : `${t.selfHint} ${t.selfDocument}`}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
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
                          onChange={(event) =>
                            change(key, { lastName: cleanName(event.target.value) })
                          }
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
                      <Field
                        label={t.documentNumber}
                        htmlFor={`${id}-number`}
                        hint={t.documentHint}
                      >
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
                              documentNumber: cleanDocument(
                                person.documentType,
                                event.target.value,
                              ),
                            })
                          }
                          {...checked(key, 'documentNumber')}
                        />
                      </Field>
                    </div>
                    <label className="flex items-start gap-3 text-sm">
                      <input
                        type="checkbox"
                        checked={person.minor === true}
                        onChange={(event) =>
                          change(key, {
                            minor: event.target.checked,
                            birthDate: event.target.checked ? person.birthDate : '',
                          })
                        }
                        className="mt-1 h-4 w-4"
                      />
                      <span>{t.minorLabel}</span>
                    </label>
                    {person.minor ? (
                      <Field label={t.minorBirth} htmlFor={`${id}-birth`} hint={t.minorBirthHint}>
                        <CheckedInput
                          id={`${id}-birth`}
                          type="date"
                          required
                          min={yearsBack(MINOR_AGE)}
                          max={today()}
                          value={person.birthDate ?? ''}
                          onChange={(event) => change(key, { birthDate: event.target.value })}
                          error={
                            person.birthDate && ageOn(person.birthDate) >= MINOR_AGE
                              ? t.minorBirthAdult
                              : undefined
                          }
                          show
                        />
                      </Field>
                    ) : null}
                    <input
                      type="hidden"
                      name="birthDate"
                      value={person.minor ? (person.birthDate ?? '') : ''}
                    />
                    {keys.length > 1 && complete ? (
                      <button
                        type="button"
                        onClick={() => setFolds((all) => ({ ...all, [key]: true }))}
                        className="h-9 w-fit rounded-md border bg-background px-3 text-sm font-medium hover:bg-accent"
                      >
                        {t.passengerDone}
                      </button>
                    ) : null}
                  </div>
                </fieldset>
              );
            })}
            {minorStop === 'MINOR_TOO_YOUNG_ALONE' ? (
              <p
                role="alert"
                className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive"
              >
                {t.minorTooYoung}
              </p>
            ) : null}
            {minorStop === 'MINOR_NEEDS_AUTHORIZATION' || minorAuth ? (
              <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
                <input
                  type="checkbox"
                  name="minorAuthorization"
                  checked={minorAuth}
                  onChange={(event) => setMinorAuth(event.target.checked)}
                  required={minorStop === 'MINOR_NEEDS_AUTHORIZATION'}
                  className="mt-1 h-4 w-4"
                />
                <span className="flex flex-col gap-1">
                  <span className="font-medium">{t.minorAuthLabel}</span>
                  <span className="text-xs text-muted-foreground">{t.minorAuthHint}</span>
                </span>
              </label>
            ) : null}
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
      </div>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-24">
        <section className="flex flex-col gap-2 rounded-2xl border bg-card p-5 text-sm shadow-sm">
          <h2 className="flex items-center justify-between gap-2 text-base font-semibold">
            {t.summaryTitle}
            {keys.length ? (
              <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                {fill(t.passengerCount, { n: keys.length })}
              </span>
            ) : null}
          </h2>
          {heldUntil !== null && seats.length ? (
            <p className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
              <Clock className="h-4 w-4 shrink-0" aria-hidden />
              {fill(t.seatHeld, { minutes: heldMinutes })}
            </p>
          ) : null}
          {keys.length === 0 ? (
            <p className="py-2 text-muted-foreground">{t.summaryEmpty}</p>
          ) : null}
          <Row
            label={fill(t.fares, {
              n: keys.length,
              price: formatMoney(trip.fare.amount, trip.fare.currency, locale),
            })}
            value={price((Number(trip.fare.amount) * keys.length).toFixed(2))}
          />
          {emptyOn ? (
            <Row
              label={fill(t.emptySeatsRow, {
                n: emptyLeft,
                price: formatMoney(trip.emptySeatsOffer!.each, trip.fare.currency, locale),
              })}
              value={price(emptyFares)}
            />
          ) : null}
          {Number(fee) > 0 ? (
            <Row
              label={fill(t.serviceFee, {
                rate: Number(trip.serviceFeeRate).toLocaleString(locale),
              })}
              value={price(fee)}
            />
          ) : null}
          <div className="my-1 border-t border-dashed" />
          <Row
            label={t.total}
            value={
              <span key={total} className="inline-block animate-in fade-in zoom-in-95 duration-300">
                {price(total)}
              </span>
            }
            strong
          />
          <RateNote
            rate={trip.fare.currency === 'USD' ? rate : null}
            locale={locale}
            note={t.rateNote}
            approx={t.rateApprox}
            missing={trip.fare.currency === 'USD' ? t.rateMissing : ''}
          />
          <p className="text-xs text-muted-foreground">{t.holdNote}</p>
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
      </aside>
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
  const body = effectiveBody(grid);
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
            <p className="flex items-center justify-center gap-1.5 text-center text-xs font-medium text-muted-foreground">
              {body === 'bus' ? (
                <Bus className="h-4 w-4" aria-hidden />
              ) : (
                <Car className="h-4 w-4" aria-hidden />
              )}
              {body === 'bus' ? t.front : t.frontCar}
            </p>
            <VehicleSeatMap
              map={grid}
              deck={deck}
              renderCell={({ seat, driver }) => {
                if (driver) return <DriverCell />;
                if (!seat) return null;
                const isTaken = takenSet.has(seat.number);
                const isSelected = selected.includes(seat.number);
                return (
                  <button
                    type="button"
                    disabled={isTaken}
                    aria-pressed={isSelected}
                    aria-label={fill(t.seatLabel, { n: seat.number })}
                    onClick={() => onToggle(seat.number)}
                    className={cn(
                      'h-11 w-11 rounded-t-xl rounded-b-md border-2 text-sm font-semibold transition-all duration-150 active:scale-90',
                      isTaken &&
                        'cursor-not-allowed border-transparent bg-muted text-muted-foreground/60 line-through',
                      !isTaken &&
                        !isSelected &&
                        'bg-background hover:-translate-y-0.5 hover:border-teal hover:shadow-md',
                      isSelected &&
                        'scale-110 border-primary bg-primary text-primary-foreground shadow-lg ring-4 ring-primary/20',
                    )}
                  >
                    {seat.number}
                  </button>
                );
              }}
            />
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
