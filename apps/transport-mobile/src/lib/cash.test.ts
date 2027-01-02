import { lastSegment } from './cash';

const sale = (over: Record<string, unknown>) => ({
  route: { id: 'r1', name: 'Ruta' },
  from: { id: 'a', name: 'A' },
  to: { id: 'b', name: 'B' },
  passengers: 1,
  amount: '2.00',
  currency: 'USD' as const,
  recordedAt: '2026-12-30T10:00:00-04:00',
  voidedAt: null,
  ...over,
});

describe('lastSegment', () => {
  it('is the latest sale that was not voided, whatever the order of the list', () => {
    const sales = [
      sale({ to: { id: 'c', name: 'C' }, recordedAt: '2026-12-30T12:00:00-04:00' }),
      sale({ recordedAt: '2026-12-30T09:00:00-04:00' }),
      sale({
        to: { id: 'z', name: 'Z' },
        recordedAt: '2026-12-30T13:00:00-04:00',
        voidedAt: '2026-12-30T13:05:00-04:00',
      }),
    ];
    expect(lastSegment(sales)).toMatchObject({
      routeId: 'r1',
      fromId: 'a',
      toId: 'c',
      toName: 'C',
    });
  });
  it('is null with nothing standing', () => {
    expect(lastSegment([])).toBeNull();
    expect(lastSegment([sale({ voidedAt: '2026-12-30T10:05:00-04:00' })])).toBeNull();
  });
});
