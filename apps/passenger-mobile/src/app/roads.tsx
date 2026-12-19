import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Field,
  Screen,
  Segmented,
  Subheading,
  useApi,
  useAuth,
  useToast,
  userMessage,
} from '@vtp/mobile-core';
import {
  ROAD_REPORT_CATEGORIES,
  ROAD_REPORT_NOTE_MAX,
  ROAD_REPORT_PLACE_MAX,
  type CatalogRoute,
  type RoadReport,
  type RoadReportCategory,
  type RoadReportConfirmationKind,
} from '@vtp/shared-types';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { LoadError } from '@/components/load-error';
import { useT } from '@/i18n/use-t';

/**
 * Estado de las vías (ADR-128, ADR-134): anyone reads the active reports; anyone signed in can
 * confirm ("sigue así" / "ya pasó"); the API decides who may report. An unverified report is only
 * a heads-up, so it is marked as such and never blocks a booking.
 */
export default function RoadsScreen() {
  const { t } = useT();
  const { api, state } = useAuth();
  const toast = useToast();
  const signedIn = state.status === 'signedIn';
  const list = useApi<RoadReport[]>(signedIn ? '/me/road-reports' : '/road-reports', {
    auth: signedIn,
  });
  const [busy, setBusy] = useState<string | null>(null);

  /** The reporter's photo of the problem (ADR-137): private until a moderator verifies it. */
  const attachPhoto = async (report: RoadReport) => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      toast.show(t.roads.cameraDenied, 'error');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: 'images', quality: 0.6 });
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return;
    setBusy(report.id);
    try {
      const form = new FormData();
      // React Native's FormData uploads a local file from { uri, name, type }; the API checks the
      // real type from the content.
      const file = { uri: asset.uri, name: 'foto.jpg', type: asset.mimeType ?? 'image/jpeg' };
      form.append('file', file as unknown as Blob);
      await api.request(`/me/road-reports/${report.id}/evidence`, { method: 'PUT', form });
      toast.show(t.roads.photoSent, 'success');
      list.reload();
    } catch (e) {
      toast.show(userMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const confirm = async (report: RoadReport, kind: RoadReportConfirmationKind) => {
    setBusy(report.id);
    try {
      await api.request(`/me/road-reports/${report.id}/confirm`, { body: { kind } });
      toast.show(t.roads.thanks, 'success');
      list.reload();
    } catch (e) {
      toast.show(userMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen>
      <Body muted>{t.roads.intro}</Body>
      {list.error && !list.data ? (
        <LoadError loading={list.loading} onRetry={list.reload}>
          {list.error.userMessage}
        </LoadError>
      ) : null}
      {!list.data && list.loading ? <ActivityIndicator /> : null}
      {list.data?.length === 0 ? <Body muted>{t.roads.empty}</Body> : null}
      {list.data?.map((report) => (
        <Card key={report.id}>
          <Subheading>{t.roads.categories[report.category]}</Subheading>
          <Badge
            label={report.status === 'verified' ? t.roads.verified : t.roads.pending}
            tone={report.status === 'verified' ? 'success' : 'neutral'}
          />
          <Body>{report.place}</Body>
          {report.routeName ? <Body muted>{report.routeName}</Body> : null}
          {report.note ? <Body muted>{report.note}</Body> : null}
          <Body muted>{t.roads.votes(report.stillThere, report.cleared)}</Body>
          {signedIn ? (
            <>
              {report.mine ? (
                <Button
                  variant="link"
                  title={report.hasEvidence ? t.roads.changePhoto : t.roads.addPhoto}
                  loading={busy === report.id}
                  onPress={() => void attachPhoto(report)}
                />
              ) : null}
              <Button
                variant={report.myConfirmation === 'still_there' ? 'primary' : 'secondary'}
                title={t.roads.stillThere}
                loading={busy === report.id}
                onPress={() => void confirm(report, 'still_there')}
              />
              <Button
                variant={report.myConfirmation === 'cleared' ? 'primary' : 'secondary'}
                title={t.roads.cleared}
                loading={busy === report.id}
                onPress={() => void confirm(report, 'cleared')}
              />
            </>
          ) : null}
        </Card>
      ))}
      {signedIn ? (
        <ReportForm onSent={list.reload} />
      ) : (
        <Banner tone="info">{t.roads.signIn}</Banner>
      )}
    </Screen>
  );
}

function ReportForm({ onSent }: { onSent: () => void }) {
  const { t } = useT();
  const { api } = useAuth();
  const toast = useToast();
  const [category, setCategory] = useState<RoadReportCategory>('bad_road');
  const routes = useApi<CatalogRoute[]>('/catalog/routes', { auth: false });
  const [routeId, setRouteId] = useState('');
  const [place, setPlace] = useState('');
  const [note, setNote] = useState('');
  const [withGps, setWithGps] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      let coords: { latitude: number; longitude: number } | null = null;
      if (withGps) {
        try {
          const permission = await Location.requestForegroundPermissionsAsync();
          if (permission.granted) {
            const position = await Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Balanced,
            });
            coords = {
              latitude: position.coords.latitude,
              longitude: position.coords.longitude,
            };
          } else {
            toast.show(t.roads.gpsDenied, 'info');
          }
        } catch {
          toast.show(t.roads.gpsDenied, 'info');
        }
      }
      await api.request('/me/road-reports', {
        body: {
          category,
          place: place.trim(),
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(routeId ? { routeId } : {}),
          ...(coords ?? {}),
        },
      });
      toast.show(t.roads.sent, 'success');
      setPlace('');
      setNote('');
      setRouteId('');
      onSent();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Subheading>{t.roads.reportTitle}</Subheading>
      <Body muted>{t.roads.who}</Body>
      <Segmented
        label={t.roads.reportTitle}
        options={ROAD_REPORT_CATEGORIES.map((value) => ({
          value,
          label: t.roads.categories[value],
        }))}
        value={category}
        onChange={setCategory}
      />
      <Field
        label={t.roads.place}
        value={place}
        onChangeText={setPlace}
        maxLength={ROAD_REPORT_PLACE_MAX}
      />
      <Field
        label={t.roads.note}
        value={note}
        onChangeText={setNote}
        multiline
        maxLength={ROAD_REPORT_NOTE_MAX}
      />
      {routes.data?.length ? (
        <Segmented
          label={t.roads.route}
          options={[
            { value: '', label: t.roads.routeNone },
            ...routes.data.map((r) => ({ value: r.id, label: r.name })),
          ]}
          value={routeId}
          onChange={setRouteId}
        />
      ) : null}
      <Segmented
        options={[
          { value: 'yes', label: t.roads.gps },
          { value: 'no', label: t.roads.noGps },
        ]}
        value={withGps ? 'yes' : 'no'}
        onChange={(value) => setWithGps(value === 'yes')}
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button
        title={t.roads.send}
        loading={busy}
        disabled={place.trim().length < 3}
        onPress={() => void send()}
      />
    </Card>
  );
}
