import { describe, expect, it } from 'vitest';
import { SHARED_MESSAGES } from '../i18n/shared-messages.js';
import { VEHICLE_AMENITIES, missingAmenities, normalizeAmenities } from './fleet.js';
import { SERVICE_CLASSES } from './network.js';

describe('normalizeAmenities', () => {
  it('keeps known amenities once each, in the canonical order', () => {
    expect(normalizeAmenities(['wifi', 'air_conditioning', 'wifi'])).toEqual([
      'air_conditioning',
      'wifi',
    ]);
  });

  it('drops what it does not know and never throws', () => {
    expect(normalizeAmenities(['jacuzzi', 7, null, 'water'])).toEqual(['water']);
    expect(normalizeAmenities([])).toEqual([]);
    expect(normalizeAmenities(null)).toEqual([]);
    expect(normalizeAmenities(undefined)).toEqual([]);
  });
});

describe('labels', () => {
  it('names every amenity and every class of service in each language', () => {
    for (const locale of ['es', 'en', 'pt-BR'] as const) {
      for (const amenity of VEHICLE_AMENITIES) {
        expect(SHARED_MESSAGES[locale].vehicleAmenity[amenity]).toBeTruthy();
      }
      for (const serviceClass of SERVICE_CLASSES) {
        expect(SHARED_MESSAGES[locale].serviceClass[serviceClass]).toBeTruthy();
      }
    }
  });
});

describe('missingAmenities', () => {
  it('lists what the service promises and the unit lacks, in the canonical order', () => {
    expect(missingAmenities(['wifi', 'water', 'air_conditioning'], ['water'])).toEqual([
      'air_conditioning',
      'wifi',
    ]);
  });

  it('is empty when the unit has everything or the service promised nothing', () => {
    expect(missingAmenities(['wifi'], ['wifi', 'water'])).toEqual([]);
    expect(missingAmenities([], ['wifi'])).toEqual([]);
    expect(missingAmenities([], [])).toEqual([]);
  });
});
