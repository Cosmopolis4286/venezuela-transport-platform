// Peak-hour load test against a LOCAL (or private-network) copy of the API, with Node only: no
// extra tool to install. It simulates two kinds of people at once:
// - browsers: search departures and open the seat map (public reads, the most common action);
// - buyers: open a guest account and hold seats (writes: creates bookings that expire by themselves).
// It prints latency percentiles per request and exits with 1 when something failed on the server
// or the reads got slow. See docs/deployment/load-and-recovery.md for how to read the result.
//
// Never point it at production: it creates guest accounts and seat holds. It refuses hosts that
// are not this machine or a private network unless `--allow-remote` is passed.
//
// Usage: node infrastructure/scripts/load-test.mjs [--api http://localhost:4000/api/v1]
//          [--browsers 40] [--buyers 10] [--seconds 60] [--guests 20] [--date YYYY-MM-DD]
//          [--browse-p95-ms 800] [--allow-remote]
// Needs data with departures (pnpm seed:demo) and, to let many buyers in, the API started with a
// high RATE_LIMIT_MAX and AUTH_RATE_LIMIT_MAX and GUEST_MAX_PER_IP_HOUR >= --guests.
import { randomBytes, randomInt } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  freeSeats,
  isSafeHost,
  newStats,
  record,
  sample,
  summarize,
  verdict,
} from './load-test-lib.mjs';

const arg = (name) => {
  const at = process.argv.indexOf(name);
  return at >= 0 ? process.argv[at + 1] : undefined;
};
const number = (name, fallback) => {
  const raw = arg(name);
  const value = raw === undefined ? fallback : Number(raw);
  if (!Number.isFinite(value) || value < 0) fail(`${name} must be a number`);
  return value;
};
function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(2);
}

const API = (arg('--api') ?? process.env.VTP_API_URL ?? 'http://localhost:4000/api/v1').replace(
  /\/$/,
  '',
);
const BROWSERS = number('--browsers', 40);
const BUYERS = number('--buyers', 10);
const SECONDS = number('--seconds', 60);
const GUESTS = number('--guests', 20);
const BROWSE_P95_MS = number('--browse-p95-ms', 800);
const WANTED_DATE = arg('--date');
if (!isSafeHost(API, process.argv.includes('--allow-remote'))) {
  fail(
    `${API} is not this machine or a private network. The test creates guest accounts and seat ` +
      'holds: run it on a copy. Add --allow-remote only if you are sure.',
  );
}

const stats = {
  departures: newStats(),
  availability: newStats(),
  guest: newStats(),
  booking: newStats(),
};

/** One request, timed; `kind` says which statistics it counts for. */
async function call(kind, method, path, { token, body } = {}) {
  const started = performance.now();
  let status = 0;
  let text = '';
  try {
    const response = await fetch(`${API}${path}`, {
      method,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
    status = response.status;
    text = await response.text();
  } catch (error) {
    text = String(error?.cause?.code ?? error?.message ?? error);
  }
  const ms = performance.now() - started;
  if (kind) record(stats[kind], status, ms, text);
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // Not JSON (a proxy error page): the status already says it.
  }
  return { status, json };
}

const isoDay = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const pause = (min, max) => sleep(randomInt(min, max + 1));

/** Finds up to 5 pairs of stops that have departures, looking at today and the next 3 days. */
async function findRoutes() {
  const { json: stops } = await call(null, 'GET', '/stops');
  if (!Array.isArray(stops) || stops.length < 2) {
    fail('The API returned no stops. Load sample data first: pnpm seed:demo');
  }
  const ids = stops.slice(0, 25).map((stop) => stop.id);
  const dates = WANTED_DATE ? [WANTED_DATE] : [0, 1, 2, 3].map(isoDay);
  const routes = [];
  for (const date of dates) {
    for (const from of ids) {
      for (const to of ids) {
        if (from === to || routes.length >= 5) continue;
        const { json } = await call(
          null,
          'GET',
          `/search/departures?from=${from}&to=${to}&date=${date}`,
        );
        if (Array.isArray(json) && json.length > 0) routes.push({ from, to, date, first: json[0] });
      }
    }
    if (routes.length > 0) break;
  }
  if (routes.length === 0) fail('No departures found for the next days. Run: pnpm seed:demo');
  return routes;
}

async function openGuests(count) {
  const tokens = [];
  for (let i = 0; i < count; i += 1) {
    const { status, json } = await call('guest', 'POST', '/auth/guest', {
      body: { client: 'web', acceptTerms: true },
    });
    if (status === 201 || status === 200) tokens.push(json.tokens.accessToken);
  }
  return tokens;
}

const randomPerson = () => ({
  firstName: 'Prueba',
  lastName: `Carga${randomInt(1000, 9999)}`,
  documentType: 'V',
  documentNumber: String(randomInt(10_000_000, 39_999_999)),
});

async function browser(routes, until) {
  while (Date.now() < until) {
    const route = routes[randomInt(0, routes.length)];
    const query = `from=${route.from}&to=${route.to}&date=${route.date}`;
    const { json } = await call('departures', 'GET', `/search/departures?${query}`);
    const departure = Array.isArray(json) && json.length ? json[randomInt(0, json.length)] : null;
    await pause(150, 700);
    if (departure) {
      await call(
        'availability',
        'GET',
        `/trips/availability?scheduleId=${departure.scheduleId}&serviceDate=${departure.serviceDate}&from=${route.from}&to=${route.to}`,
      );
    }
    await pause(300, 1500);
  }
}

async function buyer(routes, token, until) {
  while (Date.now() < until) {
    const route = routes[randomInt(0, routes.length)];
    const { json: departures } = await call(
      'departures',
      'GET',
      `/search/departures?from=${route.from}&to=${route.to}&date=${route.date}`,
    );
    const departure = Array.isArray(departures) && departures.length ? departures[0] : route.first;
    const { json: availability } = await call(
      'availability',
      'GET',
      `/trips/availability?scheduleId=${departure.scheduleId}&serviceDate=${departure.serviceDate}&from=${route.from}&to=${route.to}`,
    );
    const free = freeSeats(availability);
    const seats = availability?.layout ? sample(free, randomInt(1, 3)) : [undefined];
    if (seats.length > 0) {
      await call('booking', 'POST', '/bookings', {
        token,
        body: {
          scheduleId: departure.scheduleId,
          serviceDate: departure.serviceDate,
          fromStopId: route.from,
          toStopId: route.to,
          passengers: seats.map((seatNumber) => ({
            ...(seatNumber ? { seatNumber } : {}),
            ...randomPerson(),
          })),
          contactPhone: '+58 412 1234567',
          idempotencyKey: randomBytes(12).toString('hex'),
        },
      });
    }
    await pause(1000, 3000);
  }
}

const health = async () => (await call(null, 'GET', '/health/ready')).status;

console.log(`API: ${API}`);
if ((await health()) !== 200) fail('/health/ready does not answer 200: is the API up?');
const routes = await findRoutes();
console.log(`Routes with departures: ${routes.length} (date ${routes[0].date})`);
const tokens = BUYERS > 0 ? await openGuests(Math.min(GUESTS, BUYERS)) : [];
if (BUYERS > 0 && tokens.length === 0) {
  fail(
    'No guest account could be opened (rate limit? raise AUTH_RATE_LIMIT_MAX and GUEST_MAX_PER_IP_HOUR).',
  );
}
console.log(
  `Running ${SECONDS} s: ${BROWSERS} browsers + ${BUYERS} buyers (${tokens.length} guest accounts)…`,
);

const until = Date.now() + SECONDS * 1000;
await Promise.all([
  ...Array.from({ length: BROWSERS }, () => browser(routes, until)),
  ...Array.from({ length: BUYERS }, (_, i) => buyer(routes, tokens[i % tokens.length], until)),
]);

const after = await health();
const summaries = Object.fromEntries(
  Object.entries(stats).map(([name, s]) => [name, summarize(s)]),
);
console.log(
  '\nrequest        total     ok  conflict  throttled  unexpected  5xx  noanswer   p50   p95   p99 (ms)',
);
for (const [name, s] of Object.entries(summaries)) {
  console.log(
    `${name.padEnd(13)} ${String(s.total).padStart(6)} ${String(s.ok).padStart(6)} ${String(s.conflict).padStart(9)} ` +
      `${String(s.throttled).padStart(10)} ${String(s.unexpected).padStart(11)} ${String(s.server).padStart(4)} ` +
      `${String(s.network).padStart(9)} ${String(s.p50).padStart(5)} ${String(s.p95).padStart(5)} ${String(s.p99).padStart(5)}`,
  );
}
const seconds = SECONDS || 1;
const reads = summaries.departures.total + summaries.availability.total;
console.log(
  `\nReads/s: ${(reads / seconds).toFixed(1)} · holds/s: ${(summaries.booking.ok / seconds).toFixed(2)}`,
);
if (Object.values(summaries).some((s) => s.throttled > 0)) {
  console.log(
    '⚠ Some requests were rate limited (429): raise RATE_LIMIT_MAX to measure the server, not the limit.',
  );
}
console.log(`/health/ready after the test: ${after}`);

const problems = verdict(summaries, { browseP95Ms: BROWSE_P95_MS });
if (after !== 200) problems.push(`/health/ready answered ${after} after the test`);
if (problems.length > 0) {
  console.log('\n✖ NOT OK');
  for (const problem of problems) console.log(`  - ${problem}`);
  process.exit(1);
}
console.log('\n✔ OK: no server errors and reads under the limit.');
