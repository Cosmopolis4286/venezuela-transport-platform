import {
  PROPOSAL_DOCUMENT_LABELS,
  PROPOSAL_DOCUMENTS,
  type Proposal,
  type ProposalInput,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/loading-block';
import { formatDateTime } from '@/lib/labels';
import { ApiError, apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { deleteProposal, updateProposal } from '../actions';
import { ProposalForm } from '../proposal-form';

export const metadata: Metadata = { title: 'Propuesta' };

export default function ProposalPage({ params }: PageProps<'/admin/proposals/[id]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <One params={params} />
    </Suspense>
  );
}

async function One({ params }: { params: Promise<{ id: string }> }) {
  await requirePlatformPermission('proposals.manage');
  const { id } = await params;
  let proposal: Proposal;
  try {
    proposal = await apiFetch<Proposal>(`/admin/proposals/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const value: ProposalInput = proposal;
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin/proposals" className="text-sm text-muted-foreground hover:underline">
          ← Propuestas
        </Link>
        <PageTitle>{proposal.title}</PageTitle>
        <p className="text-sm text-muted-foreground">
          {proposal.companyName} · actualizada {formatDateTime(proposal.updatedAt)}
          {proposal.createdBy ? ` · creada por ${proposal.createdBy}` : ''}
        </p>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-3 p-6">
          <CardTitle>Imprimir</CardTitle>
          <p className="text-sm text-muted-foreground">
            Se abre con los datos de abajo (guárdalos antes si los cambiaste). Desde ahí, «Imprimir»
            permite también guardar como PDF.
          </p>
          <div className="flex flex-wrap gap-3 text-sm">
            {PROPOSAL_DOCUMENTS.map((doc) => (
              <Link
                key={doc}
                href={`/admin/proposals/${proposal.id}/print/${doc}`}
                className="rounded-md border px-3 py-2 hover:bg-muted"
              >
                {PROPOSAL_DOCUMENT_LABELS[doc]}
              </Link>
            ))}
            <Link
              href={`/admin/proposals/new?copiar=${proposal.id}`}
              className="rounded-md border px-3 py-2 hover:bg-muted"
            >
              Duplicar para otra empresa
            </Link>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="p-6">
          <ProposalForm
            action={updateProposal}
            value={value}
            hidden={{ id: proposal.id }}
            submitLabel="Guardar cambios"
          />
        </CardContent>
      </Card>
      <ActionForm action={deleteProposal} hidden={{ id: proposal.id }}>
        <div>
          <SubmitButton
            variant="outline"
            confirm="La propuesta se borra para siempre. Lo que ya imprimiste no cambia."
            confirmTitle="¿Borrar la propuesta?"
            confirmLabel="Sí, borrar"
          >
            Borrar propuesta
          </SubmitButton>
        </div>
      </ActionForm>
    </>
  );
}
