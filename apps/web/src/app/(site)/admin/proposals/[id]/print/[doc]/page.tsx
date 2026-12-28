import {
  PROPOSAL_DOCUMENT_LABELS,
  PROPOSAL_DOCUMENTS,
  type Proposal,
  type ProposalDocument,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PrintButton } from '@/components/portal/print-button';
import { LoadingBlock } from '@/components/ui/loading-block';
import { ApiError, apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { Agreement, Checklist, Offer } from '../../../documents';

export const metadata: Metadata = { title: 'Imprimir propuesta' };

export default function PrintProposalPage({
  params,
}: PageProps<'/admin/proposals/[id]/print/[doc]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Print params={params} />
    </Suspense>
  );
}

/** The document on paper: the panel's menus do not print, only the sheet does. */
async function Print({ params }: { params: Promise<{ id: string; doc: string }> }) {
  await requirePlatformPermission('proposals.manage');
  const { id, doc } = await params;
  const kind = PROPOSAL_DOCUMENTS.find((d) => d === doc);
  if (!kind) notFound();
  let proposal: Proposal;
  try {
    proposal = await apiFetch<Proposal>(`/admin/proposals/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }
  const sheets: Record<ProposalDocument, React.ReactNode> = {
    acuerdo: <Agreement p={proposal} />,
    propuesta: <Offer p={proposal} />,
    lista: <Checklist p={proposal} />,
  };
  return (
    <>
      <div className="flex flex-col gap-3 print:hidden">
        <Link
          href={`/admin/proposals/${proposal.id}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {proposal.title}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {PROPOSAL_DOCUMENTS.map((d) => (
            <Link
              key={d}
              href={`/admin/proposals/${proposal.id}/print/${d}`}
              aria-current={d === kind ? 'page' : undefined}
              className={`rounded-md border px-3 py-1.5 text-sm ${d === kind ? 'bg-muted font-medium' : 'hover:bg-muted'}`}
            >
              {PROPOSAL_DOCUMENT_LABELS[d]}
            </Link>
          ))}
          <PrintButton label="Imprimir o guardar como PDF" />
        </div>
        <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
          Es un <strong>borrador</strong>: un abogado debe revisarlo antes de firmarlo. Lo que está
          subrayado en blanco se llena a mano o se completa en la propuesta.
        </p>
      </div>
      {sheets[kind]}
    </>
  );
}
