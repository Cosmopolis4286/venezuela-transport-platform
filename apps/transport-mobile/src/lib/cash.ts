import type { CashSale } from '@vtp/shared-types';

/** The route and segment of the driver's latest sale that was not voided: the one they repeat. */
export function lastSegment(
  sales: readonly Pick<CashSale, 'route' | 'from' | 'to' | 'recordedAt' | 'voidedAt'>[],
): { routeId: string; fromId: string; toId: string; fromName: string; toName: string } | null {
  let latest: (typeof sales)[number] | null = null;
  for (const sale of sales) {
    if (sale.voidedAt) continue;
    if (!latest || sale.recordedAt > latest.recordedAt) latest = sale;
  }
  return latest
    ? {
        routeId: latest.route.id,
        fromId: latest.from.id,
        toId: latest.to.id,
        fromName: latest.from.name,
        toName: latest.to.name,
      }
    : null;
}
