import { describe, expect, it } from 'vitest';
import { isRecentNews, newsDateLabel, sortNews } from './help-news';

describe('help news', () => {
  it('writes the date the way people read it', () => {
    expect(newsDateLabel('2026-12-20')).toBe('20 de diciembre de 2026');
    expect(newsDateLabel('2026-03-05')).toBe('5 de marzo de 2026');
    expect(newsDateLabel('2026-12')).toBe('diciembre de 2026');
    expect(newsDateLabel(null)).toBeNull();
    expect(newsDateLabel('pronto')).toBe('pronto');
  });

  it('sorts newest first, with a month after its earlier days and undated last', () => {
    const items = [
      { id: 'a', date: '2026-12-20' },
      { id: 'b', date: null },
      { id: 'c', date: '2026-12' },
      { id: 'd', date: '2027-01-02' },
    ];
    expect(sortNews(items).map((i) => i.id)).toEqual(['d', 'c', 'a', 'b']);
  });

  it('marks as new only dated news from the last two weeks', () => {
    expect(isRecentNews('2026-12-20', '2026-12-24')).toBe(true);
    expect(isRecentNews('2026-12-10', '2026-12-24')).toBe(true);
    expect(isRecentNews('2026-12-09', '2026-12-24')).toBe(false);
    expect(isRecentNews('2026-12', '2026-12-24')).toBe(false);
    expect(isRecentNews('2027-01-01', '2026-12-24')).toBe(false);
  });
});
