import type { DispatchDeparture } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import { busyOnOthers, minutesToDeparture, needsAction, stateOf, urgency } from './states';

const base = {
  scheduleId: 's1',
  serviceDate: '2026-12-24',
  tripId: 't1',
  route: { id: 'r', name: 'Ruta' },
  mode: 'bus',
  departsAt: '2026-12-24T08:00:00',
  arrivesAt: '2026-12-24T11:00:00',
  serviceClass: 'executive',
  seatLayoutId: null,
  capacity: 40,
  soldSeats: 0,
  heldSeats: 0,
  vehicle: null,
  driver: null,
  departedAt: null,
  arrivedAt: null,
  confirmedAt: null,
  operationalStatus: 'pending',
  cancellation: null,
  delay: null,
} as unknown as DispatchDeparture;
const make = (over: Partial<DispatchDeparture>): DispatchDeparture => ({ ...base, ...over });
const vehicle = { id: 'v1' } as DispatchDeparture['vehicle'];
const driver = { userId: 'u1' } as DispatchDeparture['driver'];

describe('stateOf', () => {
  it('ranks what needs doing', () => {
    expect(stateOf(make({}))).toBe('unassigned');
    expect(stateOf(make({ vehicle }))).toBe('unassigned');
    expect(stateOf(make({ vehicle, driver }))).toBe('unconfirmed');
    expect(stateOf(make({ vehicle, driver, operationalStatus: 'confirmed' }))).toBe('confirmed');
    expect(stateOf(make({ vehicle, driver, operationalStatus: 'vehicle_unavailable' }))).toBe(
      'unavailable',
    );
    expect(stateOf(make({ vehicle, driver, departedAt: '2026-12-24T12:00:00Z' }))).toBe('departed');
    expect(stateOf(make({ cancellation: { reason: 'x', at: '' } }))).toBe('cancelled');
  });

  it('asks for action only until it is confirmed', () => {
    expect(needsAction(make({}))).toBe(true);
    expect(needsAction(make({ vehicle, driver }))).toBe(true);
    expect(needsAction(make({ vehicle, driver, operationalStatus: 'confirmed' }))).toBe(false);
    expect(needsAction(make({ cancellation: { reason: 'x', at: '' } }))).toBe(false);
  });
});

describe('busyOnOthers', () => {
  const target = make({ scheduleId: 's1' });
  it('flags vehicles and drivers on an overlapping trip, not on a later or cancelled one', () => {
    const overlapping = make({
      scheduleId: 's2',
      departsAt: '2026-12-24T10:00:00',
      arrivesAt: '2026-12-24T13:00:00',
      vehicle,
      driver,
    });
    const later = make({
      scheduleId: 's3',
      departsAt: '2026-12-24T11:00:00',
      arrivesAt: '2026-12-24T14:00:00',
      vehicle: { id: 'v2' } as DispatchDeparture['vehicle'],
    });
    const cancelled = make({
      scheduleId: 's4',
      vehicle: { id: 'v3' } as DispatchDeparture['vehicle'],
      cancellation: { reason: 'x', at: '' },
    });
    const busy = busyOnOthers(target, [target, overlapping, later, cancelled]);
    expect([...busy.vehicles.keys()]).toEqual(['v1']);
    expect([...busy.drivers.keys()]).toEqual(['u1']);
  });
});

describe('urgency', () => {
  // 08:00 in Venezuela (UTC-4) is 12:00 UTC.
  const at = (utc: string) => new Date(`2026-12-24T${utc}:00Z`);
  const lacking = make({});
  it('counts minutes to the scheduled hour in Venezuelan time', () => {
    expect(minutesToDeparture(lacking, at('11:00'))).toBe(60);
    expect(minutesToDeparture(lacking, at('12:30'))).toBe(-30);
  });
  it('is late once the hour has passed and something is missing', () => {
    expect(urgency(lacking, at('12:30'))).toBe('late');
  });
  it('is soon within two hours, and calm earlier', () => {
    expect(urgency(lacking, at('10:30'))).toBe('soon');
    expect(urgency(lacking, at('09:00'))).toBeNull();
  });
  it('is never urgent when nothing is left to do', () => {
    const done = make({ vehicle, driver, operationalStatus: 'confirmed' });
    expect(urgency(done, at('12:30'))).toBeNull();
    expect(urgency(make({ cancellation: { reason: 'x', at: 'y' } }), at('12:30'))).toBeNull();
  });
});
