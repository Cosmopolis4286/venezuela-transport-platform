import { DOCUMENT_KIND_LABELS, type DocumentException } from '@vtp/shared-types';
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
      setError(e instanceof ApiError ? userMessage(e) : 'No pudimos guardar tu confirmación.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      {shown.map((exception) => {
        const name = DOCUMENT_KIND_LABELS[exception.kind];
        if (exception.state === 'expired') {
          return (
            <Banner key={exception.id} tone="error">
              Venció el plazo para presentar: {name}. Mientras no la subas y la aprobemos, no puedes
              recibir viajes{exception.kind === 'liability_insurance' ? ' ni tu vehículo' : ''}.
            </Banner>
          );
        }
        return (
          <Card key={exception.id}>
            <Subheading>Plazo para presentar un documento</Subheading>
            <Body>
              {name}: puedes trabajar sin ella hasta el {exception.expiresOn}. Súbela antes de esa
              fecha; no se prorroga.
            </Body>
            {exception.state === 'pending' ? (
              <>
                <Body muted>Para que el plazo cuente, lee y acepta:</Body>
                <Body muted>
                  • Conduzco bajo mi propia responsabilidad. VTP no es mi empleador ni mi
                  aseguradora y no cubre daños ni lesiones.
                </Body>
                <Body muted>
                  • Respondo yo por los daños y lesiones que cause a pasajeros y a terceros, aunque
                  me falte este documento.
                </Body>
                {exception.kind === 'liability_insurance' ? (
                  <Body muted>
                    • Sin póliza RCV vigente, ningún seguro cubre esos daños: los pago yo.
                  </Body>
                ) : null}
                <Body muted>
                  • Al vencer el plazo sin el documento dejo de recibir viajes hasta presentarlo.
                </Body>
                {error ? <Banner tone="error">{error}</Banner> : null}
                <Button
                  title="He leído y acepto"
                  loading={busy === exception.id}
                  onPress={() => void accept(exception.id)}
                />
              </>
            ) : (
              <Body muted>Ya aceptaste las condiciones de este plazo.</Body>
            )}
          </Card>
        );
      })}
    </>
  );
}
