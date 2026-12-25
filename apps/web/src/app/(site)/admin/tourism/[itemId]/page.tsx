import type {
  AdminTourismBooking,
  AdminTourismReview,
  TourismDeparture,
  TourismItem,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardContent } from '@/components/ui/card';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import {
  deleteTourismItem,
  refundTourismBooking,
  replyTourismReview,
  updateTourismItem,
  uploadTourismPhoto,
} from '../actions';
import { PhotoUpload } from '../photo-upload';
import { Reviews } from '../reviews';
import { Departures } from '../departures';
import { TourismForm } from '../tourism-form';

export const metadata: Metadata = { title: 'Oferta de turismo' };

export default function EditTourismItemPage({ params }: PageProps<'/admin/tourism/[itemId]'>) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">…</p>}>
      <Edit params={params} />
    </Suspense>
  );
}

async function Edit({ params }: { params: Promise<{ itemId: string }> }) {
  await requirePlatformPermission('site.manage');
  const { itemId } = await params;
  const [item, departures, reviews] = await Promise.all([
    apiFetch<TourismItem>(`/admin/tourism/${encodeURIComponent(itemId)}`),
    apiFetch<TourismDeparture[]>(`/admin/tourism/${encodeURIComponent(itemId)}/departures`),
    apiFetch<AdminTourismReview[]>(`/admin/tourism/${encodeURIComponent(itemId)}/reviews`),
  ]);
  const travelers = Object.fromEntries(
    await Promise.all(
      departures.map(
        async (departure) =>
          [
            departure.id,
            await apiFetch<AdminTourismBooking[]>(
              `/admin/tourism/departures/${encodeURIComponent(departure.id)}/bookings`,
            ),
          ] as const,
      ),
    ),
  );
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin/tourism" className="text-sm text-muted-foreground hover:underline">
          ← Turismo
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">{item.content.es?.title ?? item.slug}</h1>
      </div>
      <Card>
        <CardContent className="p-6">
          <TourismForm action={updateTourismItem} item={item} submitLabel="Guardar" />
        </CardContent>
      </Card>
      <PhotoUpload itemId={item.id} action={uploadTourismPhoto} />
      <Departures
        itemId={item.id}
        departures={departures}
        travelers={travelers}
        refund={refundTourismBooking}
      />
      <Reviews reviews={reviews} reply={replyTourismReview} />
      <Card>
        <CardContent className="flex flex-col gap-3 p-6">
          <p className="text-sm text-muted-foreground">
            Borrar quita la oferta para siempre. Para esconderla sin perderla, desmarca «Publicada».
          </p>
          <ActionForm action={deleteTourismItem}>
            <input type="hidden" name="id" value={item.id} />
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
    </>
  );
}
