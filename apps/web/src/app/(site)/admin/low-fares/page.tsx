import {
  LOW_FARE_MIN_RIDES,
  LOW_FARE_RATIO,
  LOW_FARE_WINDOW_DAYS,
  type LowFareRide,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, CardDescription } from '@/components/ui/card';
import { formatDateTime } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';

export const metadata: Metadata = { title: 'Tarifas bajas' };

/**
 * Finished terminal rides quoted far below the usual fare of their terminal (ADR-079). The driver
 * quotes that fare and collects it in cash, so a repeated low one is a way to pay less commission.
 */
export default async function LowFaresPage() {
  await requirePlatformPermission('finance.manage');
  const rides = await apiFetch<LowFareRide[]>('/admin/taxi/low-fares');
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <h1 className="text-2xl font-semibold">Tarifas bajas</h1>
        <p className="text-sm text-muted-foreground">
          Viajes de terminal terminados en los últimos {LOW_FARE_WINDOW_DAYS} días con un precio
          menor a la mitad ({Math.round(LOW_FARE_RATIO * 100)} %) de lo que suele costar en ese
          terminal y moneda (se compara con al menos {LOW_FARE_MIN_RIDES} viajes). Uno solo puede
          ser un descuento o un error; si el mismo conductor repite, llámalo y revisa sus viajes.
          Los viajes por tramo tienen tarifa fija y no aparecen aquí.
        </p>
      </div>
      {rides.length === 0 ? (
        <Card>
          <CardDescription>No hay tarifas sospechosamente bajas.</CardDescription>
        </Card>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-muted-foreground">
                  <th className="py-2 pr-4">Conductor</th>
                  <th className="pr-4">Línea</th>
                  <th className="pr-4">Terminal</th>
                  <th className="pr-4">Cobró</th>
                  <th className="pr-4">Lo usual</th>
                  <th className="pr-4">Cuándo</th>
                  <th>Veces</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rides.map((ride) => (
                  <tr key={ride.rideId}>
                    <td className="py-2 pr-4">{ride.driver.name ?? 'Sin nombre'}</td>
                    <td className="pr-4">{ride.line ?? '—'}</td>
                    <td className="pr-4">{ride.terminal ?? '—'}</td>
                    <td className="pr-4">
                      {ride.fare.amount} {ride.fare.currency}
                    </td>
                    <td className="pr-4">
                      {ride.median.amount} {ride.fare.currency} ({ride.median.rides} viajes)
                    </td>
                    <td className="pr-4">{formatDateTime(ride.completedAt)}</td>
                    <td>{ride.driverFlagged}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
