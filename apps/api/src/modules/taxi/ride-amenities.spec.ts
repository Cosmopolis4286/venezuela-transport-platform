import { describe, expect, it } from 'vitest';
import { rideAmenities } from './ride-amenities.js';

describe('rideAmenities', () => {
  it('shows a car its amenities, once each and in the canonical order', () => {
    expect(rideAmenities('car', ['wifi', 'air_conditioning', 'wifi'])).toEqual([
      'air_conditioning',
      'wifi',
    ]);
  });

  it('shows nothing for a motorcycle, even when boxes were ticked', () => {
    expect(rideAmenities('motorcycle', ['wifi', 'air_conditioning'])).toEqual([]);
  });

  it('ignores values it does not know and shows nothing for a car with none', () => {
    expect(rideAmenities('car', ['jacuzzi'])).toEqual([]);
    expect(rideAmenities('car', [])).toEqual([]);
  });
});
