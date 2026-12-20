/** What is left of a seat choice after someone else took some of those seats. */
export function reconcileSeats(
  selected: string[],
  taken: string[],
): { kept: string[]; lost: string[] } {
  const gone = new Set(taken);
  return {
    kept: selected.filter((seat) => !gone.has(seat)),
    lost: selected.filter((seat) => gone.has(seat)),
  };
}

/**
 * The people typed so far, one per seat in order: they survive losing a seat and choosing another,
 * so nobody types names and IDs twice. Seats beyond what was typed start with `blank`.
 */
export function detailsForSeats<T>(
  seats: string[],
  details: T[],
  blank: (index: number) => T,
  withSeat: (person: T, seat: string) => T,
): T[] {
  return seats.map((seat, index) => withSeat(details[index] ?? blank(index), seat));
}

/**
 * Seats the map shows as unavailable: sold or held ones, plus the ones other people are filling in
 * the form for (ADR-175). The passenger's own picks are in `picked` too, so they are left out.
 */
export function seatsUnavailable(taken: string[], picked: string[], mine: string[]): string[] {
  const own = new Set(mine);
  return [...taken, ...picked.filter((seat) => !own.has(seat))];
}
