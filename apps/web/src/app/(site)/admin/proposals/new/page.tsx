import type { Proposal, ProposalSummary } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/loading-block';
import { ApiError, apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { createProposal } from '../actions';
import { EMPTY_PROPOSAL, ProposalForm } from '../proposal-form';

export const metadata: Metadata = { title: 'Nueva propuesta' };

export default function NewProposalPage({ searchParams }: PageProps<'/admin/proposals/new'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <NewProposal searchParams={searchParams} />
    </Suspense>
  );
}

async function NewProposal({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePlatformPermission('proposals.manage');
  const raw = (await searchParams).copiar;
  const copyId = Array.isArray(raw) ? raw[0] : raw;
  // A copy starts from that proposal; a new one from the latest, so the platform's own data
  // (name, RIF, address, support) and terms are not typed again for every company.
  let base: Proposal | null = null;
  try {
    const id = copyId ?? (await apiFetch<ProposalSummary[]>('/admin/proposals'))[0]?.id;
    if (id) base = await apiFetch<Proposal>(`/admin/proposals/${encodeURIComponent(id)}`);
  } catch (error) {
    if (!(error instanceof ApiError && (error.status === 404 || error.status === 400))) throw error;
  }
  const value = base
    ? copyId
      ? { ...base, title: `Copia de ${base.title}` }
      : {
          ...EMPTY_PROPOSAL,
          vtpName: base.vtpName,
          vtpRif: base.vtpRif,
          vtpAddress: base.vtpAddress,
          supportChannel: base.supportChannel,
          supportHours: base.supportHours,
          pilotCommissionPercent: base.pilotCommissionPercent,
          afterCommissionPercent: base.afterCommissionPercent,
          jurisdiction: base.jurisdiction,
          city: base.city,
        }
    : EMPTY_PROPOSAL;
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin/proposals" className="text-sm text-muted-foreground hover:underline">
          ← Propuestas
        </Link>
        <PageTitle>Nueva propuesta</PageTitle>
        <p className="text-sm text-muted-foreground">
          {base
            ? 'Empezamos con los datos de VTP y las condiciones de la última propuesta.'
            : 'Escribe lo que sepas de la empresa; lo que dejes vacío se imprime como una línea para llenar a mano.'}
        </p>
      </div>
      <Card>
        <CardContent className="p-6">
          <ProposalForm action={createProposal} value={value} submitLabel="Crear propuesta" />
        </CardContent>
      </Card>
    </>
  );
}
