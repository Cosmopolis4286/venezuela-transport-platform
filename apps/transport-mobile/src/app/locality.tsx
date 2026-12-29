import {
  Banner,
  Body,
  Badge,
  Button,
  Card,
  Field,
  PageTitle,
  LocationPicker,
  Screen,
  Subheading,
  useApi,
  useAuth,
  userMessage,
  type PickedPoint,
  Text,
} from '@vtp/mobile-core';
import { insideVenezuela, type NearbyStop, type StopProposal } from '@vtp/shared-types';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useState } from 'react';
import { useT } from '@/i18n/use-t';

/** A stop closer than this to the marked point is shown, so the same place is not proposed twice. */
const NEAR_KM = 3;

/**
 * «Mi localidad no está» (ADR-322): the driver marks on a map a place VTP does not have, names it
 * and sends it to review. From the list they can publish a departure to it while it is reviewed.
 */
export default function LocalityScreen() {
  const { api } = useAuth();
  const { t } = useT();
  const mine = useApi<StopProposal[]>('/me/stop-proposals');
  const [point, setPoint] = useState<PickedPoint | null>(null);
  const nearby = useApi<NearbyStop[]>(
    point
      ? `/stops/nearby?latitude=${point.latitude.toFixed(5)}&longitude=${point.longitude.toFixed(5)}&radiusKm=25`
      : null,
    { auth: false },
  );
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const close = (nearby.data ?? []).filter((s) => s.distanceKm <= NEAR_KM);
  const outside = point ? !insideVenezuela(point.latitude, point.longitude) : false;
  const ready =
    !!point &&
    !outside &&
    name.trim().length >= 2 &&
    city.trim().length >= 2 &&
    state.trim().length >= 2;

  const locate = async () => {
    setError(null);
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setError(t.locality.noPermission);
        return;
      }
      const here = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setPoint({ latitude: here.coords.latitude, longitude: here.coords.longitude });
    } catch {
      setError(t.locality.cannotLocate);
    } finally {
      setLocating(false);
    }
  };

  const send = async () => {
    if (!point || !ready) return;
    setBusy(true);
    setError(null);
    try {
      await api.request<StopProposal>('/me/stop-proposals', {
        body: {
          name: name.trim(),
          city: city.trim(),
          state: state.trim(),
          note: note.trim() || undefined,
          latitude: Number(point.latitude.toFixed(6)),
          longitude: Number(point.longitude.toFixed(6)),
        },
      });
      setSent(true);
      setPoint(null);
      setName('');
      setCity('');
      setNote('');
      await mine.reload();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <PageTitle title={t.locality.title} />
      <Body muted>{t.locality.intro}</Body>
      <Subheading>{t.locality.step1}</Subheading>
      <LocationPicker
        value={point}
        onChange={(next) => {
          setSent(false);
          setPoint(next);
        }}
        known={(nearby.data ?? []).flatMap((s) =>
          typeof s.latitude === 'number' && typeof s.longitude === 'number'
            ? [{ id: s.id, latitude: s.latitude, longitude: s.longitude }]
            : [],
        )}
        label={t.locality.mapLabel}
      />
      <Button title={t.locality.useMine} loading={locating} onPress={() => void locate()} />
      {point ? (
        <Body muted>
          {t.locality.marked(point.latitude.toFixed(5), point.longitude.toFixed(5))}
        </Body>
      ) : (
        <Body muted>{t.locality.tapMap}</Body>
      )}
      {outside ? <Banner tone="error">{t.locality.outside}</Banner> : null}
      {close.length ? (
        <Banner tone="info">
          {t.locality.nearby(
            close.map((s) => `${s.name} · ${s.city} (${s.distanceKm} km)`).join('; '),
          )}
        </Banner>
      ) : null}
      <Subheading>{t.locality.step2}</Subheading>
      <Field label={t.locality.name} value={name} onChangeText={setName} maxLength={120} />
      <Field label={t.locality.city} value={city} onChangeText={setCity} maxLength={80} />
      <Field label={t.locality.state} value={state} onChangeText={setState} maxLength={60} />
      <Field label={t.locality.why} value={note} onChangeText={setNote} maxLength={300} />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {sent ? <Banner tone="success">{t.locality.sent}</Banner> : null}
      <Button
        title={t.locality.send}
        loading={busy}
        disabled={!ready}
        onPress={() => void send()}
      />

      {mine.data?.length ? (
        <>
          <Subheading>{t.locality.mine}</Subheading>
          {mine.data.map((p) => (
            <Card key={p.id}>
              <Text style={{ fontWeight: '600' }}>
                {p.name} · {p.city}
              </Text>
              <Badge
                label={t.locality.status[p.status]}
                tone={
                  p.status === 'rejected'
                    ? 'danger'
                    : p.status === 'pending'
                      ? 'warning'
                      : 'success'
                }
              />
              {p.status === 'merged' && p.stop ? (
                <Body muted>{t.locality.existed(p.stop.name, p.stop.city)}</Body>
              ) : null}
              {p.status === 'rejected' && p.reviewNote ? <Body muted>{p.reviewNote}</Body> : null}
              {p.status === 'pending' ? (
                <Button
                  title={t.locality.publish}
                  onPress={() =>
                    router.push({
                      pathname: '/locality-departure',
                      params: {
                        proposalId: p.id,
                        name: p.name,
                        latitude: String(p.latitude),
                        longitude: String(p.longitude),
                      },
                    })
                  }
                />
              ) : null}
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
