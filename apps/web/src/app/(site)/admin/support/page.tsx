import {
  ADMIN_QUEUE_LATE_HOURS,
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_TICKET_STATUS_LABELS,
  type AdminSupportCounts,
  type AdminSupportMetrics,
  type AdminSupportTicketSummary,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { AutoRefresh } from '@/components/portal/auto-refresh';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/loading-block';
import { waitLabel } from '@/lib/admin-queues';
import { currentTime } from '@/lib/clock';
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
/** A request waiting this long for an answer is marked as late (the same limit as the home). */
const LATE_AFTER_HOURS = ADMIN_QUEUE_LATE_HOURS.support;
const STATUS_STYLE = { open: 'warning', answered: 'success', closed: 'secondary' } as const;

/** "12 min", "3 h", "2 días": a span of minutes, as people say it. */
function spanLabel(minutes: number): string {
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))} min`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} h`;
  const days = Math.round(minutes / (24 * 60));
  return `${days} ${days === 1 ? 'día' : 'días'}`;
}

/** How fast and how well support answers (ADR-346): the last days and what is waiting now. */
function SupportMetrics({ metrics, now }: { metrics: AdminSupportMetrics; now: number }) {
  const stats: { label: string; value: string; note: string }[] = [
    {
      label: 'Esperando ahora',
      value: String(metrics.waiting.total),
      note: metrics.waiting.oldestAt
        ? `La más antigua espera ${waitLabel(metrics.waiting.oldestAt, now)} · ${metrics.waiting.over24h} con más de 24 h · ${metrics.waiting.over72h} con más de 72 h`
        : 'Nada pendiente',
    },
    {
      label: `Primera respuesta (${metrics.days} días)`,
      value: metrics.firstResponse ? spanLabel(metrics.firstResponse.medianMinutes) : '—',
      note: metrics.firstResponse
        ? `Mediana · ${metrics.firstResponse.within24hPercent} % en menos de 24 h`
        : 'Todavía sin respuestas',
    },
    {
      label: `Solicitudes (${metrics.days} días)`,
      value: String(metrics.opened),
      note: `${metrics.answered} ya tienen respuesta${
        metrics.byCategory.length
          ? ` · más frecuente: ${SUPPORT_CATEGORY_LABELS[metrics.byCategory[0]!.category]} (${metrics.byCategory[0]!.opened})`
          : ''
      }`,
    },
    {
      label: 'Valoración',
      value: metrics.rating ? `${metrics.rating.average.toFixed(1)} / 5` : '—',
      note: metrics.rating
        ? `${metrics.rating.count} ${metrics.rating.count === 1 ? 'valoración' : 'valoraciones'} de solicitudes cerradas en ${metrics.days} días`
        : 'Todavía sin valoraciones',
    },
  ];
  return (
    <section aria-label="Cómo va el soporte" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {stats.map((stat) => (
        <Card key={stat.label}>
          <CardContent className="flex flex-col gap-1 p-4">
            <p className="text-sm text-muted-foreground">{stat.label}</p>
            <p className="text-2xl font-semibold tabular-nums">{stat.value}</p>
            <p className="text-xs text-muted-foreground">{stat.note}</p>
          </CardContent>
        </Card>
      ))}
    </section>
  );
}

/** What people wrote from the help center (ADR-237): the ones waiting for an answer come first. */
async function Inbox({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePlatformPermission('support.manage');
  const raw = (await searchParams).status;
  const status = FILTERS.some(([key]) => key === raw) ? (raw as string) : 'open';
  const [tickets, counts, metrics] = await Promise.all([
    apiFetch<AdminSupportTicketSummary[]>(`/admin/support/tickets?status=${status}`),
    apiFetch<AdminSupportCounts>('/admin/support/tickets/counts'),
    apiFetch<AdminSupportMetrics>('/admin/support/tickets/metrics'),
  ]);
  const now = currentTime();
  return (
    <>
      <AutoRefresh seconds={30} />
      <PageTitle>Solicitudes de soporte</PageTitle>
      <p className="text-sm text-muted-foreground">
        Lo que las personas escriben desde Ayuda y soporte. Las que llevan más tiempo esperando van
        primero; al responder, la persona recibe un aviso en la app y por correo.
      </p>
      <SupportMetrics metrics={metrics} now={now} />
      <nav className="flex flex-wrap gap-2" aria-label="Estado">
        {FILTERS.map(([key, label]) => (
          <Link
            key={key}
            href={`/admin/support?status=${key}`}
            aria-current={key === status ? 'page' : undefined}
            className={`rounded-full border px-3 py-1 text-sm ${key === status ? 'border-primary bg-primary/10 font-medium' : 'hover:bg-accent'}`}
          >
            {label}{' '}
            <span className="text-muted-foreground tabular-nums">
              {counts[key as keyof AdminSupportCounts]}
            </span>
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
                    {ticket.organization ? `${ticket.organization.name} · ` : ''}
                    {SUPPORT_CATEGORY_LABELS[ticket.category]} · {ticket.messageCount} mensaje
                    {ticket.messageCount === 1 ? '' : 's'} · {formatDateTime(ticket.updatedAt)}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  {ticket.status === 'open' ? (
                    <span
                      className={
                        now - Date.parse(ticket.updatedAt) >= LATE_AFTER_HOURS * 3_600_000
                          ? 'text-sm font-medium text-destructive'
                          : 'text-sm text-muted-foreground'
                      }
                    >
                      Espera {waitLabel(ticket.updatedAt, now)}
                    </span>
                  ) : null}
                  <Badge variant={STATUS_STYLE[ticket.status]}>
                    {SUPPORT_TICKET_STATUS_LABELS[ticket.status]}
                  </Badge>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
