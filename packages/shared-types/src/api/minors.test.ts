import { describe, expect, it } from 'vitest';
import { minorsProblem, passengerAge } from './minors.js';

const on = new Date('2026-12-24T12:00:00Z');
const adult = {};
const teen = { birthDate: '2011-06-01' }; // 15
const child = { birthDate: '2018-03-10' }; // 8

describe('minors travelling', () => {
  it('takes a passenger without a birth date as an adult', () => {
    expect(passengerAge(undefined, on)).toBeNull();
    expect(minorsProblem([adult, adult], on, false)).toBeNull();
  });

  it('lets a minor travel with an adult in the booking', () => {
    expect(minorsProblem([adult, child], on, false)).toBeNull();
    expect(minorsProblem([adult, teen, child], on, false)).toBeNull();
  });

  it('never lets a child under 12 travel without an adult, even with authorization', () => {
    expect(minorsProblem([child], on, false)).toBe('MINOR_TOO_YOUNG_ALONE');
    expect(minorsProblem([child], on, true)).toBe('MINOR_TOO_YOUNG_ALONE');
    expect(minorsProblem([teen, child], on, true)).toBe('MINOR_TOO_YOUNG_ALONE');
  });

  it('asks for the representative’s authorization from 12 to 17', () => {
    expect(minorsProblem([teen], on, false)).toBe('MINOR_NEEDS_AUTHORIZATION');
    expect(minorsProblem([teen], on, true)).toBeNull();
    expect(minorsProblem([teen, teen], on, true)).toBeNull();
  });

  it('counts the age on the day of the trip', () => {
    const turns18 = { birthDate: '2008-12-25' };
    expect(minorsProblem([turns18], on, false)).toBe('MINOR_NEEDS_AUTHORIZATION');
    expect(minorsProblem([turns18], new Date('2026-12-26T12:00:00Z'), false)).toBeNull();
  });
});
