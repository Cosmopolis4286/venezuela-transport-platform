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
import { router } from 'expo-router';
import { useState } from 'react';
import { RefreshControl } from 'react-native';
import { useT } from '@/i18n/use-t';

export default function RoadReportsScreen() {
  const { api, state } = useAuth();
  const { t } = useT();
  const signedIn = state.status === 'signedIn';
  const reports = useApi<RoadReport[]>(signedIn ? '/me/road-reports' : '/road-reports');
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
      <Hero title={t.roadReports.title} subtitle={t.roadReports.intro} />
      {reports.error && !reports.data ? <Banner tone="error">{reports.error.userMessage}</Banner> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}

      <Subheading>{t.roadReports.createTitle}</Subheading>
      {signedIn ? (
        <Card>
          <Body muted>{t.roadReports.createHint}</Body>
          <Segmented
            label={t.roadReports.category}
            options={ROAD_REPORT_CATEGORIES.map((value) => ({
              value,
              label: t.roadReports.categories[value],
            }))}
            value={category}
            onChange={setCategory}
          />
          <Field
            label={t.roadReports.place}
            value={place}
            onChangeText={setPlace}
            maxLength={120}
            placeholder={t.roadReports.placePlaceholder}
          />
          <Field
            label={t.roadReports.note}
            value={note}
            onChangeText={setNote}
            maxLength={300}
            multiline
            placeholder={t.roadReports.notePlaceholder}
          />
          <Button
            title={t.roadReports.send}
            loading={busy}
            disabled={busy || place.trim().length < 3}
            onPress={() => void submit()}
          />
        </Card>
      ) : (
        <Card>
          <Body muted>{t.roadReports.signInHint}</Body>
          <Button title={t.roadReports.signIn} onPress={() => router.push('/sign-in')} />
        </Card>
      )}

      <Subheading>{t.roadReports.listTitle}</Subheading>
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
            <Subheading>{t.roadReports.categories[report.category]}</Subheading>
            <Body>{report.place}</Body>
            {report.note ? <Body muted>{report.note}</Body> : null}
            {report.routeName ? <Body muted>{t.roadReports.route}: {report.routeName}</Body> : null}
            <Body muted>
              {t.roadReports.confirmations(report.stillThere, report.cleared)}
            </Body>
            {signedIn && (report.status === 'pending' || report.status === 'verified') ? (
              <>
                <Body muted>
                  {report.myConfirmation
                    ? t.roadReports.yourConfirmation
                    : t.roadReports.confirmHint}
                </Body>
                <Button
                  variant="secondary"
                  title={t.roadReports.stillThere}
                  loading={busyReport === report.id}
                  disabled={busyReport !== null || report.myConfirmation === 'still_there'}
                  onPress={() => void confirm(report, 'still_there')}
                />
                <Button
                  variant="link"
                  title={t.roadReports.cleared}
                  disabled={busyReport !== null || report.myConfirmation === 'cleared'}
                  onPress={() => void confirm(report, 'cleared')}
                />
              </>
            ) : null}
          </Card>
        ))
      ) : reports.data ? (
        <Body muted>{t.roadReports.empty}</Body>
      ) : null}
    </Screen>
  );
}
