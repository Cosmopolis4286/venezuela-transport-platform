import type { DriverTrip } from '@vtp/shared-types';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { DriverTripCard } from '@/components/portal/driver-home';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { apiFetch } from '@/lib/server/api';
import { requireDriver } from '@/lib/server/portal-access';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata = { title: 'Mis salidas' };

/** `/portal/driving`: every departure assigned to the signed-in driver, from 12 hours ago on. */
export default function DrivingPage() {
  return (
    <>
      <PageTitle>Mis salidas</PageTitle>
      <Suspense fallback={<LoadingBlock />}>
        <Trips />
      </Suspense>
    </>
  );
}

async function Trips() {
  await requireDriver();
  const trips = await apiFetch<DriverTrip[]>('/me/driving');
  if (trips.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col gap-2 p-6">
          <CardTitle>No tienes salidas asignadas</CardTitle>
          <CardDescription>
            Tu despachador te asigna a una salida y aparece aquí y en la app VTP Transportistas.
          </CardDescription>
        </CardContent>
      </Card>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {trips.map((trip) => (
        <DriverTripCard key={trip.id} trip={trip} />
      ))}
    </div>
  );
}
