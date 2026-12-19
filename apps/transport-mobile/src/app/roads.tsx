import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Field,
  Hero,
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
  ROAD_REPORT_CATEGORY_LABELS,
  ROAD_REPORT_NOTE_MAX,
  ROAD_REPORT_PLACE_MAX,
  type DriverRouteOption,
  type RoadReport,
  type RoadReportCategory,
  type RoadReportConfirmationKind,
} from '@vtp/shared-types';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { ActivityIndicator } from 'react-native';

/**
 * Estado de las vías (ADR-128, ADR-135): the driver sees what others report, confirms
 * ("sigue así" / "ya pasó") and reports what they find on the road, with the route they drive so
 * passengers booked on it get the notice once a moderator verifies it. A report nobody verified is
 * only a heads-up and never blocks a route.
 */
export default function RoadsScreen() {
  const { api } = useAuth();
  const toast = useToast();
  const list = useApi<RoadReport[]>('/me/road-reports');
  const [busy, setBusy] = useState<string | null>(null);

  const confirm = async (report: RoadReport, kind: RoadReportConfirmationKind) => {
    setBusy(report.id);
    try {
      await api.request(`/me/road-reports/${report.id}/confirm`, { body: { kind } });
      toast.show('Gracias por confirmar.', 'success');
      list.reload();
    } catch (e) {
      toast.show(userMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen>
      <Hero title="Estado de las vías" />
      <Body muted>
        Lo que reportan otras personas en los caminos. Lo «Sin verificar» todavía no lo confirma el
        equipo: tómalo como aviso.
      </Body>
      {list.loading && !list.data ? <ActivityIndicator /> : null}
      {list.error && !list.data ? <Banner tone="error">{list.error.userMessage}</Banner> : null}
      {list.data?.length === 0 ? <Body muted>No hay reportes activos.</Body> : null}
      {list.data?.map((report) => (
        <Card key={report.id}>
          <Subheading>{ROAD_REPORT_CATEGORY_LABELS[report.category]}</Subheading>
          <Badge
            label={report.status === 'verified' ? 'Verificado' : 'Sin verificar'}
            tone={report.status === 'verified' ? 'success' : 'neutral'}
          />
          <Body>{report.place}</Body>
          {report.routeName ? <Body muted>{report.routeName}</Body> : null}
          {report.note ? <Body muted>{report.note}</Body> : null}
          <Body muted>
            {report.stillThere} dicen que sigue así · {report.cleared} dicen que ya pasó
          </Body>
          {report.mine && !report.hasEvidence ? (
            <EvidenceUpload reportId={report.id} onUploaded={list.reload} />
          ) : null}
          <Button
            variant={report.myConfirmation === 'still_there' ? 'primary' : 'secondary'}
            title="Sigue así"
            loading={busy === report.id}
            onPress={() => void confirm(report, 'still_there')}
          />
          <Button
            variant={report.myConfirmation === 'cleared' ? 'primary' : 'secondary'}
            title="Ya pasó"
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
            toast.show('No pudimos usar tu ubicación; el reporte va sin ella.', 'info');
          }
        } catch {
          toast.show('No pudimos usar tu ubicación; el reporte va sin ella.', 'info');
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
      toast.show('Reporte enviado. Lo revisa el equipo.', 'success');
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
      <Subheading>Reportar un problema</Subheading>
      <Segmented
        label="¿Qué pasa?"
        options={ROAD_REPORT_CATEGORIES.map((value) => ({
          value,
          label: ROAD_REPORT_CATEGORY_LABELS[value],
        }))}
        value={category}
        onChange={setCategory}
      />
      <Field
        label="¿Dónde es? (ej. puente sobre el río, vía a Upata)"
        value={place}
        onChangeText={setPlace}
        maxLength={ROAD_REPORT_PLACE_MAX}
      />
      <Field
        label="Detalle (opcional)"
        value={note}
        onChangeText={setNote}
        multiline
        maxLength={ROAD_REPORT_NOTE_MAX}
      />
      {routes.data?.length ? (
        <Segmented
          label="Ruta afectada (opcional)"
          options={[
            { value: '', label: 'Ninguna' },
            ...routes.data.map((r) => ({ value: r.id, label: `${r.from.name} → ${r.to.name}` })),
          ]}
          value={routeId}
          onChange={setRouteId}
        />
      ) : null}
      <Segmented
        options={[
          { value: 'yes', label: 'Incluir mi ubicación' },
          { value: 'no', label: 'Sin ubicación' },
        ]}
        value={withGps ? 'yes' : 'no'}
        onChange={(value) => setWithGps(value === 'yes')}
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button
        title="Enviar reporte"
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
  const toast = useToast();
  const [asset, setAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const choose = async () => {
    setError(null);
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: 'images',
      quality: 0.55,
      allowsEditing: false,
    });
    if (result.canceled) return;
    const selected = result.assets[0];
    if (!selected) return;
    if (selected.fileSize && selected.fileSize > 5 * 1024 * 1024) {
      setError('La foto supera el límite de 5 MB. Elige otra.');
      return;
    }
    if (selected.mimeType !== 'image/jpeg' && selected.mimeType !== 'image/png') {
      setError('Elige una foto JPG o PNG.');
      return;
    }
    setAsset(selected);
  };

  const upload = async () => {
    if (!asset) return;
    setBusy(true);
    setError(null);
    try {
      const png = asset.mimeType === 'image/png';
      const form = new FormData();
      form.append('file', {
        uri: asset.uri,
        name: png ? 'evidencia.png' : 'evidencia.jpg',
        type: png ? 'image/png' : 'image/jpeg',
      } as unknown as Blob);
      await api.request(`/me/road-reports/${reportId}/evidence`, { method: 'PUT', form });
      setAsset(null);
      toast.show('Foto adjuntada. El equipo la revisará.', 'success');
      onUploaded();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Subheading>Foto del problema</Subheading>
      <Body muted>JPG o PNG · máximo 5 MB · se conserva privada hasta la verificación.</Body>
      <Button
        variant="secondary"
        title={asset ? 'Cambiar foto' : 'Elegir foto'}
        onPress={() => void choose()}
        disabled={busy}
      />
      {asset ? <Button title="Enviar foto" loading={busy} onPress={() => void upload()} /> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
    </Card>
  );
}
