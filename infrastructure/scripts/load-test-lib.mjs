// Pure helpers of load-test.mjs (no network), so they can be tested.

/** The p-th percentile (0-100) of `values`, by nearest rank; 0 for an empty list. */
export function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1];
}

/**
 * What one response means for the test. `conflict` (a seat someone else took first) and
 * `throttled` (rate limit) are expected under load and counted apart; `server` and `network`
 * are failures; any other 4xx is `unexpected`: the request itself is wrong or a rule rejected it.
 */
export function classify(status) {
  if (status === 0) return 'network';
  if (status >= 500) return 'server';
  if (status === 429) return 'throttled';
  if (status === 409) return 'conflict';
  if (status >= 200 && status < 300) return 'ok';
  return 'unexpected';
}

/** Accumulates the results of one named request kind. */
export function newStats() {
  return {
    latencies: [],
    kinds: { ok: 0, conflict: 0, throttled: 0, unexpected: 0, server: 0, network: 0 },
    sample: null,
  };
}

export function record(stats, status, ms, detail) {
  const kind = classify(status);
  stats.kinds[kind] += 1;
  if (kind === 'ok') stats.latencies.push(ms);
  if ((kind === 'unexpected' || kind === 'server') && !stats.sample) {
    stats.sample = `${status} ${String(detail ?? '').slice(0, 160)}`;
  }
}

/** Latency percentiles are of the successful requests only: errors answer fast and would hide it. */
export function summarize(stats) {
  const total = Object.values(stats.kinds).reduce((a, b) => a + b, 0);
  return {
    total,
    ...stats.kinds,
    p50: Math.round(percentile(stats.latencies, 50)),
    p95: Math.round(percentile(stats.latencies, 95)),
    p99: Math.round(percentile(stats.latencies, 99)),
    sample: stats.sample,
  };
}

/**
 * The test passes when nothing failed on the server side or the network and the reads stay fast.
 * Conflicts and throttling are reported but do not fail it: they are the system defending itself.
 */
export function verdict(summaries, { browseP95Ms }) {
  const problems = [];
  for (const [name, s] of Object.entries(summaries)) {
    if (s.server > 0) problems.push(`${name}: ${s.server} server errors (5xx)`);
    if (s.network > 0) problems.push(`${name}: ${s.network} requests without an answer`);
    if (s.unexpected > 0)
      problems.push(`${name}: ${s.unexpected} unexpected rejections (${s.sample})`);
  }
  for (const name of ['departures', 'availability']) {
    const s = summaries[name];
    if (s && s.ok > 0 && s.p95 > browseP95Ms) {
      problems.push(`${name}: p95 ${s.p95} ms is over ${browseP95Ms} ms`);
    }
  }
  return problems;
}

/** Seats a buyer may ask for: the printed numbers of the map minus taken and picked ones. */
export function freeSeats(availability) {
  const layout = availability?.layout;
  if (!layout) return [];
  const busy = new Set([...(availability.takenSeats ?? []), ...(availability.pickedSeats ?? [])]);
  return layout.seats.map((seat) => seat.number).filter((number) => !busy.has(number));
}

/** `count` different items picked at random from `items` (fewer if there are not enough). */
export function sample(items, count, random = Math.random) {
  const pool = [...items];
  const picked = [];
  while (picked.length < count && pool.length > 0) {
    picked.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
  }
  return picked;
}

/**
 * The test creates guest accounts and seat holds, so it only runs against a machine of the
 * developer or a private network, never a public host, unless `allowRemote` says otherwise.
 */
export function isSafeHost(url, allowRemote = false) {
  if (allowRemote) return true;
  let host;
  try {
    host = new URL(url).hostname;
  } catch {
    return false;
  }
  if (host === 'localhost' || host === '::1' || host === '[::1]' || host.endsWith('.localhost')) {
    return true;
  }
  const octets = host.split('.').map(Number);
  if (octets.length === 4 && octets.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
    const [a, b] = octets;
    return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
  }
  return false;
}
