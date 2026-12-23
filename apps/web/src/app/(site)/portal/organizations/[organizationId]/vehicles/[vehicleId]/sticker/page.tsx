import type { FleetVehicle, OrganizationMembershipSummary, VehicleQr } from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { qrSvg } from '@/lib/qr-svg';
import { apiFetch } from '@/lib/server/api';
import { rotateVehicleSticker } from '../../actions';
import { PrintButton } from './print-button';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function VehicleStickerPage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/vehicles/[vehicleId]/sticker'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Sticker params={params} />
    </Suspense>
  );
}

/**
 * The vehicle's QR sticker (ADR-088), for whoever manages the fleet. The code holds a random
 * token only (no plate or papers); a lost or copied sticker is replaced here and the old one stops
 * working. Printing hides everything but the sticker.
 */
async function Sticker({
  params,
}: {
  params: Promise<{ organizationId: string; vehicleId: string }>;
}) {
  const { organizationId, vehicleId } = await params;
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const [{ organization, permissions }, vehicles] = await Promise.all([
    apiFetch<OrganizationMembershipSummary>(base),
    apiFetch<FleetVehicle[]>(`${base}/vehicles`),
  ]);
  const vehicle = vehicles.find((v) => v.id === vehicleId);
  const back = `/portal/organizations/${organization.id}/vehicles`;
  if (!vehicle || !permissions.includes('fleet.manage')) {
    return (
      <>
        <Link href={back} className="text-sm text-muted-foreground hover:underline">
          ← Vehículos
        </Link>
        <p className="text-sm text-muted-foreground">
          No encontramos ese vehículo o no tienes permiso para imprimir su pegatina.
        </p>
      </>
    );
  }
  const sticker = await apiFetch<VehicleQr>(
    `${base}/credentials/vehicles/${encodeURIComponent(vehicleId)}`,
  );
  const { path, size } = qrSvg(sticker.qr);
  const name = organization.tradeName ?? organization.legalName;

  return (
    <>
      <style>{`@media print {
        body * { visibility: hidden !important; }
        #vehicle-sticker, #vehicle-sticker * { visibility: visible !important; }
        #vehicle-sticker { position: fixed; inset: 0; margin: auto; box-shadow: none !important; border: 2px solid #000 !important; }
      }`}</style>
      <div className="flex flex-col gap-2 print:hidden">
        <Link href={back} className="text-sm text-muted-foreground hover:underline">
          ← Vehículos
        </Link>
        <PageTitle>Pegatina QR de {vehicle.plate}</PageTitle>
        <p className="text-sm text-muted-foreground">
          Pégala en un lugar visible del vehículo (parabrisas o puerta). Los inspectores y los
          conductores la escanean con VTP Transportistas para ver si el vehículo está en regla. El
          código no contiene la placa ni los papeles y no da permisos a nadie.
        </p>
      </div>

      <div
        id="vehicle-sticker"
        className="mx-auto flex w-full max-w-xs flex-col items-center gap-2 rounded-xl border bg-white p-6 text-black shadow-sm"
      >
        <svg
          role="img"
          aria-label={`Código QR del vehículo ${vehicle.plate}`}
          viewBox={`0 0 ${size} ${size}`}
          className="w-full"
          shapeRendering="crispEdges"
        >
          <rect width={size} height={size} fill="#fff" />
          <path d={path} fill="#000" />
        </svg>
        <p className="text-3xl font-bold tracking-widest tabular-nums">{vehicle.plate}</p>
        <p className="text-center text-sm">{name}</p>
        <p className="text-center text-xs">Escanea con VTP Transportistas</p>
      </div>

      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <PrintButton />
      </div>

      <Card className="print:hidden">
        <CardContent className="flex flex-col gap-3 p-6">
          <CardTitle>¿Se perdió, se dañó o la copiaron?</CardTitle>
          <p className="text-sm text-muted-foreground">
            Genera una nueva: la pegatina actual deja de valer de inmediato (quien la lea verá
            «Pegatina anulada») y tendrás que imprimir y pegar la nueva.
          </p>
          <ActionForm action={rotateVehicleSticker} hidden={{ organizationId, vehicleId }}>
            <SubmitButton variant="outline">Reemplazar pegatina</SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>
    </>
  );
}
