/** What PostgreSQL announces on the `taxi_events` channel (migration 0172): ids and status only. */
export type TaxiEvent =
  | {
      kind: 'ride';
      rideId: string;
      passengerId: string | null;
      driverId: string | null;
      status: string;
      /** The status before the change (null for a new ride). */
      previous: string | null;
    }
  | { kind: 'loc'; userId: string }
  /** The listening connection dropped and came back: anything may have changed. */
  | { kind: 'resync' };

/** Reads a NOTIFY payload; anything unexpected is dropped. */
export function parseTaxiEvent(payload: string | undefined): TaxiEvent | null {
  if (!payload) return null;
  try {
    const raw = JSON.parse(payload) as Record<string, unknown>;
    if (raw.k === 'ride' && typeof raw.id === 'string' && typeof raw.s === 'string') {
      return {
        kind: 'ride',
        rideId: raw.id,
        passengerId: typeof raw.p === 'string' ? raw.p : null,
        driverId: typeof raw.d === 'string' ? raw.d : null,
        status: raw.s,
        previous: typeof raw.o === 'string' ? raw.o : null,
      };
    }
    if (raw.k === 'loc' && typeof raw.u === 'string') return { kind: 'loc', userId: raw.u };
    return null;
  } catch {
    return null;
  }
}

/** A passenger's open ride changes, or the driver who comes for them moves. */
export function concernsRide(
  event: TaxiEvent,
  ride: { rideId: string; driverId: string | null },
): boolean {
  if (event.kind === 'resync') return true;
  if (event.kind === 'ride') return event.rideId === ride.rideId;
  return ride.driverId !== null && event.userId === ride.driverId;
}

/**
 * A driver's board changes: their own ride, or any request that appears or is taken (the board
 * shows the open ones). Positions of other drivers do not matter to it.
 */
export function concernsDriverBoard(event: TaxiEvent, userId: string): boolean {
  if (event.kind === 'resync') return true;
  if (event.kind === 'loc') return false;
  return (
    event.driverId === userId || event.status === 'requested' || event.previous === 'requested'
  );
}
