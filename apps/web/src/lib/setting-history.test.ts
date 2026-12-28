import type { SettingChange } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import { describeChange, describeSettingValue } from './setting-history';

const change = (patch: Partial<SettingChange>): SettingChange => ({
  id: '1',
  scope: 'platform',
  organization: null,
  key: 'commission_rate',
  from: null,
  to: null,
  reason: null,
  effectiveFrom: '2026-12-06T00:00:00.000Z',
  changedBy: null,
  createdAt: '2026-12-06T00:00:00.000Z',
  ...patch,
});

describe('describeSettingValue', () => {
  it('writes rates, tiers and flags in Spanish', () => {
    expect(describeSettingValue('commission_rate', '7.50')).toBe('7,50 %');
    expect(
      describeSettingValue('refund_tiers', [
        { hoursBefore: 48, percent: 100 },
        { hoursBefore: 0.5, percent: 50 },
      ]),
    ).toBe('100 % hasta 48 h antes · 50 % hasta 30 min antes · después, nada');
    expect(describeSettingValue('ride_cancellation', { freeMinutes: 3, feePercent: 50 })).toBe(
      '3 min gratis, luego 25 % (10 min) y 50 %',
    );
    expect(describeSettingValue('payment_collection', 'operator')).toBe('La empresa');
    expect(describeSettingValue('accepts_trip_packs', false)).toBe('No');
  });
});

describe('describeChange', () => {
  it('says "valor de la plataforma" for an operator without its own value', () => {
    const own = change({ scope: 'organization', from: '9.00', to: null });
    expect(describeChange(own)).toEqual({ from: '9,00 %', to: 'valor de la plataforma' });
    expect(describeChange(change({ from: null, to: '5.00' }))).toEqual({ from: '—', to: '5,00 %' });
  });
});
