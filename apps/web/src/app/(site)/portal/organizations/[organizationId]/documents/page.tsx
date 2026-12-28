import {
  ORGANIZATION_DOCUMENT_HINTS,
  todayInVenezuela,
  ORGANIZATION_DOCUMENT_LABELS,
  type OrganizationDocumentsResponse,
} from '@vtp/shared-types';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { formatDate, statusVariant } from '@/lib/labels';
import { documentProgress, documentRows, expiryLabel } from '@/lib/org-documents';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { uploadOrganizationDocument } from './actions';

const STATUS_LABELS = { pending: 'En revisión', accepted: 'Aceptado', rejected: 'Rechazado' };

export default async function OrganizationDocumentsPage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/documents'>) {
  const { organizationId } = await params;
  await requireOrganizationPermission(organizationId, 'organization.manage');
  const result = await apiFetch<OrganizationDocumentsResponse>(
    `/organizations/${encodeURIComponent(organizationId)}/documents`,
  );
  const today = todayInVenezuela();
  const rows = documentRows(result, today);
  return (
    <Card>
      <CardContent className="flex flex-col gap-5 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Documentos de la empresa o línea</CardTitle>
          <CardDescription>
            VTP revisa estos papeles antes de afiliarte. Sube una foto JPG, PNG o un PDF de cada
            uno. Si cambias un documento, vuelve a revisión.
          </CardDescription>
        </div>
        <p className="text-sm font-medium" aria-live="polite">
          {documentProgress(rows)}
        </p>
        {result.complete ? (
          <p className="rounded-md bg-emerald-50 dark:bg-emerald-500/15 p-3 text-sm text-emerald-900 dark:text-emerald-300">
            Todos tus documentos están aceptados y vigentes.
          </p>
        ) : null}
        <ul className="flex flex-col divide-y">
          {rows.map(({ kind, document, state }) => {
            return (
              <li key={kind} className="flex flex-col gap-3 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{ORGANIZATION_DOCUMENT_LABELS[kind]}</p>
                  {document ? (
                    <Badge variant={statusVariant(document.status)}>
                      {STATUS_LABELS[document.status]}
                    </Badge>
                  ) : (
                    <Badge variant="warning">Falta</Badge>
                  )}
                  {state === 'expired' ? <Badge variant="destructive">Vencido</Badge> : null}
                  {state === 'expiring' && document?.expiresOn ? (
                    <Badge variant="warning">{expiryLabel(document.expiresOn, today)}</Badge>
                  ) : null}
                </div>
                <p className="text-sm text-muted-foreground">{ORGANIZATION_DOCUMENT_HINTS[kind]}</p>
                {document ? (
                  <p className="text-sm">
                    {document.erased ? (
                      <span>{document.fileName} (archivo borrado por plazo de conservación)</span>
                    ) : (
                      <a
                        className="underline"
                        href={`/portal/organizations/${organizationId}/documents/${document.id}/file`}
                      >
                        {document.fileName}
                      </a>
                    )}{' '}
                    · subido {formatDate(document.uploadedAt)}
                    {document.expiresOn ? ` · vence ${document.expiresOn}` : ''}
                  </p>
                ) : null}
                {document?.status === 'rejected' && document.rejectionReason ? (
                  <p className="text-sm text-destructive">Motivo: {document.rejectionReason}</p>
                ) : null}
                <ActionForm
                  action={uploadOrganizationDocument}
                  hidden={{ organizationId, kind }}
                  resetOnSuccess
                >
                  <div className="flex flex-wrap items-end gap-2">
                    <Input
                      name="file"
                      type="file"
                      accept="image/jpeg,image/png,application/pdf"
                      required
                      className="max-w-xs"
                      aria-label={`Archivo: ${ORGANIZATION_DOCUMENT_LABELS[kind]}`}
                    />
                    {kind === 'transport_permit' ? (
                      <Input
                        name="expiresOn"
                        type="date"
                        className="max-w-40"
                        aria-label="Vencimiento del permiso"
                      />
                    ) : null}
                    <SubmitButton size="sm" variant="outline">
                      {document ? 'Reemplazar' : 'Subir'}
                    </SubmitButton>
                  </div>
                </ActionForm>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
