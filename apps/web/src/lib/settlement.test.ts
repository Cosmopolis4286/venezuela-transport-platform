import { describe, expect, it } from 'vitest';
import {
  ENTRIES_PAGE_SIZE,
  entriesPageParam,
  entriesPageQuery,
  splitEntriesPage,
} from './settlement';

describe('entriesPageParam', () => {
  it('reads a whole page number and falls back to the first page', () => {
    expect(entriesPageParam('3')).toBe(3);
    expect(entriesPageParam(undefined)).toBe(1);
    expect(entriesPageParam(['2'])).toBe(1);
    for (const bad of ['0', '-4', '2.5', 'abc', '', '99999']) {
      expect(entriesPageParam(bad)).toBe(1);
    }
  });
});

describe('entriesPageQuery', () => {
  it('asks for one more entry than a page and skips the earlier pages', () => {
    expect(entriesPageQuery(1)).toBe(`limit=${ENTRIES_PAGE_SIZE + 1}&offset=0`);
    expect(entriesPageQuery(3)).toBe(
      `limit=${ENTRIES_PAGE_SIZE + 1}&offset=${ENTRIES_PAGE_SIZE * 2}`,
    );
  });
});

describe('splitEntriesPage', () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => i);

  it('keeps a short page whole', () => {
    expect(splitEntriesPage(rows(ENTRIES_PAGE_SIZE))).toEqual({
      rows: rows(ENTRIES_PAGE_SIZE),
      hasMore: false,
    });
    expect(splitEntriesPage([])).toEqual({ rows: [], hasMore: false });
  });

  it('cuts the extra entry and says older ones remain', () => {
    const page = splitEntriesPage(rows(ENTRIES_PAGE_SIZE + 1));
    expect(page.rows).toHaveLength(ENTRIES_PAGE_SIZE);
    expect(page.hasMore).toBe(true);
  });
});
