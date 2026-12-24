'use client';

import { DISPATCH_HISTORY_LABELS, type DispatchHistoryEntry } from '@vtp/shared-types';
import { useState } from 'react';

const person = (p: { firstName: string | null; lastName: string | null } | null) =>
  p ? [p.firstName, p.lastName].filter(Boolean).join(' ') || 'Sin nombre' : 'El sistema';

const when = (iso: string) =>
  new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Caracas',
  }).format(new Date(iso));

function detail(entry: DispatchHistoryEntry): string {
  if (entry.action === 'trip.assigned') {
    const parts = [entry.vehicle, entry.driver].filter(Boolean);
    return parts.length ? `: ${parts.join(' con ')}` : ': dejó la salida sin vehículo ni conductor';
  }
  if (entry.action === 'trip.delayed' && entry.minutes !== null) return `: ${entry.minutes} min`;
  return entry.reason ? `: «${entry.reason}»` : '';
}

/** «Historial» of one departure: loaded the first time it is opened. */
export function DepartureHistory({
  organizationId,
  tripId,
}: {
  organizationId: string;
  tripId: string;
}) {
  const [entries, setEntries] = useState<DispatchHistoryEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  return (
    <details
      className="text-sm"
      onToggle={async (event) => {
        if (!event.currentTarget.open || entries) return;
        try {
          const response = await fetch(
            `/portal/organizations/${organizationId}/dispatch/history?tripId=${tripId}`,
            { cache: 'no-store' },
          );
          if (!response.ok) throw new Error(String(response.status));
          setEntries((await response.json()) as DispatchHistoryEntry[]);
          setFailed(false);
        } catch {
          setFailed(true);
        }
      }}
    >
      <summary className="cursor-pointer text-muted-foreground">Historial de cambios</summary>
      <div className="mt-2" aria-live="polite">
        {failed ? (
          <p className="text-destructive">
            No pudimos cargar el historial. Ciérralo y ábrelo de nuevo.
          </p>
        ) : entries === null ? (
          <p className="text-muted-foreground">Cargando…</p>
        ) : entries.length === 0 ? (
          <p className="text-muted-foreground">Aún no hay cambios registrados.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {entries.map((entry, index) => (
              <li key={`${entry.at}-${index}`} className="text-muted-foreground">
                <span className="tabular-nums">{when(entry.at)}</span> · {person(entry.actor)}:{' '}
                {DISPATCH_HISTORY_LABELS[entry.action].toLowerCase()}
                {detail(entry)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
