import { detailsForSeats, reconcileSeats, seatsUnavailable } from './booking-seats';

describe('reconcileSeats', () => {
  it('keeps the free seats and reports the ones someone else took', () => {
    expect(reconcileSeats(['1A', '1B', '2A'], ['1B', '9Z'])).toEqual({
      kept: ['1A', '2A'],
      lost: ['1B'],
    });
  });

  it('changes nothing when every seat is still free', () => {
    expect(reconcileSeats(['1A'], [])).toEqual({ kept: ['1A'], lost: [] });
  });
});

describe('detailsForSeats', () => {
  const blank = (index: number) => ({ name: `blank${index}`, seat: '' });
  const withSeat = (person: { name: string; seat: string }, seat: string) => ({ ...person, seat });

  it('moves each typed person to the new seat of the same position', () => {
    const typed = [
      { name: 'Ana', seat: '1A' },
      { name: 'Luis', seat: '1B' },
    ];
    expect(detailsForSeats(['2A', '2B'], typed, blank, withSeat)).toEqual([
      { name: 'Ana', seat: '2A' },
      { name: 'Luis', seat: '2B' },
    ]);
  });

  it('starts empty the seats that have nobody typed, and drops the extra people', () => {
    const typed = [
      { name: 'Ana', seat: '1A' },
      { name: 'Luis', seat: '1B' },
    ];
    expect(detailsForSeats(['3A', '3B', '3C'], typed, blank, withSeat)[2]).toEqual({
      name: 'blank2',
      seat: '3C',
    });
    expect(detailsForSeats(['3A'], typed, blank, withSeat)).toHaveLength(1);
  });
});

describe('seatsUnavailable', () => {
  it("adds the seats others are picking but never the passenger's own", () => {
    expect(seatsUnavailable(['1A'], ['2A', '3A'], ['3A'])).toEqual(['1A', '2A']);
  });
});
