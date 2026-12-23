import { SETTING_KEYS, type SettingChange, type SettingKey } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { formatDateTime } from '@/lib/labels';
import { cursorFromQuery } from '@/lib/period';
import { describeChange, SETTING_LABELS } from '@/lib/setting-history';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata: Metadata = { title: 'Historial de comisiones y reembolsos' };

const PAGE = 50;

export default function SettingsHistoryPage({
  searchParams,
}: PageProps<'/admin/settlements/history'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <History searchParams={searchParams} />
    </Suspense>
  );
}

async function History({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePlatformPermission('finance.manage');
  const query = await searchParams;
  const key = SETTING_KEYS.find((k) => k === query.key);
  const scope = query.scope === 'platform' ? 'platform' : undefined;
  const organizationId =
    typeof query.organizationId === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(query.organizationId)
      ? query.organizationId
      : undefined;
  const before = cursorFromQuery(query.before);
  const params = new URLSearchParams({ limit: String(PAGE) });
  if (key) params.set('key', key);
  if (scope) params.set('scope', scope);
  if (organizationId) params.set('organizationId', organizationId);
  if (before) params.set('before', before);
  const changes = await apiFetch<SettingChange[]>(`/admin/settings-history?${params}`);

  const keep = new URLSearchParams();
  if (key) keep.set('key', key);
  if (scope) keep.set('scope', scope);
  if (organizationId) keep.set('organizationId', organizationId);

  return (
    <>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Historial de comisiones y reembolsos</CardTitle>
            <CardDescription>
              Cada cambio de la política general o de una empresa: de qué valor a cuál, quién lo
              hizo, desde cuándo rige y el motivo. Las reservas ya pagadas conservan la comisión con
              la que se cobraron.{' '}
              <Link href="/admin/settlements" className="underline">
                Volver a liquidaciones
              </Link>
            </CardDescription>
          </div>
          <form className="flex flex-wrap items-end gap-3">
            <Field label="Ajuste" htmlFor="key">
              <Select id="key" name="key" defaultValue={key ?? ''}>
                <option value="">Todos</option>
                {SETTING_KEYS.map((k: SettingKey) => (
                  <option key={k} value={k}>
                    {SETTING_LABELS[k]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="De quién" htmlFor="scope">
              <Select id="scope" name="scope" defaultValue={scope ?? ''}>
                <option value="">Plataforma y empresas</option>
                <option value="platform">Solo la política general</option>
              </Select>
            </Field>
            {organizationId ? (
              <input type="hidden" name="organizationId" value={organizationId} />
            ) : null}
            <Button type="submit" variant="outline">
              Filtrar
            </Button>
          </form>
          {organizationId ? (
            <p className="text-sm text-muted-foreground">
              Solo una empresa.{' '}
              <Link href="/admin/settlements/history" className="underline">
                Ver todas
              </Link>
            </p>
          ) : null}
          {changes.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay cambios con ese filtro.</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {changes.map((change) => {
                const text = describeChange(change);
                return (
                  <li key={change.id} className="flex flex-col gap-1 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{SETTING_LABELS[change.key]}</span>
                      <Badge variant="secondary">
                        {change.organization ? change.organization.name : 'Política general'}
                      </Badge>
                    </div>
                    <p className="text-sm">
                      {text.from} → <span className="font-medium">{text.to}</span>
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {formatDateTime(change.createdAt)} · {change.changedBy?.name || 'Sistema'}
                      {new Date(change.effectiveFrom).getTime() >
                      new Date(change.createdAt).getTime() + 60_000
                        ? ` · rige desde ${formatDateTime(change.effectiveFrom)}`
                        : ''}
                      {change.reason ? ` · «${change.reason}»` : ''}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
          {changes.length >= PAGE ? (
            <Link
              className="text-sm underline"
              href={`?${new URLSearchParams([...keep, ['before', changes.at(-1)!.createdAt]])}`}
            >
              Ver cambios anteriores
            </Link>
          ) : null}
        </CardContent>
      </Card>
    </>
  );
}
