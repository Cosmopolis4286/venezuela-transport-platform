import { losingRoutes } from './profitability-digest.service.js';

describe('losingRoutes', () => {
  it('names the routes whose week of shared costs is above what they earned', () => {
    const net = (amount: string) => [{ currency: 'USD', amount }];
    expect(
      losingRoutes([
        { routeName: 'Caracas → Mérida', net: net('-12.00') },
        { routeName: 'Caracas → Mérida', net: net('5.00') },
        { routeName: 'Caracas → Valencia', net: net('8.00') },
        { routeName: 'Barinas → Mérida', net: net('-1.50') },
      ]),
    ).toEqual(['Barinas → Mérida', 'Caracas → Mérida']);
  });

  it('keeps currencies apart and ignores departures without shared costs', () => {
    expect(
      losingRoutes([
        {
          routeName: 'A',
          net: [
            { currency: 'USD', amount: '10.00' },
            { currency: 'VES', amount: '-5.00' },
          ],
        },
        { routeName: 'B', net: [] },
      ]),
    ).toEqual(['A']);
  });
});
