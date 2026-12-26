import {
  DELIVERY_CHANNELS,
  DELIVERY_STATUSES,
  NOTICE_TITLES,
  type DeliveryOverview,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { LoadingBlock } from '@/components/ui/loading-block';
import { formatDateTime } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { retryNotice } from '../actions';

export const metadata: Metadata = { title: 'Entrega de avisos' };

const CHANNEL_LABELS: Record<string, string> = {
  push: 'Teléfono',
  email: 'Correo',
  telegram: 'Telegram',
};
const STATUS_LABELS: Record<string, string> = { sent: 'Enviado', failed: 'Falló' };

/** Support: what happened to the notices (sent, failed, waiting to retry) — no message text (ADR-216). */
export default function NotificationDeliveryPage({
  searchParams,
}: PageProps<'/admin/notification-delivery'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({
  searchParams,
}: {
  searchParams: PageProps<'/admin/notification-delivery'>['searchParams'];
}) {
  await requirePlatformPermission('accounts.block');
  const raw = await searchParams;
  const one = (key: string) => (typeof raw[key] === 'string' ? (raw[key] as string) : '');
  const status = DELIVERY_STATUSES.find((s) => s === one('status')) ?? '';
  const channel = DELIVERY_CHANNELS.find((c) => c === one('channel')) ?? '';
  const userId = one('userId').slice(0, 36);
  const query = new URLSearchParams({ limit: '100' });
  if (status) query.set('status', status);
  if (channel) query.set('channel', channel);
  if (userId) query.set('userId', userId);
  const data = await apiFetch<DeliveryOverview>(`/admin/notification-delivery?${query}`);
  const link = (patch: Record<string, string>) => {
    const next = new URLSearchParams();
    const merged = { status, channel, userId, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) next.set(k, v);
    const qs = next.toString();
    return `/admin/notification-delivery${qs ? `?${qs}` : ''}`;
  };
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Entrega de avisos</PageTitle>
        <p className="text-sm text-muted-foreground">
          Lo que pasó con cada aviso: enviado, falló o esperando un reintento. No se guarda el texto
          de los avisos, solo el tipo, el canal y el error.
        </p>
      </div>
      <PortalStats>
        <PortalStat
          label="Enviados (24 h)"
          value={data.last24h.sent}
          href={link({ status: 'sent' })}
          note={
            data.last24h.sent + data.last24h.failed
              ? `${Math.round((data.last24h.sent * 100) / (data.last24h.sent + data.last24h.failed))} % de entrega`
              : undefined
          }
        />
        <PortalStat
          label="Fallidos (24 h)"
          value={data.last24h.failed}
          tone={data.last24h.failed ? 'warning' : 'default'}
          href={link({ status: 'failed' })}
        />
        <PortalStat
          label="Esperando reintento"
          value={data.pending}
          tone={data.pending ? 'warning' : 'default'}
        />
        <PortalStat
          label="Se rindieron"
          value={data.dead}
          tone={data.dead ? 'warning' : 'default'}
          note={data.dead ? 'Reintenta desde la cola' : undefined}
        />
      </PortalStats>
      {data.queue.length > 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-4">
            <CardTitle>Cola de reintentos</CardTitle>
            <CardDescription>
              Los avisos que se rindieron van primero. Reintentar los vuelve a poner en cola.
            </CardDescription>
            <DataTable
              caption="Cola de reintentos"
              rows={data.queue}
              rowKey={(n) => n.id}
              columns={[
                {
                  key: 'kind',
                  header: 'Aviso',
                  cell: (n) => (n.kind ? NOTICE_TITLES[n.kind] : '—'),
                },
                { key: 'recipients', header: 'Personas', cell: (n) => n.recipients },
                { key: 'attempts', header: 'Intentos', cell: (n) => n.attempts },
                {
                  key: 'status',
                  header: 'Estado',
                  cell: (n) =>
                    n.status === 'dead' ? (
                      <Badge variant="destructive">Se rindió</Badge>
                    ) : (
                      <span className="text-xs">
                        Próximo intento {formatDateTime(n.nextAttemptAt)}
                      </span>
                    ),
                },
                {
                  key: 'error',
                  header: 'Último error',
                  cell: (n) => <span className="text-xs">{n.lastError ?? '—'}</span>,
                },
                {
                  key: 'retry',
                  header: '',
                  cell: (n) =>
                    n.status === 'dead' ? (
                      <ActionForm action={retryNotice} hidden={{ noticeId: n.id }}>
                        <SubmitButton
                          size="sm"
                          variant="outline"
                          confirm="El aviso vuelve a la cola y se envía de nuevo a las personas que no lo recibieron."
                          confirmTitle="¿Reintentar el aviso?"
                          confirmLabel="Sí, reintentar"
                        >
                          Reintentar
                        </SubmitButton>
                      </ActionForm>
                    ) : null,
                },
              ]}
            />
          </CardContent>
        </Card>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span className="font-medium">Registro (los últimos 100)</span>
        <Link
          href={link({ status: '' })}
          className={status ? 'text-muted-foreground' : 'font-semibold'}
        >
          Todos
        </Link>
        {DELIVERY_STATUSES.map((s) => (
          <Link
            key={s}
            href={link({ status: s })}
            className={status === s ? 'font-semibold' : 'text-muted-foreground hover:underline'}
          >
            {STATUS_LABELS[s]}
          </Link>
        ))}
        <span className="text-muted-foreground">·</span>
        {DELIVERY_CHANNELS.map((c) => (
          <Link
            key={c}
            href={link({ channel: channel === c ? '' : c })}
            className={channel === c ? 'font-semibold' : 'text-muted-foreground hover:underline'}
          >
            {CHANNEL_LABELS[c]}
          </Link>
        ))}
        {userId ? (
          <Link href={link({ userId: '' })} className="text-muted-foreground hover:underline">
            Quitar filtro de persona
          </Link>
        ) : null}
      </div>
      <Card>
        <CardContent className="overflow-x-auto p-0">
          {data.records.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">No hay registros con ese filtro.</p>
          ) : (
            <DataTable
              caption="Registro de entrega"
              rows={data.records}
              rowKey={(r) => r.id}
              columns={[
                {
                  key: 'when',
                  header: 'Cuándo',
                  className: 'whitespace-nowrap',
                  cell: (r) => formatDateTime(r.createdAt),
                },
                {
                  key: 'who',
                  header: 'Persona',
                  cell: (r) => (
                    <Link href={link({ userId: r.userId })} className="hover:underline">
                      {r.email ?? r.userId.slice(0, 8)}
                    </Link>
                  ),
                },
                { key: 'kind', header: 'Aviso', cell: (r) => NOTICE_TITLES[r.kind] },
                { key: 'channel', header: 'Canal', cell: (r) => CHANNEL_LABELS[r.channel] },
                {
                  key: 'status',
                  header: 'Estado',
                  cell: (r) =>
                    r.status === 'sent' ? (
                      <Badge variant="secondary">Enviado</Badge>
                    ) : (
                      <Badge variant="destructive">Falló</Badge>
                    ),
                },
                {
                  key: 'error',
                  header: 'Detalle',
                  cell: (r) => <span className="text-xs">{r.error ?? r.reference ?? '—'}</span>,
                },
              ]}
            />
          )}
        </CardContent>
      </Card>
    </>
  );
}
