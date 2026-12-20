import { describe, expect, it } from 'vitest';
import { filterHref } from './filters';

describe('filterHref', () => {
  it('keeps the filters in force and drops the empty ones', () => {
    expect(filterHref('/admin/accounts', { q: 'ana', role: '', page: '3' })).toBe(
      '/admin/accounts?q=ana&page=3',
    );
  });
  it('changes or clears one filter', () => {
    expect(
      filterHref('/x', { q: 'ana', role: 'admin' }, { role: undefined, page: undefined }),
    ).toBe('/x?q=ana');
    expect(filterHref('/x', {}, { page: '2' })).toBe('/x?page=2');
    expect(filterHref('/x', {})).toBe('/x');
  });
});
