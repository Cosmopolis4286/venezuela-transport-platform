import {
  isRenewableDocument,
  requiredDocuments,
  type ProviderApplication,
} from '@vtp/shared-types';
import {
  ApiError,
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Heading,
  LoadError,
  Row,
  Screen,
  SkeletonList,
  Subheading,
  formatDate,
  statusTone,
  useApi,
  useAuth,
  userMessage,
} from '@vtp/mobile-core';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { RefreshControl } from 'react-native';
import { DocumentRow } from '@/components/document-row';
import { ExceptionsCard } from '@/components/exceptions-card';
import { useT } from '@/i18n/use-t';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

const EDITABLE = new Set(['draft', 'changes_requested']);

export default function ApplicationScreen() {
  const { t, locale } = useT();
  const { api, reload: reloadUser } = useAuth();
  const resource = useApi<ProviderApplication>('/me/application');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useRefreshOnFocus(resource.reload);

  const application = resource.data;

  if (resource.error?.code === 'NOT_FOUND') return <Redirect href="/application/edit" />;
  if (!application) {
    return (
      <Screen>
        {resource.error ? (
          <LoadError onRetry={resource.reload} loading={resource.loading}>
            {resource.error.userMessage}
          </LoadError>
        ) : (
          <SkeletonList count={3} />
        )}
      </Screen>
    );
  }

  const editable = EDITABLE.has(application.status);
  const kinds = requiredDocuments(application.desiredRole, application.providesVehicle);

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      resource.mutate(
        await api.request<ProviderApplication>('/me/application/submit', { method: 'POST' }),
      );
    } catch (e) {
      setError(
        e instanceof ApiError && e.code === 'VALIDATION_FAILED'
          ? t.application.needsRepair
          : userMessage(e),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen
      refreshControl={
        <RefreshControl
          refreshing={resource.loading}
          onRefresh={() => {
            void resource.reload();
            void reloadUser().catch(() => undefined);
          }}
        />
      }
    >
      <Row>
        {/* What they drive with VTP (ADR-039); older applications had no vehicle type. */}
        <Heading>
          {application.mode
            ? t.application.modeTitle(application.mode === 'motorcycle')
            : t.application.title}
        </Heading>
        <Badge
          label={t.applicationStatus[application.status]}
          tone={statusTone(application.status)}
        />
      </Row>
      <StatusExplanation application={application} />
      {application.expiring.some((e) => e.expired) ? (
        <Banner tone="error">{t.application.expiredAlert}</Banner>
      ) : application.expiring.length ? (
        <Banner tone="warning">{t.application.expiringAlert}</Banner>
      ) : null}

      {editable ? <Progress application={application} kinds={kinds} /> : null}

      <ExceptionsCard
        exceptions={application.exceptions}
        onChange={(exceptions) => resource.mutate({ ...application, exceptions })}
      />

      <Card>
        <Subheading>{t.application.yourData}</Subheading>
        <Body>
          {application.firstName} {application.lastName}
        </Body>
        <Body muted>
          {application.documentType}-{application.documentNumber} ·{' '}
          {t.application.born(formatDate(`${application.birthDate}T12:00:00Z`, locale))}
        </Body>
        {application.city || application.state ? (
          <Body muted>{[application.city, application.state].filter(Boolean).join(', ')}</Body>
        ) : null}
        {application.vehicle ? (
          <Body muted>
            {t.application.vehicle(
              `${application.vehicle.make} ${application.vehicle.model} ${application.vehicle.year} · ${application.vehicle.color} · ${application.vehicle.plate}`,
            )}
          </Body>
        ) : null}
        {editable ? (
          <Button
            variant="secondary"
            title={t.application.editData}
            onPress={() => router.push('/application/edit')}
          />
        ) : null}
      </Card>

      <Subheading>{t.application.documents}</Subheading>
      {editable ? <Body muted>{t.application.uploadHint}</Body> : null}
      {kinds.map((kind) => (
        <DocumentRow
          key={`${kind}-${application.documents.find((d) => d.kind === kind)?.id ?? 'none'}`}
          kind={kind}
          document={application.documents.find((d) => d.kind === kind)}
          editable={editable}
          // Approved drivers keep their papers current (ADR-042).
          renewable={application.status === 'approved' && isRenewableDocument(kind)}
          expiry={application.expiring.find((e) => e.kind === kind)}
          renewal={application.renewals.find((r) => r.kind === kind)}
          onUploaded={resource.mutate}
        />
      ))}

      {editable ? (
        <>
          {error ? <Banner tone="error">{error}</Banner> : null}
          {application.missingDocuments.length ? (
            <Body muted>{t.application.missing(application.missingDocuments.length)}</Body>
          ) : null}
          <Button
            title={t.application.submit}
            loading={submitting}
            disabled={application.missingDocuments.length > 0}
            onPress={() => void submit()}
          />
        </>
      ) : null}
    </Screen>
  );
}

/** Where the applicant is: data, documents, send. Counts a waived document as done. */
function Progress({
  application,
  kinds,
}: {
  application: ProviderApplication;
  kinds: ReturnType<typeof requiredDocuments>;
}) {
  const { t } = useT();
  const done = kinds.length - application.missingDocuments.length;
  const rejected = application.documents.filter((d) => d.status === 'rejected').length;
  return (
    <Card>
      <Subheading>{t.application.progress}</Subheading>
      <Body>✔ {t.application.stepData}</Body>
      <Body>
        {done === kinds.length ? '✔' : '•'} {t.application.stepDocuments(done, kinds.length)}
      </Body>
      {rejected ? (
        <Banner tone="error">
          {rejected === 1 ? t.application.rejectedOne : t.application.rejectedMany(rejected)}
        </Banner>
      ) : null}
      <Body muted>
        {application.missingDocuments.length === 0 && rejected === 0
          ? t.application.stepReady
          : t.application.stepWaiting}
      </Body>
    </Card>
  );
}

function StatusExplanation({ application }: { application: ProviderApplication }) {
  const { t, locale } = useT();
  switch (application.status) {
    case 'draft':
      return <Banner tone="info">{t.application.draftHint}</Banner>;
    case 'submitted':
      return (
        <Banner tone="warning">
          {t.application.submittedHint(
            formatDate(application.submittedAt ?? application.createdAt, locale),
          )}
        </Banner>
      );
    case 'changes_requested':
      return <Banner tone="warning">{t.application.changesHint(application.reviewNotes)}</Banner>;
    case 'approved':
      return (
        <Banner tone="success">
          {t.application.approvedHint(application.mode === 'motorcycle')}
        </Banner>
      );
    case 'rejected':
      return <Banner tone="error">{t.application.rejectedHint(application.reviewNotes)}</Banner>;
  }
}
