import {
  formatDuration,
  formatMoney,
  localTime,
  localeSegment,
  longDate,
  PLAN_SORTS,
  PLAN_RIDE_FILTERS,
  sharedMessages,
  sortPlans,
  type Currency,
  type Locale,
  type PlanBadge,
  type PlanRideFilter,
  type PlanRideLeg,
  type PlanSort,
  type TripPlan,
} from '@vtp/shared-types';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { Chip, FilterGroup } from '@/components/search/search-results';
import { SearchForm } from '@/components/search/search-form';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { MESSAGES } from '@/i18n/messages';
import { searchPlans } from '@/lib/server/network';

const param = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '');
const sortParam = (value: string): PlanSort =>
  (PLAN_SORTS as readonly string[]).includes(value) ? (value as PlanSort) : 'arrival';
const ridesParam = (value: string): PlanRideFilter =>
  (PLAN_RIDE_FILTERS as readonly string[]).includes(value) ? (value as PlanRideFilter) : 'all';

/**
 * The ways to make a trip: buses alone, with changes, or a taxi or moto to a terminal and then the
 * bus (ADR-324). Every filter is a link, so the page is shareable and works without JavaScript.
 */
export async function PlanResults({
  searchParams,
  locale,
  portal = false,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  locale: Locale;
  /** Keep planning and the next booking step inside the signed-in portal. */
  portal?: boolean;
}) {
  const params = await searchParams;
  const t = MESSAGES[locale];
  const from = param(params.from);
  const to = param(params.to);
  const date = param(params.date);
  const sort = sortParam(param(params.sort));
  const rides = ridesParam(param(params.rides));
  const complete = from && to && date && from !== to;
  const plans = complete ? sortPlans(await searchPlans(from, to, date, rides), sort) : [];
  const base = portal ? '/portal/search/plan' : `/${localeSegment(locale)}/buscar/plan`;
  const searchBase = portal ? '/portal/search' : `/${localeSegment(locale)}/buscar`;
  const href = (changes: { sort?: PlanSort; rides?: PlanRideFilter }) => {
    const next = { sort, rides, ...changes };
    const query = new URLSearchParams({ from, to, date });
    if (next.sort !== 'arrival') query.set('sort', next.sort);
    if (next.rides !== 'all') query.set('rides', next.rides);
    return `${base}?${query}`;
  };
  const sortLabels: Record<PlanSort, string> = {
    arrival: t.plan.sortArrival,
    fastest: t.plan.badgeFastest,
    cheapest: t.plan.badgeCheapest,
    fewest_changes: t.plan.badgeFewest,
  };
  const ridesLabels: Record<PlanRideFilter, string> = {
    all: t.plan.ridesAll,
    car: t.plan.ridesCar,
    motorcycle: t.plan.ridesMotorcycle,
    none: t.plan.ridesNone,
  };
  return (
    <>
      {portal ? (
        <SearchForm
          from={from}
          to={to}
          date={date || undefined}
          locale={locale}
          action={searchBase}
        />
      ) : (
        <section className="bg-navy py-8">
          <div className="container">
            <SearchForm
              from={from}
              to={to}
              date={date || undefined}
              locale={locale}
              action={searchBase}
            />
          </div>
        </section>
      )}
      <div className={portal ? 'flex flex-col gap-6' : 'container flex flex-col gap-6 py-8'}>
        {!complete ? (
          <Alert>{t.results.choose}</Alert>
        ) : (
          <>
            <div className="flex flex-col gap-1">
              <h1 className="text-3xl font-bold tracking-tight text-navy dark:text-foreground">
                {t.plan.pageTitle}
              </h1>
              <p className="text-sm text-muted-foreground">
                {longDate(date, locale)} · {t.plan.intro} ·{' '}
                <Link
                  href={`${searchBase}?${new URLSearchParams({ from, to, date })}`}
                  className="font-medium text-primary underline-offset-2 hover:underline"
                >
                  {t.plan.back}
                </Link>
              </p>
            </div>
            <div className="flex flex-wrap gap-6">
              <FilterGroup label={t.plan.sortBy}>
                {PLAN_SORTS.map((s) => (
                  <Chip key={s} href={href({ sort: s })} active={sort === s}>
                    {sortLabels[s]}
                  </Chip>
                ))}
              </FilterGroup>
              <FilterGroup label={t.plan.rides}>
                {PLAN_RIDE_FILTERS.map((r) => (
                  <Chip key={r} href={href({ rides: r })} active={rides === r}>
                    {ridesLabels[r]}
                  </Chip>
                ))}
              </FilterGroup>
            </div>
            <Alert>{t.plan.notice}</Alert>
            {plans.length === 0 ? (
              <Alert>{t.plan.none}</Alert>
            ) : (
              <ul className="flex flex-col gap-4">
                {plans.map((plan) => (
                  <PlanCard key={plan.id} plan={plan} locale={locale} portal={portal} />
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </>
  );
}

function PlanCard({
  plan,
  locale,
  portal,
}: {
  plan: TripPlan;
  locale: Locale;
  portal: boolean;
}) {
  const t = MESSAGES[locale];
  const badges: Record<PlanBadge, string> = {
    fastest: t.plan.badgeFastest,
    cheapest: t.plan.badgeCheapest,
    fewest_changes: t.plan.badgeFewest,
  };
  const money = (min: string, max: string, currency: Currency) =>
    min === max
      ? formatMoney(min, currency, locale)
      : `${formatMoney(min, currency, locale)} – ${formatMoney(max, currency, locale)}`;
  return (
    <li className="flex flex-col gap-3 rounded-xl border bg-card p-5">
      {plan.badges.length ? (
        <div className="flex flex-wrap gap-2">
          {plan.badges.map((badge) => (
            <Badge key={badge}>{badges[badge]}</Badge>
          ))}
        </div>
      ) : null}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-lg font-bold text-navy dark:text-foreground">
          {t.plan.total(formatDuration(plan.totalMinutes))}
        </p>
        <p className="text-lg font-bold text-navy dark:text-foreground">
          {plan.price
            ? money(plan.price.min, plan.price.max, plan.price.currency)
            : t.plan.priceUnknown}
        </p>
      </div>
      <p className="text-sm text-muted-foreground">
        {t.plan.setOut(localTime(plan.departsAt))} ·{' '}
        {t.plan.arrive(localTime(plan.arrivesAt))} ·{' '}
        {plan.changes === 0 ? t.plan.noChanges : t.plan.changes(plan.changes)}
      </p>
      {plan.tight ? <Alert>{t.plan.tight}</Alert> : null}
      <ol className="flex flex-col gap-2">
        {plan.legs.map((leg, index) =>
          leg.kind === 'ride' ? (
            <RideLeg
              key={`ride-${index}`}
              leg={leg}
              locale={locale}
              afterBus={index > 0}
              portal={portal}
            />
          ) : (
            <li
              key={`${leg.departure.scheduleId}:${leg.departure.serviceDate}`}
              className="flex flex-col gap-1 rounded-lg bg-muted/40 p-3"
            >
              <p className="text-xs font-medium text-muted-foreground">
                {t.plan.busLeg(
                  sharedMessages(locale).transportMode[leg.departure.mode],
                  leg.departure.operator.tradeName ?? leg.departure.operator.legalName,
                )}
              </p>
              <p className="text-sm">
                <time dateTime={leg.departure.departsAt} className="font-bold tabular-nums">
                  {localTime(leg.departure.departsAt)}
                </time>{' '}
                {leg.departure.from.name} →{' '}
                <time dateTime={leg.departure.arrivesAt} className="font-bold tabular-nums">
                  {localTime(leg.departure.arrivesAt)}
                </time>{' '}
                {leg.departure.to.name}
              </p>
              <p className="text-xs text-muted-foreground">
                {leg.departure.fare
                  ? `${formatMoney(
                      leg.departure.fare.amount,
                      leg.departure.fare.currency,
                      locale,
                    )} · `
                  : ''}
                {t.plan.seats(leg.departure.seatsAvailable)}
              </p>
              <p
                className={
                  leg.departure.operationalStatus === 'confirmed' && !leg.departure.serviceNotice
                    ? 'text-xs text-green-700 dark:text-green-400'
                    : 'text-xs text-amber-700 dark:text-amber-400'
                }
              >
                {leg.departure.serviceNotice
                  ? `Sin servicio: ${leg.departure.serviceNotice.reason}`
                  : leg.departure.operationalStatus === 'confirmed'
                    ? 'Salida confirmada'
                    : leg.departure.operationalStatus === 'vehicle_unavailable'
                      ? 'Unidad no disponible'
                      : 'Pendiente de confirmación'}
              </p>
              {leg.departure.serviceNotice ||
              leg.departure.operationalStatus !== 'confirmed' ? null : (
                <Link
                  href={`${
                    portal ? '/portal/search/book' : `/${localeSegment(locale)}/reservar`
                  }?${new URLSearchParams({
                    scheduleId: leg.departure.scheduleId,
                    date: leg.departure.serviceDate,
                    from: leg.departure.from.id,
                    to: leg.departure.to.id,
                  })}`}
                  className="inline-flex h-9 w-fit items-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  {t.plan.reserve}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              )}
            </li>
          ),
        )}
      </ol>
    </li>
  );
}

function RideLeg({
  leg,
  locale,
  afterBus,
  portal,
}: {
  leg: PlanRideLeg;
  locale: Locale;
  afterBus: boolean;
  portal: boolean;
}) {
  const t = MESSAGES[locale];
  const vehicle = sharedMessages(locale).transportMode[leg.mode];
  const fare =
    leg.minFare === leg.maxFare
      ? formatMoney(leg.minFare, leg.currency, locale)
      : `${formatMoney(leg.minFare, leg.currency, locale)} – ${formatMoney(
          leg.maxFare,
          leg.currency,
          locale,
        )}`;
  return (
    <li className="flex flex-col gap-1 rounded-lg bg-muted/40 p-3">
      <p className="text-sm font-medium">{t.plan.rideLeg(vehicle, leg.from.name, leg.to.name)}</p>
      {afterBus ? <p className="text-xs font-medium">{t.plan.rideOnArrival}</p> : null}
      <p className="text-xs text-muted-foreground">
        {t.plan.rideEstimate(formatDuration(leg.minutes))} · {t.plan.rideFare(fare)}
      </p>
      {leg.zoneId ? (
        <Link
          href={`${
            portal ? '/portal/taxi' : `/${localeSegment(locale)}/taxi/pedir`
          }?${new URLSearchParams({
            ...(portal ? { tipo: 'tramo', zona: leg.zoneId } : { zona: leg.zoneId }),
            desde: leg.from.id,
            hasta: leg.to.id,
          })}`}
          className="inline-flex h-9 w-fit items-center gap-2 rounded-md border bg-card px-3 text-sm font-medium transition-colors hover:bg-muted"
        >
          {t.plan.rideAsk(vehicle)}
          <ArrowRight className="h-4 w-4" />
        </Link>
      ) : null}
    </li>
  );
}
