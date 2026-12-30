import { type DocumentException } from '@vtp/shared-types';
import {
  ApiError,
  Banner,
  Body,
  Button,
  Card,
  Subheading,
  useAuth,
  userMessage,
} from '@vtp/mobile-core';
import { useState } from 'react';
import { useT } from '@/i18n/use-t';

/**
 * A document the platform let the driver present late (ADR-072). The driver confirms the
 * conditions here; until then the exception does not count. The text matches the conditions for
 * independent drivers (docs/legal).
 */
export function ExceptionsCard({
  exceptions,
  onChange,
}: {
  exceptions: DocumentException[];
  onChange: (next: DocumentException[]) => void;
}) {
  const { api } = useAuth();
  const { t } = useT();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = exceptions.filter((e) => e.state !== 'revoked' && e.state !== 'resolved');
  if (!shown.length) return null;

  const accept = async (id: string) => {
    setBusy(id);
    setError(null);
    try {
      onChange(
        await api.request<DocumentException[]>(`/me/application/exceptions/${id}/acknowledge`, {
          method: 'POST',
        }),
      );
    } catch (e) {
      setError(e instanceof ApiError ? userMessage(e) : t.application.exceptionSaveFailed);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      {shown.map((exception) => {
        const name = t.application.docKind[exception.kind];
        if (exception.state === 'expired') {
          return (
            <Banner key={exception.id} tone="error">
              {t.application.exceptionExpired(name, exception.kind === 'liability_insurance')}
            </Banner>
          );
        }
        return (
          <Card key={exception.id}>
            <Subheading>{t.application.exceptionTitle}</Subheading>
            <Body>{t.application.exceptionBody(name, exception.expiresOn)}</Body>
            {exception.state === 'pending' ? (
              <>
                <Body muted>{t.application.exceptionRead}</Body>
                <Body muted>{t.application.exceptionOwnRisk}</Body>
                <Body muted>{t.application.exceptionLiable}</Body>
                {exception.kind === 'liability_insurance' ? (
                  <Body muted>{t.application.exceptionNoPolicy}</Body>
                ) : null}
                <Body muted>{t.application.exceptionStop}</Body>
                {error ? <Banner tone="error">{error}</Banner> : null}
                <Button
                  title={t.application.exceptionAccept}
                  loading={busy === exception.id}
                  onPress={() => void accept(exception.id)}
                />
              </>
            ) : (
              <Body muted>{t.application.exceptionAccepted}</Body>
            )}
          </Card>
        );
      })}
    </>
  );
}
