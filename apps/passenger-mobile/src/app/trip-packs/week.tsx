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
  useCurrentUser,
  userMessage,
} from '@vtp/mobile-core';
import {
  IDENTITY_DOCUMENT_TYPES,
  localTime,
  longDate,
  nextMonday,
  todayInVenezuela,
  type BookWeekResult,
  type Departure,
  type IdentityDocumentType,
  type TripPack,
} from '@vtp/shared-types';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { useT } from '@/i18n/use-t';

/**
 * "Abono semanal" (ADR-057): with an active trip pack, books Monday to Friday of next week on the
 * same departure (and, optionally, the way back), keeping the same seat.
 */
export default function WeekScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useAuth();
  const user = useCurrentUser();
  const { t, locale } = useT();
  const pack = useApi<TripPack>(id ? `/me/trip-packs/${id}` : null);
  const [monday] = useState(() => nextMonday(todayInVenezuela()));
  const [a, b] = pack.data?.stops ?? [null, null];
  const search = (from: string, to: string) =>
    `/search/departures?from=${from}&to=${to}&date=${monday}`;
  const going = useApi<Departure[]>(a && b ? search(a.id, b.id) : null, { auth: false });
  const back = useApi<Departure[]>(a && b ? search(b.id, a.id) : null, { auth: false });
  const [outbound, setOutbound] = useState<string | null>(null);
  const [comeBack, setComeBack] = useState('none');
  const [firstName, setFirstName] = useState(user.firstName ?? '');
  const [lastName, setLastName] = useState(user.lastName ?? '');
  const [documentType, setDocumentType] = useState<IdentityDocumentType>('V');
  const [documentNumber, setDocumentNumber] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BookWeekResult | null>(null);

  const label = (d: Departure) =>
    `${localTime(d.departsAt)} · ${d.operator.tradeName ?? d.operator.legalName}`;
  const outboundId = outbound ?? going.data?.[0]?.scheduleId ?? null;
  const out = going.data?.find((d) => d.scheduleId === outboundId);
  const ret = back.data?.find((d) => d.scheduleId === comeBack);
  const trips = ret ? 10 : 5;
  const ready = out && firstName.trim() && lastName.trim() && documentNumber.trim().length >= 4;

  const book = async () => {
    if (!out || !id) return;
    setBusy(true);
    setError(null);
    try {
      setResult(
        await api.request<BookWeekResult>(`/me/trip-packs/${id}/week`, {
          body: {
            weekStart: monday,
            outbound: { scheduleId: out.scheduleId, fromStopId: out.from.id, toStopId: out.to.id },
            ...(ret
              ? {
                  return: {
                    scheduleId: ret.scheduleId,
                    fromStopId: ret.from.id,
                    toStopId: ret.to.id,
                  },
                }
              : {}),
            passenger: {
              firstName: firstName.trim(),
              lastName: lastName.trim(),
              documentType,
              documentNumber: documentNumber.trim(),
            },
          },
        }),
      );
      await pack.reload();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <Screen>
        <PageTitle title={t.packs.weekTitle} />
        <Banner tone={result.booked.length ? 'success' : 'warning'}>
          {t.packs.weekBooked(result.booked.length)}
        </Banner>
        {result.failed.map((f) => (
          <Body key={`${f.date}-${f.leg}`} muted>
            {t.packs.weekFailed(longDate(`${f.date}T12:00:00-04:00`, locale), f.reason)}
          </Body>
        ))}
        <Button title={t.nav.bookings} onPress={() => router.replace('/bookings')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <PageTitle
        title={t.packs.weekTitle}
        subtitle={t.packs.weekIntro(longDate(`${monday}T12:00:00-04:00`, locale))}
      />
      {going.loading && !going.data ? <ActivityIndicator /> : null}
      {going.data && !going.data.length ? <Banner tone="info">{t.packs.weekNone}</Banner> : null}
      {going.data?.length ? (
        <Card>
          <Segmented
            label={t.packs.weekOutbound}
            options={going.data.map((d) => ({ value: d.scheduleId, label: label(d) }))}
            value={outboundId ?? ''}
            onChange={setOutbound}
          />
          {back.data?.length ? (
            <Segmented
              label={t.packs.weekReturn}
              options={[
                { value: 'none', label: t.packs.weekNoReturn },
                ...back.data.map((d) => ({ value: d.scheduleId, label: label(d) })),
              ]}
              value={comeBack}
              onChange={setComeBack}
            />
          ) : null}
        </Card>
      ) : null}
      <Card>
        <Subheading>{t.packs.weekPassenger}</Subheading>
        <Field label={t.passengers.firstNames} value={firstName} onChangeText={setFirstName} />
        <Field label={t.passengers.lastNames} value={lastName} onChangeText={setLastName} />
        <Segmented
          label={t.passengers.document}
          options={IDENTITY_DOCUMENT_TYPES.map((value) => ({
            value,
            label: value === 'P' ? t.passengers.passport : value,
          }))}
          value={documentType}
          onChange={setDocumentType}
        />
        <Field
          label={t.passengers.document}
          value={documentNumber}
          onChangeText={setDocumentNumber}
          keyboardType={documentType === 'P' ? 'default' : 'number-pad'}
          autoCapitalize="characters"
          maxLength={20}
        />
      </Card>
      {pack.data && pack.data.remaining < trips ? (
        <Banner tone="warning">{t.packs.remaining(pack.data.remaining, pack.data.trips)}</Banner>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button
        title={t.packs.weekBook(trips)}
        loading={busy}
        disabled={!ready}
        onPress={() => void book()}
      />
    </Screen>
  );
}
