import { PAGE_SIZE, pageOf } from './show-more';

const items = Array.from({ length: 45 }, (_, i) => i);

describe('pageOf', () => {
  it('shows the first page and counts the hidden ones', () => {
    expect(pageOf(items, PAGE_SIZE)).toEqual({ visible: items.slice(0, 20), hidden: 25 });
  });

  it('shows everything once enough were asked for', () => {
    expect(pageOf(items, 60)).toEqual({ visible: items, hidden: 0 });
    expect(pageOf([], PAGE_SIZE)).toEqual({ visible: [], hidden: 0 });
  });
});
