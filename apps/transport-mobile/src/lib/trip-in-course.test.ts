import type { DriverTrip } from '@vtp/shared-types';
import { showsTripBar, tripInCourse } from './trip-in-course';

const trip = (id: string, extra: Partial<DriverTrip> = {}) =>
  ({
    id,
    departedAt: null,
    arrivedAt: null,
    cancellation: null,
    ...extra,
  }) as unknown as DriverTrip;

describe('tripInCourse', () => {
  it('is the trip that left and has not arrived', () => {
    const running = trip('b', { departedAt: '2027-01-03T10:00:00Z' });
    expect(tripInCourse([trip('a'), running, trip('c', { departedAt: 'x', arrivedAt: 'y' })])).toBe(
      running,
    );
  });

  it('ignores trips not left yet, finished ones and cancelled ones', () => {
    expect(
      tripInCourse([
        trip('a'),
        trip('b', { departedAt: '2027-01-03T10:00:00Z', arrivedAt: '2027-01-03T12:00:00Z' }),
        trip('c', {
          departedAt: '2027-01-03T10:00:00Z',
          cancellation: { reason: 'r', at: '2027-01-03T11:00:00Z' },
        }),
      ]),
    ).toBeNull();
    expect(tripInCourse(undefined)).toBeNull();
  });

  it('picks the one that left first when there are two', () => {
    const first = trip('a', { departedAt: '2027-01-03T08:00:00Z' });
    const second = trip('b', { departedAt: '2027-01-03T09:00:00Z' });
    expect(tripInCourse([second, first])).toBe(first);
  });
});

describe('showsTripBar', () => {
  const running = trip('a', { departedAt: '2027-01-03T08:00:00Z' });
  it('shows on the main screens and the tools', () => {
    const paths = ['/', '/work', '/more', '/notices', '/earnings', '/taxi', '/cash'];
    expect(paths.filter((path) => !showsTripBar(path, running))).toEqual([]);
  });
  it('hides inside the trip, on sign-in and while scanning', () => {
    const paths = ['/trip/abc', '/sign-in', '/register', '/scanner', '/scan'];
    expect(paths.filter((path) => showsTripBar(path, running))).toEqual([]);
  });
  it('hides without a trip in course', () => {
    expect(showsTripBar('/', null)).toBe(false);
  });
});
