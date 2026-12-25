import { LOW_FARE_LIMITS, type LowFareRide, type LowFareSettings } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { DataTable } from '@/components/ui/data-table';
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
  // How far under the usual fare each ride was; the deepest drops first.
  const dropPercent = (ride: LowFareRide) => {
    const usual = Number(ride.median.amount);
    return usual > 0 ? Math.round((1 - Number(ride.fare.amount) / usual) * 100) : 0;
  };
  rides.sort((a, b) => dropPercent(b) - dropPercent(a));
  const repeat = new Set(
    rides.filter((ride) => ride.driverFlagged > 1).map((ride) => ride.driver.userId),
  );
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
      <PortalStats>
        <PortalStat
          label="Viajes sospechosos"
          value={rides.length}
          tone={rides.length ? 'warning' : 'default'}
          note={`Últimos ${settings.windowDays} días`}
        />
        <PortalStat
          label="Conductores que repiten"
          value={repeat.size}
          tone={repeat.size ? 'warning' : 'default'}
          note="Con más de un viaje marcado"
        />
      </PortalStats>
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
            <DataTable
              caption="Tarifas sospechosamente bajas"
              rows={rides}
              rowKey={(ride) => ride.rideId}
              columns={[
                {
                  key: 'driver',
                  header: 'Conductor',
                  primary: true,
                  cell: (ride) => ride.driver.name ?? 'Sin nombre',
                },
                { key: 'line', header: 'Línea', hideBelow: 'md', cell: (ride) => ride.line ?? '—' },
                {
                  key: 'terminal',
                  header: 'Terminal',
                  hideBelow: 'md',
                  cell: (ride) => ride.terminal ?? '—',
                },
                {
                  key: 'fare',
                  header: 'Cobró',
                  align: 'right',
                  cell: (ride) => `${ride.fare.amount} ${ride.fare.currency}`,
                },
                {
                  key: 'median',
                  header: 'Lo usual',
                  align: 'right',
                  cell: (ride) =>
                    `${ride.median.amount} ${ride.fare.currency} (${ride.median.rides} viajes)`,
                },
                {
                  key: 'when',
                  header: 'Cuándo',
                  hideBelow: 'sm',
                  cell: (ride) => formatDateTime(ride.completedAt),
                },
                {
                  key: 'drop',
                  header: 'Por debajo',
                  align: 'right',
                  cell: (ride) => `−${dropPercent(ride)} %`,
                },
                {
                  key: 'flagged',
                  header: 'Veces',
                  align: 'right',
                  cell: (ride) => ride.driverFlagged,
                },
              ]}
            />
          </CardContent>
        </Card>
      )}
    </>
  );
}
