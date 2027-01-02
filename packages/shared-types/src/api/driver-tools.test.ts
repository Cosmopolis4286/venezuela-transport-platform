import { describe, expect, it } from 'vitest';
import {
  addDaysIso,
  MAINTENANCE_DEFAULTS,
  MAINTENANCE_KINDS,
  MAINTENANCE_KINDS_BY_MODE,
  maintenanceStatus,
  suggestedInterval,
} from './driver-tools.js';
import { TRANSPORT_MODES } from './network.js';

const oil = { everyDays: 120, everyKm: 5000, lastDoneOn: '2026-08-01', lastDoneKm: 40000 };

describe('maintenanceStatus', () => {
  it('is ok far from both limits', () => {
    expect(maintenanceStatus(oil, '2026-08-20', 41000)).toMatchObject({
      status: 'ok',
      dueOn: '2026-11-29',
      dueKm: 45000,
      daysLeft: 101,
      kmLeft: 4000,
    });
  });

  it('warns a week before the date or 300 km before the kilometres', () => {
    expect(maintenanceStatus(oil, '2026-11-22', 41000).status).toBe('soon');
    expect(maintenanceStatus(oil, '2026-08-20', 44700).status).toBe('soon');
    expect(maintenanceStatus(oil, '2026-08-20', 44699).status).toBe('ok');
  });

  it('is overdue after either limit, whichever comes first', () => {
    expect(maintenanceStatus(oil, '2026-11-30', 41000).status).toBe('overdue');
    expect(maintenanceStatus(oil, '2026-08-20', 45001)).toMatchObject({
      status: 'overdue',
      kmLeft: -1,
    });
  });

  it('ignores what it cannot measure', () => {
    // No odometer reading: only the date counts. No last reading: the kilometres cannot be due.
    expect(maintenanceStatus(oil, '2026-08-20', null)).toMatchObject({
      kmLeft: null,
      status: 'ok',
    });
    expect(maintenanceStatus({ ...oil, lastDoneKm: null }, '2026-08-20', 90000)).toMatchObject({
      dueKm: null,
      status: 'ok',
    });
    expect(
      maintenanceStatus(
        { everyDays: null, everyKm: null, lastDoneOn: '2026-08-01', lastDoneKm: null },
        '2030-01-01',
        null,
      ).status,
    ).toBe('ok');
  });

  it('adds days across months and years', () => {
    expect(addDaysIso('2026-12-30', 3)).toBe('2027-01-02');
  });
});

describe('reminders by kind of vehicle', () => {
  it('suggests only known kinds, each once, and never "other"', () => {
    for (const mode of TRANSPORT_MODES) {
      const kinds = MAINTENANCE_KINDS_BY_MODE[mode];
      expect(new Set(kinds).size).toBe(kinds.length);
      for (const kind of kinds) {
        expect(MAINTENANCE_KINDS).toContain(kind);
        expect(kind).not.toBe('other');
        const { everyDays, everyKm } = MAINTENANCE_DEFAULTS[kind];
        expect(everyDays || everyKm).toBeTruthy();
      }
    }
  });

  it('gives each vehicle its own parts', () => {
    expect(MAINTENANCE_KINDS_BY_MODE.motorcycle).toContain('chain');
    expect(MAINTENANCE_KINDS_BY_MODE.boat).toContain('propeller');
    expect(MAINTENANCE_KINDS_BY_MODE.car).not.toContain('chain');
    expect(MAINTENANCE_KINDS_BY_MODE.car).not.toContain('propeller');
  });

  it('counts kilometres only where there is an odometer', () => {
    expect(suggestedInterval('oil', 'car')).toEqual({ everyDays: 120, everyKm: 5000 });
    expect(suggestedInterval('oil', 'boat')).toEqual({ everyDays: 120, everyKm: null });
    expect(suggestedInterval('hull', 'boat')).toEqual({ everyDays: 365, everyKm: null });
  });
});
