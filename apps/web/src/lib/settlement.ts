/** Entries of the month shown per page in «Saldo» (the totals above come from the API). */
export const ENTRIES_PAGE_SIZE = 50;

/** The page number from the query string: a whole number from 1 (the newest entries) to 1000. */
export function entriesPageParam(raw: string | string[] | undefined): number {
  const page = typeof raw === 'string' && /^\d{1,4}$/.test(raw) ? Number(raw) : 1;
  return Math.min(Math.max(page, 1), 1000);
}

/** The `limit` and `offset` that ask for one page, plus one more entry to know if another follows. */
export function entriesPageQuery(page: number): string {
  return `limit=${ENTRIES_PAGE_SIZE + 1}&offset=${(page - 1) * ENTRIES_PAGE_SIZE}`;
}

/** Cuts the extra entry that `entriesPageQuery` asks for and says whether older ones remain. */
export function splitEntriesPage<T>(rows: readonly T[]): { rows: T[]; hasMore: boolean } {
  return { rows: rows.slice(0, ENTRIES_PAGE_SIZE), hasMore: rows.length > ENTRIES_PAGE_SIZE };
}
