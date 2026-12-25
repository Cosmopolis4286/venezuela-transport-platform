'use client';

import { DOCUMENT_KIND_LABELS, type ApplicationDocument } from '@vtp/shared-types';
import { Check, ExternalLink, FileText, X } from 'lucide-react';
import { useActionState, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { SubmitButton } from '@/components/portal/action-form';
import { Input, Textarea } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { initialFormState } from '@/lib/form-state';
import { cn } from '@/lib/utils';
import { reviewApplication } from '../../actions';

type Verdict = '' | 'accepted' | 'rejected';

const isImage = (document: ApplicationDocument) =>
  document.contentType === 'image/jpeg' || document.contentType === 'image/png';

/**
 * Document review (ADR-123): the list of documents with Accept / Reject buttons on the left, and
 * the selected document next to them, so the reviewer decides without opening each file apart.
 * A rejection asks for its reason right there. PDFs open in their own tab (the site never allows
 * itself to be framed).
 */
export function ReviewForm({
  applicationId,
  documents,
}: {
  applicationId: string;
  documents: ApplicationDocument[];
}) {
  const [state, action, pending] = useActionState(reviewApplication, initialFormState);
  const [verdicts, setVerdicts] = useState<Record<string, Verdict>>(() =>
    Object.fromEntries(
      documents.map((d) => [d.id, d.status === 'pending' ? '' : (d.status as Verdict)]),
    ),
  );
  const [selectedId, setSelectedId] = useState(documents[0]?.id);
  const selected = documents.find((d) => d.id === selectedId);
  const reviewed = documents.filter((d) => verdicts[d.id]).length;
  const anyRejected = documents.some((d) => verdicts[d.id] === 'rejected');
  const fileUrl = (document: ApplicationDocument) =>
    `/admin/applications/${applicationId}/documents/${document.id}`;
  const set = (id: string, verdict: Verdict) => setVerdicts((all) => ({ ...all, [id]: verdict }));

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="applicationId" value={applicationId} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              {reviewed} de {documents.length} revisados
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setVerdicts(Object.fromEntries(documents.map((d) => [d.id, 'accepted'])))
              }
            >
              <Check className="h-4 w-4" />
              Aceptar todos
            </Button>
          </div>
          <ul className="flex flex-col gap-2">
            {documents.map((document) => {
              const verdict = verdicts[document.id] ?? '';
              const current = document.id === selectedId;
              return (
                <li
                  key={document.id}
                  className={cn(
                    'flex flex-col gap-2 rounded-lg border p-3 transition-colors',
                    current && 'border-primary/60 bg-primary/5',
                    verdict === 'accepted' && 'border-green-600/40',
                    verdict === 'rejected' && 'border-destructive/50',
                  )}
                >
                  <input type="hidden" name="documentId" value={document.id} />
                  <input type="hidden" name={`status:${document.id}`} value={verdict} />
                  <button
                    type="button"
                    onClick={() => setSelectedId(document.id)}
                    aria-pressed={current}
                    className="flex items-start gap-3 text-left"
                  >
                    <FileText className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
                    <span className="min-w-0">
                      <span className="block font-medium">
                        {DOCUMENT_KIND_LABELS[document.kind]}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {document.fileName} · {Math.ceil(document.sizeBytes / 1024)} KB
                        {document.expiresOn ? ` · vence ${document.expiresOn}` : ''}
                      </span>
                    </span>
                  </button>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Veredicto">
                    <Button
                      type="button"
                      size="sm"
                      variant={verdict === 'accepted' ? 'default' : 'outline'}
                      aria-pressed={verdict === 'accepted'}
                      onClick={() => set(document.id, verdict === 'accepted' ? '' : 'accepted')}
                    >
                      <Check className="h-4 w-4" />
                      Aceptar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={verdict === 'rejected' ? 'destructive' : 'outline'}
                      aria-pressed={verdict === 'rejected'}
                      onClick={() => {
                        set(document.id, verdict === 'rejected' ? '' : 'rejected');
                        setSelectedId(document.id);
                      }}
                    >
                      <X className="h-4 w-4" />
                      Rechazar
                    </Button>
                  </div>
                  {verdict === 'rejected' ? (
                    <Input
                      name={`reason:${document.id}`}
                      placeholder="Motivo del rechazo (obligatorio)"
                      defaultValue={document.rejectionReason ?? ''}
                      required
                      aria-label={`Motivo del rechazo: ${DOCUMENT_KIND_LABELS[document.kind]}`}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>

        <div className="flex flex-col gap-2 lg:sticky lg:top-20 lg:self-start">
          {selected ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">{DOCUMENT_KIND_LABELS[selected.kind]}</p>
                <a
                  href={fileUrl(selected)}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1 text-sm text-primary underline-offset-4 hover:underline"
                >
                  <ExternalLink className="h-4 w-4" />
                  Abrir en otra pestaña
                </a>
              </div>
              <div className="flex min-h-64 items-center justify-center overflow-hidden rounded-lg border bg-muted/30">
                {isImage(selected) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`${fileUrl(selected)}?inline=1`}
                    alt={`Vista previa: ${DOCUMENT_KIND_LABELS[selected.kind]}`}
                    className="max-h-[32rem] w-full object-contain"
                  />
                ) : (
                  <p className="p-6 text-center text-sm text-muted-foreground">
                    Los PDF se abren en otra pestaña.
                  </p>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>

      <Field
        label="Notas para el solicitante"
        htmlFor="notes"
        hint="Obligatorias al rechazar o pedir cambios."
      >
        <Textarea id="notes" name="notes" maxLength={1000} />
      </Field>
      {state.error ? <Alert variant="destructive">{state.error}</Alert> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          name="decision"
          value="approve"
          disabled={pending || anyRejected}
          title={anyRejected ? 'Hay documentos rechazados: pide cambios o rechaza.' : undefined}
          formNoValidate
        >
          Aprobar
        </Button>
        <Button
          type="submit"
          name="decision"
          value="request_changes"
          variant="outline"
          disabled={pending}
        >
          Pedir cambios
        </Button>
        <SubmitButton
          name="decision"
          value="reject"
          variant="destructive"
          disabled={pending}
          confirm="Se rechaza la solicitud y el solicitante recibe tus notas. No se puede deshacer."
          confirmTitle="¿Rechazar la solicitud?"
          confirmLabel="Sí, rechazar"
        >
          Rechazar solicitud
        </SubmitButton>
        {anyRejected ? (
          <p className="text-sm text-muted-foreground">
            Hay documentos rechazados: aprobar no está disponible.
          </p>
        ) : null}
      </div>
    </form>
  );
}
