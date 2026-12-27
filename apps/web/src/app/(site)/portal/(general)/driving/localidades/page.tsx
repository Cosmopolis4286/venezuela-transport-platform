import {
  DRIVER_CLAIM_AHEAD_DAYS,
  STOP_PROPOSAL_STATUS_LABELS,
  todayInVenezuela,
  type Stop,
  type StopProposal,
} from '@vtp/shared-types';
import { Suspense } from 'react';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { PageTitle } from '@/components/layout/page-header';
import { LocalityForm } from '@/components/portal/locality-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/loading-block';
import { formatDateTime } from '@/lib/labels';
import { apiFetch, apiRequest } from '@/lib/server/api';
import { requireDriver } from '@/lib/server/portal-access';
import { publishToProposal } from './actions';

export const metadata = { title: 'Mi localidad no está' };

/**
 * `/portal/driving/localidades` (ADR-320): a driver going to a place that is not in VTP marks it on
 * a map and sends it to review; VTP approves it (it becomes a stop in a zone), joins it to one that
 * exists or rejects it, and the driver is told.
 */
export default function LocalitiesPage() {
  return (
    <>
      <PageTitle>Mi localidad no está</PageTitle>
      <Suspense fallback={<LoadingBlock />}>
        <Localities />
      </Suspense>
    </>
  );
}

async function Localities() {
  await requireDriver();
  const [mine, stops] = await Promise.all([
    apiFetch<StopProposal[]>('/me/stop-proposals'),
    apiRequest<Stop[]>('/stops', { auth: false }).catch(() => [] as Stop[]),
  ]);
  const origins = stops.filter((s) => !s.provisional);
  const today = todayInVenezuela(new Date());
  const days = Array.from({ length: DRIVER_CLAIM_AHEAD_DAYS }, (_, i) =>
    new Date(new Date(`${today}T12:00:00Z`).getTime() + i * 86_400_000).toISOString().slice(0, 10),
  );
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <p className="text-sm text-muted-foreground">
        ¿Sales a un lugar que no aparece al buscar? Márcalo en el mapa y VTP lo revisa. Si lo
        aprobamos, queda en la red y en la zona que le toca; si ya existía con otro nombre, te
        decimos cuál.
      </p>
      <Card>
        <CardContent className="p-6">
          <LocalityForm stops={stops} />
        </CardContent>
      </Card>
      {mine.length > 0 ? (
        <section className="flex flex-col gap-2" aria-labelledby="mine">
          <h2 id="mine" className="text-lg font-semibold">
            Lo que has enviado
          </h2>
          <ul className="flex flex-col gap-2">
            {mine.map((p) => (
              <li key={p.id}>
                <Card>
                  <CardContent className="flex flex-col gap-1 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="text-base">
                        {p.name} · {p.city}
                      </CardTitle>
                      <Badge variant={p.status === 'rejected' ? 'destructive' : 'secondary'}>
                        {STOP_PROPOSAL_STATUS_LABELS[p.status]}
                      </Badge>
                    </div>
                    <CardDescription>
                      {formatDateTime(p.createdAt)}
                      {p.status === 'merged' && p.stop
                        ? ` · ya existía: ${p.stop.name} (${p.stop.city})`
                        : ''}
                      {p.status === 'rejected' && p.reviewNote ? ` · ${p.reviewNote}` : ''}
                    </CardDescription>
                    {p.status === 'pending' ? (
                      <PublishForm proposal={p} origins={origins} days={days} />
                    ) : null}
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** «Publicar una salida hacia aquí» (ADR-321): sold now, the destination «por confirmar». */
function PublishForm({
  proposal,
  origins,
  days,
}: {
  proposal: StopProposal;
  origins: Stop[];
  days: string[];
}) {
  return (
    <details className="mt-2 rounded-md border p-3">
      <summary className="cursor-pointer text-sm font-medium">
        Publicar una salida hacia {proposal.name} ya
      </summary>
      <ActionForm
        action={publishToProposal}
        hidden={{ proposalId: proposal.id }}
        resetOnSuccess
        className="mt-3 flex flex-col gap-3"
      >
        <p className="text-sm text-muted-foreground">
          Los pasajeros la encuentran y reservan ya, con el destino marcado «por confirmar». Si VTP
          une la localidad a otra, tus pasajeros mantienen su pasaje; si la rechaza, la salida se
          cancela y se les devuelve el dinero.
        </p>
        <Field label="Sales de" htmlFor={`o-${proposal.id}`}>
          <Select id={`o-${proposal.id}`} name="originStopId" required defaultValue="">
            <option value="" disabled>
              Elige la parada de salida
            </option>
            {origins.map((stop) => (
              <option key={stop.id} value={stop.id}>
                {stop.name} · {stop.city}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Día" htmlFor={`d-${proposal.id}`}>
            <Select id={`d-${proposal.id}`} name="date" defaultValue={days[0]}>
              {days.map((day, i) => (
                <option key={day} value={day}>
                  {i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : day}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Hora" htmlFor={`t-${proposal.id}`}>
            <Input id={`t-${proposal.id}`} name="departureTime" type="time" required />
          </Field>
          <Field label="Puestos" htmlFor={`s-${proposal.id}`}>
            <Input
              id={`s-${proposal.id}`}
              name="seats"
              type="number"
              min={1}
              max={6}
              defaultValue={4}
              required
            />
          </Field>
          <Field label="Precio por puesto (USD)" htmlFor={`p-${proposal.id}`}>
            <Input
              id={`p-${proposal.id}`}
              name="price"
              inputMode="decimal"
              required
              placeholder="8.00"
            />
          </Field>
        </div>
        <div>
          <SubmitButton>Publicar la salida</SubmitButton>
        </div>
      </ActionForm>
    </details>
  );
}
