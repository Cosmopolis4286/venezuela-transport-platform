import {
  EMERGENCY_PHONE,
  NETWORK_UTC_OFFSET,
  todayInVenezuela,
  TAXI_RIDE_STATUS_LABELS,
  TRANSPORT_MODE_LABELS,
  localPhone,
  type SafetyIncident,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Bot, CheckCircle2, ShieldAlert } from 'lucide-react';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { AutoRefresh } from '@/components/portal/auto-refresh';
import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import { currentTime } from '@/lib/clock';
import { formatDateTime } from '@/lib/labels';
import { agoLabel } from '@/lib/problems';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { claimSafetyIncident, resolveSafetyIncident } from '../actions';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata: Metadata = { title: 'Emergencias' };

export default function SafetyPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Safety />
    </Suspense>
  );
}

/** How many attended alerts stay on the page: the rest are history, not work. */
const RECENT_ATTENDED = 10;

/** Emergency alerts (SOS) from taxi and motorcycle rides (ADR-043): open ones first, oldest first. */
async function Safety() {
  await requirePlatformPermission('safety.manage');
  const incidents = await apiFetch<SafetyIncident[]>('/admin/safety-incidents');
  const now = currentTime();
  // The one waiting longest goes first; the rest is the latest attended, as history.
  const open = incidents
    .filter((i) => !i.resolvedAt)
    .sort((x, y) => Date.parse(x.createdAt) - Date.parse(y.createdAt));
  const attended = incidents
    .filter((i) => i.resolvedAt)
    .sort((x, y) => Date.parse(y.resolvedAt!) - Date.parse(x.resolvedAt!));
  const startOfDay = new Date(`${todayInVenezuela()}T00:00:00${NETWORK_UTC_OFFSET}`).getTime();
  const attendedToday = attended.filter((i) => Date.parse(i.resolvedAt!) >= startOfDay).length;
  return (
    <>
      <AutoRefresh seconds={20} />
      <PageTitle>Emergencias</PageTitle>
      <p className="text-sm text-muted-foreground">
        Alertas del botón de Emergencia de pasajeros y conductores. Llama primero a quien la envió;
        si hay riesgo, al {EMERGENCY_PHONE} con la placa y la ubicación. Al terminar, escribe qué
        hiciste. Toma la alerta para que el resto del equipo sepa que la atiendes: si nadie la toma,
        avisamos de nuevo a todo el personal cada 3 minutos. La página se actualiza sola.
      </p>
      <PortalStats>
        <PortalStat
          icon={ShieldAlert}
          tint="amber"
          label="Abiertas"
          value={open.length}
          tone={open.length ? 'warning' : 'default'}
          note={
            open.length
              ? `La más antigua: ${agoLabel(open[0]!.createdAt, new Date(now)).replace('hace ', '')}`
              : 'Nada por atender'
          }
        />
        <PortalStat icon={CheckCircle2} tint="green" label="Atendidas hoy" value={attendedToday} />
        <PortalStat
          icon={Bot}
          tint="blue"
          label="Automáticas abiertas"
          value={open.filter((i) => i.automatic).length}
          note="El pasajero no respondió «¿Todo bien?»"
        />
      </PortalStats>
      {incidents.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay alertas.</p>
      ) : null}
      {open.length === 0 && incidents.length > 0 ? (
        <Card>
          <CardContent className="flex items-center gap-3 p-6 text-sm">
            <CheckCircle2 className="h-5 w-5 text-success" />
            <span>Todas las alertas están atendidas.</span>
          </CardContent>
        </Card>
      ) : null}
      {open.map((incident) => (
        <IncidentCard key={incident.id} incident={incident} now={now} />
      ))}
      {attended.length > 0 ? (
        <section aria-labelledby="attended-title" className="flex flex-col gap-3">
          <h2 id="attended-title" className="text-lg font-semibold">
            Atendidas recientemente
          </h2>
          {attended.slice(0, RECENT_ATTENDED).map((incident) => (
            <IncidentCard key={incident.id} incident={incident} now={now} />
          ))}
        </section>
      ) : null}
    </>
  );
}

function IncidentCard({ incident, now }: { incident: SafetyIncident; now: number }) {
  const { ride } = incident;
  const person = (p: { name: string; phone: string | null } | null) =>
    p ? (
      <>
        {p.name}
        {p.phone ? (
          <>
            {' · '}
            <a href={`tel:${p.phone}`} className="font-medium underline">
              Llamar {localPhone(p.phone)}
            </a>
          </>
        ) : null}
      </>
    ) : (
      '—'
    );
  return (
    <Card className={incident.resolvedAt ? undefined : 'border-destructive'}>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>
            {incident.automatic
              ? 'El pasajero no respondió «¿Todo bien?»'
              : `${incident.reporterRole === 'driver' ? 'El conductor' : 'El pasajero'} pidió ayuda`}
          </CardTitle>
          {incident.automatic ? <Badge variant="warning">Automática</Badge> : null}
          <Badge variant={incident.resolvedAt ? 'secondary' : 'destructive'}>
            {incident.resolvedAt ? 'Atendida' : 'Abierta'}
          </Badge>
          {!incident.resolvedAt && incident.claimedAt ? (
            <Badge variant="teal">
              La atiende {incident.claimedByName ?? 'alguien del equipo'}
            </Badge>
          ) : null}
          {!incident.resolvedAt && !incident.claimedAt ? (
            <Badge variant="warning">
              Sin tomar
              {incident.escalations
                ? ` · avisamos de nuevo ${incident.escalations} ${incident.escalations === 1 ? 'vez' : 'veces'}`
                : ''}
            </Badge>
          ) : null}
          <span className="text-sm text-muted-foreground">
            {formatDateTime(incident.createdAt)}
            {incident.resolvedAt ? '' : ` · ${agoLabel(incident.createdAt, new Date(now))}`}
          </span>
        </div>
        <CardDescription>
          {TRANSPORT_MODE_LABELS[ride.mode]} {ride.plate ?? ''} · {ride.route} ·{' '}
          {TAXI_RIDE_STATUS_LABELS[ride.status]}
          {ride.line ? ` · ${ride.line}` : ''}
        </CardDescription>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Pasajero</dt>
            <dd>{person(ride.passenger)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Conductor</dt>
            <dd>{person(ride.driver)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Dirección del viaje</dt>
            <dd>{ride.address}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Ubicación al pedir ayuda</dt>
            <dd>
              {incident.location ? (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${incident.location.latitude},${incident.location.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="underline"
                >
                  Ver en el mapa
                </a>
              ) : (
                'El teléfono del conductor no la compartía'
              )}
            </dd>
          </div>
        </dl>
        {incident.resolvedAt ? (
          <p className="text-sm">
            Atendida {formatDateTime(incident.resolvedAt)}: {incident.resolvedNotes}
          </p>
        ) : (
          <>
            {incident.claimedAt ? null : (
              <ActionForm action={claimSafetyIncident} hidden={{ incidentId: incident.id }}>
                <div>
                  <SubmitButton size="sm">Tomar la alerta</SubmitButton>
                </div>
              </ActionForm>
            )}
            <ActionForm action={resolveSafetyIncident} hidden={{ incidentId: incident.id }}>
              <Textarea
                name="notes"
                placeholder="Qué hiciste (obligatorio)"
                required
                minLength={3}
              />
              <div>
                <SubmitButton
                  size="sm"
                  confirm="La alerta sale de las abiertas y queda registrada con lo que escribiste. Confirma que ya hablaste con la persona o con quien corresponde."
                  confirmTitle="¿Marcar la alerta como atendida?"
                  confirmLabel="Sí, atendida"
                >
                  Marcar como atendida
                </SubmitButton>
              </div>
            </ActionForm>
          </>
        )}
      </CardContent>
    </Card>
  );
}
