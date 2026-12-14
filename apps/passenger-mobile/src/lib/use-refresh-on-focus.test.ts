import { REFRESH_MIN_GAP_MS, shouldReload } from './use-refresh-on-focus';

jest.mock('expo-router', () => ({ useFocusEffect: jest.fn() }));

describe('shouldReload', () => {
  it('skips a reload right after loading', () => {
    expect(shouldReload(1_000, 1_000 + REFRESH_MIN_GAP_MS - 1, REFRESH_MIN_GAP_MS)).toBe(false);
  });

  it('reloads once the gap passed', () => {
    expect(shouldReload(1_000, 1_000 + REFRESH_MIN_GAP_MS, REFRESH_MIN_GAP_MS)).toBe(true);
  });

  it('always reloads with a gap of 0', () => {
    expect(shouldReload(1_000, 1_000, 0)).toBe(true);
  });
});
