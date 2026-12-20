import { describe, expect, it } from 'vitest';
import { nextFrequencyUnit } from './network.js';

const at = (time: string) => `2026-12-19T${time}:00-04:00`;
const ms = (time: string) => Date.parse(at(time));

describe('nextFrequencyUnit', () => {
  it('is the first unit before the day starts', () => {
    expect(nextFrequencyUnit(at('05:00'), at('20:00'), 15, ms('04:00'))).toBe(at('05:00'));
  });
  it('rounds up to the next unit on the grid', () => {
    expect(nextFrequencyUnit(at('05:00'), at('20:00'), 15, ms('12:01'))).toBe(at('12:15'));
    expect(nextFrequencyUnit(at('05:00'), at('20:00'), 15, ms('12:15'))).toBe(at('12:15'));
  });
  it('includes the last unit and is null after it', () => {
    expect(nextFrequencyUnit(at('05:00'), at('20:00'), 15, ms('19:50'))).toBe(at('20:00'));
    expect(nextFrequencyUnit(at('05:00'), at('20:00'), 15, ms('20:01'))).toBeNull();
  });
});
