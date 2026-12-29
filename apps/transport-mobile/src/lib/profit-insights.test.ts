import { changePercent, dayStats, incomeOf, incomeSources, marginPercent } from './profit-insights';

const figures = { appEarned: '60.00', cash: '10.00', own: '30.00', net: '70.00' };

describe('profit insights', () => {
  it('adds the income and finds the margin', () => {
    expect(incomeOf(figures)).toBe(100);
    expect(marginPercent(figures)).toBe(70);
    expect(marginPercent({ appEarned: '0', cash: '0', own: '0', net: '-5.00' })).toBeNull();
  });

  it('compares with the period before', () => {
    expect(changePercent('150.00', '100.00')).toBe(50);
    expect(changePercent('50.00', '100.00')).toBe(-50);
    expect(changePercent('10.00', '0.00')).toBeNull();
    expect(changePercent('10.00', undefined)).toBeNull();
  });

  it('finds the best day and the average of the days with income', () => {
    expect(dayStats([])).toBeNull();
    const stats = dayStats([
      { date: '2026-12-20', income: '10.00' },
      { date: '2026-12-21', income: '0.00' },
      { date: '2026-12-22', income: '30.00' },
    ]);
    expect(stats).toEqual({ best: { date: '2026-12-22', income: 30 }, average: 20, active: 2 });
  });

  it('lists the sources biggest first and without the empty ones', () => {
    expect(incomeSources({ appEarned: '5.00', cash: '0.00', own: '9.00' })).toEqual([
      { source: 'own', amount: '9.00' },
      { source: 'app', amount: '5.00' },
    ]);
  });
});
