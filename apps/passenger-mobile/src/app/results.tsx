import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Hero,
  Row,
  Screen,
  Segmented,
  useApi,
  useColors,
} from '@vtp/mobile-core';
import {
  daysBetween,
  formatDuration,
  formatMoney,
  localTime,
  longDate,
  TRANSPORT_MODES,
  type Departure,
  type TransportMode,
} from '@vtp/shared-types';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, RefreshControl, Text } from 'react-native';
import { useRateText } from '@/components/price-breakdown';
import { LoadError } from '@/components/load-error';
import { useT } from '@/i18n/use-t';
import { useSearch } from '@/lib/search-context';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

export default function Results() {
  const { from, to, date, scope, setScope } = useSearch();
  const colors = useColors();
  const { t, shared, locale } = useT();
  const [mode, setMode] = useState<TransportMode | 'all'>('all');
  const query =
    from && to
      ? `/search/departures?${new URLSearchParams({ from: from.id, to: to.id, date })}`
      : null;
  const departures = useApi<Departure[]>(query, { auth: false });
  useRefreshOnFocus(departures.reload);
  if (!from || !to) return <Redirect href="/" />;
  // Filtered here: one request gives every scope and mode, and the count of each. The home asks
  // for long trips or the short buses of the zone; the other kind is offered, never hidden.
  const ofScope = departures.data?.filter((d) => d.scope === scope);
  const otherScope = scope === 'interurban' ? 'suburban' : 'interurban';
  const others = departures.data?.filter((d) => d.scope === otherScope).length ?? 0;
  const count = (value: TransportMode | 'all') =>
    ofScope?.filter((d) => value === 'all' || d.mode === value).length ?? 0;
  // Only the modes this search has; no chips at all for a single mode.
  const present = TRANSPORT_MODES.filter((value) => count(value) > 0);
  // A refresh can leave the chosen mode without departures: fall back to all of them.
  const selected = mode !== 'all' && present.includes(mode) ? mode : 'all';
  const shown = ofScope?.filter((d) => selected === 'all' || d.mode === selected);
  const modeOptions = (['all', ...present] as const).map((value) => ({
    value,
    label: `${value === 'all' ? t.results.allModes : shared.transportMode[value]} (${count(value)})`,
  }));

  return (
    <Screen
      refreshControl={
        <RefreshControl
          refreshing={departures.loading}
          onRefresh={() => void departures.reload()}
        />
      }
    >
      <Hero
        title={`${from.city} → ${to.city}`}
        subtitle={`${longDate(date, locale)} · ${t.results.venezuelanTime}`}
      />
      {departures.error ? (
        <LoadError loading={departures.loading} onRetry={departures.reload}>
          {departures.error.code === 'VALIDATION_FAILED'
            ? t.results.dateRange
            : departures.error.userMessage}
        </LoadError>
      ) : null}
      {departures.loading && !departures.data ? <ActivityIndicator color={colors.text} /> : null}
      {departures.data && ofScope?.length === 0 && others > 0 ? (
        <Banner tone="info">{t.results.otherScope(others)}</Banner>
      ) : null}
      {departures.data && ofScope?.length === 0 && others > 0 ? (
        <Button
          variant="secondary"
          title={t.results.otherScopeButton}
          onPress={() => setScope(otherScope)}
        />
      ) : null}
      {present.length > 1 ? (
        <Segmented
          label={t.results.modes}
          options={modeOptions}
          value={selected}
          onChange={setMode}
        />
      ) : null}
      {shown?.length === 0 && others === 0 ? <Banner tone="info">{t.results.none}</Banner> : null}
      {shown?.map((departure) => (
        <DepartureCard
          key={`${departure.scheduleId}:${departure.serviceDate}`}
          departure={departure}
        />
      ))}
    </Screen>
  );
}

function DepartureCard({ departure }: { departure: Departure }) {
  const colors = useColors();
  const { t, shared, locale } = useT();
  const rateText = useRateText();
  const extraDays = daysBetween(departure.departsAt, departure.arrivesAt);
  return (
    <Card>
      {departure.headwayMinutes && departure.lastDepartsAt ? (
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>
          {t.results.frequency(
            departure.headwayMinutes,
            localTime(departure.departsAt),
            localTime(departure.lastDepartsAt),
          )}
        </Text>
      ) : (
        <Row>
          <Text style={{ color: colors.text, fontSize: 22, fontWeight: '700' }}>
            {localTime(departure.departsAt)}
          </Text>
          <Body muted>
            → {localTime(departure.arrivesAt)}
            {extraDays ? t.dayOffset(extraDays) : ''} · {formatDuration(departure.durationMinutes)}
          </Body>
        </Row>
      )}
      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>
        {departure.operator.tradeName ?? departure.operator.legalName}
        {departure.operator.rating?.average
          ? `  ${t.reviews.average(departure.operator.rating.average.toFixed(1), departure.operator.rating.count)}`
          : ''}
      </Text>
      {departure.serviceNotice ? (
        <Banner tone="warning">{t.trip.noService(departure.serviceNotice.reason)}</Banner>
      ) : null}
      <Row>
        <Badge label={shared.transportMode[departure.mode]} />
        <Badge label={shared.serviceClass[departure.serviceClass]} />
        {departure.headwayMinutes ? (
          <Body muted>{formatDuration(departure.durationMinutes)}</Body>
        ) : (
          <Body muted>{t.results.seatsFree(departure.seatsAvailable, departure.seats)}</Body>
        )}
      </Row>
      <Body muted>
        {departure.from.name} → {departure.to.name}
      </Body>
      <Text style={{ color: colors.primary, fontSize: 22, fontWeight: '700' }}>
        {departure.fare
          ? formatMoney(departure.fare.amount, departure.fare.currency, locale)
          : t.results.priceAtCounter}
      </Text>
      {departure.fare && Number(departure.serviceFeeRate) > 0 ? (
        <Body muted>{t.fees.plus(rateText(departure.serviceFeeRate))}</Body>
      ) : null}
      {departure.officialFare ? (
        <Body muted>
          {t.results.officialFare(formatMoney(departure.officialFare, 'USD', locale))}
        </Body>
      ) : null}
      {departure.aboveOfficialFare ? (
        <Banner tone="warning">{t.results.aboveOfficial}</Banner>
      ) : null}
      {departure.liveMap === 'public' ? (
        <Button
          variant="link"
          title={t.liveMap.viewRoute}
          onPress={() =>
            router.push({ pathname: '/route-live', params: { routeId: departure.route.id } })
          }
        />
      ) : null}
      {departure.fare && departure.seatsAvailable > 0 ? (
        <Button
          title={departure.headwayMinutes ? t.results.buyTickets : t.results.chooseSeats}
          onPress={() =>
            router.push({
              pathname: '/trip',
              params: { scheduleId: departure.scheduleId, serviceDate: departure.serviceDate },
            })
          }
        />
      ) : null}
    </Card>
  );
}
