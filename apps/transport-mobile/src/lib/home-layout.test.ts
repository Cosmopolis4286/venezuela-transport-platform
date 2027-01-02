import type { DriverTrip } from '@vtp/shared-types';
import { needsProfilePhoto, nextAndOthers } from './home-layout';

const trip = (id: string, departsAt: string) => ({ id, departsAt }) as unknown as DriverTrip;

describe('nextAndOthers', () => {
  it('puts the soonest trip first and the rest in time order', () => {
    const { next, others } = nextAndOthers([
      trip('c', '2027-01-05T10:00:00Z'),
      trip('a', '2027-01-03T10:00:00Z'),
      trip('b', '2027-01-04T10:00:00Z'),
    ]);
    expect(next?.id).toBe('a');
    expect(others.map((t) => t.id)).toEqual(['b', 'c']);
  });

  it('has no next trip without trips', () => {
    expect(nextAndOthers(undefined)).toEqual({ next: null, others: [] });
    expect(nextAndOthers([])).toEqual({ next: null, others: [] });
  });

  it('does not change the list it is given', () => {
    const list = [trip('b', '2027-01-04T10:00:00Z'), trip('a', '2027-01-03T10:00:00Z')];
    nextAndOthers(list);
    expect(list.map((t) => t.id)).toEqual(['b', 'a']);
  });
});

describe('needsProfilePhoto', () => {
  it('asks only while there is no photo', () => {
    expect(needsProfilePhoto({})).toBe(true);
    expect(needsProfilePhoto({ profilePhotoUpdatedAt: null })).toBe(true);
    expect(needsProfilePhoto({ profilePhotoUpdatedAt: '2027-01-01T00:00:00Z' })).toBe(false);
  });
});
