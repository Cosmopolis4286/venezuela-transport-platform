import {
  FIELD_DEVICE_STATUSES,
  FIELD_DEVICE_STATUS_LABELS,
  MAX_FIELD_DEVICES_PER_USER,
  type FieldDevice,
  type FieldDeviceStatus,
} from '@vtp/shared-types';
import { ShieldAlert, ShieldCheck, ShieldOff, Users } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { LoadingBlock } from '@/components/ui/loading-block';
import {
  STALE_AFTER_DAYS,
  countByStatus,
  filterDevices,
  groupByPerson,
  isStale,
} from '@/lib/field-devices';
import { formatDate } from '@/lib/labels';
import { agoLabel } from '@/lib/problems';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { decideDevice } from './actions';

const TAB_LABELS: Record<FieldDeviceStatus, string> = {
  pending: 'Por aprobar',
  trusted: 'Aprobados',
  revoked: 'Revocados',
};

export default function DevicesPage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]/devices'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Devices params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Devices({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { organizationId } = await params;
  const { organization } = await requireOrganizationPermission(organizationId, 'members.manage');
  const { status: rawStatus, q: rawQuery } = await searchParams;
  const status: FieldDeviceStatus | null =
    FIELD_DEVICE_STATUSES.find((s) => s === rawStatus) ?? null;
  const q = typeof rawQuery === 'string' ? rawQuery.slice(0, 60) : '';
  const devices = await apiFetch<FieldDevice[]>(
    `/organizations/${encodeURIComponent(organizationId)}/field-devices`,
  );
  const now = new Date();
  const counts = countByStatus(devices);
  const stale = devices.filter((d) => isStale(d, now)).length;
  const people = groupByPerson(filterDevices(devices, { status, q }));
  const everyone = new Set(devices.map((d) => d.user.id)).size;
  const pageHref = `/portal/organizations/${organization.id}/devices`;
  const hrefFor = (next: string | null) => {
    const query = new URLSearchParams();
    if (next) query.set('status', next);
    if (q) query.set('q', q);
    const text = query.toString();
    return text ? `${pageHref}?${text}` : pageHref;
  };

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/portal/organizations/${organization.id}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {organization.tradeName ?? organization.legalName}
        </Link>
        <PageTitle>Teléfonos de los conductores</PageTitle>
        <p className="text-sm text-muted-foreground">
          El primer teléfono de cada persona queda aprobado. Si abordan pasajeros desde otro, esos
          abordajes se aceptan pero aparecen en las incidencias hasta que apruebes el teléfono. Uno
          revocado no puede abordar a nadie.
        </p>
      </div>
      <PortalStats>
        <PortalStat
          icon={ShieldAlert}
          tint="amber"
          label="Por aprobar"
          value={counts.pending}
          note={counts.pending > 0 ? 'esperan tu decisión' : 'Nada pendiente'}
          tone={counts.pending > 0 ? 'warning' : undefined}
        />
        <PortalStat
          icon={ShieldCheck}
          tint="green"
          label="Aprobados"
          value={counts.trusted}
          note={stale > 0 ? `${stale} sin uso hace ${STALE_AFTER_DAYS} días o más` : undefined}
        />
        <PortalStat icon={ShieldOff} tint="blue" label="Revocados" value={counts.revoked} />
        <PortalStat icon={Users} tint="teal" label="Personas" value={everyone} />
      </PortalStats>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <nav aria-label="Estado" className="flex flex-wrap items-center gap-2">
              {(
                [
                  [null, 'Todos', devices.length],
                  ...FIELD_DEVICE_STATUSES.map((s) => [s, TAB_LABELS[s], counts[s]] as const),
                ] as readonly (readonly [FieldDeviceStatus | null, string, number])[]
              ).map(([value, label, count]) => (
                <Link
                  key={value ?? 'all'}
                  href={hrefFor(value)}
                  aria-current={status === value ? 'true' : undefined}
                  className={
                    'rounded-full border px-4 py-1.5 text-sm hover:bg-muted ' +
                    (status === value ? 'border-primary bg-primary/10 font-medium' : '')
                  }
                >
                  {label} <span className="tabular-nums">({count})</span>
                </Link>
              ))}
            </nav>
            {everyone > 3 ? (
              <form role="search" className="flex gap-2">
                {status ? <input type="hidden" name="status" value={status} /> : null}
                <Input
                  type="search"
                  name="q"
                  defaultValue={q}
                  placeholder="Buscar por nombre"
                  aria-label="Buscar persona"
                  maxLength={60}
                  className="w-56"
                />
                <Button type="submit" variant="outline">
                  Buscar
                </Button>
              </form>
            ) : null}
          </div>
          {devices.length === 0 ? (
            <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
              Todavía no hay teléfonos registrados. Aparecen cuando tu equipo inicia sesión en la
              app de transporte.
            </div>
          ) : people.length === 0 ? (
            <div className="flex flex-col gap-2 rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
              <p>
                {q
                  ? 'Nadie coincide con esa búsqueda.'
                  : status === 'pending'
                    ? 'No hay teléfonos por aprobar. ¡Todo al día!'
                    : 'No hay teléfonos con ese estado.'}
              </p>
              <Link href={pageHref} className="w-fit font-medium text-foreground underline">
                Ver todos los teléfonos
              </Link>
            </div>
          ) : (
            <ul className="flex flex-col divide-y">
              {people.map((person) => (
                <li key={person.userId} className="flex flex-col gap-3 py-4">
                  <p className="flex flex-wrap items-baseline gap-2 font-medium">
                    {person.name}
                    <span className="text-xs font-normal text-muted-foreground">
                      {person.devices.length} de {MAX_FIELD_DEVICES_PER_USER} teléfonos
                    </span>
                  </p>
                  <ul className="flex flex-col gap-3">
                    {person.devices.map((device) => (
                      <DeviceRow
                        key={device.id}
                        device={device}
                        organizationId={organization.id}
                        stale={isStale(device, now)}
                        lastUse={agoLabel(device.lastSeenAt, now)}
                      />
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}

function DeviceRow({
  device,
  organizationId,
  stale,
  lastUse,
}: {
  device: FieldDevice;
  organizationId: string;
  stale: boolean;
  lastUse: string;
}) {
  return (
    <li
      className={
        'flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 ' +
        (device.status === 'pending' ? 'border-warning/50 bg-warning/5' : '')
      }
    >
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{device.label ?? 'Teléfono'}</span>
          <Badge
            variant={
              device.status === 'trusted'
                ? 'success'
                : device.status === 'pending'
                  ? 'warning'
                  : 'secondary'
            }
          >
            {FIELD_DEVICE_STATUS_LABELS[device.status]}
          </Badge>
          {stale ? <Badge variant="outline">Sin uso hace tiempo</Badge> : null}
        </div>
        <p className="text-sm text-muted-foreground">
          Último uso {lastUse} · visto por primera vez el {formatDate(device.firstSeenAt)}
          {device.decidedAt ? ` · decidido el ${formatDate(device.decidedAt)}` : ''}
        </p>
      </div>
      <div className="flex gap-2">
        {device.status !== 'trusted' ? (
          <ActionForm
            action={decideDevice}
            hidden={{ organizationId, deviceId: device.id, decision: 'approve' }}
          >
            <SubmitButton size="sm">Aprobar</SubmitButton>
          </ActionForm>
        ) : null}
        {device.status !== 'revoked' ? (
          <ActionForm
            action={decideDevice}
            hidden={{ organizationId, deviceId: device.id, decision: 'revoke' }}
          >
            <SubmitButton
              confirm="El dispositivo pierde su acceso y tendrá que volver a pedir aprobación."
              confirmTitle="¿Revocar el dispositivo?"
              confirmLabel="Sí, revocar"
              size="sm"
              variant="outline"
            >
              Revocar
            </SubmitButton>
          </ActionForm>
        ) : null}
      </div>
    </li>
  );
}
