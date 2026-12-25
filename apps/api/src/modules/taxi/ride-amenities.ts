import { normalizeAmenities, type VehicleAmenity } from '@vtp/shared-types';

/**
 * What the passenger of an on-demand ride is told the vehicle offers (ADR-281): the car's
 * amenities, in the canonical order. A motorcycle has nothing to promise, so a line that ticked
 * boxes on one still shows nothing.
 */
export function rideAmenities(mode: string, amenities: readonly string[]): VehicleAmenity[] {
  return mode === 'car' ? normalizeAmenities(amenities) : [];
}
