import type { FleetVehicle } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import { daysBetween, daysToExpiry, vehicleIssues } from './fleet-issues';

const now = new Date('2026-12-25T12:00:00Z');
const vehicle = (extra: Partial<FleetVehicle>): FleetVehicle =>
  ({
    active: true,
    archived: false,
    availability: 'available',
    availabilitySince: null,
    availabilityNote: null,
    documents: [],
    ...extra,
  }) as FleetVehicle;

describe('fleet issues', () => {
  it('counts days', () => {
    expect(daysBetween('2026-12-22T12:00:00Z', now)).toBe(3);
    expect(daysBetween('2027-01-01T00:00:00Z', now)).toBe(0);
    expect(daysToExpiry('2026-12-30', '2026-12-25')).toBe(5);
    expect(daysToExpiry('2026-12-20', '2026-12-25')).toBe(-5);
  });

  it('says nothing for a healthy, archived or inactive vehicle', () => {
    expect(vehicleIssues(vehicle({}), now, '2026-12-25')).toEqual([]);
    expect(
      vehicleIssues(vehicle({ archived: true, availability: 'breakdown' }), now, '2026-12-25'),
    ).toEqual([]);
    expect(
      vehicleIssues(vehicle({ active: false, availability: 'breakdown' }), now, '2026-12-25'),
    ).toEqual([]);
  });

  it('explains the state with its age and note', () => {
    const issues = vehicleIssues(
      vehicle({
        availability: 'breakdown',
        availabilitySince: '2026-12-22T12:00:00Z',
        availabilityNote: 'Caja dañada',
      }),
      now,
      '2026-12-25',
    );
    expect(issues).toEqual(['Averiado desde hace 3 días: Caja dañada']);
  });

  it('summarizes expired and expiring papers', () => {
    const docs = [
      {
        kind: 'registration',
        number: '1',
        expiresOn: '2026-12-01',
        status: 'expired',
        hasFile: false,
      },
      {
        kind: 'insurance',
        number: '2',
        expiresOn: '2026-12-27',
        status: 'expiring',
        hasFile: false,
      },
    ] as FleetVehicle['documents'];
    expect(vehicleIssues(vehicle({ documents: docs }), now, '2026-12-25')).toEqual([
      '1 papel vencido',
      '1 papel vence en 2 días',
    ]);
  });
});
