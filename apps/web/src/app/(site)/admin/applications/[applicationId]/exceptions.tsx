import {
  DOCUMENT_EXCEPTION_REASON_MAX,
  DOCUMENT_KIND_LABELS,
  type DocumentException,
  type DocumentExceptionRule,
  type DocumentExceptionState,
  DOCUMENT_EXCEPTION_CEILING_DAYS,
} from '@vtp/shared-types';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { grantDocumentException, revokeDocumentException } from '../../document-exceptions/actions';

const STATE_LABELS: Record<DocumentExceptionState, string> = {
  pending: 'Esperando que el conductor confirme',
  active: 'Vigente',
  expired: 'Vencida sin el documento',
  revoked: 'Anulada',
  resolved: 'Resuelta: ya subió el documento',
};

/** Temporary exceptions to a required document of this application (ADR-072). */
export function Exceptions({
  applicationId,
  exceptions,
  rules,
  canGrant,
}: {
  applicationId: string;
  exceptions: DocumentException[];
  rules: DocumentExceptionRule[];
  canGrant: boolean;
}) {
  const options = rules.filter((rule) => !exceptions.some((e) => e.kind === rule.kind));
  if (!exceptions.length && !(canGrant && options.length)) return null;
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Excepciones de documentos</CardTitle>
          <CardDescription>
            Dispensa temporal de un documento que el conductor tiene en trámite. Se hace en persona:
            comprueba el comprobante del trámite y anota el motivo.
          </CardDescription>
        </div>
        {exceptions.length > 0 ? (
          <ul className="flex flex-col divide-y">
            {exceptions.map((exception) => (
              <li key={exception.id} className="flex flex-col gap-1 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{DOCUMENT_KIND_LABELS[exception.kind]}</span>
                  <Badge variant={exception.state === 'active' ? 'default' : 'outline'}>
                    {STATE_LABELS[exception.state]}
                  </Badge>
                  <span className="text-muted-foreground">hasta {exception.expiresOn}</span>
                </div>
                <p className="text-muted-foreground">{exception.reason}</p>
                {canGrant && (exception.state === 'pending' || exception.state === 'active') ? (
                  <ActionForm action={revokeDocumentException}>
                    <input type="hidden" name="applicationId" value={applicationId} />
                    <input type="hidden" name="exceptionId" value={exception.id} />
                    <SubmitButton
                      confirm="La excepción deja de valer y la empresa tendrá que cumplir el requisito."
                      confirmTitle="¿Anular la excepción?"
                      confirmLabel="Sí, anular"
                    >
                      Anular
                    </SubmitButton>
                  </ActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {canGrant && options.length > 0 ? (
          <ActionForm action={grantDocumentException} resetOnSuccess>
            <input type="hidden" name="applicationId" value={applicationId} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Documento" htmlFor="exception-kind">
                <Select id="exception-kind" name="kind">
                  {options.map((rule) => (
                    <option key={rule.kind} value={rule.kind}>
                      {DOCUMENT_KIND_LABELS[rule.kind]} (hasta {rule.maxDays} días)
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Días" htmlFor="exception-days">
                <Input
                  id="exception-days"
                  name="days"
                  type="number"
                  min={1}
                  max={DOCUMENT_EXCEPTION_CEILING_DAYS}
                  step={1}
                  defaultValue={15}
                />
              </Field>
            </div>
            <Field label="Motivo (queda registrado)" htmlFor="exception-reason">
              <Textarea
                id="exception-reason"
                name="reason"
                required
                minLength={10}
                maxLength={DOCUMENT_EXCEPTION_REASON_MAX}
                rows={3}
              />
            </Field>
            <SubmitButton>Conceder excepción</SubmitButton>
          </ActionForm>
        ) : null}
      </CardContent>
    </Card>
  );
}
