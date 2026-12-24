import { describe, expect, it } from 'vitest';
import { currentTab, normalizePath, tabMove, type BarTab } from './bottom-bar-rules';

const tabs: BarTab[] = [
  { key: 'home', label: 'Inicio', icon: 'home', href: '/', paths: ['/'] },
  { key: 'trips', label: 'Mis viajes', icon: 'ticket', href: '/bookings', paths: ['/bookings'] },
  { key: 'more', label: 'Más', icon: 'menu', href: '/more', paths: ['/more', '/help'] },
];

describe('normalizePath', () => {
  it('ignores a trailing slash and keeps the root', () => {
    expect(normalizePath('/bookings/')).toBe('/bookings');
    expect(normalizePath('/')).toBe('/');
    expect(normalizePath('')).toBe('/');
  });
});

describe('currentTab', () => {
  it('marks the tab of a main screen, including its extra paths', () => {
    expect(currentTab('/', tabs)?.key).toBe('home');
    expect(currentTab('/bookings/', tabs)?.key).toBe('trips');
    expect(currentTab('/help', tabs)?.key).toBe('more');
  });

  it('is null inside a detail screen, so the bar hides', () => {
    expect(currentTab('/booking/123', tabs)).toBeNull();
    expect(currentTab('/bookings/123', tabs)).toBeNull();
    expect(currentTab('/trip', tabs)).toBeNull();
  });
});

describe('tabMove', () => {
  it('goes back to home by closing what is above it', () => {
    expect(tabMove('/bookings', tabs[0]!)).toBe('home');
  });
  it('opens a tab over home, and swaps one tab for another', () => {
    expect(tabMove('/', tabs[1]!)).toBe('push');
    expect(tabMove('/bookings', tabs[2]!)).toBe('replace');
  });
});
