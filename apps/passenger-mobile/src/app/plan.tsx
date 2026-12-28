import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  EmptyState,
  PageTitle,
  Screen,
  Segmented,
  SkeletonList,
  Subheading,
  useApi,
} from '@vtp/mobile-core';
import {
  formatDuration,
  formatMoney,
  localTime,
  longDate,
  PLAN_SORTS,
  sortPlans,
  type PlanBadge,
  type PlanSort,
  type PlanRideFilter,
  type PlanRideLeg,
  type TripPlan,
} from '@vtp/shared-types';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { RefreshControl } from 'react-native';
import { LoadError } from '@/components/load-error';
import { useT } from '@/i18n/use-t';
import { useSearch } from '@/lib/search-context';

/** The ways to make the trip: buses alone, or a taxi or moto to the terminal and then the bus (ADR-324). */
export default function Plan() {
  const { from, to, date } = useSearch();
  const { t, locale } = useT();
  const [sort, setSort] = useState<PlanSort>('arrival');
  const [rides, setRides] = useState<PlanRideFilter>('all');
  const query =
    from && to
      ? `/search/plans?${new URLSearchParams({ from: from.id, to: to.id, date, rides })}`
      : null;
  const plans = useApi<TripPlan[]>(query, { auth: false });
  if (!from || !to) return <Redirect href="/" />;
  const sorts: Record<PlanSort, string> = {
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
  const shown = plans.data ? sortPlans(plans.data, sort) : undefined;
  return (
    <Screen
      refreshControl={
        <RefreshControl refreshing={plans.loading} onRefresh={() => void plans.reload()} />
      }
    >
      <PageTitle
        title={`${from.city} → ${to.city}`}
        subtitle={`${longDate(date, locale)} · ${t.plan.intro}`}
      />
      <Segmented
        label={t.plan.sortBy}
        options={PLAN_SORTS.map((value) => ({ value, label: sorts[value] }))}
        value={sort}
        onChange={setSort}
      />
      <Segmented
        label={t.plan.rides}
        options={(['all', 'car', 'motorcycle', 'none'] as const).map((value) => ({
          value,
          label: ridesLabels[value],
        }))}
        value={rides}
        onChange={setRides}
      />
      <Banner tone="info">{t.plan.notice}</Banner>
      {plans.error ? (
        <LoadError loading={plans.loading} onRetry={plans.reload}>
          {t.plan.error}
        </LoadError>
      ) : null}
      {plans.loading && !plans.data ? <SkeletonList /> : null}
      {shown?.length === 0 ? <EmptyState icon="bus-outline" title={t.plan.none} /> : null}
      {shown?.map((plan) => (
        <PlanCard key={plan.id} plan={plan} />
      ))}
    </Screen>
  );
}

function PlanCard({ plan }: { plan: TripPlan }) {
  const { t, shared, locale } = useT();
  const badges: Record<PlanBadge, string> = {
    fastest: t.plan.badgeFastest,
    cheapest: t.plan.badgeCheapest,
    fewest_changes: t.plan.badgeFewest,
  };
  const price = plan.price
    ? plan.price.min === plan.price.max
      ? formatMoney(plan.price.min, plan.price.currency, locale)
      : `${formatMoney(plan.price.min, plan.price.currency, locale)} – ${formatMoney(plan.price.max, plan.price.currency, locale)}`
    : t.plan.priceUnknown;
  return (
    <Card>
      {plan.badges.length ? (
        <Body>
          {plan.badges.map((badge) => (
            <Badge key={badge} label={badges[badge]} tone="success" />
          ))}
        </Body>
      ) : null}
      <Subheading>{`${formatDuration(plan.totalMinutes)} · ${price}`}</Subheading>
      <Body muted>
        {t.plan.setOut(localTime(plan.departsAt))} · {t.plan.arrive(localTime(plan.arrivesAt))} ·{' '}
        {plan.changes === 0 ? t.plan.noChanges : t.plan.changes(plan.changes)}
      </Body>
      {plan.tight ? <Banner tone="warning">{t.plan.tight}</Banner> : null}
      {plan.legs.map((leg, index) =>
        leg.kind === 'ride' ? (
          <RideLeg key={`ride-${index}`} leg={leg} afterBus={index > 0} />
        ) : (
          <Card key={`${leg.departure.scheduleId}:${leg.departure.serviceDate}`}>
            <Body>
              {t.plan.busLeg(
                shared.transportMode[leg.departure.mode],
                leg.departure.operator.tradeName ?? leg.departure.operator.legalName,
              )}
            </Body>
            <Body>
              {localTime(leg.departure.departsAt)} {leg.departure.from.name} →{' '}
              {localTime(leg.departure.arrivesAt)} {leg.departure.to.name}
            </Body>
            <Body muted>
              {leg.departure.fare
                ? `${formatMoney(leg.departure.fare.amount, leg.departure.fare.currency, locale)} · `
                : ''}
              {t.plan.seats(leg.departure.seatsAvailable)}
            </Body>
            <Button
              variant="secondary"
              title={t.plan.chooseSeats}
              onPress={() =>
                router.push({
                  pathname: '/trip',
                  params: {
                    scheduleId: leg.departure.scheduleId,
                    serviceDate: leg.departure.serviceDate,
                  },
                })
              }
            />
          </Card>
        ),
      )}
    </Card>
  );
}

function RideLeg({ leg, afterBus }: { leg: PlanRideLeg; afterBus: boolean }) {
  const { t, shared, locale } = useT();
  const vehicle = shared.transportMode[leg.mode];
  const fare =
    leg.minFare === leg.maxFare
      ? formatMoney(leg.minFare, leg.currency, locale)
      : `${formatMoney(leg.minFare, leg.currency, locale)} – ${formatMoney(leg.maxFare, leg.currency, locale)}`;
  return (
    <Card>
      <Body>{t.plan.rideLeg(vehicle, leg.from.name, leg.to.name)}</Body>
      {afterBus ? <Body muted>{t.plan.rideOnArrival}</Body> : null}
      <Body muted>
        {t.plan.rideEstimate(formatDuration(leg.minutes))} · {t.plan.rideFare(fare)}
      </Body>
      <Button
        variant="secondary"
        title={t.plan.rideAsk(vehicle)}
        onPress={() =>
          router.push({
            pathname: '/taxi',
            params: {
              kind: 'stretch',
              from: leg.from.id,
              to: leg.to.id,
              mode: leg.mode,
              ...(leg.zoneId ? { zone: leg.zoneId } : {}),
            },
          })
        }
      />
    </Card>
  );
}
