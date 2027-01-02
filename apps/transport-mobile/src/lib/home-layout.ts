import type { DriverTrip } from '@vtp/shared-types';

/** The next trip is the soonest one; the others follow in time order. */
export function nextAndOthers(trips: readonly DriverTrip[] | undefined): {
  next: DriverTrip | null;
  others: DriverTrip[];
} {
  const ordered = (trips ?? [])
    .slice()
    .sort((a, b) => Date.parse(a.departsAt) - Date.parse(b.departsAt));
  return { next: ordered[0] ?? null, others: ordered.slice(1) };
}

/** Up to this many other trips are shown open; more start folded so the home stays short. */
export const OTHER_TRIPS_OPEN_UP_TO = 2;

/** Whether to nudge the person to add their profile photo (not once they have one). */
export function needsProfilePhoto(user: { profilePhotoUpdatedAt?: string | null }): boolean {
  return !user.profilePhotoUpdatedAt;
}
