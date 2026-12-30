import {
  formatMoney,
  onDemandFaresVersion,
  type OnDemandFare,
  type OrganizationMembershipSummary,
  type OperatingZone,
  type Stop,
  type StopSummary,
  type TaxiDispatchBoard,
} from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { apiFetch } from '@/lib/server/api';
import { saveStretchFares, saveTaxiTerminals, setAvailabilityMap } from './actions';
import { FareRows } from './fare-rows';
import { BoardPanel, BoardProvider, BoardStats } from './live-board';
import { LoadingBlock } from '@/components/ui/loading-block';

const faresVersion = (fares: OnDemandFare[]) =>
  onDemandFaresVersion(
    fares.map((f) => ({
      stopIds: [f.stops[0].id, f.stops[1].id] as [string, string],
      mode: f.mode,
      amount: f.amount,
      currency: f.currency,
    })),
  );

export default function TaxiPage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/taxi'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Taxi params={params} />
    </Suspense>
  );
}

async function Taxi({ params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params;
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const { organization, permissions } = await apiFetch<OrganizationMembershipSummary>(base);
  const canDispatch = permissions.includes('operations.dispatch');
  const canManage = permissions.includes('routes.manage');
  // Taxi lines serve terminals and ride stretches on demand; motorcycle taxi lines only ride.
  const taxiLine = organization.type === 'taxi_line';
  const [terminals, board, catalog, fares, areas, availabilityMap] = await Promise.all([
    taxiLine ? apiFetch<StopSummary[]>(`${base}/taxi/terminals`) : Promise.resolve([]),
    canDispatch ? apiFetch<TaxiDispatchBoard>(`${base}/taxi`) : null,
    canManage && taxiLine ? apiFetch<Stop[]>('/stops?kind=terminal', { auth: false }) : null,
    apiFetch<OnDemandFare[]>(`${base}/taxi/stretch-fares`),
    apiFetch<OperatingZone[]>('/zones'),
    apiFetch<{ on: boolean }>(`${base}/taxi/availability-map`),
  ]);
  const mode = taxiLine ? 'car' : 'motorcycle';
  // Stretches are between two stops of one zone that sells (ADR-028).
  const selling = areas.filter((z) => z.status === 'active');
  const zoneStops = await Promise.all(
    selling.map((z) => apiFetch<Stop[]>(`/stops?zoneId=${encodeURIComponent(z.id)}`)),
  );
  const zoneStopList = selling.flatMap((z, i) =>
    zoneStops[i]!.map((s) => ({ ...s, area: z.name })),
  );
  const hidden = { organizationId: organization.id };
  const served = new Set(terminals.map((t) => t.id));

  const content = (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/portal/organizations/${organization.id}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {organization.tradeName ?? organization.legalName}
        </Link>
        <PageTitle>{taxiLine ? 'Taxis' : 'Mototaxis'}</PageTitle>
        <p className="text-sm text-muted-foreground">
          {taxiLine
            ? 'Los pasajeros piden un taxi desde o hacia un terminal, o entre dos paradas de una zona. La primera línea que toma la solicitud se queda con el viaje; el pasajero le paga al conductor.'
            : 'Los pasajeros piden una moto entre dos paradas de una zona, para ahora o para más tarde. La primera línea que toma la solicitud se queda con el viaje y cobra su tarifa del tramo; el pasajero le paga al conductor.'}
        </p>
      </div>

      {taxiLine ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-5">
            <div className="flex flex-col gap-1">
              <CardTitle>Viajes interurbanos programados</CardTitle>
              <CardDescription>
                Además de aceptar solicitudes bajo demanda, tu línea puede publicar recorridos
                interurbanos con horarios, tarifas por parada y puestos. Las salidas programadas
                se administran por separado de los taxis solicitados al momento.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              {canManage ? (
                <Link
                  href={`/portal/organizations/${organization.id}/routes`}
                  className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                >
                  Gestionar rutas y horarios
                </Link>
              ) : null}
              {canDispatch ? (
                <Link
                  href={`/portal/organizations/${organization.id}/dispatch`}
                  className="inline-flex h-10 items-center rounded-md border px-4 text-sm font-medium hover:bg-accent"
                >
                  Confirmar y despachar salidas
                </Link>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {board ? <BoardStats /> : null}

      {/* What is done all day goes first; the fares, the map and the terminals are set up once. */}
      {board ? <BoardPanel /> : null}

      <div className="flex flex-col gap-1 pt-2">
        <h2 className="text-lg font-semibold">Configuración de la línea</h2>
        <p className="text-sm text-muted-foreground">
          Lo que se ajusta pocas veces: tarifas por tramo, disponibilidad en el mapa y terminales.
        </p>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Tarifas por tramo, bajo demanda ({fares.length})</CardTitle>
            <CardDescription>
              Entre dos paradas de una zona, en los dos sentidos. El pasajero las ve antes de pedir,
              y la línea solo ve las solicitudes de los tramos que tiene aquí. Quita un tramo con la
              X y guarda.
            </CardDescription>
          </div>
          {zoneStopList.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no hay zonas que vendan.</p>
          ) : canManage ? (
            <ActionForm action={saveStretchFares} hidden={{ ...hidden, mode }}>
              {/* Remounted when the saved fares change, so its version is the saved one. */}
              <FareRows key={faresVersion(fares)} fares={fares} stops={zoneStopList} />
              <div>
                <SubmitButton variant="outline">Guardar tarifas</SubmitButton>
              </div>
            </ActionForm>
          ) : fares.length ? (
            <ul className="text-sm">
              {fares.map((f) => (
                <li key={`${f.stops[0].id}:${f.stops[1].id}`}>
                  {f.stops[0].city} ↔ {f.stops[1].city}: {formatMoney(f.amount, f.currency)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Todavía no hay tarifas por tramo.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Disponibilidad en el mapa público</CardTitle>
            <CardDescription>
              {availabilityMap.on
                ? 'Activada: los pasajeros ven cuántos de tus conductores en línea y libres hay cerca de un terminal.'
                : 'Desactivada: los pasajeros no ven a tus conductores.'}{' '}
              Protegemos a tus conductores: nunca se muestra nombre, foto ni placa; las posiciones
              se redondean a unos 500 m y se juntan; de 9 pm a 5 am y cuando hay menos de 2
              conductores solo se muestra la cantidad, sin puntos. Un conductor deja de verse al
              desconectarse o al tomar un viaje.
            </CardDescription>
          </div>
          {canManage ? (
            <ActionForm
              action={setAvailabilityMap}
              hidden={{ ...hidden, on: availabilityMap.on ? 'false' : 'true' }}
            >
              <div>
                <SubmitButton
                  variant="outline"
                  confirm={
                    availabilityMap.on
                      ? undefined
                      : 'Los pasajeros verán cuántos de tus conductores en línea hay cerca de un terminal (sin nombre ni placa). ¿Mostrarla?'
                  }
                >
                  {availabilityMap.on
                    ? 'Desactivar la disponibilidad en el mapa'
                    : 'Mostrar mi disponibilidad en el mapa'}
                </SubmitButton>
              </div>
            </ActionForm>
          ) : null}
        </CardContent>
      </Card>

      {taxiLine ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-col gap-1">
              <CardTitle>Terminales donde opera la línea ({terminals.length})</CardTitle>
              <CardDescription>Solo se ven las solicitudes de estos terminales.</CardDescription>
            </div>
            {catalog ? (
              <ActionForm action={saveTaxiTerminals} hidden={hidden}>
                <fieldset className="grid min-w-0 gap-2 sm:grid-cols-2">
                  <legend className="sr-only">Terminales donde opera la línea</legend>
                  {/* The terminals already served first. */}
                  {[...catalog]
                    .sort((a, b) => Number(served.has(b.id)) - Number(served.has(a.id)))
                    .map((stop) => (
                      <label key={stop.id} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          name="stopId"
                          value={stop.id}
                          defaultChecked={served.has(stop.id)}
                        />
                        {stop.name} · {stop.city}
                      </label>
                    ))}
                </fieldset>
                <div>
                  <SubmitButton variant="outline">Guardar terminales</SubmitButton>
                </div>
              </ActionForm>
            ) : terminals.length ? (
              <p className="text-sm">{terminals.map((t) => t.name).join(' · ')}</p>
            ) : (
              <p className="text-sm text-muted-foreground">Todavía no opera en ningún terminal.</p>
            )}
          </CardContent>
        </Card>
      ) : null}
    </>
  );
  // The board refreshes by itself (only it, not the whole page); the rest renders once.
  return board ? (
    <BoardProvider
      initial={board}
      renderedAt={new Date().toISOString()}
      organizationId={organization.id}
    >
      {content}
    </BoardProvider>
  ) : (
    content
  );
}
