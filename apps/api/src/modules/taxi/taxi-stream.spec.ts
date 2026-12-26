import { describe, expect, it } from 'vitest';
import {
  concernsDriverBoard,
  concernsRide,
  parseTaxiEvent,
  type TaxiEvent,
} from './taxi-stream.js';

const ride = (over: Partial<Extract<TaxiEvent, { kind: 'ride' }>> = {}): TaxiEvent => ({
  kind: 'ride',
  rideId: 'r1',
  passengerId: 'p1',
  driverId: null,
  status: 'accepted',
  previous: 'requested',
  ...over,
});

describe('taxi stream events', () => {
  it('reads what the trigger sends and drops the rest', () => {
    expect(
      parseTaxiEvent('{"k":"ride","id":"r1","p":"p1","d":null,"s":"requested","o":null}'),
    ).toEqual(ride({ status: 'requested', previous: null }));
    expect(parseTaxiEvent('{"k":"loc","u":"d1"}')).toEqual({ kind: 'loc', userId: 'd1' });
    expect(parseTaxiEvent('nonsense')).toBeNull();
    expect(parseTaxiEvent('{"k":"other"}')).toBeNull();
    expect(parseTaxiEvent(undefined)).toBeNull();
  });

  it('tells a passenger about their ride and the driver who comes, not about others', () => {
    const mine = { rideId: 'r1', driverId: 'd1' };
    expect(concernsRide(ride(), mine)).toBe(true);
    expect(concernsRide(ride({ rideId: 'r2' }), mine)).toBe(false);
    expect(concernsRide({ kind: 'loc', userId: 'd1' }, mine)).toBe(true);
    expect(concernsRide({ kind: 'loc', userId: 'd2' }, mine)).toBe(false);
    expect(concernsRide({ kind: 'loc', userId: 'd1' }, { rideId: 'r1', driverId: null })).toBe(
      false,
    );
    expect(concernsRide({ kind: 'resync' }, mine)).toBe(true);
  });

  it('tells a driver about their ride and the requests that appear or are taken', () => {
    expect(concernsDriverBoard(ride({ driverId: 'd1' }), 'd1')).toBe(true);
    expect(concernsDriverBoard(ride({ status: 'requested', previous: null }), 'd1')).toBe(true);
    expect(concernsDriverBoard(ride({ driverId: 'd2' }), 'd1')).toBe(true); // taken by another
    expect(concernsDriverBoard(ride({ driverId: 'd2', previous: 'accepted' }), 'd1')).toBe(false);
    expect(concernsDriverBoard({ kind: 'loc', userId: 'd2' }, 'd1')).toBe(false);
    expect(concernsDriverBoard({ kind: 'resync' }, 'd1')).toBe(true);
  });
});
