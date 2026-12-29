import {
  Banner,
  Body,
  Button,
  Card,
  Field,
  PageTitle,
  Screen,
  Segmented,
  Subheading,
  useApi,
  useAuth,
  useColors,
  userMessage,
  Text,
} from '@vtp/mobile-core';
import {
  TAXI_DIRECTIONS,
  type TaxiDirection,
  type TaxiRide,
  type TaxiTerminal,
} from '@vtp/shared-types';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable } from 'react-native';
import { ShareLocation, type Coordinates } from '@/components/share-location';
import { StretchRideForm } from '@/components/stretch-ride-form';
import { parseLastStretch } from '@/lib/last-stretch';
import { contactPhoneOk, mustAskPhone } from '@/lib/ride-contact';
import { StartWithoutAccount } from '@/components/start-without-account';
import { PendingFeesBanner } from '@/components/pending-fees';
import { TerminalAvailabilityNote } from '@/components/terminal-availability';
import { LoadError } from '@/components/load-error';
import { useT } from '@/i18n/use-t';
import { isOpenRide, ridePlace } from '@/lib/taxi';
import { useOlder } from '@/lib/use-older';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';
import { useSellingZones } from '@/lib/zones';

const PASSENGERS = (['1', '2', '3', '4'] as const).map((value) => ({ value, label: value }));

/** Ask for a taxi to or from a terminal; the taxi lines there take it. */
export default function RequestTaxiScreen() {
  const { state } = useAuth();
  // Not signed in: ask without an account (a guest with a phone, ADR-034) or sign in.
  if (state.status !== 'signedIn') return <RequestWithoutSession />;
  return <RequestTaxi />;
}

function RequestWithoutSession() {
  const { t } = useT();
  const zones = useSellingZones();
  const params = useLocalSearchParams<{ kind?: string }>();
  return (
    <Screen>
      <PageTitle title={t.ride.guestTitle} subtitle={t.ride.guestIntro} />
      <Card>
        <StartWithoutAccount
          onStarted={() =>
            router.replace({
              pathname: '/taxi',
              params: { kind: params.kind ?? (zones.length ? 'stretch' : 'terminal') },
            })
          }
        />
      </Card>
    </Screen>
  );
}

function RequestTaxi() {
  const { api, state } = useAuth();
  const colors = useColors();
  const { t, shared } = useT();
  // To or from a terminal, or (where a zone sells) on demand between two stops of a zone.
  const zones = useSellingZones();
  const params = useLocalSearchParams<{
    kind?: string;
    terminal?: string;
    from?: string;
    to?: string;
    mode?: string;
    zone?: string;
  }>();
  // From the trip planner: the stretch to the terminal arrives filled in (ADR-324).
  const planned = parseLastStretch(
    params.from && params.to && params.zone && params.mode
      ? JSON.stringify({
          areaId: params.zone,
          from: params.from,
          to: params.to,
          mode: params.mode,
          seats: '1',
        })
      : null,
  );
  const [kind, setKind] = useState<'terminal' | 'stretch'>(
    params.kind === 'stretch' ? 'stretch' : 'terminal',
  );
  const stretch = kind === 'stretch' && zones.length > 0;
  const directions = TAXI_DIRECTIONS.map((value) => ({
    value,
    label: shared.taxiDirection[value],
  }));
  const terminals = useApi<TaxiTerminal[]>('/taxi/terminals', { auth: false, cache: true });
  const rides = useApi<TaxiRide[]>('/me/taxi-rides');
  useRefreshOnFocus(rides.reload, 0);
  const history = useOlder<TaxiRide>('/me/taxi-rides', rides.data, 20, (r) => r.requestedAt);
  // A terminal can come preselected: the passenger's bus arrives there (ADR-315).
  const [terminalId, setTerminalId] = useState<string | null>(params.terminal ?? null);
  const [direction, setDirection] = useState<TaxiDirection>('from_terminal');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [passengers, setPassengers] = useState<(typeof PASSENGERS)[number]['value']>('1');
  const [phone, setPhone] = useState('');
  const [where, setWhere] = useState<Coordinates | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = rides.data?.find(isOpenRide);
  // The driver gets the passenger's number only from a verified account: a guest types theirs.
  const askPhone = mustAskPhone(state.status === 'signedIn' ? state.user : null);
  const phoneOk = contactPhoneOk(phone, askPhone);
  const ready = terminalId !== null && address.trim().length >= 5 && phoneOk && !busy;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const ride = await api.request<TaxiRide>('/me/taxi-rides', {
        method: 'POST',
        body: {
          terminalStopId: terminalId,
          direction,
          address: address.trim(),
          notes: notes.trim() || undefined,
          passengers: Number(passengers),
          contactPhone: phone.trim() || undefined,
          location: where ?? undefined,
        },
      });
      router.replace({ pathname: '/taxi/[id]', params: { id: ride.id } });
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <PageTitle
        title={stretch ? t.ride.heading : t.taxi.heading}
        subtitle={stretch ? t.ride.intro : t.taxi.intro}
      />
      {zones.length ? (
        <Segmented
          label={t.ride.kind}
          options={[
            { value: 'terminal', label: t.ride.kindTerminal },
            { value: 'stretch', label: t.ride.kindStretch },
          ]}
          value={stretch ? 'stretch' : 'terminal'}
          onChange={setKind}
        />
      ) : null}

      {open ? (
        <Card>
          <Body>{t.taxi.alreadyHave(shared.taxiRideStatus[open.status])}</Body>
          <Button
            title={t.taxi.viewMine}
            onPress={() => router.push({ pathname: '/taxi/[id]', params: { id: open.id } })}
          />
        </Card>
      ) : stretch ? (
        <StretchRideForm initial={planned} />
      ) : (
        <>
          <Subheading>{t.taxi.terminal}</Subheading>
          {terminals.error ? (
            <LoadError loading={terminals.loading} onRetry={terminals.reload}>
              {terminals.error.userMessage}
            </LoadError>
          ) : null}
          {terminals.loading && !terminals.data ? <ActivityIndicator color={colors.text} /> : null}
          {terminals.data?.length === 0 ? <Body muted>{t.taxi.noneYet}</Body> : null}
          {terminals.data?.map((terminal) => {
            const selected = terminal.id === terminalId;
            return (
              <Pressable
                key={terminal.id}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={`${terminal.name}, ${terminal.city}`}
                onPress={() => setTerminalId(terminal.id)}
                style={{
                  borderWidth: 2,
                  borderRadius: 12,
                  borderColor: selected ? colors.primary : 'transparent',
                }}
              >
                <Card>
                  <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>
                    {terminal.name}
                  </Text>
                  <Body muted>
                    {terminal.city} · {t.taxi.lines(terminal.lines)}
                  </Body>
                </Card>
              </Pressable>
            );
          })}

          {terminalId ? <TerminalAvailabilityNote stopId={terminalId} /> : null}

          <Card>
            <Segmented
              label={t.taxi.trip}
              options={directions}
              value={direction}
              onChange={setDirection}
            />
            <Field
              label={direction === 'from_terminal' ? t.taxi.whereTo : t.taxi.whereFrom}
              placeholder={t.taxi.addressPlaceholder}
              value={address}
              onChangeText={setAddress}
              maxLength={200}
            />
            <ShareLocation value={where} onChange={setWhere} />
            <Segmented
              label={t.taxi.passengers}
              options={PASSENGERS}
              value={passengers}
              onChange={setPassengers}
            />
            <Field
              label={t.taxi.notes}
              placeholder={t.taxi.notesPlaceholder}
              value={notes}
              onChangeText={setNotes}
              maxLength={200}
            />
            <Field
              label={t.taxi.phone}
              hint={t.taxi.phoneHint}
              placeholder="0414-1234567"
              keyboardType="phone-pad"
              autoComplete="tel"
              value={phone}
              onChangeText={setPhone}
            />
            <PendingFeesBanner />
            {error ? <Banner tone="error">{error}</Banner> : null}
            {!ready && !busy ? (
              <Body muted>
                {terminalId === null
                  ? t.taxi.needTerminal
                  : address.trim().length < 5
                    ? t.taxi.needAddress
                    : phone.trim()
                      ? t.ride.phoneInvalid
                      : t.ride.phoneRequired}
              </Body>
            ) : null}
            <Button
              title={t.taxi.request}
              loading={busy}
              disabled={!ready}
              onPress={() => void submit()}
            />
          </Card>
        </>
      )}

      {rides.data?.some((r) => !isOpenRide(r)) ? (
        <>
          <Subheading>{t.taxi.previous}</Subheading>
          {history.items
            .filter((r) => !isOpenRide(r))
            .map((ride) => (
              <Pressable
                key={ride.id}
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/taxi/[id]', params: { id: ride.id } })}
              >
                <Card>
                  <Body>{ridePlace(ride, t, shared)}</Body>
                  <Body muted>
                    {ride.address} · {shared.taxiRideStatus[ride.status]}
                  </Body>
                </Card>
              </Pressable>
            ))}
          {history.error ? <Banner tone="error">{history.error}</Banner> : null}
          {history.canLoadMore ? (
            <Button
              variant="secondary"
              title={t.bookings.older}
              loading={history.loading}
              onPress={() => void history.loadMore()}
            />
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}
