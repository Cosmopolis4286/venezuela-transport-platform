import type {
  AdminTourismBooking,
  AdminTourismReview,
  TourismDeparture,
  TourismItem,
} from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { Departures } from '@/app/(site)/admin/tourism/departures';
import { PhotoUpload } from '@/app/(site)/admin/tourism/photo-upload';
import { Reviews } from '@/app/(site)/admin/tourism/reviews';
import { TourismForm } from '@/app/(site)/admin/tourism/tourism-form';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent } from '@/components/ui/card';
import { apiRequest } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import {
  addOperatorDeparture,
  deleteOperatorDeparture,
  deleteOperatorOffer,
  replyOperatorReview,
  updateOperatorDeparture,
  updateOperatorOffer,
  uploadOperatorPhoto,
} from '../actions';

export default function OperatorOfferPage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/tourism/[itemId]'>) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">…</p>}>
      <Offer params={params} />
    </Suspense>
  );
}

async function Offer({ params }: { params: Promise<{ organizationId: string; itemId: string }> }) {
  const { organizationId, itemId } = await params;
  await requireOrganizationPermission(organizationId, 'organization.manage');
  const base = `/organizations/${organizationId}/tourism`;
  const [item, departures, reviews] = await Promise.all([
    apiRequest<TourismItem>(`${base}/${encodeURIComponent(itemId)}`),
    apiRequest<TourismDeparture[]>(`${base}/${encodeURIComponent(itemId)}/departures`),
    apiRequest<AdminTourismReview[]>(`${base}/${encodeURIComponent(itemId)}/reviews`),
  ]);
  const travelers = Object.fromEntries(
    await Promise.all(
      departures.map(
        async (departure) =>
          [
            departure.id,
            await apiRequest<AdminTourismBooking[]>(
              `${base}/departures/${encodeURIComponent(departure.id)}/bookings`,
            ),
          ] as const,
      ),
    ),
  );
  const hidden = { organizationId };
  return (
    <div className="flex flex-col gap-4">
      <Link
        href={`/portal/organizations/${organizationId}/tourism`}
        className="text-sm text-muted-foreground hover:underline"
      >
        ← Mis ofertas
      </Link>
      <h1 className="text-2xl font-bold tracking-tight">{item.content.es?.title ?? item.slug}</h1>
      {item.published ? null : (
        <Alert>
          Esta oferta está en revisión: la plataforma la publica cuando la apruebe. Mientras tanto
          puedes completarla y cargar sus salidas.
        </Alert>
      )}
      <Card>
        <CardContent className="p-6">
          <TourismForm
            operator
            action={updateOperatorOffer}
            item={item}
            submitLabel="Guardar"
            hidden={hidden}
          />
        </CardContent>
      </Card>
      <PhotoUpload itemId={item.id} action={uploadOperatorPhoto} hidden={hidden} />
      <Reviews reviews={reviews} reply={replyOperatorReview} hidden={hidden} canHide={false} />
      <Departures
        itemId={item.id}
        departures={departures}
        travelers={travelers}
        hidden={hidden}
        actions={{
          add: addOperatorDeparture,
          update: updateOperatorDeparture,
          remove: deleteOperatorDeparture,
        }}
      />
      <Card>
        <CardContent className="flex flex-col gap-3 p-6">
          <p className="text-sm text-muted-foreground">
            Borrar quita la oferta para siempre; no se puede si ya tiene reservas.
          </p>
          <ActionForm action={deleteOperatorOffer} hidden={{ ...hidden, id: item.id }}>
            <SubmitButton
              confirm="Se borra la oferta y todo lo que tiene guardado. No se puede deshacer."
              confirmTitle="¿Borrar esta oferta?"
              confirmLabel="Sí, borrar la oferta"
              variant="destructive"
            >
              Borrar oferta
            </SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>
    </div>
  );
}
