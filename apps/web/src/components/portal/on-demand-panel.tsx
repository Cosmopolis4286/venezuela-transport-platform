import type { TaxiDispatchBoard } from '@vtp/shared-types';
import { CarTaxiFront, ClipboardList, Navigation, TriangleAlert, Users } from 'lucide-react';
import Link from 'next/link';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { apiFetch } from '@/lib/server/api';
import { currentTime } from '@/lib/clock';

/**
 * The home of a taxi or moto line (ADR-312): what is happening now (open requests, rides, drivers
 * online) instead of the bus panel's sales and departures, with the reasons nobody is getting
 * requests spelled out. The live board itself is on «Taxis».
 */
export async function OnDemandPanel({
  organizationId,
  fares,
}: {
  organizationId: string;
  /** Stretches the line charges; null when the member cannot see them. */
  fares: number | null;
}) {
  const base = `/portal/organizations/${organizationId}`;
  const board = await apiFetch<TaxiDispatchBoard>(`/organizations/${organizationId}/taxi`);
  const now = await currentTime();
  const onTheWay = board.rides.filter((r) => r.status === 'accepted' || r.status === 'in_progress');
  const online = board.drivers.filter((d) => d.online).length;
  const longest = board.requests.reduce(
    (max, r) => Math.max(max, Math.floor((now - Date.parse(r.requestedAt)) / 60_000)),
    0,
  );
  const alerts: string[] = [];
  if (fares === 0) {
    alerts.push('No cobras ningún tramo todavía: sin tarifa, no te llega ninguna solicitud.');
  }
  if (board.drivers.length === 0) {
    alerts.push('No tienes conductores: invítalos desde «Equipo» para que tomen solicitudes.');
  } else if (online === 0) {
    alerts.push('Ningún conductor está en línea: nadie verá las solicitudes.');
  }
  return (
    <section aria-label="Ahora mismo" className="flex flex-col gap-3">
      <PortalStats>
        <PortalStat
          icon={ClipboardList}
          tint="amber"
          label="Solicitudes abiertas"
          value={board.requests.length}
          note={board.requests.length ? `la más antigua espera ${longest} min` : undefined}
          tone={board.requests.length ? 'warning' : 'default'}
          href={`${base}/taxi`}
        />
        <PortalStat
          icon={Navigation}
          tint="teal"
          label="En curso ahora"
          value={onTheWay.length}
          href={`${base}/taxi`}
        />
        <PortalStat
          icon={CarTaxiFront}
          tint="blue"
          label="Viajes de la línea"
          value={board.rides.length}
          note="en las últimas 24 horas"
          href={`${base}/taxi`}
        />
        <PortalStat
          icon={Users}
          tint="green"
          label="Conductores en línea"
          value={`${online} de ${board.drivers.length}`}
          href={`${base}/team`}
        />
      </PortalStats>
      {alerts.map((text) => (
        <p
          key={text}
          role="status"
          className="flex items-center gap-3 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm"
        >
          <TriangleAlert className="h-4 w-4 shrink-0 text-warning" aria-hidden />
          <span className="flex-1">{text}</span>
          <Link href={`${base}/taxi`} className="font-medium text-primary hover:underline">
            Abrir taxis
          </Link>
        </p>
      ))}
    </section>
  );
}
