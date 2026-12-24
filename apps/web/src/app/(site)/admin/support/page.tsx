import {
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_TICKET_STATUS_LABELS,
  type AdminSupportTicketSummary,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { AutoRefresh } from '@/components/portal/auto-refresh';
import { Badge } from '@/components/ui/badge';
import { LoadingBlock } from '@/components/ui/loading-block';
import { formatDateTime } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';

export const metadata: Metadata = { title: 'Solicitudes de soporte' };

export default function SupportInboxPage({ searchParams }: PageProps<'/admin/support'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Inbox searchParams={searchParams} />
    </Suspense>
  );
}

const FILTERS = [
  ['open', 'Esperando a soporte'],
  ['answered', 'Respondidas'],
  ['closed', 'Cerradas'],
] as const;
const STATUS_STYLE = { open: 'warning', answered: 'success', closed: 'secondary' } as const;

/** What people wrote from the help center (ADR-237): the ones waiting for an answer come first. */
async function Inbox({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePlatformPermission('support.manage');
  const raw = (await searchParams).status;
  const status = FILTERS.some(([key]) => key === raw) ? (raw as string) : 'open';
  const tickets = await apiFetch<AdminSupportTicketSummary[]>(
    `/admin/support/tickets?status=${status}`,
  );
  return (
    <>
      <AutoRefresh seconds={30} />
      <PageTitle>Solicitudes de soporte</PageTitle>
      <p className="text-sm text-muted-foreground">
        Lo que las personas escriben desde Ayuda y soporte. Las que llevan más tiempo esperando van
        primero; al responder, la persona recibe un aviso en la app y por correo.
      </p>
      <nav className="flex flex-wrap gap-2" aria-label="Estado">
        {FILTERS.map(([key, label]) => (
          <Link
            key={key}
            href={`/admin/support?status=${key}`}
            aria-current={key === status ? 'page' : undefined}
            className={`rounded-full border px-3 py-1 text-sm ${key === status ? 'border-primary bg-primary/10 font-medium' : 'hover:bg-accent'}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      {tickets.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          No hay solicitudes en este estado.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {tickets.map((ticket) => (
            <li key={ticket.id}>
              <Link
                href={`/admin/support/${ticket.id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-4 hover:bg-accent"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium">{ticket.subject}</span>
                  <span className="text-xs text-muted-foreground">
                    <span className="font-mono">{ticket.code}</span> · {ticket.requester.name} ·{' '}
                    {SUPPORT_CATEGORY_LABELS[ticket.category]} · {ticket.messageCount} mensaje
                    {ticket.messageCount === 1 ? '' : 's'} · {formatDateTime(ticket.updatedAt)}
                  </span>
                </span>
                <Badge variant={STATUS_STYLE[ticket.status]}>
                  {SUPPORT_TICKET_STATUS_LABELS[ticket.status]}
                </Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
