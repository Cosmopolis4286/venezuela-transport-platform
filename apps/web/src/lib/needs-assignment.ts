import type { TripSummary } from '@vtp/shared-types';

/** A trip still to leave, without a vehicle or a driver. */
export const needsAssignment = (t: TripSummary) =>
  !t.cancellation && !t.departedAt && (!t.vehicle || !t.driver);
