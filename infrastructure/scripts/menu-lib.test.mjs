import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  PORTS,
  backupsToDelete,
  SAFE_ARGS,
  closeKeys,
  isPrivateIPv4,
  isYes,
  newestNodeFirst,
  nodeFits,
  shQuote,
  tail,
} from './menu-lib.mjs';
import { apiHealthUrl, waitForApi } from './wait-for-api-lib.mjs';

test('nodeFits: only 24.15 or newer inside major 24', () => {
  assert.equal(nodeFits('v24.15.0'), true);
  assert.equal(nodeFits('24.24.0'), true);
  assert.equal(nodeFits('v24.9.0'), false);
  assert.equal(nodeFits('v23.99.0'), false);
  assert.equal(nodeFits('v25.0.0'), false);
  assert.equal(nodeFits(''), false);
  assert.equal(nodeFits(undefined), false);
});

test('newestNodeFirst: compares numbers, not text (24.15 is newer than 24.9)', () => {
  const names = [
    'node-v24.9.0-linux-x64',
    'node-v24.15.1-linux-x64',
    'node-v24.15.0-linux-x64',
    'node-v24.100.0-linux-x64',
  ];
  assert.deepEqual(newestNodeFirst(names), [
    'node-v24.100.0-linux-x64',
    'node-v24.15.1-linux-x64',
    'node-v24.15.0-linux-x64',
    'node-v24.9.0-linux-x64',
  ]);
  assert.deepEqual(names.length, 4, 'does not change the input');
});

test('isPrivateIPv4: RFC 1918 ranges only', () => {
  for (const ok of ['10.0.0.1', '192.168.1.25', '172.16.0.1', '172.31.255.255']) {
    assert.equal(isPrivateIPv4(ok), true, ok);
  }
  for (const no of ['8.8.8.8', '172.15.0.1', '172.32.0.1', '192.169.0.1', '127.0.0.1', '10.0.0']) {
    assert.equal(isPrivateIPv4(no), false, no);
  }
  for (const bad of ['', '300.1.1.1', '10.0.0.x', '10.0.0.1.5', '1.2.3.-4', '10.0.0.1.']) {
    assert.equal(isPrivateIPv4(bad), false, bad);
  }
});

test('shQuote: a quote inside cannot end the quoting', () => {
  assert.equal(shQuote('/home/ana/vtp'), `'/home/ana/vtp'`);
  assert.equal(shQuote(`/home/o'brien/vtp`), `'/home/o'\\''brien/vtp'`);
  assert.equal(shQuote('$(id); rm -rf ~'), `'$(id); rm -rf ~'`);
});

test('SAFE_ARGS: words, e-mails and file names pass; shell syntax does not', () => {
  for (const ok of [
    'passenger wifi',
    'a@b.co',
    'vtp-2026.dump',
    'antes-de-borrar-1.dump',
    'live',
  ]) {
    assert.equal(SAFE_ARGS.test(ok), true, ok);
  }
  for (const no of ['x; rm -rf ~', '$(id)', 'a && b', '`id`', 'a|b', 'C:\\x', "it's", '', ' a']) {
    assert.equal(SAFE_ARGS.test(no), false, no);
  }
});

test('isYes: s, si and sí in any case; everything else is no', () => {
  for (const yes of ['s', 'S', 'si', 'SI', 'sí', ' sí ', 'Si']) assert.equal(isYes(yes), true, yes);
  for (const no of ['', 'n', 'no', 'sip', 'ss', 'yes', '0']) assert.equal(isYes(no), false, no);
});

test('closeKeys: suggests by prefix, containment or one-letter slip (max 3)', () => {
  const keys = ['restore', 'reset', 'repair', 'backup', 'status', 'start', 'stop'];
  assert.deepEqual(closeKeys(keys, 'restor'), ['restore']);
  assert.deepEqual(closeKeys(keys, 'RESTORE'), ['restore']);
  assert.deepEqual(closeKeys(keys, 'stat'), ['status', 'start']);
  assert.deepEqual(closeKeys(keys, 'zzz'), []);
  assert.equal(closeKeys(['aa', 'ab', 'ac', 'ad'], 'a').length, 3);
});

test('tail: keeps only the last characters', () => {
  assert.equal(tail('abcdef', 3), 'def');
  assert.equal(tail('abc', 10), 'abc');
});

test('PORTS: the four ports of the local stack, all different', () => {
  assert.deepEqual(PORTS, { web: 3000, api: 4000, passenger: 8081, transport: 8082 });
  assert.equal(new Set(Object.values(PORTS)).size, 4);
});

test('backupsToDelete: keeps the newest N of each kind and never touches other files', () => {
  const names = [
    'vtp-20261201-100000.dump',
    'vtp-20261203-100000.dump',
    'vtp-20261202-100000.dump',
    'antes-de-borrar-20261201-100000.dump',
    'antes-de-borrar-20261202-100000.dump',
    'notas.txt',
    'vtp-viejo.dump',
  ];
  assert.deepEqual(backupsToDelete(names, 2), ['vtp-20261201-100000.dump']);
  assert.deepEqual(backupsToDelete(names, 1).sort(), [
    'antes-de-borrar-20261201-100000.dump',
    'vtp-20261201-100000.dump',
    'vtp-20261202-100000.dump',
  ]);
  assert.deepEqual(backupsToDelete(names, 10), []);
  assert.deepEqual(backupsToDelete(names, 0).length, 3, 'keeps at least one of each kind');
});

test('phoneReachable: only known blockers count, and an unknown state is not guessed', async () => {
  const { phoneReachable } = await import('./menu-lib.mjs');
  assert.equal(phoneReachable(null), true);
  assert.equal(phoneReachable({ missing: [], blocking: [], publicNetwork: false }), true);
  assert.equal(
    phoneReachable({ missing: [[8081, 'Metro']], blocking: [], publicNetwork: false }),
    false,
  );
  assert.equal(
    phoneReachable({ missing: [], blocking: [{ name: 'x' }], publicNetwork: false }),
    false,
  );
  assert.equal(phoneReachable({ missing: [], blocking: [], publicNetwork: true }), false);
});

// prettier-ignore
test(
  'tunnelFailedToStart: an early failure is a failed tunnel, a late one or Ctrl+C is not',
  async () => {
    const { tunnelFailedToStart } = await import('./menu-lib.mjs');
    assert.equal(tunnelFailedToStart({ code: 1, signal: null, elapsedMs: 5_000 }), true);
    assert.equal(tunnelFailedToStart({ code: 1, signal: null, elapsedMs: 600_000 }), false);
    assert.equal(tunnelFailedToStart({ code: 0, signal: null, elapsedMs: 5_000 }), false);
    assert.equal(tunnelFailedToStart({ code: null, signal: 'SIGINT', elapsedMs: 5_000 }), false);
  },
);

// prettier-ignore
test('apiHealthUrl: removes trailing slashes and prefers IPv4 for localhost', () => {
  assert.equal(
    apiHealthUrl('http://127.0.0.1:4000/api/v1/'),
    'http://127.0.0.1:4000/api/v1/health',
  );
  assert.equal(
    apiHealthUrl('http://localhost:4000/api/v1'),
    'http://127.0.0.1:4000/api/v1/health',
  );
});

// prettier-ignore
test('waitForApi: resolves when the API is healthy and retries temporary failures', async () => {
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

// prettier-ignore
test('waitForApi: reports the last connection failure on timeout', async () => {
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
