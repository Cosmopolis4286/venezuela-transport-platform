import { describe, expect, it } from 'vitest';
import { onDemandFaresVersion } from './taxi.js';

const fare = (amount: string, stops: [string, string] = ['a', 'b']) => ({
  stopIds: stops,
  mode: 'car',
  amount,
  currency: 'USD',
});

describe('onDemandFaresVersion', () => {
  it('does not depend on the order of the list or on how the amount is written', () => {
    expect(onDemandFaresVersion([fare('4', ['a', 'b']), fare('5.5', ['c', 'd'])])).toBe(
      onDemandFaresVersion([fare('5.50', ['c', 'd']), fare('4.00', ['a', 'b'])]),
    );
  });

  it('changes when an amount, a stop or the number of fares changes', () => {
    const base = onDemandFaresVersion([fare('4.00')]);
    expect(onDemandFaresVersion([fare('4.01')])).not.toBe(base);
    expect(onDemandFaresVersion([fare('4.00', ['a', 'c'])])).not.toBe(base);
    expect(onDemandFaresVersion([])).not.toBe(base);
    expect(onDemandFaresVersion([fare('4.00'), fare('4.00', ['c', 'd'])])).not.toBe(base);
  });
});
