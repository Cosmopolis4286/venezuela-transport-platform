import {
  type ApplicationDocument,
  type DocumentKind,
  type DocumentRenewal,
  type ProviderApplication,
} from '@vtp/shared-types';
import {
  ApiError,
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Field,
  Row,
  formatDate,
  statusTone,
  useAuth,
  userMessage,
} from '@vtp/mobile-core';
import { useState } from 'react';
import { useT } from '@/i18n/use-t';
import { captureDocument, documentForm, pickDocument, type UploadAsset } from '@/lib/upload';
import { isDateBetween } from '@/lib/validation';

/**
 * One required document: what was uploaded, its review verdict, and upload or replace. Approved
 * drivers renew the ones that expire (`renewable`, ADR-042): the new copy waits for review.
 */
export function DocumentRow({
  kind,
  document,
  editable,
  renewable = false,
  expiry,
  renewal,
  onUploaded,
}: {
  kind: DocumentKind;
  document: ApplicationDocument | undefined;
  editable: boolean;
  renewable?: boolean;
  /** Set when it expires within 30 days or already expired. */
  expiry?: { expired: boolean };
  renewal?: DocumentRenewal;
  onUploaded: (application: ProviderApplication) => void;
}) {
  const { api } = useAuth();
  const { t, locale } = useT();
  const [expiresOn, setExpiresOn] = useState(renewable ? '' : (document?.expiresOn ?? ''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const invalidDate = expiresOn !== '' && !isDateBetween(expiresOn, '2000-01-01', '2100-12-31');

  const upload = async (source: 'file' | 'camera' = 'file') => {
    setError(null);
    let asset: UploadAsset | null;
    if (source === 'camera') {
      const taken = await captureDocument();
      if (taken.status === 'denied') {
        setError(t.application.noCamera);
        return;
      }
      asset = taken.status === 'photo' ? taken.asset : null;
    } else {
      asset = await pickDocument();
    }
    if (!asset) return;
    setBusy(true);
    try {
      onUploaded(
        await api.request<ProviderApplication>(
          `/me/application/${renewable ? 'renewals' : 'documents'}/${kind}`,
          {
            method: 'PUT',
            form: documentForm(asset, expiresOn || undefined),
          },
        ),
      );
      if (renewable) setExpiresOn('');
    } catch (e) {
      setError(
        e instanceof ApiError && e.code === 'VALIDATION_FAILED'
          ? renewable
            ? t.application.fileRejectedRenewal
            : t.application.fileRejected
          : userMessage(e),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Body>{t.application.docKind[kind]}</Body>
      {document ? (
        <>
          <Row>
            <Badge
              label={t.application.docReview[document.status]}
              tone={statusTone(document.status)}
            />
            <Body muted>{document.fileName}</Body>
          </Row>
          {document.expiresOn ? (
            <Body muted>
              {t.application.expiresOn(formatDate(`${document.expiresOn}T12:00:00Z`, locale))}
            </Body>
          ) : null}
          {document.rejectionReason ? (
            <Banner tone="error">{document.rejectionReason}</Banner>
          ) : null}
          {expiry && !renewal ? (
            <Banner tone={expiry.expired ? 'error' : 'warning'}>
              {expiry.expired
                ? t.application.expiredBlocked(kind === 'liability_insurance')
                : t.application.expiresSoon}
            </Banner>
          ) : null}
        </>
      ) : (
        <Badge label={t.application.absent} tone="warning" />
      )}
      {renewal?.status === 'pending' ? (
        <Banner tone="info">
          {t.application.renewalPending(formatDate(`${renewal.expiresOn}T12:00:00Z`, locale))}
        </Banner>
      ) : null}
      {renewal?.status === 'rejected' ? (
        <Banner tone="error">{t.application.renewalRejected(renewal.rejectionReason)}</Banner>
      ) : null}
      {renewable ? (
        <>
          <Field
            label={t.application.renewalExpiry}
            placeholder={t.application.datePlaceholder}
            mask="date"
            value={expiresOn}
            onChangeText={setExpiresOn}
            error={invalidDate ? t.application.badDate : undefined}
          />
          {error ? <Banner tone="error">{error}</Banner> : null}
          <Button
            variant={expiry ? 'primary' : 'secondary'}
            title={
              renewal?.status === 'pending' ? t.application.replaceRenewal : t.application.renew
            }
            loading={busy}
            disabled={!isDateBetween(expiresOn, '2000-01-01', '2100-12-31')}
            onPress={() => void upload()}
          />
        </>
      ) : null}
      {editable ? (
        <>
          <Field
            label={t.application.expiryOptional}
            placeholder={t.application.datePlaceholder}
            mask="date"
            value={expiresOn}
            onChangeText={setExpiresOn}
            error={invalidDate ? t.application.badDate : undefined}
          />
          {error ? <Banner tone="error">{error}</Banner> : null}
          <Button
            variant={document ? 'secondary' : 'primary'}
            title={document ? t.application.replaceFile : t.application.uploadFile}
            loading={busy}
            disabled={invalidDate}
            onPress={() => void upload()}
          />
          <Button
            variant="link"
            title={t.application.takePhoto}
            disabled={invalidDate || busy}
            onPress={() => void upload('camera')}
          />
        </>
      ) : null}
    </Card>
  );
}
