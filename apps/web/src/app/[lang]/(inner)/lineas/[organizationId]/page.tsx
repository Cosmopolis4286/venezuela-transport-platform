import type { LineReviews } from '@vtp/shared-types';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/layout/page-header';
import { Suspense } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { getMessages } from '@/i18n/locale';
import { ApiError, apiFetch } from '@/lib/server/api';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.lineReviews.title };
}

/** `/es/lineas/<id>`: a line's stars and its passengers' anonymous comments (ADR-073). */
export default function LineReviewsPage({ params }: PageProps<'/[lang]/lineas/[organizationId]'>) {
  return (
    <section className="flex w-full max-w-xl flex-col gap-6">
      <Suspense fallback={<p className="text-muted-foreground">…</p>}>
        <Reviews params={params} />
      </Suspense>
    </section>
  );
}

async function Reviews({ params }: { params: Promise<{ lang: string; organizationId: string }> }) {
  const { organizationId } = await params;
  const { t } = await getMessages();
  let data: LineReviews;
  try {
    data = await apiFetch<LineReviews>(`/lines/${encodeURIComponent(organizationId)}/reviews`, {
      auth: false,
    });
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
      return <p className="text-lg">{t.lineReviews.empty}</p>;
    }
    throw error;
  }
  return (
    <>
      <PageHeader
        title={t.lineReviews.title}
        subtitle={
          data.rating.average
            ? t.lineReviews.average(data.rating.average.toFixed(1), data.rating.count)
            : t.lineReviews.notEnough
        }
      />
      {data.reviews.length === 0 ? (
        <p className="text-muted-foreground">{t.lineReviews.empty}</p>
      ) : null}
      {data.reviews.map((review) => (
        <Card key={`${review.createdAt}-${review.rating}-${review.comment ?? ''}`}>
          <CardContent className="flex flex-col gap-4 p-6">
            <p aria-label={`${review.rating}/5`} className="text-xl">
              {'★'.repeat(review.rating)}
            </p>
            {review.comment ? <p>{review.comment}</p> : null}
            <p className="text-xs text-muted-foreground">
              {new Date(review.createdAt).toLocaleDateString(undefined, {
                timeZone: 'America/Caracas',
              })}
            </p>
          </CardContent>
        </Card>
      ))}
    </>
  );
}
