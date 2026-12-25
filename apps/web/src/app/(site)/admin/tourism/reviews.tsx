import type { AdminTourismReview } from '@vtp/shared-types';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { formatDateTime } from '@/lib/labels';
import { Textarea } from '@/components/ui/input';
import type { FormState } from '@/lib/form-state';
import { setTourismReviewHidden } from './actions';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

/** What travelers said of the offer; staff can hide one (ADR-265). */
export function Reviews({
  reviews,
  reply,
  hidden,
  canHide = true,
}: {
  reviews: AdminTourismReview[];
  /** Saves an answer; an empty one removes it. */
  reply: Action;
  /** Extra hidden fields the action needs (the company's id). */
  hidden?: Record<string, string>;
  /** Only the platform's staff hide opinions. */
  canHide?: boolean;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-6">
        <h2 className="text-lg font-semibold">Opiniones</h2>
        {reviews.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay opiniones.</p>
        ) : null}
        <ul className="flex flex-col gap-2">
          {reviews.map((review) => (
            <li key={review.id} className="flex flex-col gap-2 rounded-lg border p-3 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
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
                  {review.comment ? (
                    <p className="text-muted-foreground">{review.comment}</p>
                  ) : null}
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(review.createdAt)}
                  </p>
                </div>
                {canHide ? (
                  <ActionForm action={setTourismReviewHidden}>
                    <input type="hidden" name="id" value={review.id} />
                    <input type="hidden" name="hidden" value={review.hidden ? 'false' : 'true'} />
                    <SubmitButton variant="outline">
                      {review.hidden ? 'Mostrar' : 'Ocultar'}
                    </SubmitButton>
                  </ActionForm>
                ) : null}
              </div>
              <ActionForm action={reply} hidden={{ ...hidden, id: review.id }}>
                <div className="flex flex-col gap-2">
                  <Textarea
                    name="reply"
                    rows={2}
                    maxLength={600}
                    defaultValue={review.reply ?? ''}
                    placeholder="Responde en público (vacío: quitar la respuesta)"
                    aria-label={`Respuesta a ${review.author}`}
                  />
                  <SubmitButton variant="outline">
                    {review.reply ? 'Actualizar respuesta' : 'Responder'}
                  </SubmitButton>
                </div>
              </ActionForm>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
