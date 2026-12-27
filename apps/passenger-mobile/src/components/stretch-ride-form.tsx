import {
  Banner,
  Body,
  Button,
  Card,
  Field,
  Segmented,
  useApi,
  useAuth,
  userMessage,
} from '@vtp/mobile-core';
import {
  formatMoney,
  networkClock,
  NETWORK_UTC_OFFSET,
  type OnDemandMode,
  type Stop,
  type StretchOption,
  packCovers,
  type TaxiRide,
  type TripPack,
} from '@vtp/shared-types';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { PendingFeesBanner } from '@/components/pending-fees';
import { TerminalAvailabilityNote } from '@/components/terminal-availability';
import { ShareLocation, type Coordinates } from '@/components/share-location';
import { useT } from '@/i18n/use-t';
import { StopSelect } from '@/components/stop-select';
import { upcomingDays } from '@/lib/dates';
import type { LastStretch } from '@/lib/last-stretch';
import { readLastStretch, saveLastStretch } from '@/lib/last-stretch-store';
import { contactPhoneOk, mustAskPhone } from '@/lib/ride-contact';
import { useSellingZones } from '@/lib/zones';

const SEATS = (['1', '2', '3', '4'] as const).map((value) => ({ value, label: value }));

/**
 * A taxi or motorcycle on demand between two stops of the corridor (ADR-028), now or for later.
 * The passenger sees each vehicle's fares before asking; no map: the pickup address is written
 * near the origin stop.
 */
/** `initial`: a stretch to start with (from the trip planner); otherwise the last one asked for. */
export function StretchRideForm({ initial }: { initial?: LastStretch | null }) {
  const { api, state } = useAuth();
  const { t, shared, locale } = useT();
  const areas = useSellingZones();
  // Several zones: choose one first, so the stops stay a short list.
  // The last stretch asked for starts filled in, so repeating it is one tap.
  const [last] = useState(() => initial ?? readLastStretch());
  const [areaId, setAreaId] = useState<string>(last?.areaId ?? '');
  const area = areas.find((a) => a.id === areaId) ?? (areas.length === 1 ? areas[0] : undefined);
  const zoneStops = useApi<Stop[]>(area ? `/stops?zoneId=${area.id}` : null, { auth: false });
  const stops = [...(zoneStops.data ?? [])].sort((a, b) => a.city.localeCompare(b.city));
  const [from, setFrom] = useState<string>(last?.from ?? '');
  const [to, setTo] = useState<string>(last?.to ?? '');
  const [mode, setMode] = useState<OnDemandMode | null>(last?.mode ?? null);
  const [when, setWhen] = useState<'now' | 'later'>('now');
  const days = upcomingDays(7, undefined, locale, t.home);
  const [day, setDay] = useState(days[0]!.value);
  const [time, setTime] = useState('');
  const [address, setAddress] = useState('');
  const [where, setWhere] = useState<Coordinates | null>(null);
  const [notes, setNotes] = useState('');
  // The driver gets the passenger's number only from a verified account: guests type theirs.
  const askPhone = mustAskPhone(state.status === 'signedIn' ? state.user : null);
  const [phone, setPhone] = useState('');
  const phoneOk = contactPhoneOk(phone, askPhone);
  const [seats, setSeats] = useState<(typeof SEATS)[number]['value']>(last?.seats ?? '1');
  const [busy, setBusy] = useState(false);
  // When the form opened: enough to tell a time that already passed (the API checks it again).
  const [openedAt] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);

  const options = useApi<StretchOption[]>(
    from && to && from !== to ? `/taxi/stretch-options?from=${from}&to=${to}` : null,
    { auth: false },
  );
  const chosen = options.data?.find((o) => o.mode === mode) ?? options.data?.[0] ?? null;
  // The passenger's packs that cover this stretch and vehicle (ADR-028); the first is the default.
  const packs = useApi<TripPack[]>('/me/trip-packs');
  const passengerCount = chosen?.mode === 'motorcycle' ? 1 : Number(seats);
  const usable = (packs.data ?? []).filter(
    (p) =>
      p.status === 'active' &&
      p.remaining >= passengerCount &&
      p.mode === chosen?.mode &&
      p.zone.id === area?.id &&
      packCovers([p.stops[0].id, p.stops[1].id], from, to),
  );
  const [payWith, setPayWith] = useState<string | null>(null);
  const payChoice =
    payWith && (payWith === 'driver' || usable.some((p) => p.id === payWith))
      ? payWith
      : (usable[0]?.id ?? 'driver');
  const timeValid = /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
  // The chosen day and time, in Venezuela; it must still be ahead.
  const at = timeValid ? Date.parse(`${day}T${time}:00${NETWORK_UTC_OFFSET}`) : NaN;
  const past = when === 'later' && timeValid && at <= openedAt;
  const timeOk = when === 'now' || (timeValid && !past);
  // The pickup address is optional: left empty, the driver goes to the origin stop.
  const addressOk = address.trim().length === 0 || address.trim().length >= 5;
  const ready = chosen !== null && addressOk && timeOk && phoneOk && !busy;

  const submit = async () => {
    if (!chosen) return;
    setBusy(true);
    setError(null);
    try {
      const ride = await api.request<TaxiRide>('/me/taxi-rides', {
        method: 'POST',
        body: {
          kind: 'stretch',
          fromStopId: from,
          toStopId: to,
          mode: chosen.mode,
          // Venezuelan local time, sent as an instant.
          scheduledFor:
            when === 'later'
              ? new Date(`${day}T${time}:00${NETWORK_UTC_OFFSET}`).toISOString()
              : undefined,
          address: address.trim() || undefined,
          location: where ?? undefined,
          notes: notes.trim() || undefined,
          contactPhone: phone.trim() || undefined,
          passengers: passengerCount,
          ...(payChoice !== 'driver' ? { tripPackId: payChoice } : {}),
        },
      });
      if (area) {
        saveLastStretch({
          areaId: area.id,
          from,
          to,
          mode: chosen.mode,
          seats: seats,
        });
      }
      router.replace({ pathname: '/taxi/[id]', params: { id: ride.id } });
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      {areas.length > 1 ? (
        <Segmented
          label={t.ride.corridor}
          options={areas.map((a) => ({ value: a.id, label: a.name }))}
          value={area?.id ?? ''}
          onChange={(id) => {
            setAreaId(id);
            setFrom('');
            setTo('');
          }}
        />
      ) : null}
      {area ? (
        <>
          <StopSelect
            label={t.ride.from}
            stops={stops}
            value={from}
            onChange={setFrom}
            exclude={to}
            nearMe
          />
          <StopSelect label={t.ride.to} stops={stops} value={to} onChange={setTo} exclude={from} />
        </>
      ) : null}
      {from ? <TerminalAvailabilityNote stopId={from} stop /> : null}
      {options.loading && !options.data ? <ActivityIndicator /> : null}
      {options.data && options.data.length === 0 ? (
        <Banner tone="info">{t.ride.noVehicle}</Banner>
      ) : null}
      {options.data?.length && chosen ? (
        <Segmented
          label={t.ride.vehicle}
          options={options.data.map((o) => ({
            value: o.mode,
            label: `${shared.transportMode[o.mode]} · ${t.ride.price(
              formatMoney(o.minFare, o.currency, locale),
              formatMoney(o.maxFare, o.currency, locale),
            )}`,
          }))}
          value={chosen.mode}
          onChange={setMode}
        />
      ) : null}
      {chosen?.announced?.length ? (
        <Banner tone="info">
          {t.ride.announced(chosen.announced.map((at) => networkClock(at)).join(', '))}
        </Banner>
      ) : null}
      <Segmented
        label={t.ride.when}
        options={[
          { value: 'now', label: t.ride.now },
          { value: 'later', label: t.ride.later },
        ]}
        value={when}
        onChange={setWhen}
      />
      {when === 'later' ? (
        <>
          <Segmented label={t.ride.day} options={days} value={day} onChange={setDay} />
          <Field
            label={t.ride.time}
            placeholder="06:30"
            mask="time"
            value={time}
            onChangeText={setTime}
          />
          {time && !timeValid ? <Body muted>{t.ride.timeInvalid}</Body> : null}
          {past ? <Body muted>{t.ride.timePast}</Body> : null}
        </>
      ) : null}
      <Field
        label={t.ride.pickupLabel}
        placeholder={t.taxi.addressPlaceholder}
        value={address}
        onChangeText={setAddress}
        maxLength={200}
      />
      <ShareLocation value={where} onChange={setWhere} />
      {chosen?.mode === 'car' ? (
        <Segmented label={t.taxi.passengers} options={SEATS} value={seats} onChange={setSeats} />
      ) : null}
      {usable.length && chosen ? (
        <Segmented
          label={t.passengers.payHow}
          options={[
            ...usable.map((p) => ({
              value: p.id,
              label: t.passengers.payPack(p.code, p.remaining),
            })),
            { value: 'driver', label: t.ride.payDriver },
          ]}
          value={payChoice}
          onChange={setPayWith}
        />
      ) : null}
      <Field
        label={t.taxi.notes}
        placeholder={t.taxi.notesPlaceholder}
        value={notes}
        onChangeText={setNotes}
        maxLength={200}
      />
      <Field
        label={askPhone ? t.ride.phoneLabel : t.ride.phoneLabelOptional}
        hint={t.ride.phoneHint}
        placeholder="0414-1234567"
        keyboardType="phone-pad"
        autoComplete="tel"
        value={phone}
        onChangeText={setPhone}
        maxLength={20}
      />
      <PendingFeesBanner />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {!ready && !busy && !error ? (
        <Body muted>
          {!from || !to || from === to
            ? t.ride.needStops
            : !phoneOk
              ? phone.trim()
                ? t.ride.phoneInvalid
                : t.ride.phoneRequired
              : !timeOk
                ? t.ride.timeInvalid
                : t.ride.addressShort}
        </Body>
      ) : null}
      <Button
        title={t.ride.request}
        loading={busy}
        disabled={!ready}
        onPress={() => void submit()}
      />
    </Card>
  );
}
