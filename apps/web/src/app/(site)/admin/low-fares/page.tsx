import { LOW_FARE_LIMITS, type LowFareRide, type LowFareSettings } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { formatDateTime } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { saveLowFareSettings } from './actions';

export const metadata: Metadata = { title: 'Tarifas bajas' };

/**
 * Finished terminal rides quoted far below the usual fare of their terminal (ADR-079). The driver
 * quotes that fare and collects it in cash, so a repeated low one is a way to pay less commission.
 */
export default async function LowFaresPage() {
  await requirePlatformPermission('finance.manage');
  const [rides, settings] = await Promise.all([
    apiFetch<LowFareRide[]>('/admin/taxi/low-fares'),
    apiFetch<LowFareSettings>('/admin/taxi/low-fares/settings'),
  ]);
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Tarifas bajas</PageTitle>
        <p className="text-sm text-muted-foreground">
          Viajes de terminal terminados en los últimos {settings.windowDays} días con un precio
          menor al {settings.ratioPercent} % de lo que suele costar en ese terminal y moneda (se
          compara con al menos {settings.minRides} viajes). Uno solo puede ser un descuento o un
          error; si el mismo conductor repite, llámalo y revisa sus viajes. Los viajes por tramo
          tienen tarifa fija y no aparecen aquí.
        </p>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Qué se considera bajo</CardTitle>
          <ActionForm action={saveLowFareSettings}>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              Menos del
              <Input
                name="ratioPercent"
                type="number"
                min={LOW_FARE_LIMITS.ratioPercent.min}
                max={LOW_FARE_LIMITS.ratioPercent.max}
                defaultValue={settings.ratioPercent}
                className="w-20"
              />
              % de lo usual, con al menos
              <Input
                name="minRides"
                type="number"
                min={LOW_FARE_LIMITS.minRides.min}
                max={LOW_FARE_LIMITS.minRides.max}
                defaultValue={settings.minRides}
                className="w-20"
              />
              viajes, en los últimos
              <Input
                name="windowDays"
                type="number"
                min={LOW_FARE_LIMITS.windowDays.min}
                max={LOW_FARE_LIMITS.windowDays.max}
                defaultValue={settings.windowDays}
                className="w-20"
              />
              días
            </div>
            <SubmitButton>Guardar</SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>
      {rides.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <CardDescription>No hay tarifas sospechosamente bajas.</CardDescription>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="overflow-x-auto">
              <table className="data-table w-full text-left text-sm">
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
          </CardContent>
        </Card>
      )}
    </>
  );
}
