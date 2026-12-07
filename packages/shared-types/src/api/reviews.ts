/**
 * Stars and reviews in both directions, like a ride-hailing app (ADR-073):
 *
 * - the passenger rates the driver of a taxi or mototaxi ride (`TaxiRide.rating`, ADR-044);
 * - the driver rates the passenger of that ride;
 * - the passenger reviews the **line** (taxi, moto or bus company) once per ride or trip.
 */

/** Longest review text, in characters. */
export const REVIEW_COMMENT_MAX = 300;

/** An average is shown to other people only from this many ratings, so one angry vote is not a verdict. */
export const RATING_PUBLIC_MIN_COUNT = 3;

/** Days after a ride or trip during which it can still be rated or reviewed. */
export const REVIEW_WINDOW_DAYS = 14;

/** How many of a passenger's latest ratings make up their average. */
export const PASSENGER_RATING_WINDOW = 30;

export interface Rating {
  /** One decimal for lines, two for people; null while there are fewer than `RATING_PUBLIC_MIN_COUNT`. */
  average: number | null;
  count: number;
}

/** Stars (1 to 5) and an optional comment. */
export interface ReviewRequest {
  rating: number;
  comment?: string;
}

/** A comment someone received about a ride, without who wrote it. */
export interface ReceivedReview {
  rating: number;
  comment: string | null;
  createdAt: string;
}

/** `GET /api/v1/me/taxi/reviews` (driver). */
export interface ReceivedReviews {
  rating: Rating;
  reviews: ReceivedReview[];
}

/** `GET /api/v1/lines/:organizationId/reviews` (public): anonymous, newest first. */
export interface LineReviews {
  rating: Rating;
  reviews: ReceivedReview[];
}

export type LineReviewSource = 'taxi' | 'trip';

/** `GET /api/v1/admin/line-reviews`: for the team that moderates reviews. */
export interface AdminLineReview {
  id: string;
  organization: { id: string; legalName: string; tradeName: string | null };
  source: LineReviewSource;
  rating: number;
  comment: string | null;
  author: string;
  createdAt: string;
  hiddenAt: string | null;
}

/** `POST /api/v1/admin/line-reviews/:id/hide`: why the review is taken down. */
export interface HideLineReviewRequest {
  reason: string;
}

/** What the passenger sees on a finished ride or trip about reviewing its line. */
export interface LineReviewStatus {
  /** Finished, inside the window, and not reviewed yet. */
  canReview: boolean;
  /** Stars already given, if any. */
  rating: number | null;
}
