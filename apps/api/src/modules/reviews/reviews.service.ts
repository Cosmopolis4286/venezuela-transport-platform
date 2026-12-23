import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type AdminLineReview,
  type HideLineReviewRequest,
  type LineReviews,
  type LineReviewStatus,
  type ReceivedReviews,
  type ReviewRequest,
} from '@vtp/shared-types';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { bookings, tripStopArrivals, trips } from '../bookings/bookings.schema.js';
import { users } from '../identity/identity.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { organizations } from '../organizations/organizations.schema.js';
import { taxiRides } from '../taxi/taxi.schema.js';
import {
  driverRatings,
  inReviewWindow,
  lineRatings,
  lineReviewStatuses,
  noRating,
  receivedByDriver,
} from './ratings.js';
import { lineReviews } from './reviews.schema.js';

const conflict = ApiException.conflict;
const notFound = (what: string) =>
  new ApiException('NOT_FOUND', `${what} not found`, HttpStatus.NOT_FOUND);

const clean = (comment: string | undefined) => comment?.trim().slice(0, 300) || null;

/** Stars and comments about lines and between drivers and passengers (ADR-073). */
@Injectable()
export class ReviewsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  // --- The passenger reviews the line ------------------------------------------------------

  /** A finished taxi or moto ride, by the passenger. Used by the app and the tracking link. */
  async reviewRide(
    ride: {
      id: string;
      status: string;
      organizationId: string | null;
      passengerUserId: string;
      completedAt: Date | null;
    },
    input: ReviewRequest,
  ): Promise<LineReviewStatus> {
    if (ride.status !== 'completed' || !ride.organizationId) {
      throw conflict('Only a finished ride can be reviewed', 'REVIEW_NOT_ALLOWED');
    }
    if (!inReviewWindow(ride.completedAt)) {
      throw conflict('The review window has closed', 'REVIEW_WINDOW_CLOSED');
    }
    await this.insert({
      organizationId: ride.organizationId,
      authorUserId: ride.passengerUserId,
      taxiRideId: ride.id,
      input,
    });
    return { canReview: false, rating: input.rating };
  }

  async reviewMyRide(userId: string, rideId: string, input: ReviewRequest) {
    const [ride] = await this.database.db
      .select()
      .from(taxiRides)
      .where(and(eq(taxiRides.id, rideId), eq(taxiRides.passengerUserId, userId)));
    if (!ride) throw notFound('Taxi ride');
    return this.reviewRide(ride, input);
  }

  /** A scheduled-trip booking, once the passenger has reached their destination. */
  async reviewBooking(userId: string, bookingId: string, input: ReviewRequest) {
    const [row] = await this.database.db
      .select({
        booking: bookings,
        organizationId: trips.organizationId,
        destinationArrivedAt: tripStopArrivals.arrivedAt,
        tripArrivedAt: trips.arrivedAt,
      })
      .from(bookings)
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .leftJoin(
        tripStopArrivals,
        and(
          eq(tripStopArrivals.tripId, bookings.tripId),
          eq(tripStopArrivals.stopId, bookings.toStopId),
        ),
      )
      .where(and(eq(bookings.id, bookingId), eq(bookings.userId, userId)));
    if (!row) throw notFound('Booking');
    const { booking } = row;
    const arrivedAt = row.destinationArrivedAt ?? row.tripArrivedAt;
    if (booking.status !== 'confirmed' || !arrivedAt || arrivedAt.getTime() > Date.now()) {
      throw conflict('Only a trip that reached your destination can be reviewed', 'REVIEW_NOT_ALLOWED');
    }
    if (!inReviewWindow(arrivedAt)) {
      throw conflict('The review window has closed', 'REVIEW_WINDOW_CLOSED');
    }
    await this.insert({
      organizationId: row.organizationId,
      authorUserId: userId,
      bookingId,
      input,
    });
    return { canReview: false, rating: input.rating } satisfies LineReviewStatus;
  }

  private async insert(values: {
    organizationId: string;
    authorUserId: string;
    taxiRideId?: string;
    bookingId?: string;
    input: ReviewRequest;
  }): Promise<void> {
    try {
      await this.database.db.insert(lineReviews).values({
        organizationId: values.organizationId,
        authorUserId: values.authorUserId,
        taxiRideId: values.taxiRideId ?? null,
        bookingId: values.bookingId ?? null,
        rating: values.input.rating,
        comment: clean(values.input.comment),
      });
    } catch (error) {
      const cause = ((error as { cause?: unknown }).cause ?? error) as { code?: string };
      if (cause.code === '23505') {
        throw conflict('You already reviewed this trip', 'REVIEW_ALREADY_SENT');
      }
      throw error;
    }
  }

  /** What the app shows on a ride or booking about reviewing its line. */
  rideStatuses(
    rides: {
      id: string;
      status: string;
      organizationId: string | null;
      completedAt: Date | null;
    }[],
  ) {
    return lineReviewStatuses(
      this.database.db,
      'taxi',
      rides.map((r) => ({
        id: r.id,
        eligible: r.status === 'completed' && !!r.organizationId && inReviewWindow(r.completedAt),
      })),
    );
  }

  bookingStatuses(items: { id: string; status: string; departsAt: Date }[]) {
    return lineReviewStatuses(
      this.database.db,
      'booking',
      items.map((b) => ({
        id: b.id,
        eligible:
          b.status === 'confirmed' &&
          b.departsAt.getTime() <= Date.now() &&
          inReviewWindow(b.departsAt),
      })),
    );
  }

  // --- Reading ---------------------------------------------------------------------------

  /** Public: a line's stars and its latest comments, without who wrote them. */
  async ofLine(organizationId: string): Promise<LineReviews> {
    const [org] = await this.database.db
      .select({ id: organizations.id })
      .from(organizations)
      .where(and(eq(organizations.id, organizationId), eq(organizations.status, 'active')));
    if (!org) throw notFound('Line');
    const rows = await this.database.db
      .select()
      .from(lineReviews)
      .where(and(eq(lineReviews.organizationId, organizationId), isNull(lineReviews.hiddenAt)))
      .orderBy(desc(lineReviews.createdAt))
      .limit(50);
    const rating = (await lineRatings(this.database.db, [organizationId])).get(organizationId);
    return {
      rating: rating ?? noRating(),
      reviews: rows.map((r) => ({
        rating: r.rating,
        comment: r.comment,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  /** A driver's own stars and what passengers wrote. */
  async receivedByDriver(userId: string): Promise<ReceivedReviews> {
    const rating = (await driverRatings(this.database.db, [userId])).get(userId);
    return {
      rating: rating ?? noRating(),
      reviews: await receivedByDriver(this.database.db, userId),
    };
  }

  // --- The driver rates the passenger ------------------------------------------------------

  async ratePassenger(driverUserId: string, rideId: string, input: ReviewRequest): Promise<void> {
    const [ride] = await this.database.db
      .select()
      .from(taxiRides)
      .where(and(eq(taxiRides.id, rideId), eq(taxiRides.driverUserId, driverUserId)));
    if (!ride) throw notFound('Taxi ride');
    if (ride.status !== 'completed') {
      throw conflict('Only a finished ride can be rated', 'REVIEW_NOT_ALLOWED');
    }
    if (!inReviewWindow(ride.completedAt)) {
      throw conflict('The rating window has closed', 'REVIEW_WINDOW_CLOSED');
    }
    const [row] = await this.database.db
      .update(taxiRides)
      .set({
        passengerRating: input.rating,
        passengerRatingComment: clean(input.comment),
        passengerRatedAt: new Date(),
      })
      .where(and(eq(taxiRides.id, rideId), isNull(taxiRides.passengerRatedAt)))
      .returning({ id: taxiRides.id });
    if (!row) throw conflict('You already rated this passenger', 'REVIEW_ALREADY_SENT');
  }

  // --- Moderation ------------------------------------------------------------------------

  async adminList(): Promise<AdminLineReview[]> {
    const rows = await this.database.db
      .select({
        review: lineReviews,
        legalName: organizations.legalName,
        tradeName: organizations.tradeName,
        firstName: users.firstName,
        lastName: users.lastName,
        email: users.email,
      })
      .from(lineReviews)
      .innerJoin(organizations, eq(organizations.id, lineReviews.organizationId))
      .innerJoin(users, eq(users.id, lineReviews.authorUserId))
      .orderBy(desc(lineReviews.createdAt))
      .limit(200);
    return rows.map(({ review, legalName, tradeName, firstName, lastName, email }) => ({
      id: review.id,
      organization: { id: review.organizationId, legalName, tradeName },
      source: review.taxiRideId ? 'taxi' : 'trip',
      rating: review.rating,
      comment: review.comment,
      author: [firstName, lastName].filter(Boolean).join(' ') || email || 'Pasajero',
      createdAt: review.createdAt.toISOString(),
      hiddenAt: review.hiddenAt?.toISOString() ?? null,
    }));
  }

  async hide(
    auth: Authenticated,
    reviewId: string,
    input: HideLineReviewRequest,
    meta: RequestMeta,
  ): Promise<void> {
    const [row] = await this.database.db
      .update(lineReviews)
      .set({ hiddenAt: new Date(), hiddenByUserId: auth.user.id, hideReason: input.reason.trim() })
      .where(and(eq(lineReviews.id, reviewId), isNull(lineReviews.hiddenAt)))
      .returning({ id: lineReviews.id, organizationId: lineReviews.organizationId });
    if (!row) throw notFound('Review');
    await this.audit.record({
      action: 'line_review.hidden',
      actorUserId: auth.user.id,
      targetType: 'line_review',
      targetId: row.id,
      ip: meta.ip,
      metadata: { organizationId: row.organizationId, reason: input.reason.trim() },
    });
  }

  async unhide(auth: Authenticated, reviewId: string, meta: RequestMeta): Promise<void> {
    const [row] = await this.database.db
      .update(lineReviews)
      .set({ hiddenAt: null, hiddenByUserId: null, hideReason: null })
      .where(eq(lineReviews.id, reviewId))
      .returning({ id: lineReviews.id });
    if (!row) throw notFound('Review');
    await this.audit.record({
      action: 'line_review.unhidden',
      actorUserId: auth.user.id,
      targetType: 'line_review',
      targetId: row.id,
      ip: meta.ip,
    });
  }
}
