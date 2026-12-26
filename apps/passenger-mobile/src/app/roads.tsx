import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Field,
  prepareEvidencePhoto,
  Screen,
  Segmented,
  sendWithRetries,
  Subheading,
  useApi,
  useAuth,
  userMessage,
  useToast,
  EmptyState,
  SkeletonList,
} from '@vtp/mobile-core';
import {
  ROAD_REPORT_CATEGORIES,
  ROAD_REPORT_NOTE_MAX,
  ROAD_REPORT_PLACE_MAX,
  type CatalogRoute,
  type RoadReportRoutes,
  type RoadReport,
  type RoadReportCategory,
  type RoadReportConfirmationKind,
} from '@vtp/shared-types';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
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

  const removePhoto = async (report: RoadReport) => {
    setBusy(report.id);
    try {
      await api.request(`/me/road-reports/${report.id}/evidence`, { method: 'DELETE' });
      toast.show(t.roads.evidenceRemoved, 'success');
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
      {!list.data && list.loading ? <SkeletonList /> : null}
      {list.data?.length === 0 ? (
        <EmptyState icon="trail-sign-outline" title={t.roads.empty} />
      ) : null}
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
          {report.mine && !report.hasEvidence ? (
            <EvidenceUpload reportId={report.id} onUploaded={list.reload} />
          ) : null}
          {report.mine && report.hasEvidence ? (
            <Button
              variant="link"
              title={t.roads.evidenceRemove}
              loading={busy === report.id}
              onPress={() => void removePhoto(report)}
            />
          ) : null}
          {signedIn ? (
            <>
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
  // A passenger reports only on a route they are travelling or travelled in the last 48 hours;
  // staff can report on any route, or none (ADR-187).
  const reportable = useApi<RoadReportRoutes>('/me/road-reports/routes');
  const catalog = useApi<CatalogRoute[]>('/catalog/routes', { auth: false, cache: true });
  const anyRoute = reportable.data?.anyRoute ?? false;
  const routeOptions = anyRoute ? (catalog.data ?? []) : (reportable.data?.routes ?? []);
  const [pickedRoute, setPickedRoute] = useState('');
  const routeId = pickedRoute || (anyRoute ? '' : (routeOptions[0]?.id ?? ''));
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
      setPickedRoute('');
      onSent();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (reportable.data && !anyRoute && routeOptions.length === 0) {
    return (
      <Card>
        <Subheading>{t.roads.reportTitle}</Subheading>
        <Body muted>{t.roads.cannotReport}</Body>
      </Card>
    );
  }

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
      {routeOptions.length ? (
        <Segmented
          label={anyRoute ? t.roads.route : t.roads.routeTravelled}
          options={[
            ...(anyRoute ? [{ value: '', label: t.roads.routeNone }] : []),
            ...routeOptions.map((r) => ({ value: r.id, label: r.name })),
          ]}
          value={routeId}
          onChange={setPickedRoute}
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
        disabled={place.trim().length < 3 || (!anyRoute && !routeId)}
        onPress={() => void send()}
      />
    </Card>
  );
}

/** Adjunta una foto JPG/PNG. Si falla la red, conserva la selección para reintentar. */
function EvidenceUpload({ reportId, onUploaded }: { reportId: string; onUploaded: () => void }) {
  const { t } = useT();
  const { api } = useAuth();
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
        setError(t.roads.evidenceTooLarge);
        return;
      }
      setPhoto(fitted.uri);
    } catch {
      setError(t.roads.evidenceFormat);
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
        { onRetry: (attempt) => toast.show(t.roads.evidenceRetrying(attempt), 'info') },
      );
      setPhoto(null);
      toast.show(t.roads.evidenceSent, 'success');
      onUploaded();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Subheading>{t.roads.evidenceTitle}</Subheading>
      <Body muted>{t.roads.evidenceHint}</Body>
      <Button
        variant="secondary"
        title={photo ? t.roads.evidenceChange : t.roads.evidence}
        onPress={() => void choose()}
        disabled={busy}
      />
      {photo ? (
        <Button title={t.roads.evidence} loading={busy} onPress={() => void upload()} />
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
    </Card>
  );
}
