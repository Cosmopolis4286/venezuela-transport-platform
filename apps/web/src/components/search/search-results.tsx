import {
  nextFrequencyUnit,
  daysBetween,
  formatDuration,
  formatMoney,
  localTime,
  localeSegment,
  sharedMessages,
  type Locale,
  longDate,
  SERVICE_CLASSES,
  TRANSPORT_MODES,
  type Departure,
  type Journey,
  type ServiceClass,
  type TransportMode,
} from '@vtp/shared-types';
import { ArrowRight, CalendarDays, SlidersHorizontal, Users } from 'lucide-react';
import Link from 'next/link';
import { OrganizationLogo } from '@/components/organizations/organization-logo';
import { SearchForm } from '@/components/search/search-form';
import { Alert } from '@/components/ui/alert';
import { ReliabilityBadge } from '@/components/site/reliability-badge';
import { Badge } from '@/components/ui/badge';
import { MESSAGES } from '@/i18n/messages';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { loadIsRegistered } from '@/lib/server/checkout';
import { followSearch } from '@/app/[lang]/buscar/actions';
import { searchDepartures, searchJourneys, searchNextDeparture } from '@/lib/server/network';
import { cn } from '@/lib/utils';

const param = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '');

const modeParam = (value: string): TransportMode | null =>
  (TRANSPORT_MODES as readonly string[]).includes(value) ? (value as TransportMode) : null;

const classParam = (value: string): ServiceClass | null =>
  (SERVICE_CLASSES as readonly string[]).includes(value) ? (value as ServiceClass) : null;

const SLOTS = ['dawn', 'morning', 'afternoon', 'night'] as const;
type Slot = (typeof SLOTS)[number];
const slotParam = (value: string): Slot | null =>
  (SLOTS as readonly string[]).includes(value) ? (value as Slot) : null;

const SORTS = ['early', 'price', 'fast'] as const;
type Sort = (typeof SORTS)[number];
const sortParam = (value: string): Sort =>
  (SORTS as readonly string[]).includes(value) ? (value as Sort) : 'early';

/** The part of the day a departure leaves in (Venezuelan time, as shown on the card). */
function slotOf(departure: Departure): Slot {
  const hour = Number(localTime(departure.departsAt).slice(0, 2));
  return hour < 6 ? 'dawn' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'night';
}

const amountOf = (d: Departure) => (d.fare ? Number(d.fare.amount) : Number.POSITIVE_INFINITY);

const SORTERS: Record<Sort, (a: Departure, b: Departure) => number> = {
  early: (a, b) => a.departsAt.localeCompare(b.departsAt),
  price: (a, b) => amountOf(a) - amountOf(b) || a.departsAt.localeCompare(b.departsAt),
  fast: (a, b) => a.durationMinutes - b.durationMinutes || a.departsAt.localeCompare(b.departsAt),
};

/**
 * The results of a search: the public page (`/[lang]/buscar`) and the portal one
 * (`/portal/search`, in Spanish and inside the portal layout) show the same thing. `base` is the
 * page the filters and links point back to; `embedded` drops the navy band of the public site.
 */
export async function SearchResults({
  searchParams,
  locale,
  base,
  embedded = false,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  locale: Locale;
  base: string;
  embedded?: boolean;
}) {
  const params = await searchParams;
  const t = MESSAGES[locale];
  const shared = sharedMessages(locale);
  const from = param(params.from);
  const to = param(params.to);
  const date = param(params.date);
  const mode = modeParam(param(params.mode));
  const slot = slotParam(param(params.slot));
  const serviceClass = classParam(param(params.class));
  const sort = sortParam(param(params.sort));
  const complete = from && to && date;
  const [result, journeys] = complete
    ? await Promise.all([searchDepartures(from, to, date, locale), searchJourneys(from, to, date)])
    : [null, [] as Journey[]];
  const all = result?.departures ?? [];
  // Nothing that day: say when the next departure is (ADR-156).
  const nextDate =
    complete && result?.departures && all.length === 0
      ? await searchNextDeparture(from, to, date)
      : null;
  // Registered accounts can ask to be told when a departure appears (ADR-177).
  const canFollow =
    complete && result?.departures && all.length === 0 ? await loadIsRegistered() : false;
  const first = all[0];
  const shown = all
    .filter(
      (d) =>
        (!mode || d.mode === mode) &&
        (!slot || slotOf(d) === slot) &&
        (!serviceClass || d.serviceClass === serviceClass),
    )
    .sort(SORTERS[sort]);
  // Every link keeps the search and the other filters; `null` removes one.
  const href = (changes: {
    mode?: TransportMode | null;
    slot?: Slot | null;
    class?: ServiceClass | null;
    sort?: Sort;
  }) => {
    const next = { mode, slot, class: serviceClass, sort, ...changes };
    const query = new URLSearchParams({ from, to, date });
    if (next.mode) query.set('mode', next.mode);
    if (next.slot) query.set('slot', next.slot);
    if (next.class) query.set('class', next.class);
    if (next.sort !== 'early') query.set('sort', next.sort);
    return `${base}?${query}`;
  };
  const modesPresent = TRANSPORT_MODES.filter((m) => all.some((d) => d.mode === m));
  const classesPresent = SERVICE_CLASSES.filter((c) => all.some((d) => d.serviceClass === c));
  const filtered = mode !== null || slot !== null || serviceClass !== null;
  const slotLabels: Record<Slot, string> = {
    dawn: t.results.slotDawn,
    morning: t.results.slotMorning,
    afternoon: t.results.slotAfternoon,
    night: t.results.slotNight,
  };
  const sortLabels: Record<Sort, string> = {
    early: t.results.sortEarly,
    price: t.results.sortPrice,
    fast: t.results.sortFast,
  };

  return (
    <>
      {embedded ? (
        <SearchForm from={from} to={to} date={date || undefined} locale={locale} action={base} />
      ) : (
        <section className="bg-navy py-8">
          <div className="container">
            <SearchForm
              from={from}
              to={to}
              date={date || undefined}
              locale={locale}
              action={base}
            />
          </div>
        </section>
      )}
      <div className={embedded ? 'flex flex-col gap-6' : 'container flex flex-col gap-6 py-8'}>
        {!complete ? (
          <>
            <h1 className="sr-only">{t.meta.search}</h1>
            <Alert>{t.results.choose}</Alert>
          </>
        ) : result?.error ? (
          <Alert variant="destructive">{result.error}</Alert>
        ) : (
          <>
            <div className="flex flex-col gap-1">
              <h1 className="text-3xl font-bold tracking-tight text-navy dark:text-foreground">
                {t.results.title}
              </h1>
              <p className="text-sm text-muted-foreground">
                {first ? `${first.from.city} → ${first.to.city} · ` : ''}
                {longDate(date, locale)} ·{' '}
                <Link
                  href={`${base}?${new URLSearchParams({
                    from: to,
                    to: from,
                    date,
                    ...(mode ? { mode } : {}),
                  })}`}
                  className="font-medium text-primary underline-offset-2 hover:underline"
                >
                  {t.results.returnTrip}
                </Link>
                {' · '}
                <Link
                  href={`${
                    embedded ? '/portal/search/plan' : `/${localeSegment(locale)}/buscar/plan`
                  }?${new URLSearchParams({ from, to, date })}`}
                  className="font-medium text-primary underline-offset-2 hover:underline"
                >
                  {t.plan.open}
                </Link>
              </p>
            </div>
            <div className="grid gap-6 lg:grid-cols-[16rem_1fr] lg:items-start">
              <aside
                aria-label={t.results.filters}
                className="flex flex-col gap-5 rounded-xl border bg-card p-4 lg:sticky lg:top-20"
              >
                <h2 className="flex items-center gap-2 font-semibold">
                  <SlidersHorizontal className="h-4 w-4" />
                  {t.results.filters}
                </h2>
                <FilterGroup label={t.results.timeOfDay}>
                  <Chip href={href({ slot: null })} active={slot === null}>
                    {t.results.slotAll}
                  </Chip>
                  {SLOTS.map((s) => (
                    <Chip key={s} href={href({ slot: s })} active={slot === s}>
                      {slotLabels[s]}
                    </Chip>
                  ))}
                </FilterGroup>
                {classesPresent.length > 1 || serviceClass ? (
                  <FilterGroup label={t.results.serviceType}>
                    <Chip href={href({ class: null })} active={serviceClass === null}>
                      {t.results.slotAll}
                    </Chip>
                    {classesPresent.map((c) => (
                      <Chip key={c} href={href({ class: c })} active={serviceClass === c}>
                        {shared.serviceClass[c]}
                      </Chip>
                    ))}
                  </FilterGroup>
                ) : null}
                {modesPresent.length > 1 || mode ? (
                  <FilterGroup label={t.results.modes}>
                    <Chip href={href({ mode: null })} active={mode === null}>
                      {t.results.allModes}
                    </Chip>
                    {modesPresent.map((m) => (
                      <Chip key={m} href={href({ mode: m })} active={mode === m}>
                        {shared.transportMode[m]}
                      </Chip>
                    ))}
                  </FilterGroup>
                ) : null}
                {filtered ? (
                  <Link
                    href={href({ mode: null, slot: null, class: null })}
                    className="text-sm font-medium text-primary underline-offset-2 hover:underline"
                  >
                    {t.results.clearFilters}
                  </Link>
                ) : null}
              </aside>
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-muted-foreground">{t.results.found(shown.length)}</p>
                  <nav aria-label={t.results.sortBy} className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-muted-foreground">{t.results.sortBy}</span>
                    {SORTS.map((s) => (
                      <Chip key={s} href={href({ sort: s })} active={sort === s}>
                        {sortLabels[s]}
                      </Chip>
                    ))}
                  </nav>
                </div>
                {shown.length === 0 ? (
                  <Alert className="flex flex-col items-start gap-2">
                    <span>{all.length === 0 ? t.results.none : t.results.noMatch}</span>
                    {nextDate ? (
                      <span className="flex flex-wrap items-center gap-3">
                        {t.results.nextDay(longDate(nextDate, locale))}
                        <Link
                          href={`${base}?${new URLSearchParams({ from, to, date: nextDate })}`}
                          className="font-medium underline"
                        >
                          {t.results.seeNextDay}
                        </Link>
                      </span>
                    ) : null}
                    {canFollow ? (
                      <ActionForm
                        action={followSearch}
                        hidden={{
                          lang: localeSegment(locale),
                          fromStopId: from,
                          toStopId: to,
                          date,
                        }}
                        className="items-start"
                      >
                        <SubmitButton variant="outline">{t.results.follow}</SubmitButton>
                      </ActionForm>
                    ) : null}
                  </Alert>
                ) : (
                  <ul className="flex flex-col gap-4">
                    {shown.map((departure) => (
                      <DepartureCard
                        bookBase={
                          embedded ? '/portal/search/book' : `/${localeSegment(locale)}/reservar`
                        }
                        key={`${departure.scheduleId}:${departure.serviceDate}`}
                        departure={departure}
                        locale={locale}
                      />
                    ))}
                  </ul>
                )}
                {journeys.length > 0 ? (
                  <section aria-labelledby="journeys-title" className="flex flex-col gap-3 pt-4">
                    <div>
                      <h2
                        id="journeys-title"
                        className="text-xl font-bold text-navy dark:text-foreground"
                      >
                        {t.results.journeysTitle}
                      </h2>
                      <p className="text-sm text-muted-foreground">{t.results.journeysIntro}</p>
                    </div>
                    <Alert>{t.results.journeysNotice}</Alert>
                    <ul className="flex flex-col gap-4">
                      {journeys.map((journey) => (
                        <JourneyCard
                          key={journey.id}
                          journey={journey}
                          locale={locale}
                          bookBase={
                            embedded ? '/portal/search/book' : `/${localeSegment(locale)}/reservar`
                          }
                        />
                      ))}
                    </ul>
                  </section>
                ) : null}
                <p className="text-xs text-muted-foreground">{t.results.footnote}</p>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}

export function FilterGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm text-muted-foreground">{label}</h3>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

/** Links, not buttons: each filter is a shareable URL and works without JavaScript. */
export function Chip({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? 'true' : undefined}
      className={cn(
        'rounded-full border px-3 py-1 text-sm transition-colors',
        active
          ? 'border-primary bg-primary text-primary-foreground'
          : 'bg-card text-foreground hover:bg-muted',
      )}
    >
      {children}
    </Link>
  );
}

async function DepartureCard({
  departure,
  locale,
  bookBase,
}: {
  departure: Departure;
  locale: Locale;
  /** The booking page: the public `/es/reservar`, or `/portal/search/book` inside the portal. */
  bookBase: string;
}) {
  const t = MESSAGES[locale];
  const shared = sharedMessages(locale);
  const extraDays = daysBetween(departure.departsAt, departure.arrivesAt);
  const operator = departure.operator.tradeName ?? departure.operator.legalName;
  const frequency = departure.headwayMinutes !== null;
  // On a frequency service the card shows the unit that leaves next, not the day's first one.
  const nextUnit =
    frequency && departure.lastDepartsAt
      ? nextFrequencyUnit(departure.departsAt, departure.lastDepartsAt, departure.headwayMinutes!)
      : null;
  return (
    <li className="grid overflow-hidden rounded-xl border bg-card transition-shadow hover:shadow-md sm:grid-cols-[1fr_14rem]">
      <div className="flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <OrganizationLogo
            name={operator}
            type={departure.operator.type}
            logoUrl={departure.operator.brandLogoUrl}
            className="h-8 w-8 rounded-md"
          />
          <p className="font-medium">{operator}</p>
          <Badge variant="outline">{shared.serviceClass[departure.serviceClass]}</Badge>
          <Badge variant="secondary">{shared.transportMode[departure.mode]}</Badge>
          {departure.operator.rating?.average ? (
            <Link
              href={`/${localeSegment(locale)}/lineas/${departure.operator.id}`}
              className="text-sm text-muted-foreground underline-offset-2 hover:underline"
              aria-label={t.lineReviews.see}
            >
              ★ {departure.operator.rating.average.toFixed(1)} ({departure.operator.rating.count})
            </Link>
          ) : null}
          <ReliabilityBadge
            reliability={departure.operator.reliability}
            t={t.catalog.reliability}
          />
        </div>
        {departure.amenities.length ? (
          <p className="text-xs text-muted-foreground">
            {departure.amenities.map((a) => shared.vehicleAmenity[a]).join(' · ')}
          </p>
        ) : null}
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-1">
          <time
            dateTime={nextUnit ?? departure.departsAt}
            className="text-2xl font-bold tabular-nums text-navy dark:text-foreground"
          >
            {localTime(nextUnit ?? departure.departsAt)}
          </time>
          <div className="flex items-center gap-2" aria-hidden>
            <span className="h-2 w-2 rounded-full bg-primary" />
            <span className="h-px flex-1 border-t border-dashed" />
            <span className="h-2 w-2 rounded-full bg-teal" />
          </div>
          <time
            dateTime={frequency ? (departure.lastDepartsAt ?? undefined) : departure.arrivesAt}
            className="text-right text-2xl font-bold tabular-nums text-navy dark:text-foreground"
          >
            {frequency && departure.lastDepartsAt
              ? localTime(departure.lastDepartsAt)
              : localTime(departure.arrivesAt)}
            {!frequency && extraDays ? (
              <span className="text-sm font-normal text-muted-foreground">
                {t.results.dayOffset(extraDays)}
              </span>
            ) : null}
          </time>
          <p className="text-sm text-muted-foreground">{departure.from.name}</p>
          <p className="hidden text-center text-xs text-muted-foreground sm:block">
            {frequency
              ? t.results.frequency(departure.headwayMinutes!)
              : `${formatDuration(departure.durationMinutes)} · ${t.results.route(departure.route.name)}`}
          </p>
          <p className="text-right text-sm text-muted-foreground">{departure.to.name}</p>
          <p className="col-span-3 text-center text-xs text-muted-foreground sm:hidden">
            {frequency
              ? t.results.frequency(departure.headwayMinutes!)
              : `${formatDuration(departure.durationMinutes)} · ${t.results.route(departure.route.name)}`}
          </p>
        </div>
        {departure.fillToDepart ? (
          <p className="text-sm font-medium text-primary">
            {t.results.fillToDepart(
              departure.fillToDepart.missing,
              departure.fillToDepart.minPassengers,
            )}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <CalendarDays className="h-4 w-4" />
            {longDate(departure.departsAt.slice(0, 10), locale)}
            {nextUnit ? ` · ${t.results.nextUnit(localTime(nextUnit))}` : ''}
          </span>
          <span className="flex items-center gap-1.5">
            <Users className="h-4 w-4" />
            {frequency
              ? t.results.openTicket
              : t.results.seatsFree(departure.seatsAvailable, departure.seats)}
          </span>
          {departure.liveMap === 'public' ? (
            <Link
              href={`/${localeSegment(locale)}/ruta/${departure.route.id}`}
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              {t.liveMap.viewCars}
            </Link>
          ) : null}
        </div>
        {departure.delayMinutes ? (
          <p role="status" className="text-sm font-medium text-amber-700 dark:text-amber-400">
            {t.results.delayedBy(departure.delayMinutes)}
          </p>
        ) : null}
        {departure.serviceNotice ? (
          <p role="status" className="text-sm font-medium text-destructive">
            {t.results.noService(departure.serviceNotice.reason)}
          </p>
        ) : departure.operationalStatus === 'vehicle_unavailable' ? (
          <p role="status" className="text-sm font-medium text-destructive">
            La unidad asignada no está disponible. Esta salida no acepta reservas.
          </p>
        ) : departure.operationalStatus === 'pending' ? (
          <p role="status" className="text-sm font-medium text-amber-700 dark:text-amber-400">
            Pendiente de confirmación del transportista.
          </p>
        ) : null}
      </div>
      <div className="flex flex-col items-center justify-center gap-2 border-t bg-muted/40 p-5 text-center sm:border-t-0 sm:border-l">
        {departure.fare ? (
          <>
            <p className="text-sm text-muted-foreground">{t.results.perPassenger}</p>
            <p className="text-2xl font-bold text-navy dark:text-foreground">
              {formatMoney(departure.fare.amount, departure.fare.currency, locale)}
            </p>
            {Number(departure.serviceFeeRate) > 0 ? (
              <p className="text-xs text-muted-foreground">
                {t.results.serviceFee(Number(departure.serviceFeeRate).toLocaleString(locale))}
              </p>
            ) : null}
            {departure.officialFare ? (
              <p className="text-xs text-muted-foreground">
                {t.results.officialFare(formatMoney(departure.officialFare, 'USD', locale))}
              </p>
            ) : null}
            {departure.aboveOfficialFare ? (
              <p className="text-xs font-medium text-destructive">{t.results.aboveOfficial}</p>
            ) : null}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{t.results.priceAtCounter}</p>
        )}
        {departure.serviceNotice || departure.operationalStatus !== 'confirmed' ? null : (
          <Link
            href={`${bookBase}?${new URLSearchParams({
              scheduleId: departure.scheduleId,
              date: departure.serviceDate,
              from: departure.from.id,
              to: departure.to.id,
            })}`}
            className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {t.results.reserve}
            <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </div>
    </li>
  );
}

/** Two or three ordinary departures joined at stops; each leg is bought on its own (ADR-141). */
async function JourneyCard({
  journey,
  locale,
  bookBase,
}: {
  journey: Journey;
  locale: Locale;
  /** Each confirmed leg is booked independently; journeys are not a protected combined ticket. */
  bookBase: string;
}) {
  const t = MESSAGES[locale];
  const shared = sharedMessages(locale);
  const currency = journey.legs[0]?.fare?.currency;
  const total =
    currency && journey.legs.every((leg) => leg.fare?.currency === currency)
      ? journey.legs.reduce((sum, leg) => sum + Number(leg.fare?.amount), 0)
      : null;
  return (
    <li className="flex flex-col gap-3 rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {t.results.journeyTotal(formatDuration(journey.totalMinutes))}
          {journey.sameOperator ? ` · ${t.results.journeySameOperator}` : ''}
        </p>
        {total !== null && currency ? (
          <p className="text-lg font-bold text-navy dark:text-foreground">
            {formatMoney(String(total), currency, locale)}{' '}
            <span className="text-xs font-normal text-muted-foreground">
              {t.results.journeyFaresTotal}
            </span>
          </p>
        ) : null}
      </div>
      <ol className="flex flex-col gap-2">
        {journey.legs.map((leg, index) => (
          <li key={leg.scheduleId} className="flex flex-col gap-1 rounded-lg bg-muted/40 p-3">
            <p className="text-xs font-medium text-muted-foreground">
              {t.results.journeyLeg(index + 1)} · {leg.operator.tradeName ?? leg.operator.legalName}{' '}
              · {shared.transportMode[leg.mode]}
            </p>
            <p className="text-sm">
              <time dateTime={leg.departsAt} className="font-bold tabular-nums">
                {localTime(leg.departsAt)}
              </time>{' '}
              {leg.from.name} →{' '}
              <time dateTime={leg.arrivesAt} className="font-bold tabular-nums">
                {localTime(leg.arrivesAt)}
              </time>{' '}
              {leg.to.name}
            </p>
            <p
              className={
                leg.operationalStatus === 'confirmed'
                  ? 'text-xs text-green-700 dark:text-green-400'
                  : 'text-xs text-amber-700 dark:text-amber-400'
              }
            >
              {leg.operationalStatus === 'confirmed'
                ? 'Salida confirmada'
                : leg.operationalStatus === 'vehicle_unavailable'
                  ? 'Unidad no disponible'
                  : 'Pendiente de confirmación'}
            </p>
            {journey.changes[index] ? (
              <p className="text-xs text-muted-foreground">
                {t.results.journeyChange(
                  journey.changes[index].at.name,
                  formatDuration(journey.changes[index].waitMinutes),
                )}
              </p>
            ) : null}
            {journey.changes[index] && journey.changes[index].walkMeters > 0 ? (
              <p className="text-xs font-medium text-muted-foreground">
                {t.results.journeyWalk(
                  round10(journey.changes[index].walkMeters),
                  journey.changes[index].to.name,
                )}
              </p>
            ) : null}
            {!leg.serviceNotice && leg.operationalStatus === 'confirmed' ? (
              <Link
                href={`${bookBase}?${new URLSearchParams({
                  scheduleId: leg.scheduleId,
                  date: leg.serviceDate,
                  from: leg.from.id,
                  to: leg.to.id,
                })}`}
                className="inline-flex h-9 w-fit items-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
              >
                {t.results.reserve}
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : null}
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">
        Cada tramo se reserva y paga por separado. VTP no garantiza el transbordo entre operadores.
      </p>
    </li>
  );
}

/** Walks are straight-line estimates: show them to the nearest 10 m. */
const round10 = (meters: number) => Math.max(10, Math.round(meters / 10) * 10);
