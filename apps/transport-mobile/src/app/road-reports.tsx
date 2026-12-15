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
  userMessage,
} from '@vtp/mobile-core';
import {
  ROAD_REPORT_CATEGORIES,
  ROAD_REPORT_CATEGORY_LABELS,
  ROAD_REPORT_STATUS_LABELS,
  type RoadReport,
  type RoadReportCategory,
  type RoadReportConfirmationKind,
} from '@vtp/shared-types';
import { useState } from 'react';
import { RefreshControl } from 'react-native';

export default function RoadReportsScreen() {
  const { api } = useAuth();
  const reports = useApi<RoadReport[]>('/me/road-reports');
  const [category, setCategory] = useState<RoadReportCategory>('bad_road');
  const [place, setPlace] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyReport, setBusyReport] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.request<RoadReport>('/me/road-reports', {
        method: 'POST',
        body: {
          category,
          place: place.trim(),
          ...(note.trim() ? { note: note.trim() } : {}),
        },
      });
      setPlace('');
      setNote('');
      await reports.reload();
    } catch (cause) {
      setError(userMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (report: RoadReport, kind: RoadReportConfirmationKind) => {
    setBusyReport(report.id);
    setError(null);
    try {
      await api.request<RoadReport>('/me/road-reports/' + report.id + '/confirm', {
        method: 'POST',
        body: { kind },
      });
      await reports.reload();
    } catch (cause) {
      setError(userMessage(cause));
    } finally {
      setBusyReport(null);
    }
  };

  return (
    <Screen
      refreshControl={
        <RefreshControl refreshing={reports.loading} onRefresh={() => void reports.reload()} />
      }
    >
      <Hero
        title="Estado de las vías"
        subtitle="Reporta problemas del camino y confirma si siguen ocurriendo."
      />
      {reports.error && !reports.data ? <Banner tone="error">{reports.error.userMessage}</Banner> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}

      <Subheading>Nuevo reporte</Subheading>
      <Card>
        <Body muted>
          Indica el tipo de incidencia y el lugar. El reporte no suspende rutas ni salidas por sí solo.
        </Body>
        <Segmented
          label="Qué ocurre"
          options={ROAD_REPORT_CATEGORIES.map((value) => ({
            value,
            label: ROAD_REPORT_CATEGORY_LABELS[value],
          }))}
          value={category}
          onChange={setCategory}
        />
        <Field
          label="Lugar"
          value={place}
          onChangeText={setPlace}
          maxLength={120}
          placeholder="Ej. Puente sobre el río, vía principal"
        />
        <Field
          label="Detalle (opcional)"
          value={note}
          onChangeText={setNote}
          maxLength={300}
          multiline
          placeholder="Describe brevemente lo que sucede"
        />
        <Button
          title="Enviar reporte"
          loading={busy}
          disabled={busy || place.trim().length < 3}
          onPress={() => void submit()}
        />
      </Card>

      <Subheading>Reportes recientes</Subheading>
      {reports.data?.length ? (
        reports.data.map((report) => (
          <Card key={report.id}>
            <Badge
              label={ROAD_REPORT_STATUS_LABELS[report.status]}
              tone={
                report.status === 'verified'
                  ? 'success'
                  : report.status === 'pending'
                    ? 'warning'
                    : report.status === 'rejected'
                      ? 'danger'
                      : 'neutral'
              }
            />
            <Subheading>{ROAD_REPORT_CATEGORY_LABELS[report.category]}</Subheading>
            <Body>{report.place}</Body>
            {report.note ? <Body muted>{report.note}</Body> : null}
            {report.routeName ? <Body muted>Ruta: {report.routeName}</Body> : null}
            <Body muted>
              {report.stillThere} siguen ahí · {report.cleared} ya pasaron
            </Body>
            {report.status === 'pending' || report.status === 'verified' ? (
              <>
                <Body muted>
                  {report.myConfirmation
                    ? 'Ya confirmaste este reporte. Puedes cambiar tu respuesta.'
                    : 'Confirma si la incidencia sigue o ya pasó.'}
                </Body>
                <Button
                  variant="secondary"
                  title="Sigue ahí"
                  loading={busyReport === report.id}
                  disabled={busyReport !== null || report.myConfirmation === 'still_there'}
                  onPress={() => void confirm(report, 'still_there')}
                />
                <Button
                  variant="link"
                  title="Ya pasó"
                  disabled={busyReport !== null || report.myConfirmation === 'cleared'}
                  onPress={() => void confirm(report, 'cleared')}
                />
              </>
            ) : null}
          </Card>
        ))
      ) : reports.data ? (
        <Body muted>No hay reportes activos en este momento.</Body>
      ) : null}
    </Screen>
  );
}
