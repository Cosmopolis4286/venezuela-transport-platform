import { describe, expect, it } from 'vitest';
import { canAccessTripTicketData } from './ticket-access.js';

describe('ticket access by trip assignment', () => {
  it('allows any organization driver on unassigned open-frequency trips', () => {
    expect(canAccessTripTicketData('driver', null, 'driver-1', true)).toBe(true);
    expect(canAccessTripTicketData('driver', null, 'driver-2', true)).toBe(true);
  });
  it('allows a driver to access tickets only for their assigned trip', () => {
    expect(canAccessTripTicketData('driver', 'driver-1', 'driver-1')).toBe(true);
    expect(canAccessTripTicketData('driver', 'driver-2', 'driver-1')).toBe(false);
    expect(canAccessTripTicketData('driver', null, 'driver-1')).toBe(false);
    expect(canAccessTripTicketData('driver', null, 'driver-1', true)).toBe(true);
    expect(canAccessTripTicketData('driver', 'driver-2', 'driver-1', true)).toBe(false);
  });

  it('keeps organization-wide ticket access for authorized non-driver roles', () => {
    for (const role of ['owner', 'admin', 'inspector', 'supervisor'] as const) {
      expect(canAccessTripTicketData(role, 'another-driver', 'staff-1')).toBe(true);
      expect(canAccessTripTicketData(role, null, 'staff-1')).toBe(true);
    }
  });
});
