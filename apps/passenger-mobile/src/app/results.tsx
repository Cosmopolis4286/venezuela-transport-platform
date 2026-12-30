import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  EmptyState,
  ListScreen,
  LoadError,
  PageTitle,
  Row,
  Segmented,
  SkeletonList,
  Text,
  spacing,
  useApi,
  useAuth,
  useColors,
  useToast,
  userMessage,
} from '@vtp/mobile-core';
import {
  daysBetween,
  formatDuration,
  formatMoney,
  localTime,
  longDate,
  SERVICE_CLASSES,
  TRANSPORT_MODES,
  type Departure,
  type Journey,
  type NextDeparture,
  type ServiceClass,
  type TransportMode,
} from '@vtp/shared-types';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Image, RefreshControl, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRateText } from '@/components/price-breakdown';
import { TripMap } from '@/components/trip-map';
import { useT } from '@/i18n/use-t';
import {
  DAY_SLOTS,
  SORTS,
  slotOfHour,
  sortDepartures,
  type DaySlot,
  type Sort,
} from '@/lib/results-view';
import { useSearch } from '@/lib/search-context';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';
import { RouteStatus } from '@/components/route-status';
import { useRouteLine } from '@/lib/use-route-line';

export default function Results() {
  const { from, to, date, setDate, scope, setScope } = useSearch();
  const { t, shared, locale } = useT();
  const [mode, setMode] = useState<TransportMode | 'all'>('all');
  const [slot, setSlot] = useState<DaySlot | 'all'>('all');
  const [serviceClass, setServiceClass] = useState<ServiceClass | 'all'>('all');
  const [sort, setSort] = useState<Sort>('early');
  const [showFilters, setShowFilters] = useState(false);
  const query =
    from && to
      ? `/search/departures?${new URLSearchParams({ from: from.id, to: to.id, date })}`
      : null;
  const departures = useApi<Departure[]>(query, { auth: false });
  // Nothing that day: ask for the next day with departures (ADR-156).
  const empty = departures.data?.length === 0;
  const next = useApi<NextDeparture>(
    empty && query ? query.replace('/search/departures', '/search/next-departure') : null,
    { auth: false },
  );
  // Trips with one change (ADR-141): an extra, never an error; a failure just hides them.
  const journeys = useApi<Journey[]>(
    query?.replace('/search/departures', '/search/journeys') ?? null,
    { auth: false },
  );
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
  const classesPresent = SERVICE_CLASSES.filter((c) => ofScope?.some((d) => d.serviceClass === c));
  const classSelected =
    serviceClass !== 'all' && classesPresent.includes(serviceClass) ? serviceClass : 'all';
  const shown = ofScope
    ? sortDepartures(
        ofScope.filter(
          (d) =>
            (selected === 'all' || d.mode === selected) &&
            (slot === 'all' || slotOfHour(Number(localTime(d.departsAt).slice(0, 2))) === slot) &&
            (classSelected === 'all' || d.serviceClass === classSelected),
        ),
        sort,
      )
    : undefined;
  const slotLabels: Record<DaySlot, string> = {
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
  const modeOptions = (['all', ...present] as const).map((value) => ({
    value,
    label: `${value === 'all' ? t.results.allModes : shared.transportMode[value]} (${count(value)})`,
  }));

  return (
    <ListScreen
      data={shown ?? []}
      keyExtractor={(departure) => `${departure.scheduleId}:${departure.serviceDate}`}
      renderItem={(departure) => <DepartureCard departure={departure} />}
      footer={
        journeys.data && journeys.data.length > 0 ? (
          <>
            <PageTitle title={t.results.journeysTitle} />
            <Banner tone="warning">{t.results.journeysNotice}</Banner>
            {journeys.data.map((journey) => (
              <JourneyCard key={journey.id} journey={journey} />
            ))}
          </>
        ) : undefined
      }
      refreshControl={
        <RefreshControl
          refreshing={departures.loading}
          onRefresh={() => void departures.reload()}
        />
      }
      header={
        <>
          <PageTitle
            title={`${from.city} → ${to.city}`}
            subtitle={`${longDate(date, locale)} · ${t.results.venezuelanTime}`}
          />
          <Button variant="secondary" title={t.plan.open} onPress={() => router.push('/plan')} />
          {departures.error ? (
            <LoadError loading={departures.loading} onRetry={departures.reload}>
              {departures.error.code === 'VALIDATION_FAILED'
                ? t.results.dateRange
                : departures.error.userMessage}
            </LoadError>
          ) : null}
          {departures.loading && !departures.data ? <SkeletonList /> : null}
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
          {ofScope && ofScope.length > 0 ? (
            <Button
              variant="outline"
              icon={showFilters ? 'chevron-up' : 'options-outline'}
              title={t.results.filters}
              onPress={() => setShowFilters((value) => !value)}
            />
          ) : null}
          {showFilters ? (
            <Card>
              {present.length > 1 ? (
                <Segmented
                  label={t.results.modes}
                  options={modeOptions}
                  value={selected}
                  onChange={setMode}
                />
              ) : null}
              {ofScope && ofScope.length > 0 ? (
                <>
                  <Segmented
                    label={t.results.timeOfDay}
                    options={[
                      { value: 'all' as const, label: t.results.slotAll },
                      ...DAY_SLOTS.map((value) => ({ value, label: slotLabels[value] })),
                    ]}
                    value={slot}
                    onChange={setSlot}
                  />
                  {classesPresent.length > 1 ? (
                    <Segmented
                      label={t.results.serviceType}
                      options={[
                        { value: 'all' as const, label: t.results.slotAll },
                        ...classesPresent.map((value) => ({
                          value,
                          label: shared.serviceClass[value],
                        })),
                      ]}
                      value={classSelected}
                      onChange={setServiceClass}
                    />
                  ) : null}
                  <Segmented
                    label={t.results.sortBy}
                    options={SORTS.map((value) => ({ value, label: sortLabels[value] }))}
                    value={sort}
                    onChange={setSort}
                  />
                </>
              ) : null}
            </Card>
          ) : null}
          {ofScope && ofScope.length > 0 ? (
            <Body muted>{t.results.found(shown?.length ?? 0)}</Body>
          ) : null}
          {shown?.length === 0 && ofScope && ofScope.length > 0 ? (
            <Banner tone="info">{t.results.noMatch}</Banner>
          ) : null}
          {shown?.length === 0 && others === 0 && ofScope?.length === 0 ? (
            <EmptyState icon="bus-outline" title={t.results.none} />
          ) : null}
          {empty ? <FollowSearch fromId={from.id} toId={to.id} date={date} /> : null}
          {empty && next.data?.date ? (
            <>
              <Body muted>{t.results.nextDay(longDate(next.data.date, locale))}</Body>
              <Button
                title={t.results.seeNextDay}
                variant="secondary"
                onPress={() => setDate(next.data!.date!)}
              />
            </>
          ) : null}
        </>
      }
    />
  );
}

/** "Avísame cuando haya salidas" on an empty search: registered passengers only (ADR-177). */
function FollowSearch({ fromId, toId, date }: { fromId: string; toId: string; date: string }) {
  const { api, state } = useAuth();
  const { t } = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  if (state.status !== 'signedIn' || state.user.guest) return null;
  const follow = async () => {
    setBusy(true);
    try {
      await api.request('/me/search-alerts', {
        method: 'POST',
        body: { fromStopId: fromId, toStopId: toId, date },
      });
      setDone(true);
      toast.show(t.results.followDone, 'success');
    } catch (e) {
      toast.show(userMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return done ? (
    <Banner tone="info">{t.results.followDone}</Banner>
  ) : (
    <Button title={t.results.follow} variant="secondary" loading={busy} onPress={follow} />
  );
}

function DepartureCard({ departure }: { departure: Departure }) {
  const colors = useColors();
  const [showMap, setShowMap] = useState(false);
  const line = useRouteLine(showMap ? departure.route.id : null);
  const { t, shared, locale } = useT();
  const rateText = useRateText();
  const { api } = useAuth();
  const toast = useToast();
  const [waiting, setWaiting] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const notifyMe = async () => {
    setWaiting(true);
    try {
      await api.request('/me/waitlist', { method: 'POST', body: { routeId: departure.route.id } });
      toast.show(t.trip.notifyDone, 'success');
    } catch (e) {
      toast.show(userMessage(e), 'error');
    } finally {
      setWaiting(false);
    }
  };
  const extraDays = daysBetween(departure.departsAt, departure.arrivesAt);
  const operator = departure.operator.tradeName ?? departure.operator.legalName;
  const frequency = departure.headwayMinutes !== null && departure.lastDepartsAt !== null;
  const bookable =
    departure.operationalStatus === 'confirmed' &&
    !departure.serviceNotice &&
    departure.fare !== null &&
    departure.seatsAvailable > 0;
  const time = { color: colors.text, fontSize: 24, fontWeight: '700' as const };
  const mapPoints =
    typeof departure.from.latitude === 'number' &&
    typeof departure.from.longitude === 'number' &&
    typeof departure.to.latitude === 'number' &&
    typeof departure.to.longitude === 'number'
      ? {
          origin: {
            latitude: departure.from.latitude,
            longitude: departure.from.longitude,
            title: departure.from.name,
          },
          destination: {
            latitude: departure.to.latitude,
            longitude: departure.to.longitude,
            title: departure.to.name,
          },
        }
      : null;
  return (
    <Card>
      <Row>
        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: 14,
            backgroundColor: colors.primarySoft,
            borderWidth: 1,
            borderColor: colors.border,
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
        >
          {departure.operator.brandLogoUrl && !logoFailed ? (
            <Image
              source={{ uri: departure.operator.brandLogoUrl }}
              resizeMode="contain"
              onError={() => setLogoFailed(true)}
              style={{ width: 40, height: 40 }}
              accessibilityLabel={operator}
            />
          ) : (
            <Ionicons
              name={
                departure.mode === 'bus'
                  ? 'bus-outline'
                  : departure.mode === 'taxi'
                    ? 'car-outline'
                    : 'bicycle-outline'
              }
              size={25}
              color={colors.primary}
            />
          )}
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700', flexShrink: 1 }}>
            {operator}
          </Text>
          <Row>
            <Badge label={shared.transportMode[departure.mode]} />
            <Badge label={shared.serviceClass[departure.serviceClass]} />
            {departure.operator.rating?.average ? (
              <Text style={{ color: colors.muted, fontSize: 12 }}>
                ★{' '}
                {t.reviews.average(
                  departure.operator.rating.average.toFixed(1),
                  departure.operator.rating.count,
                )}
              </Text>
            ) : null}
          </Row>
        </View>
      </Row>
      {departure.amenities.length ? (
        <Text style={{ color: colors.muted, fontSize: 13 }}>
          {departure.amenities.map((a) => shared.vehicleAmenity[a]).join(' · ')}
        </Text>
      ) : null}
      {departure.fillToDepart ? (
        <Banner tone="info">
          {t.results.fillToDepart(
            departure.fillToDepart.missing,
            departure.fillToDepart.minPassengers,
          )}
        </Banner>
      ) : null}
      {departure.operator.reliability.level ? (
        <Row>
          <Badge
            label={`${t.trip.reliability[departure.operator.reliability.level]} · ${departure.operator.reliability.rate}%`}
          />
        </Row>
      ) : null}
      {departure.delayMinutes ? (
        <Banner tone="warning">{t.trip.delayedBy(departure.delayMinutes)}</Banner>
      ) : null}
      {departure.serviceNotice ? (
        <>
          <Banner tone="warning">{t.trip.noService(departure.serviceNotice.reason)}</Banner>
          <Button
            title={t.trip.notifyMe}
            variant="secondary"
            loading={waiting}
            onPress={() => void notifyMe()}
          />
        </>
      ) : departure.operationalStatus === 'vehicle_unavailable' ? (
        <Banner tone="warning">
          La unidad asignada no está disponible. Esta salida no acepta reservas.
        </Banner>
      ) : departure.operationalStatus === 'pending' ? (
        <Banner tone="info">Pendiente de confirmación del transportista.</Banner>
      ) : null}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          paddingTop: spacing.xs,
        }}
      >
        <Text style={time}>{localTime(departure.departsAt)}</Text>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brand }} />
          <View
            style={{
              flex: 1,
              borderTopWidth: 1,
              borderStyle: 'dashed',
              borderColor: colors.border,
            }}
          />
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary }} />
        </View>
        <Text style={time}>
          {localTime(frequency ? departure.lastDepartsAt! : departure.arrivesAt)}
          {!frequency && extraDays ? (
            <Text style={{ color: colors.muted, fontSize: 13, fontWeight: '400' }}>
              {t.dayOffset(extraDays)}
            </Text>
          ) : null}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
        <Body muted>{departure.from.name}</Body>
        <Body muted>{departure.to.name}</Body>
      </View>
      <Body muted>
        {frequency
          ? t.results.frequency(
              departure.headwayMinutes!,
              localTime(departure.departsAt),
              localTime(departure.lastDepartsAt!),
            )
          : `${formatDuration(departure.durationMinutes)} · ${t.results.seatsFree(departure.seatsAvailable, departure.seats)}`}
      </Body>
      <View
        style={{
          borderTopWidth: 1,
          borderColor: colors.border,
          paddingTop: spacing.md,
          gap: spacing.xs,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            gap: spacing.md,
          }}
        >
          <View style={{ flex: 1, gap: 2 }}>
            {departure.fare ? <Body muted>{t.results.perPassenger}</Body> : null}
            <Text style={{ color: colors.text, fontSize: 25, fontWeight: '800' }}>
              {departure.fare
                ? formatMoney(departure.fare.amount, departure.fare.currency, locale)
                : t.results.priceAtCounter}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            <Badge label={t.results.seatsFree(departure.seatsAvailable, departure.seats)} />
            <Body muted small>{formatDuration(departure.durationMinutes)}</Body>
          </View>
        </View>
        {departure.fare && Number(departure.serviceFeeRate) > 0 ? (
          <Body muted>{t.fees.plus(rateText(departure.serviceFeeRate))}</Body>
        ) : null}
        {departure.officialFare ? (
          <Body muted>
            {t.results.officialFare(formatMoney(departure.officialFare, 'USD', locale))}
          </Body>
        ) : null}
      </View>
      {mapPoints ? (
        <>
          <Button
            variant="link"
            title={showMap ? t.results.hideMap : t.results.showMap}
            onPress={() => setShowMap((value) => !value)}
          />
          {showMap ? <RouteStatus routeId={departure.route.id} /> : null}
          {showMap ? (
            <TripMap
              origin={mapPoints.origin}
              destination={mapPoints.destination}
              label={t.results.mapLabel(departure.from.name, departure.to.name)}
              color={colors.primary}
              line={line}
            />
          ) : null}
        </>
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
      {bookable ? (
        <Button
          title={departure.headwayMinutes ? t.results.buyTickets : t.results.chooseSeats}
          size="large"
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

/** Two or three ordinary departures joined at stops; each leg is bought on its own (ADR-141). */
function JourneyCard({ journey }: { journey: Journey }) {
  const { t, shared, locale } = useT();
  const currency = journey.legs[0]?.fare?.currency;
  const total =
    currency && journey.legs.every((leg) => leg.fare?.currency === currency)
      ? formatMoney(
          String(journey.legs.reduce((sum, leg) => sum + Number(leg.fare?.amount), 0)),
          currency,
          locale,
        )
      : null;
  return (
    <Card>
      <Body muted>
        {t.results.journeyTotal(formatDuration(journey.totalMinutes))}
        {journey.sameOperator ? ` · ${t.results.journeySameOperator}` : ''}
      </Body>
      {total ? <Body>{total}</Body> : null}
      {journey.legs.map((leg, index) => (
        <View key={leg.scheduleId} style={{ gap: spacing.xs }}>
          <Body muted>
            {t.results.journeyLeg(index + 1)} · {leg.operator.tradeName ?? leg.operator.legalName} ·{' '}
            {shared.transportMode[leg.mode]}
          </Body>
          <Body>
            {localTime(leg.departsAt)} {leg.from.name} → {localTime(leg.arrivesAt)} {leg.to.name}
          </Body>
          <Body muted>
            {leg.operationalStatus === 'confirmed'
              ? 'Salida confirmada'
              : leg.operationalStatus === 'vehicle_unavailable'
                ? 'Unidad no disponible'
                : 'Pendiente de confirmación'}
          </Body>
          {journey.changes[index] ? (
            <Body muted>
              {t.results.journeyChange(
                journey.changes[index].at.name,
                formatDuration(journey.changes[index].waitMinutes),
              )}
            </Body>
          ) : null}
          {journey.changes[index] && journey.changes[index].walkMeters > 0 ? (
            <Body muted>
              {t.results.journeyWalk(
                Math.max(10, Math.round(journey.changes[index].walkMeters / 10) * 10),
                journey.changes[index].to.name,
              )}
            </Body>
          ) : null}
          {leg.operationalStatus === 'confirmed' ? (
            <Button
              variant="secondary"
              title={t.results.journeyBuyLeg(index + 1)}
              onPress={() =>
                router.push({
                  pathname: '/trip',
                  params: { scheduleId: leg.scheduleId, serviceDate: leg.serviceDate },
                })
              }
            />
          ) : null}
        </View>
      ))}
    </Card>
  );
}
