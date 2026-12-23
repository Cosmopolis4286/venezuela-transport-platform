import { connectionAtRisk, expectedArrival, isConnectionGap, pickPrevious } from './connections.js';

const at = (hhmm: string) => new Date(`2026-12-24T${hhmm}:00-04:00`);

describe('connections', () => {
  it('counts the announced delay in the expected arrival', () => {
    expect(expectedArrival(at('10:00'), 30)).toEqual(at('10:30'));
    expect(expectedArrival(at('10:00'), null)).toEqual(at('10:00'));
  });

  it('flags the connection only when the change gets too tight', () => {
    // Arrives 10:00, next leaves 11:00: fine on time, at risk once it is 50+ minutes late.
    expect(connectionAtRisk(at('10:00'), null, at('11:00'), null)).toBe(false);
    expect(connectionAtRisk(at('10:00'), 45, at('11:00'), null)).toBe(false);
    expect(connectionAtRisk(at('10:00'), 55, at('11:00'), null)).toBe(true);
    // The next leg leaving late too gives the passenger room again.
    expect(connectionAtRisk(at('10:00'), 55, at('11:00'), 30)).toBe(false);
  });

  it('only joins legs that leave soon after the other arrives', () => {
    expect(isConnectionGap(at('10:00'), at('10:00'))).toBe(true);
    expect(isConnectionGap(at('10:00'), at('09:59'))).toBe(false);
    expect(isConnectionGap(at('01:00'), at('09:01'))).toBe(false);
  });

  it('picks the leg that arrives last before the next one', () => {
    const legs = [
      { id: 'early', arrivesAt: at('07:00') },
      { id: 'late', arrivesAt: at('09:30') },
      { id: 'after', arrivesAt: at('12:00') },
    ];
    expect(pickPrevious(legs, at('10:00'))?.id).toBe('late');
    expect(pickPrevious(legs, at('05:00'))).toBeNull();
  });
});
