import { BOAT_REQUIRED_DOCUMENT_KINDS, type ApiErrorReason } from '@vtp/shared-types';

/** What a boat needs before it is assigned to a departure (ADR-202). */
export interface BoatSafetyInput {
  /** Passengers the boat may carry, as written down by the company (null: not written yet). */
  passengerCapacity: number | null;
  /** Life jackets on board (null: not written yet). */
  lifeJackets: number | null;
  /** Seats the departure sells. */
  seats: number;
  /** The vehicle's papers. */
  documents: readonly { kind: string; expiresOn: string }[];
  /** The day of the trip, `YYYY-MM-DD`. */
  serviceDate: string;
}

export interface BoatSafetyProblem {
  reason: Extract<
    ApiErrorReason,
    | 'VEHICLE_CAPACITY_MISSING'
    | 'VEHICLE_CAPACITY_EXCEEDED'
    | 'VEHICLE_LIFE_JACKETS_MISSING'
    | 'VEHICLE_BOAT_PAPERS_MISSING'
    | 'VEHICLE_BOAT_PAPERS_EXPIRED'
  >;
  message: string;
}

/**
 * The first reason a boat must not take a departure, or null when it may. Replaces the RCV policy
 * that road vehicles need: a boat needs a known capacity that covers the seats sold, a life jacket
 * for each seat, and its registration and navigability certificate valid on the day of the trip.
 */
export function boatSafetyProblem(input: BoatSafetyInput): BoatSafetyProblem | null {
  if (input.passengerCapacity === null) {
    return {
      reason: 'VEHICLE_CAPACITY_MISSING',
      message: 'The boat has no passenger capacity written down',
    };
  }
  if (input.seats > input.passengerCapacity) {
    return {
      reason: 'VEHICLE_CAPACITY_EXCEEDED',
      message: 'The departure has more seats than the boat may carry',
    };
  }
  if (input.lifeJackets === null || input.lifeJackets < input.seats) {
    return {
      reason: 'VEHICLE_LIFE_JACKETS_MISSING',
      message: 'The boat has fewer life jackets than the seats of the departure',
    };
  }
  let expired = false;
  for (const kind of BOAT_REQUIRED_DOCUMENT_KINDS) {
    const paper = input.documents.find((d) => d.kind === kind);
    if (!paper) {
      return {
        reason: 'VEHICLE_BOAT_PAPERS_MISSING',
        message: 'The boat has no registration or navigability certificate',
      };
    }
    if (paper.expiresOn < input.serviceDate) expired = true;
  }
  return expired
    ? {
        reason: 'VEHICLE_BOAT_PAPERS_EXPIRED',
        message: 'The boat registration or navigability certificate is expired on that date',
      }
    : null;
}
