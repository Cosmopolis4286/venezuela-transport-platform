import {
  CHANGE_ENTITIES,
  CHANGE_ENTITY_LABELS,
  type ChangeEntity,
  type ChangeRecord,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { DataTable } from '@/components/ui/data-table';
import { PageTitle } from '@/components/layout/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { formatDateTime } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';

export const metadata: Metadata = { title: 'Historial de cambios' };

const show = (value: unknown) =>
  value === null || value === undefined
    ? '—'
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value);

/** Who changed rates, payment accounts, official fares, the BCV rate and zones, and from what (ADR-097). */
export default async function ChangeHistoryPage({
  searchParams,
}: PageProps<'/admin/change-history'>) {
  await requirePlatformPermission('finance.manage');
  const raw = (await searchParams).entity;
  const entity = CHANGE_ENTITIES.find((e) => e === raw) as ChangeEntity | undefined;
  const changes = await apiFetch<ChangeRecord[]>(
    `/admin/change-history?limit=100${entity ? `&entity=${entity}` : ''}`,
  );
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Historial de cambios</PageTitle>
        <p className="text-sm text-muted-foreground">
          Los últimos 100 cambios, con el valor anterior y el nuevo. Solo se registran los cambios
          hechos desde que existe el historial.
        </p>
        <div className="flex flex-wrap gap-2 text-sm">
          <Link
            href="/admin/change-history"
            className={entity ? 'text-muted-foreground hover:underline' : 'font-semibold'}
          >
            Todo
          </Link>
          {CHANGE_ENTITIES.map((e) => (
            <Link
              key={e}
              href={`/admin/change-history?entity=${e}`}
              className={entity === e ? 'font-semibold' : 'text-muted-foreground hover:underline'}
            >
              {CHANGE_ENTITY_LABELS[e]}
            </Link>
          ))}
        </div>
      </div>
      <Card>
        <CardContent className="overflow-x-auto p-0">
          {changes.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">Todavía no hay cambios.</p>
          ) : (
            <DataTable
              caption="Historial de cambios"
              rows={changes}
              rowKey={(c) => c.id}
              columns={[
                {
                  key: 'when',
                  header: 'Cuándo',
                  className: 'whitespace-nowrap',
                  cell: (c) => formatDateTime(c.createdAt),
                },
                {
                  key: 'what',
                  header: 'Qué',
                  primary: true,
                  cell: (c) => (
                    <>
                      {CHANGE_ENTITY_LABELS[c.entity]}
                      <br />
                      <span className="font-normal text-muted-foreground">{c.label ?? c.key}</span>
                    </>
                  ),
                },
                {
                  key: 'org',
                  header: 'Empresa',
                  hideBelow: 'md',
                  cell: (c) => c.organization?.name ?? 'Plataforma',
                },
                {
                  key: 'from',
                  header: 'Antes',
                  className: 'font-mono text-xs break-all',
                  cell: (c) => show(c.from),
                },
                {
                  key: 'to',
                  header: 'Ahora',
                  className: 'font-mono text-xs break-all',
                  cell: (c) => show(c.to),
                },
                {
                  key: 'who',
                  header: 'Quién',
                  hideBelow: 'sm',
                  cell: (c) => c.changedBy?.name ?? 'Sistema',
                },
              ]}
            />
          )}
        </CardContent>
      </Card>
    </>
  );
}
