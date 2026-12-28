import {
  ORGANIZATION_DOCUMENT_LABELS,
  type Organization,
  type OrganizationDocumentsResponse,
} from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { formatDate, statusVariant } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { reviewOrganizationDocument } from './actions';
import { LoadingBlock } from '@/components/ui/loading-block';

const STATUS_LABELS = { pending: 'Por revisar', accepted: 'Aceptado', rejected: 'Rechazado' };

export default function OrganizationDocumentsReviewPage({
  params,
}: PageProps<'/admin/organizations/[organizationId]/documents'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Documents params={params} />
    </Suspense>
  );
}

async function Documents({ params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params;
  await requirePlatformPermission('organizations.review');
  const result = await apiFetch<OrganizationDocumentsResponse>(
    `/admin/organizations/${encodeURIComponent(organizationId)}/documents`,
  );
  const pending = await apiFetch<Organization[]>('/admin/organizations?status=pending_review');
  const organization = pending.find((o) => o.id === organizationId);
  return (
    <div className="flex flex-col gap-4">
      <Link href="/admin" className="text-sm underline">
        ← Volver a la revisión
      </Link>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Documentos {organization ? `de ${organization.legalName}` : ''}</CardTitle>
            <CardDescription>
              Abrir un archivo queda registrado. Acepta o rechaza cada uno; para aprobar la
              organización deben estar todos aceptados y vigentes.
            </CardDescription>
          </div>
          {result.missing.length > 0 ? (
            <p className="rounded-md bg-amber-50 dark:bg-amber-500/15 p-3 text-sm text-amber-900 dark:text-amber-300">
              Faltan por subir:{' '}
              {result.missing.map((k) => ORGANIZATION_DOCUMENT_LABELS[k]).join(', ')}.
            </p>
          ) : null}
          <ul className="flex flex-col divide-y">
            {result.documents.map((document) => (
              <li key={document.id} className="flex flex-col gap-3 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{ORGANIZATION_DOCUMENT_LABELS[document.kind]}</p>
                  <Badge variant={statusVariant(document.status)}>
                    {STATUS_LABELS[document.status]}
                  </Badge>
                  {document.erased ? (
                    <span className="text-sm text-muted-foreground">
                      {document.fileName} (archivo borrado por plazo de conservación)
                    </span>
                  ) : (
                    <a
                      className="text-sm underline"
                      href={`/admin/organizations/${organizationId}/documents/${document.id}/file`}
                    >
                      {document.fileName}
                    </a>
                  )}
                  <span className="text-sm text-muted-foreground">
                    subido {formatDate(document.uploadedAt)}
                    {document.expiresOn ? ` · vence ${document.expiresOn}` : ''}
                  </span>
                </div>
                {document.rejectionReason ? (
                  <p className="text-sm text-muted-foreground">
                    Motivo: {document.rejectionReason}
                  </p>
                ) : null}
                <ActionForm
                  action={reviewOrganizationDocument}
                  hidden={{ organizationId, documentId: document.id }}
                >
                  <div className="flex flex-wrap gap-2">
                    <Input
                      name="reason"
                      maxLength={500}
                      placeholder="Motivo (obligatorio para rechazar)"
                      className="max-w-sm"
                    />
                    <SubmitButton name="decision" value="accept" size="sm">
                      Aceptar
                    </SubmitButton>
                    <SubmitButton
                      confirm="Se rechaza el documento y la empresa recibe el motivo para subir uno nuevo."
                      confirmTitle="¿Rechazar el documento?"
                      confirmLabel="Sí, rechazar"
                      name="decision"
                      value="reject"
                      size="sm"
                      variant="outline"
                    >
                      Rechazar
                    </SubmitButton>
                  </div>
                </ActionForm>
              </li>
            ))}
          </ul>
          {result.documents.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no subió ningún documento.</p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
