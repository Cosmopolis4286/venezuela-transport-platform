import {
  careSummary,
  doneDate,
  guessVehicleMode,
  intervalChange,
  isVehicleMode,
  missingKinds,
  wholeNumber,
} from './vehicle-care';

describe('careSummary', () => {
  it('counts each state', () => {
    expect(
      careSummary([
        { status: 'overdue' },
        { status: 'soon' },
        { status: 'soon' },
        { status: 'ok' },
      ]),
    ).toEqual({ overdue: 1, soon: 2, ok: 1, total: 4 });
    expect(careSummary([])).toEqual({ overdue: 0, soon: 0, ok: 0, total: 0 });
  });
});

describe('vehicle mode', () => {
  it('only accepts the known kinds of vehicle', () => {
    expect(isVehicleMode('boat')).toBe(true);
    expect(isVehicleMode('car')).toBe(true);
    expect(isVehicleMode('helicopter')).toBe(false);
    expect(isVehicleMode(null)).toBe(false);
  });

  it('guesses it from the reminders already there', () => {
    expect(guessVehicleMode([])).toBe('car');
    expect(guessVehicleMode([{ kind: 'oil' }, { kind: 'chain' }])).toBe('motorcycle');
    expect(guessVehicleMode([{ kind: 'hull' }])).toBe('boat');
  });
});

describe('missingKinds', () => {
  it('leaves out what the driver already has', () => {
    expect(missingKinds([{ kind: 'oil' }, { kind: 'tires' }], 'car')).toEqual([
      'filters',
      'brakes',
      'battery',
      'service',
    ]);
    expect(missingKinds([], 'boat')).toContain('propeller');
    expect(missingKinds([], 'boat')).not.toContain('tires');
  });
});

describe('doneDate', () => {
  it('goes back the days of each choice', () => {
    expect(doneDate('2026-03-10', 'today')).toBe('2026-03-10');
    expect(doneDate('2026-03-10', 'yesterday')).toBe('2026-03-09');
    expect(doneDate('2026-03-10', 'week')).toBe('2026-03-03');
    expect(doneDate('2026-03-10', 'month')).toBe('2026-02-08');
  });
});

describe('intervals typed by the driver', () => {
  it('reads whole numbers only', () => {
    expect(wholeNumber(' 5000 ')).toBe(5000);
    expect(wholeNumber('5.000')).toBeUndefined();
    expect(wholeNumber('')).toBeUndefined();
  });

  it('keeps one interval, clears a blank one and rejects the rest', () => {
    expect(intervalChange('90', '3000')).toEqual({ everyDays: 90, everyKm: 3000 });
    expect(intervalChange('90', '')).toEqual({ everyDays: 90, everyKm: null });
    expect(intervalChange('', '3000')).toEqual({ everyDays: null, everyKm: 3000 });
    expect(intervalChange('', '')).toBeNull();
    expect(intervalChange('0', '')).toBeNull();
    expect(intervalChange('abc', '3000')).toBeNull();
  });
});
