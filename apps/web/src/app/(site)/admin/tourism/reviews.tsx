import type { AdminTourismReview } from '@vtp/shared-types';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { formatDateTime } from '@/lib/labels';
import { setTourismReviewHidden } from './actions';

/** What travelers said of the offer; staff can hide one (ADR-265). */
export function Reviews({ reviews }: { reviews: AdminTourismReview[] }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-6">
        <h2 className="text-lg font-semibold">Opiniones</h2>
        {reviews.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay opiniones.</p>
        ) : null}
        <ul className="flex flex-col gap-2">
          {reviews.map((review) => (
            <li
              key={review.id}
              className="flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3 text-sm"
            >
              <div>
                <p className="font-medium">
                  {'★'.repeat(review.rating)} {review.author}{' '}
                  <span className="font-mono text-xs text-muted-foreground">
                    {review.bookingCode}
                  </span>
                  {review.hidden ? (
                    <Badge variant="secondary" className="ml-2">
                      Oculta
                    </Badge>
                  ) : null}
                </p>
                {review.comment ? <p className="text-muted-foreground">{review.comment}</p> : null}
                <p className="text-xs text-muted-foreground">{formatDateTime(review.createdAt)}</p>
              </div>
              <ActionForm action={setTourismReviewHidden}>
                <input type="hidden" name="id" value={review.id} />
                <input type="hidden" name="hidden" value={review.hidden ? 'false' : 'true'} />
                <SubmitButton variant="outline">
                  {review.hidden ? 'Mostrar' : 'Ocultar'}
                </SubmitButton>
              </ActionForm>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
