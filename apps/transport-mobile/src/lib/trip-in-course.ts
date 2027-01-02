import type { DriverTrip } from '@vtp/shared-types';

/** The trip the driver has left on and not yet finished (the earliest one if, oddly, there are two). */
export function tripInCourse(trips: readonly DriverTrip[] | undefined): DriverTrip | null {
  const running = (trips ?? []).filter((t) => t.departedAt && !t.arrivedAt && !t.cancellation);
  running.sort((a, b) => Date.parse(a.departedAt!) - Date.parse(b.departedAt!));
  return running[0] ?? null;
}

/**
 * Where the «trip in course» bar shows: everywhere a driver moves around, except inside that trip
 * (it would point at itself) and on screens where the bar is in the way of a scan or a form.
 */
const HIDDEN_ON = ['/trip/', '/sign-in', '/register', '/scanner', '/scan'];

export function showsTripBar(pathname: string, trip: DriverTrip | null): boolean {
  if (!trip) return false;
  return !HIDDEN_ON.some((p) => (p.endsWith('/') ? pathname.startsWith(p) : pathname === p));
}
