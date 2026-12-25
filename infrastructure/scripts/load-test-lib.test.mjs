import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  classify,
  freeSeats,
  isSafeHost,
  newStats,
  percentile,
  record,
  sample,
  summarize,
  verdict,
} from './load-test-lib.mjs';

test('percentile: nearest rank, empty list is 0', () => {
  assert.equal(percentile([], 95), 0);
  assert.equal(percentile([5], 99), 5);
  const hundred = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.equal(percentile(hundred, 50), 50);
  assert.equal(percentile(hundred, 95), 95);
  assert.equal(percentile(hundred, 100), 100);
  assert.equal(percentile([30, 10, 20], 50), 20);
});

test('classify: what each status means', () => {
  assert.equal(classify(200), 'ok');
  assert.equal(classify(201), 'ok');
  assert.equal(classify(409), 'conflict');
  assert.equal(classify(429), 'throttled');
  assert.equal(classify(400), 'unexpected');
  assert.equal(classify(404), 'unexpected');
  assert.equal(classify(503), 'server');
  assert.equal(classify(0), 'network');
});

test('summarize: latencies count only successful requests', () => {
  const stats = newStats();
  record(stats, 200, 100);
  record(stats, 200, 300);
  record(stats, 429, 1);
  record(stats, 500, 2, 'boom');
  const s = summarize(stats);
  assert.equal(s.total, 4);
  assert.equal(s.ok, 2);
  assert.equal(s.throttled, 1);
  assert.equal(s.server, 1);
  assert.equal(s.p95, 300);
  assert.equal(s.sample, '500 boom');
});

test('verdict: 5xx, no answer, unexpected 4xx and slow reads fail; conflicts and 429 do not', () => {
  const calm = (extra) => ({
    total: 10,
    ok: 10,
    conflict: 0,
    throttled: 0,
    unexpected: 0,
    server: 0,
    network: 0,
    p50: 10,
    p95: 50,
    p99: 80,
    sample: null,
    ...extra,
  });
  assert.deepEqual(
    verdict(
      { departures: calm({}), booking: calm({ conflict: 4, throttled: 3 }) },
      { browseP95Ms: 800 },
    ),
    [],
  );
  const bad = verdict(
    {
      departures: calm({ p95: 900 }),
      availability: calm({ server: 2 }),
      booking: calm({ unexpected: 1, sample: '400 nope' }),
    },
    { browseP95Ms: 800 },
  );
  assert.equal(bad.length, 3);
  assert.ok(bad[0].includes('availability') || bad.some((p) => p.includes('p95 900')));
});

test('freeSeats: map minus taken and picked; open tickets have none', () => {
  const availability = {
    layout: { seats: [{ number: '1' }, { number: '2' }, { number: '3' }, { number: '4' }] },
    takenSeats: ['1'],
    pickedSeats: ['4'],
  };
  assert.deepEqual(freeSeats(availability), ['2', '3']);
  assert.deepEqual(freeSeats({ layout: null, takenSeats: [], pickedSeats: [] }), []);
  assert.deepEqual(freeSeats(undefined), []);
});

test('sample: distinct items, never more than exist', () => {
  const picked = sample(['a', 'b', 'c'], 2, () => 0);
  assert.deepEqual(picked, ['a', 'b']);
  assert.equal(new Set(sample([1, 2, 3, 4, 5], 5)).size, 5);
  assert.deepEqual(sample(['x'], 3), ['x']);
  assert.deepEqual(sample([], 3), []);
});

test('isSafeHost: only this machine or a private network, unless told otherwise', () => {
  for (const url of [
    'http://localhost:4000/api/v1',
    'http://127.0.0.1:4000',
    'http://[::1]:4000',
    'http://192.168.1.20:4000/api/v1',
    'http://10.0.0.5',
    'http://172.20.1.1',
  ]) {
    assert.equal(isSafeHost(url), true, url);
  }
  for (const url of [
    'https://api.example.com/api/v1',
    'http://172.32.0.1',
    'http://8.8.8.8',
    'http://localhost.evil.com',
    'not a url',
  ]) {
    assert.equal(isSafeHost(url), false, url);
  }
  assert.equal(isSafeHost('https://api.example.com', true), true);
});
