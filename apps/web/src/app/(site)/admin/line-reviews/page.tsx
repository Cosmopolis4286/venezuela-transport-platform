import type { AdminLineReview } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { formatDateTime } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { hideLineReview, unhideLineReview } from './actions';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata: Metadata = { title: 'Reseñas de líneas' };

export default function LineReviewsPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <LineReviews />
    </Suspense>
  );
}

/** Reviews passengers wrote about lines, newest first; staff hide the abusive ones (ADR-073). */
async function LineReviews() {
  await requirePlatformPermission('reviews.moderate');
  const reviews = await apiFetch<AdminLineReview[]>('/admin/line-reviews');
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Reseñas de líneas</PageTitle>
        <p className="text-sm text-muted-foreground">
          Oculta las que tengan insultos, amenazas o datos personales. Una reseña oculta no se
          muestra ni cuenta en el promedio, y queda el motivo en la auditoría. Una crítica dura pero
          respetuosa se queda.
        </p>
      </div>
      {reviews.length === 0 ? (
        <p className="text-sm text-muted-foreground">Todavía no hay reseñas.</p>
      ) : null}
      {reviews.map((review) => (
        <Card key={review.id} className={review.hiddenAt ? 'opacity-70' : undefined}>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>
                {review.organization.tradeName ?? review.organization.legalName} ·{' '}
                {'★'.repeat(review.rating)}
              </CardTitle>
              <Badge variant="secondary">
                {review.source === 'taxi' ? 'Taxi o moto' : 'Viaje'}
              </Badge>
              {review.hiddenAt ? <Badge variant="destructive">Oculta</Badge> : null}
            </div>
            <CardDescription>
              {review.author} · {formatDateTime(review.createdAt)}
            </CardDescription>
            <p className="text-sm">{review.comment ?? 'Sin comentario.'}</p>
            {review.hiddenAt ? (
              <ActionForm action={unhideLineReview} hidden={{ reviewId: review.id }}>
                <SubmitButton variant="outline">Restaurar</SubmitButton>
              </ActionForm>
            ) : (
              <ActionForm action={hideLineReview} hidden={{ reviewId: review.id }}>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1 text-sm">
                    Motivo para ocultarla
                    <Input name="reason" required minLength={3} maxLength={300} className="w-72" />
                  </label>
                  <SubmitButton variant="outline">Ocultar</SubmitButton>
                </div>
              </ActionForm>
            )}
          </CardContent>
        </Card>
      ))}
    </>
  );
}
