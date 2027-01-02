import { describe, expect, it } from 'vitest';
import { canBookPlanDeparture } from './plan-booking';

describe('canBookPlanDeparture', () => {
  it('allows only confirmed departures without a service notice', () => {
    expect(canBookPlanDeparture({ operationalStatus: 'confirmed' })).toBe(true);
    expect(canBookPlanDeparture({ operationalStatus: 'pending' })).toBe(false);
    expect(canBookPlanDeparture({ operationalStatus: 'vehicle_unavailable' })).toBe(false);
    expect(
      canBookPlanDeparture({
        operationalStatus: 'confirmed',
        serviceNotice: { reason: 'cancelled' },
      }),
    ).toBe(false);
  });
});
