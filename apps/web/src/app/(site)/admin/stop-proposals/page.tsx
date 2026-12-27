import {
  STOP_PROPOSAL_STATUS_LABELS,
  userHasPermission,
  type AdminStopProposal,
  type OperatingZone,
  type StopProposalStatus,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { LocationMap } from '@/components/map/location-map';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { LoadingBlock } from '@/components/ui/loading-block';
import { Field } from '@/components/ui/label';
import { formatDateTime } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { approveProposal, mergeProposal, rejectProposal } from './actions';

export const metadata: Metadata = { title: 'Localidades propuestas' };

const FILTERS: { status: StopProposalStatus; label: string }[] = [
  { status: 'pending', label: 'En revisión' },
  { status: 'approved', label: 'Aprobadas' },
  { status: 'merged', label: 'Ya existían' },
  { status: 'rejected', label: 'Rechazadas' },
];

/**
 * Localities that drivers proposed because they were not in the catalog (ADR-320). Each one shows
 * the point on a map with the stops that already exist around it, so the reviewer approves it
 * (it becomes a stop, in a zone), joins it to one that exists or rejects it with a reason.
 */
export default function StopProposalsPage({ searchParams }: PageProps<'/admin/stop-proposals'>) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Localidades propuestas</PageTitle>
        <p className="text-sm text-muted-foreground">
          Lugares a donde salen los conductores y que no están en VTP. Al aprobar uno se crea la
          parada y se le asigna la zona; hasta entonces no se vende nada hacia ese lugar.
        </p>
      </div>
      <Suspense fallback={<LoadingBlock />}>
        <Proposals searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Proposals({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePlatformPermission('network.view');
  const canManage = userHasPermission(user, 'network.manage');
  const raw = (await searchParams).estado;
  const status = FILTERS.find((f) => f.status === raw)?.status ?? 'pending';
  const [proposals, zones] = await Promise.all([
    apiFetch<AdminStopProposal[]>(`/admin/stop-proposals?status=${status}`),
    apiFetch<OperatingZone[]>('/zones'),
  ]);
  return (
    <>
      <nav aria-label="Estado" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.status}
            href={`/admin/stop-proposals?estado=${f.status}`}
            aria-current={f.status === status ? 'page' : undefined}
            className={
              f.status === status
                ? 'rounded-full border border-primary bg-primary/10 px-3 py-1 text-sm font-medium text-primary'
                : 'rounded-full border px-3 py-1 text-sm hover:bg-accent'
            }
          >
            {f.label}
          </Link>
        ))}
      </nav>
      {proposals.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            No hay localidades {FILTERS.find((f) => f.status === status)!.label.toLowerCase()}.
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {proposals.map((p) => (
            <Proposal key={p.id} proposal={p} zones={zones} canManage={canManage} />
          ))}
        </div>
      )}
    </>
  );
}

function Proposal({
  proposal: p,
  zones,
  canManage,
}: {
  proposal: AdminStopProposal;
  zones: OperatingZone[];
  canManage: boolean;
}) {
  const hidden = { proposalId: p.id };
  return (
    <Card>
      <CardContent className="grid gap-5 p-6 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>
              {p.name} · {p.city}, {p.state}
            </CardTitle>
            <Badge variant={p.status === 'rejected' ? 'destructive' : 'secondary'}>
              {STOP_PROPOSAL_STATUS_LABELS[p.status]}
            </Badge>
          </div>
          <CardDescription>
            Propuesta de {p.proposedBy.name}
            {p.proposedBy.phone ? ` (${p.proposedBy.phone})` : ''}
            {p.proposedBy.email ? ` · ${p.proposedBy.email}` : ''} · {formatDateTime(p.createdAt)}
          </CardDescription>
          {p.address ? <p className="text-sm">Referencia: {p.address}</p> : null}
          {p.note ? <p className="text-sm">«{p.note}»</p> : null}
          <p className="text-xs text-muted-foreground tabular-nums">
            {p.latitude.toFixed(5)}, {p.longitude.toFixed(5)}
          </p>
          {p.status !== 'pending' ? (
            <p className="text-sm">
              {p.status === 'approved' && p.stop
                ? `Quedó como ${p.stop.name} (${p.stop.city}).`
                : ''}
              {p.status === 'merged' && p.stop ? `Unida a ${p.stop.name} (${p.stop.city}).` : ''}
              {p.status === 'rejected' && p.reviewNote ? `Motivo: ${p.reviewNote}` : ''}
            </p>
          ) : null}
          {p.status === 'pending' && p.nearby.length ? (
            <div className="text-sm">
              <p className="font-medium">Ya hay cerca:</p>
              <ul className="list-disc pl-5 text-muted-foreground">
                {p.nearby.map((s) => (
                  <li key={s.id}>
                    {s.name} · {s.city} ({s.distanceKm} km)
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
        <LocationMap
          value={{ latitude: p.latitude, longitude: p.longitude }}
          stops={p.nearby.flatMap((s) =>
            typeof s.latitude === 'number' && typeof s.longitude === 'number'
              ? [
                  {
                    id: s.id,
                    latitude: s.latitude,
                    longitude: s.longitude,
                    label: `${s.name} · ${s.city}`,
                  },
                ]
              : [],
          )}
          height={260}
          label={`Mapa con ${p.name}`}
        />
        {p.status === 'pending' && canManage ? (
          <div className="flex flex-col gap-4 border-t pt-4 lg:col-span-2">
            <ActionForm action={approveProposal} hidden={hidden} className="flex flex-col gap-3">
              <p className="text-sm font-medium">Aprobar como parada nueva</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Nombre" htmlFor={`n-${p.id}`}>
                  <Input id={`n-${p.id}`} name="name" defaultValue={p.name} maxLength={120} />
                </Field>
                <Field label="Ciudad" htmlFor={`c-${p.id}`}>
                  <Input id={`c-${p.id}`} name="city" defaultValue={p.city} maxLength={80} />
                </Field>
                <Field label="Estado" htmlFor={`s-${p.id}`}>
                  <Input id={`s-${p.id}`} name="state" defaultValue={p.state} maxLength={60} />
                </Field>
              </div>
              <Field
                label="Zona"
                htmlFor={`z-${p.id}`}
                hint="Por defecto, la zona que contiene el punto."
              >
                <Select id={`z-${p.id}`} name="zoneId" defaultValue="">
                  <option value="">Según el punto en el mapa</option>
                  <option value="none">Sin zona todavía</option>
                  {zones.map((zone) => (
                    <option key={zone.id} value={zone.id}>
                      {zone.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <div>
                <SubmitButton confirm="Se crea la parada y se avisa al conductor. ¿Aprobar?">
                  Aprobar
                </SubmitButton>
              </div>
            </ActionForm>
            {p.nearby.length ? (
              <ActionForm action={mergeProposal} hidden={hidden} className="flex flex-col gap-3">
                <p className="text-sm font-medium">O ya existe: unir a una parada</p>
                <Select
                  name="stopId"
                  aria-label="Parada que ya existe"
                  required
                  defaultValue={p.nearby[0]!.id}
                >
                  {p.nearby.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {s.city} ({s.distanceKm} km)
                    </option>
                  ))}
                </Select>
                <div>
                  <SubmitButton
                    variant="outline"
                    confirm="El conductor sabrá que ya existía con ese nombre. ¿Unir?"
                  >
                    Unir a la parada
                  </SubmitButton>
                </div>
              </ActionForm>
            ) : null}
            <ActionForm action={rejectProposal} hidden={hidden} className="flex flex-col gap-3">
              <p className="text-sm font-medium">O rechazar</p>
              <Field label="Motivo (lo verá el conductor)" htmlFor={`r-${p.id}`}>
                <Input id={`r-${p.id}`} name="reason" required minLength={3} maxLength={300} />
              </Field>
              <div>
                <SubmitButton
                  variant="outline"
                  confirm="Se avisa al conductor con ese motivo. ¿Rechazar?"
                >
                  Rechazar
                </SubmitButton>
              </div>
            </ActionForm>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
