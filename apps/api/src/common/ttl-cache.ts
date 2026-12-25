/**
 * A small in-process cache for public reads that many visitors repeat (searches, catalog lists).
 *
 * - Entries live `ttlMs`; after that the next caller recomputes.
 * - Callers asking for the same key while it is being computed share the one computation, so a
 *   burst of identical searches costs one set of queries instead of one each.
 * - Failures are never stored: the next caller tries again.
 * - The cache is per API instance and holds at most `maxEntries` keys (oldest dropped first).
 * - Under `NODE_ENV=test` it is bypassed, so tests always see their own writes.
 *
 * Only for data that is public and the same for everyone; anything that depends on who asks, or
 * that a flow re-checks before it acts (seats are verified again when booking), may use it.
 */
export class TtlCache<T> {
  private readonly entries = new Map<string, { at: number; value: T }>();
  private readonly inflight = new Map<string, Promise<T>>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries = 500,
  ) {}

  async get(key: string, compute: () => Promise<T>): Promise<T> {
    if (process.env.NODE_ENV === 'test') return compute();
    const hit = this.entries.get(key);
    if (hit && Date.now() - hit.at < this.ttlMs) return hit.value;
    const running = this.inflight.get(key);
    if (running) return running;
    const promise = compute()
      .then((value) => {
        this.store(key, value);
        return value;
      })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, promise);
    return promise;
  }

  /** Forget everything, for example after staff edit what the cache shows. */
  clear(): void {
    this.entries.clear();
  }

  private store(key: string, value: T): void {
    this.entries.delete(key);
    this.entries.set(key, { at: Date.now(), value });
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }
}
