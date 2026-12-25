import { HttpStatus, Injectable } from '@nestjs/common';
import {
  TOURISM_REVIEW_COMMENT_MAX,
  TOURISM_REVIEW_REPLY_MAX,
  type AdminTourismReview,
  type CreateTourismReviewRequest,
  type TourismReviews,
} from '@vtp/shared-types';
import { and, desc, eq } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  tourismBookings,
  tourismDepartures,
  tourismItems,
  tourismReviews,
} from './tourism.schema.js';

/** «Rosa P.»: first name and last initial, nothing else about the traveler. */
const author = (first: string | null, last: string | null) =>
  [first, last ? `${last.charAt(0)}.` : null].filter(Boolean).join(' ') || 'Viajero';

/** Travelers' opinions of the trips they took; staff can hide one (ADR-265). */
@Injectable()
export class TourismReviewsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** One review per paid booking, once its departure has happened. */
  async create(
    auth: Authenticated,
    bookingId: string,
    input: CreateTourismReviewRequest,
    meta: RequestMeta,
  ): Promise<void> {
    if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
      throw new ApiException(
        'VALIDATION_FAILED',
        'La calificación va de 1 a 5.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const comment = input.comment
      ?.replace(/\r\n/g, '\n')
      .trim()
      .slice(0, TOURISM_REVIEW_COMMENT_MAX);
    const [row] = await this.database.db
      .select({
        booking: tourismBookings,
        startsAt: tourismDepartures.startsAt,
        itemId: tourismDepartures.itemId,
      })
      .from(tourismBookings)
      .innerJoin(tourismDepartures, eq(tourismDepartures.id, tourismBookings.departureId))
      .where(and(eq(tourismBookings.id, bookingId), eq(tourismBookings.userId, auth.user.id)));
    if (!row) throw new ApiException('NOT_FOUND', 'Booking not found', HttpStatus.NOT_FOUND);
    // A partially refunded booking is still a confirmed one; a fully refunded one is cancelled.
    if (row.booking.status !== 'confirmed' || row.startsAt.getTime() > Date.now()) {
      throw ApiException.conflict(
        'Puedes opinar cuando la salida ya ocurrió y tu reserva fue pagada.',
        'TOURISM_REVIEW_NOT_ALLOWED',
      );
    }
    const [saved] = await this.database.db
      .insert(tourismReviews)
      .values({
        bookingId,
        itemId: row.itemId,
        userId: auth.user.id,
        rating: input.rating,
        comment: comment || null,
      })
      .onConflictDoNothing({ target: tourismReviews.bookingId })
      .returning({ id: tourismReviews.id });
    if (!saved) {
      throw ApiException.conflict('Ya opinaste sobre esta reserva.', 'TOURISM_REVIEW_EXISTS');
    }
    await this.audit.record({
      action: 'tourism.review_created',
      actorUserId: auth.user.id,
      targetType: 'tourism_review',
      targetId: saved.id,
      ip: meta.ip,
    });
  }

  private async list(itemId: string, includeHidden: boolean) {
    return this.database.db
      .select({
        review: tourismReviews,
        first: users.firstName,
        last: users.lastName,
        code: tourismBookings.code,
      })
      .from(tourismReviews)
      .innerJoin(users, eq(users.id, tourismReviews.userId))
      .innerJoin(tourismBookings, eq(tourismBookings.id, tourismReviews.bookingId))
      .where(
        includeHidden
          ? eq(tourismReviews.itemId, itemId)
          : and(eq(tourismReviews.itemId, itemId), eq(tourismReviews.hidden, false)),
      )
      .orderBy(desc(tourismReviews.createdAt))
      .limit(100);
  }

  /** What the public sees of a published offer. */
  async ofOffer(slug: string): Promise<TourismReviews> {
    const [item] = await this.database.db
      .select({ id: tourismItems.id })
      .from(tourismItems)
      .where(and(eq(tourismItems.slug, slug), eq(tourismItems.published, true)));
    if (!item) throw new ApiException('NOT_FOUND', 'Offer not found', HttpStatus.NOT_FOUND);
    const rows = await this.list(item.id, false);
    const count = rows.length;
    return {
      average: count
        ? Math.round((rows.reduce((sum, r) => sum + r.review.rating, 0) / count) * 10) / 10
        : null,
      count,
      reviews: rows.map((r) => ({
        id: r.review.id,
        rating: r.review.rating,
        comment: r.review.comment,
        author: author(r.first, r.last),
        createdAt: r.review.createdAt.toISOString(),
        reply: r.review.reply,
      })),
    };
  }

  /** Every review of an offer, hidden ones included, for the platform's staff. */
  async forStaff(itemId: string, scope?: string): Promise<AdminTourismReview[]> {
    if (scope) await this.requireOwned(itemId, scope);
    return (await this.list(itemId, true)).map((r) => ({
      id: r.review.id,
      rating: r.review.rating,
      comment: r.review.comment,
      author: author(r.first, r.last),
      createdAt: r.review.createdAt.toISOString(),
      reply: r.review.reply,
      hidden: r.review.hidden,
      bookingCode: r.code,
    }));
  }

  async setHidden(
    id: string,
    hidden: boolean,
    auth: Authenticated,
    meta: RequestMeta,
  ): Promise<void> {
    const [row] = await this.database.db
      .update(tourismReviews)
      .set({ hidden })
      .where(eq(tourismReviews.id, id))
      .returning({ id: tourismReviews.id });
    if (!row) throw new ApiException('NOT_FOUND', 'Review not found', HttpStatus.NOT_FOUND);
    await this.audit.record({
      action: hidden ? 'tourism.review_hidden' : 'tourism.review_shown',
      actorUserId: auth.user.id,
      targetType: 'tourism_review',
      targetId: id,
      ip: meta.ip,
    });
  }

  private async requireOwned(itemId: string, organizationId: string): Promise<void> {
    const [item] = await this.database.db
      .select({ id: tourismItems.id })
      .from(tourismItems)
      .where(and(eq(tourismItems.id, itemId), eq(tourismItems.organizationId, organizationId)));
    if (!item) throw new ApiException('NOT_FOUND', 'Offer not found', HttpStatus.NOT_FOUND);
  }

  /** Answers a review (or removes the answer with an empty text); a company only its own offers. */
  async reply(
    id: string,
    text: string,
    auth: Authenticated,
    meta: RequestMeta,
    scope?: string,
  ): Promise<void> {
    const reply = text.replace(/\r\n/g, '\n').trim().slice(0, TOURISM_REVIEW_REPLY_MAX);
    const [review] = await this.database.db
      .select({
        id: tourismReviews.id,
        itemId: tourismReviews.itemId,
        userId: tourismReviews.userId,
        bookingId: tourismReviews.bookingId,
        previous: tourismReviews.reply,
      })
      .from(tourismReviews)
      .where(eq(tourismReviews.id, id));
    if (!review) throw new ApiException('NOT_FOUND', 'Review not found', HttpStatus.NOT_FOUND);
    if (scope) await this.requireOwned(review.itemId, scope);
    await this.database.db
      .update(tourismReviews)
      .set(
        reply
          ? { reply, repliedAt: new Date(), repliedBy: auth.user.id }
          : { reply: null, repliedAt: null, repliedBy: null },
      )
      .where(eq(tourismReviews.id, id));
    await this.audit.record({
      action: reply ? 'tourism.review_replied' : 'tourism.review_reply_removed',
      actorUserId: auth.user.id,
      targetType: 'tourism_review',
      targetId: id,
      ip: meta.ip,
    });
    // The traveler is told once per new or changed answer, never when it is removed.
    if (reply && reply !== review.previous) {
      const [item] = await this.database.db
        .select({ content: tourismItems.content })
        .from(tourismItems)
        .where(eq(tourismItems.id, review.itemId));
      const offer = item?.content.es?.title ?? 'tu viaje';
      const excerpt = reply.length > 140 ? `${reply.slice(0, 137)}…` : reply;
      this.notifications.later(async () => ({
        kind: 'tourism_review_reply',
        userIds: [review.userId],
        app: 'passenger',
        email: true,
        reference: { key: 'tourismBookingId', id: review.bookingId },
        text: (m) => m.tourismReviewReply(offer, excerpt),
      }));
    }
  }
}
