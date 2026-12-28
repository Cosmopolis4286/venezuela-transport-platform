import {
  PROPOSAL_DOCUMENT_LABELS,
  PROPOSAL_DOCUMENTS,
  type ProposalSummary,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/loading-block';
import { formatDateTime } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';

export const metadata: Metadata = { title: 'Propuestas para empresas' };

export default function ProposalsPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Proposals />
    </Suspense>
  );
}

/** Proposals printed for transport companies (ADR-332): administrators only. */
async function Proposals() {
  await requirePlatformPermission('proposals.manage');
  const list = await apiFetch<ProposalSummary[]>('/admin/proposals');
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PageTitle>Propuestas para empresas</PageTitle>
          <Link
            href="/admin/proposals/new"
            className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground"
          >
            Nueva propuesta
          </Link>
        </div>
        <p className="text-sm text-muted-foreground">
          Guarda los datos de cada empresa y, desde ahí, imprime el acuerdo de piloto, la propuesta
          comercial y la hoja «qué traer». Son borradores: un abogado debe revisarlos antes de
          firmarlos.
        </p>
      </div>
      {list.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Todavía no hay propuestas. Crea la primera con «Nueva propuesta».
          </CardContent>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((p) => (
            <li key={p.id}>
              <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="flex flex-col">
                    <Link href={`/admin/proposals/${p.id}`} className="font-medium hover:underline">
                      {p.title}
                    </Link>
                    <span className="text-sm text-muted-foreground">
                      {p.companyName} · actualizada {formatDateTime(p.updatedAt)}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-3 text-sm">
                    {PROPOSAL_DOCUMENTS.map((doc) => (
                      <Link
                        key={doc}
                        href={`/admin/proposals/${p.id}/print/${doc}`}
                        className="text-primary hover:underline"
                      >
                        {PROPOSAL_DOCUMENT_LABELS[doc]}
                      </Link>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
