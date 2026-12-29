import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Field,
  LoadError,
  PageTitle,
  Screen,
  Segmented,
  Subheading,
  prepareEvidencePhoto,
  sendWithRetries,
  useApi,
  useAuth,
  useToast,
  userMessage,
} from '@vtp/mobile-core';
import {
  ROAD_REPORT_CATEGORIES,
  ROAD_REPORT_NOTE_MAX,
  ROAD_REPORT_PLACE_MAX,
  type DriverRouteOption,
  type RoadReport,
  type RoadReportCategory,
  type RoadReportConfirmationKind,
} from '@vtp/shared-types';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { useT } from '@/i18n/use-t';

/**
 * Estado de las vías (ADR-128, ADR-135): the driver sees what others report, confirms
 * ("sigue así" / "ya pasó") and reports what they find on the road, with the route they drive so
 * passengers booked on it get the notice once a moderator verifies it. A report nobody verified is
 * only a heads-up and never blocks a route.
 */
export default function RoadsScreen() {
  const { api } = useAuth();
  const { t } = useT();
  const toast = useToast();
  const list = useApi<RoadReport[]>('/me/road-reports');
  const [busy, setBusy] = useState<string | null>(null);

  const removePhoto = async (report: RoadReport) => {
    setBusy(report.id);
    try {
      await api.request(`/me/road-reports/${report.id}/evidence`, { method: 'DELETE' });
      toast.show(t.roads.photoRemoved, 'success');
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
      <PageTitle title={t.roads.title} />
      <Body muted>{t.roads.intro}</Body>
      {list.loading && !list.data ? <ActivityIndicator /> : null}
      {list.error && !list.data ? (
        <LoadError onRetry={list.reload} loading={list.loading}>
          {list.error.userMessage}
        </LoadError>
      ) : null}
      {list.data?.length === 0 ? <Body muted>{t.roads.none}</Body> : null}
      {list.data?.map((report) => (
        <Card key={report.id}>
          <Subheading>{t.roadCategory[report.category]}</Subheading>
          <Badge
            label={report.status === 'verified' ? t.roads.verified : t.roads.unverified}
            tone={report.status === 'verified' ? 'success' : 'neutral'}
          />
          <Body>{report.place}</Body>
          {report.routeName ? <Body muted>{report.routeName}</Body> : null}
          {report.note ? <Body muted>{report.note}</Body> : null}
          <Body muted>{t.roads.votes(report.stillThere, report.cleared)}</Body>
          {report.mine ? <EvidenceUpload reportId={report.id} onUploaded={list.reload} /> : null}
          {report.mine && report.hasEvidence ? (
            <Button
              variant="link"
              title={t.roads.removePhoto}
              loading={busy === report.id}
              onPress={() => void removePhoto(report)}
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
        </Card>
      ))}
      <ReportForm onSent={list.reload} />
    </Screen>
  );
}

function ReportForm({ onSent }: { onSent: () => void }) {
  const { api } = useAuth();
  const { t } = useT();
  const toast = useToast();
  const routes = useApi<DriverRouteOption[]>('/me/driving/routes');
  const [category, setCategory] = useState<RoadReportCategory>('bad_road');
  const [place, setPlace] = useState('');
  const [note, setNote] = useState('');
  const [routeId, setRouteId] = useState('');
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
            coords = { latitude: position.coords.latitude, longitude: position.coords.longitude };
          } else {
            toast.show(t.roads.noLocation, 'info');
          }
        } catch {
          toast.show(t.roads.noLocation, 'info');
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
      onSent();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Subheading>{t.roads.report}</Subheading>
      <Segmented
        label={t.roads.whatHappens}
        options={ROAD_REPORT_CATEGORIES.map((value) => ({
          value,
          label: t.roadCategory[value],
        }))}
        value={category}
        onChange={setCategory}
      />
      <Field
        label={t.roads.where}
        value={place}
        onChangeText={setPlace}
        maxLength={ROAD_REPORT_PLACE_MAX}
      />
      <Field
        label={t.roads.detail}
        value={note}
        onChangeText={setNote}
        multiline
        maxLength={ROAD_REPORT_NOTE_MAX}
      />
      {routes.data?.length ? (
        <Segmented
          label={t.roads.route}
          options={[
            { value: '', label: t.roads.noRoute },
            ...routes.data.map((r) => ({ value: r.id, label: `${r.from.name} → ${r.to.name}` })),
          ]}
          value={routeId}
          onChange={setRouteId}
        />
      ) : null}
      <Segmented
        options={[
          { value: 'yes', label: t.roads.withLocation },
          { value: 'no', label: t.roads.withoutLocation },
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

/** Adjunta evidencia privada; mantiene la foto seleccionada para reintentar si falla la red. */
function EvidenceUpload({ reportId, onUploaded }: { reportId: string; onUploaded: () => void }) {
  const { api } = useAuth();
  const { t } = useT();
  const toast = useToast();
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const choose = async () => {
    setError(null);
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: 'images',
      quality: 0.7,
      allowsEditing: false,
    });
    if (result.canceled) return;
    const selected = result.assets[0];
    if (!selected) return;
    // Any photo of the phone is shrunk to a light JPEG before it is sent (weak signal).
    setBusy(true);
    try {
      const fitted = await prepareEvidencePhoto(selected.uri);
      if (!fitted) {
        setError(t.roads.photoTooBig);
        return;
      }
      setPhoto(fitted.uri);
    } catch {
      setError(t.roads.photoUnreadable);
    } finally {
      setBusy(false);
    }
  };

  const upload = async () => {
    if (!photo) return;
    setBusy(true);
    setError(null);
    try {
      await sendWithRetries(
        () => {
          const form = new FormData();
          form.append('file', {
            uri: photo,
            name: 'evidencia.jpg',
            type: 'image/jpeg',
          } as unknown as Blob);
          return api.request(`/me/road-reports/${reportId}/evidence`, { method: 'PUT', form });
        },
        { onRetry: (attempt) => toast.show(t.roads.retrying(attempt), 'info') },
      );
      setPhoto(null);
      toast.show(t.roads.photoAttached, 'success');
      onUploaded();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Subheading>{t.roads.photo}</Subheading>
      <Body muted>{t.roads.photoHint}</Body>
      <Button
        variant="secondary"
        title={photo ? t.roads.changePhoto : t.roads.choosePhoto}
        onPress={() => void choose()}
        disabled={busy}
      />
      {photo ? (
        <Button title={t.roads.sendPhoto} loading={busy} onPress={() => void upload()} />
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
    </Card>
  );
}
