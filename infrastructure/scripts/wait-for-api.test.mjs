import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apiHealthUrl, waitForApi } from './wait-for-api-lib.mjs';

test('apiHealthUrl removes trailing slashes and appends the health endpoint', () => {
  assert.equal(
    apiHealthUrl('http://127.0.0.1:4000/api/v1/'),
    'http://127.0.0.1:4000/api/v1/health',
  );
});

test('apiHealthUrl replaces localhost with IPv4 for the local API', () => {
  assert.equal(
    apiHealthUrl('http://localhost:4000/api/v1'),
    'http://127.0.0.1:4000/api/v1/health',
  );
});

test('waitForApi resolves when the API is healthy', async () => {
  let attempts = 0;
  await waitForApi({
    url: 'http://127.0.0.1:4000/api/v1/health',
    fetchImpl: async () => {
      attempts += 1;
      return { ok: true, status: 200 };
    },
    sleepImpl: async () => {},
  });
  assert.equal(attempts, 1);
});

test('waitForApi retries non-success responses before resolving', async () => {
  let attempts = 0;
  await waitForApi({
    url: 'http://127.0.0.1:4000/api/v1/health',
    fetchImpl: async () => {
      attempts += 1;
      return { ok: attempts > 1, status: attempts > 1 ? 200 : 503 };
    },
    sleepImpl: async () => {},
  });
  assert.equal(attempts, 2);
});

test('waitForApi reports the last connection failure on timeout', async () => {
  let clock = 0;
  await assert.rejects(
    waitForApi({
      url: 'http://127.0.0.1:4000/api/v1/health',
      timeoutMs: 10,
      intervalMs: 5,
      fetchImpl: async () => {
        throw new Error('ECONNREFUSED');
      },
      sleepImpl: async (ms) => {
        clock += ms;
      },
      now: () => clock,
    }),
    /ECONNREFUSED/,
  );
});
