import {
  FIELD_DEVICE_STATUS_LABELS,
  type FieldDevice,
  type OrganizationMembershipSummary,
} from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { formatDate } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { decideDevice } from './actions';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function DevicesPage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/devices'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Devices params={params} />
    </Suspense>
  );
}

async function Devices({ params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params;
  await requireOrganizationPermission(organizationId, 'members.manage');
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const [{ organization }, devices] = await Promise.all([
    apiFetch<OrganizationMembershipSummary>(base),
    apiFetch<FieldDevice[]>(`${base}/field-devices`),
  ]);
  const waiting = devices.filter((d) => d.status === 'pending');
  const rest = devices.filter((d) => d.status !== 'pending');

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
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Por aprobar ({waiting.length})</CardTitle>
          {waiting.length === 0 ? (
            <CardDescription>No hay teléfonos esperando.</CardDescription>
          ) : (
            <DeviceList devices={waiting} organizationId={organization.id} />
          )}
        </CardContent>
      </Card>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Todos</CardTitle>
          {rest.length === 0 ? (
            <CardDescription>Todavía no hay teléfonos registrados.</CardDescription>
          ) : (
            <DeviceList devices={rest} organizationId={organization.id} />
          )}
        </CardContent>
      </Card>
    </>
  );
}

function DeviceList({
  devices,
  organizationId,
}: {
  devices: FieldDevice[];
  organizationId: string;
}) {
  return (
    <ul className="flex flex-col divide-y">
      {devices.map((d) => (
        <li key={d.id} className="flex flex-col gap-2 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium">{d.user.name ?? 'Sin nombre'}</p>
            <Badge variant={d.status === 'trusted' ? 'secondary' : 'outline'}>
              {FIELD_DEVICE_STATUS_LABELS[d.status]}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {d.label ?? 'Teléfono'} · visto {formatDate(d.firstSeenAt)} · último uso{' '}
            {formatDate(d.lastSeenAt)}
          </p>
          <div className="flex gap-2">
            {d.status !== 'trusted' ? (
              <ActionForm
                action={decideDevice}
                hidden={{ organizationId, deviceId: d.id, decision: 'approve' }}
              >
                <SubmitButton>Aprobar</SubmitButton>
              </ActionForm>
            ) : null}
            {d.status !== 'revoked' ? (
              <ActionForm
                action={decideDevice}
                hidden={{ organizationId, deviceId: d.id, decision: 'revoke' }}
              >
                <SubmitButton variant="outline">Revocar</SubmitButton>
              </ActionForm>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
