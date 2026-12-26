import type { AdminLineReview } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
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

export default function LineReviewsPage({ searchParams }: PageProps<'/admin/line-reviews'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <LineReviews searchParams={searchParams} />
    </Suspense>
  );
}

const MAX_SHOWN = 50;
const VIEWS = [
  { key: 'all', label: 'Todas' },
  { key: 'low', label: 'De 1 o 2 estrellas' },
  { key: 'hidden', label: 'Ocultas' },
] as const;

/** Reviews passengers wrote about lines, newest first; staff hide the abusive ones (ADR-073). */
async function LineReviews({
  searchParams,
}: {
  searchParams: PageProps<'/admin/line-reviews'>['searchParams'];
}) {
  await requirePlatformPermission('reviews.moderate');
  const all = await apiFetch<AdminLineReview[]>('/admin/line-reviews');
  const raw = (await searchParams).show;
  const show = VIEWS.find((view) => view.key === raw)?.key ?? 'all';
  const visible = all.filter((review) => !review.hiddenAt);
  const low = visible.filter((review) => review.rating <= 2);
  const hidden = all.filter((review) => review.hiddenAt);
  const average = visible.length
    ? (visible.reduce((total, review) => total + review.rating, 0) / visible.length).toLocaleString(
        'es-VE',
        { maximumFractionDigits: 1 },
      )
    : '—';
  const filtered = show === 'low' ? low : show === 'hidden' ? hidden : all;
  const reviews = filtered.slice(0, MAX_SHOWN);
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
      <PortalStats>
        <PortalStat
          label="Reseñas visibles"
          value={visible.length}
          note={`Promedio ${average} ★`}
        />
        <PortalStat
          label="De 1 o 2 estrellas"
          value={low.length}
          note="Las más probables de revisar"
          href="/admin/line-reviews?show=low"
        />
        <PortalStat label="Ocultas" value={hidden.length} href="/admin/line-reviews?show=hidden" />
      </PortalStats>
      <nav aria-label="Vistas" className="flex flex-wrap gap-2 text-sm">
        {VIEWS.map((view) => (
          <Link
            key={view.key}
            href={
              view.key === 'all' ? '/admin/line-reviews' : `/admin/line-reviews?show=${view.key}`
            }
            aria-current={show === view.key ? 'page' : undefined}
            className={`rounded-full border px-3 py-1 ${show === view.key ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
          >
            {view.label}
          </Link>
        ))}
      </nav>
      {reviews.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {all.length ? 'No hay reseñas en esta vista.' : 'Todavía no hay reseñas.'}
        </p>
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
                <SubmitButton
                  variant="outline"
                  confirm="La reseña vuelve a mostrarse y a contar en el promedio de la línea."
                  confirmTitle="¿Restaurar la reseña?"
                  confirmLabel="Sí, restaurar"
                >
                  Restaurar
                </SubmitButton>
              </ActionForm>
            ) : (
              <ActionForm action={hideLineReview} hidden={{ reviewId: review.id }}>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1 text-sm">
                    Motivo para ocultarla
                    <Input name="reason" required minLength={3} maxLength={300} className="w-72" />
                  </label>
                  <SubmitButton
                    variant="outline"
                    confirm="La reseña deja de mostrarse y de contar en el promedio; el motivo queda en la auditoría. Se puede restaurar."
                    confirmTitle="¿Ocultar la reseña?"
                    confirmLabel="Sí, ocultar"
                  >
                    Ocultar
                  </SubmitButton>
                </div>
              </ActionForm>
            )}
          </CardContent>
        </Card>
      ))}
      {filtered.length > MAX_SHOWN ? (
        <p className="text-sm text-muted-foreground">
          Se muestran las {MAX_SHOWN} más recientes de {filtered.length}.
        </p>
      ) : null}
    </>
  );
}
