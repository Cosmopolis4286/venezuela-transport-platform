import type { Parcel } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import {
  countByStatus,
  hoursAtDestination,
  matchesQuery,
  matchesView,
  totalsByCurrency,
  uncollected,
  waitingAtDestination,
} from './parcels';

const parcel = (extra: Partial<Parcel> = {}): Parcel =>
  ({
    code: 'K7M3Q9XP',
    status: 'registered',
    senderName: 'María Pérez',
    senderPhone: '0414-1234567',
    receiverName: 'José Núñez',
    receiverPhone: '0424-7654321',
    description: 'Caja con repuestos',
    amount: '3.50',
    currency: 'USD',
    collectedAt: null,
    arrivedAt: null,
    ...extra,
  }) as Parcel;

describe('parcels', () => {
  it('counts by status', () => {
    const counts = countByStatus([
      parcel(),
      parcel({ status: 'arrived' }),
      parcel({ status: 'arrived' }),
    ]);
    expect(counts.registered).toBe(1);
    expect(counts.arrived).toBe(2);
    expect(counts.cancelled).toBe(0);
  });

  it('adds what is owed per currency, without float drift', () => {
    const totals = totalsByCurrency([
      parcel({ amount: '0.10' }),
      parcel({ amount: '0.20' }),
      parcel({ amount: '500.00', currency: 'VES' }),
    ]);
    expect(totals).toEqual([
      { currency: 'USD', amount: '0.30' },
      { currency: 'VES', amount: '500.00' },
    ]);
  });

  it('leaves out collected and cancelled parcels from what is owed', () => {
    const owed = uncollected([
      parcel(),
      parcel({ collectedAt: '2026-01-01T10:00:00Z' }),
      parcel({ status: 'cancelled' }),
    ]);
    expect(owed).toHaveLength(1);
  });

  it('flags a parcel that arrived and was not picked up for 48 h', () => {
    const arrivedAt = '2026-01-01T00:00:00Z';
    const now = Date.parse('2026-01-03T01:00:00Z');
    expect(waitingAtDestination(parcel({ status: 'arrived', arrivedAt }), now)).toBe(true);
    expect(waitingAtDestination(parcel({ status: 'arrived', arrivedAt }), now - 7_200_000)).toBe(
      false,
    );
    expect(waitingAtDestination(parcel({ status: 'delivered', arrivedAt }), now)).toBe(false);
    expect(hoursAtDestination(parcel({ status: 'arrived', arrivedAt }), now)).toBe(49);
    expect(hoursAtDestination(parcel(), now)).toBeNull();
  });

  it('searches by code, names, description and phone, ignoring accents', () => {
    const p = parcel();
    expect(matchesQuery(p, 'k7m3')).toBe(true);
    expect(matchesQuery(p, 'jose nunez')).toBe(true);
    expect(matchesQuery(p, 'REPUESTOS')).toBe(true);
    expect(matchesQuery(p, '7654321')).toBe(true);
    expect(matchesQuery(p, '99')).toBe(false);
    expect(matchesQuery(p, '   ')).toBe(true);
  });

  it('shows open parcels together in the «open» view', () => {
    expect(matchesView(parcel({ status: 'in_transit' }), 'open')).toBe(true);
    expect(matchesView(parcel({ status: 'delivered' }), 'open')).toBe(false);
    expect(matchesView(parcel({ status: 'delivered' }), 'all')).toBe(true);
    expect(matchesView(parcel({ status: 'delivered' }), 'delivered')).toBe(true);
  });
});
