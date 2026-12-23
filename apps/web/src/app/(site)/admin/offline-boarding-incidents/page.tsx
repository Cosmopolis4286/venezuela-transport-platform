import type { Metadata } from 'next';
import type { OfflineBoardingIncident } from '@vtp/shared-types';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import { formatDateTime } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { reviewOfflineBoardingIncident } from '../actions';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata: Metadata = { title: 'Incidencias de embarque offline' };

export default function OfflineBoardingIncidentsPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Incidents />
    </Suspense>
  );
}

async function Incidents() {
  await requirePlatformPermission('tickets.offline-review');
  const incidents = await apiFetch<OfflineBoardingIncident[]>('/admin/offline-boarding-incidents');
  const pending = incidents.filter((incident) => !incident.decision);
  return (
    <>
      <div className="flex flex-col gap-1">
        <PageTitle>Incidencias de embarque offline</PageTitle>
        <p className="text-sm text-muted-foreground">
          Registros rechazados porque el viaje fue reasignado mientras el conductor anterior estaba
          sin conexión. Revisar una incidencia no modifica el estado del boleto ni registra el
          pasajero como abordado.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">Pendientes</p>
            <p className="text-2xl font-semibold">{pending.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">Revisadas</p>
            <p className="text-2xl font-semibold">{incidents.length - pending.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">Revisadas recientes (máx. 200)</p>
            <p className="text-2xl font-semibold">{incidents.length}</p>
          </CardContent>
        </Card>
      </div>
      {incidents.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No hay incidencias pendientes ni revisiones recientes.
        </p>
      ) : null}
      <div className="flex flex-col gap-4">
        {incidents.map((incident) => (
          <IncidentCard key={incident.id} incident={incident} />
        ))}
      </div>
    </>
  );
}

function IncidentCard({ incident }: { incident: OfflineBoardingIncident }) {
  const decisionLabel =
    incident.decision === 'accepted_as_reported'
      ? 'Reporte aceptado administrativamente'
      : incident.decision === 'not_accepted'
        ? 'Reporte no aceptado'
        : 'Pendiente de revisión';
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>Incidencia {incident.id.slice(0, 8)}</CardTitle>
          <Badge variant={incident.decision ? 'secondary' : 'destructive'}>{decisionLabel}</Badge>
          <span className="text-sm text-muted-foreground">
            Reportada {formatDateTime(incident.createdAt)}
          </span>
        </div>
        <CardDescription>
          El embarque offline fue rechazado al sincronizar porque el conductor ya no tenía asignado
          el viaje.
        </CardDescription>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Conductor que sincronizó</dt>
            <dd>{incident.formerDriverName ?? 'Cuenta no disponible'}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Conductor asignado al sincronizar</dt>
            <dd>{incident.assignedDriverName ?? 'Cuenta no disponible'}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Viaje</dt>
            <dd>
              {incident.routeName ?? 'Viaje no disponible'}
              {incident.serviceDate ? ` · ${incident.serviceDate}` : ''}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Pasajero</dt>
            <dd>{incident.passengerName ?? 'No disponible'}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Hora declarada del escaneo</dt>
            <dd>{formatDateTime(incident.attemptedBoardedAt)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Organización</dt>
            <dd>{incident.organizationName ?? 'No disponible'}</dd>
          </div>
        </dl>
        {incident.decision ? (
          <div className="rounded-md border p-3 text-sm">
            <p>
              <strong>Decisión:</strong> {decisionLabel}
            </p>
            <p>
              <strong>Nota:</strong> {incident.notes}
            </p>
            <p>
              <strong>Revisó:</strong> {incident.reviewerName ?? 'Personal administrativo'} ·{' '}
              {incident.reviewedAt ? formatDateTime(incident.reviewedAt) : ''}
            </p>
          </div>
        ) : (
          <ActionForm action={reviewOfflineBoardingIncident} hidden={{ incidentId: incident.id }}>
            <Textarea
              name="notes"
              required
              minLength={3}
              maxLength={500}
              placeholder="Motivo y evidencia revisada (obligatorio)"
            />
            <div className="flex flex-wrap gap-2">
              <SubmitButton name="decision" value="accepted_as_reported" size="sm">
                Aceptar como reporte administrativo
              </SubmitButton>
              <SubmitButton name="decision" value="not_accepted" size="sm" variant="outline">
                No aceptar el reporte
              </SubmitButton>
            </div>
            <p className="text-xs text-muted-foreground">
              La decisión queda en auditoría. No cambia boardedAt, no genera cobros y no altera el
              QR.
            </p>
          </ActionForm>
        )}
      </CardContent>
    </Card>
  );
}
