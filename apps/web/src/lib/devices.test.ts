import { describe, expect, it } from 'vitest';
import { describeDevice, lastSeenText } from './devices';

describe('describeDevice', () => {
  it('names the browser and system of a web session', () => {
    expect(
      describeDevice(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
        'web',
      ),
    ).toBe('Chrome en Windows');
    expect(
      describeDevice(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Safari/604.1',
        'web',
      ),
    ).toBe('Safari en iPhone / iPad');
  });
  it('tells the apps apart and survives a missing user agent', () => {
    expect(describeDevice('okhttp/4.9 (Android 14)', 'passenger')).toBe('App VTP · Android');
    expect(describeDevice(null, 'transport')).toBe('App VTP Transportistas');
    expect(describeDevice(null, 'web')).toBe('Navegador');
  });
});

describe('lastSeenText', () => {
  const now = Date.parse('2026-12-20T12:00:00Z');
  it('speaks in minutes, hours and days', () => {
    expect(lastSeenText('2026-12-20T11:59:30Z', now)).toBe('ahora mismo');
    expect(lastSeenText('2026-12-20T11:30:00Z', now)).toBe('hace 30 min');
    expect(lastSeenText('2026-12-20T07:00:00Z', now)).toBe('hace 5 h');
    expect(lastSeenText('2026-12-19T09:00:00Z', now)).toBe('ayer');
    expect(lastSeenText('2026-12-10T12:00:00Z', now)).toBe('hace 10 días');
  });
});
