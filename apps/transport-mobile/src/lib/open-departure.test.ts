import type { OpenDeparture } from '@vtp/shared-types';
import { openDepartureWhen } from './open-departure';

const at = (serviceDate: string): OpenDeparture =>
  ({ serviceDate, departsAt: `${serviceDate}T06:30:00-04:00` }) as OpenDeparture;

describe('openDepartureWhen', () => {
  it('says today, tomorrow or the day', () => {
    expect(openDepartureWhen(at('2026-12-23'), '2026-12-23')).toBe('hoy 06:30');
    expect(openDepartureWhen(at('2026-12-24'), '2026-12-23')).toBe('mañana 06:30');
    expect(openDepartureWhen(at('2026-12-25'), '2026-12-23')).toBe('viernes 25/12 06:30');
  });
});
