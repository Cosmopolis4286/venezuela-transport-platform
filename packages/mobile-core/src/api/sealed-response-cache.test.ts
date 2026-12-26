import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ AppState: { addEventListener: vi.fn() } }));
vi.mock('../storage/sealed-text', () => ({
  sealText: (t: string) => t,
  openText: (t: string) => t,
}));

import { createSealedResponseCache } from './sealed-response-cache';

function setup(over: { keepMs?: number; maxEntries?: number } = {}) {
  let file: string | null = null;
  let clock = Date.parse('2026-01-01T00:00:00Z');
  const make = () =>
    createSealedResponseCache({
      storage: {
        read: () => file,
        write: (t) => {
          file = t;
        },
        remove: () => {
          file = null;
        },
      },
      keepMs: over.keepMs ?? 1000,
      maxEntries: over.maxEntries ?? 2,
      saveAfterMs: 10,
      now: () => clock,
    });
  return { make, file: () => file, tick: (ms: number) => (clock += ms) };
}

describe('sealed response cache', () => {
  it('keeps the last answer and survives a restart once written', async () => {
    const s = setup();
    const cache = s.make();
    cache.write('a', { n: 1 });
    await new Promise((r) => setTimeout(r, 30));
    expect(s.make().read<{ n: number }>('a')?.value).toEqual({ n: 1 });
  });

  it('does not rewrite the file for an unchanged answer', async () => {
    const s = setup();
    const cache = s.make();
    cache.write('a', 1);
    await new Promise((r) => setTimeout(r, 30));
    const before = s.file();
    s.tick(500);
    cache.write('a', 1);
    await new Promise((r) => setTimeout(r, 30));
    expect(s.file()).toBe(before);
  });

  it('drops old answers and the oldest beyond the cap', async () => {
    const s = setup({ keepMs: 1000, maxEntries: 2 });
    const cache = s.make();
    cache.write('old', 1);
    await new Promise((r) => setTimeout(r, 30));
    s.tick(2000);
    cache.write('x', 1);
    s.tick(10);
    cache.write('y', 2);
    s.tick(10);
    cache.write('z', 3);
    await new Promise((r) => setTimeout(r, 30));
    const reopened = s.make();
    expect(reopened.read('old')).toBeNull();
    expect(reopened.read('x')).toBeNull();
    expect(reopened.read('y')).not.toBeNull();
    expect(reopened.read('z')).not.toBeNull();
  });

  it('clear deletes the file and the memory', async () => {
    const s = setup();
    const cache = s.make();
    cache.write('a', 1);
    await new Promise((r) => setTimeout(r, 30));
    cache.clear();
    expect(s.file()).toBeNull();
    expect(cache.read('a')).toBeNull();
  });
});
