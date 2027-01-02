import {
  todayInVenezuela,
  type OrganizationMembershipSummary,
  type PaymentReview,
  type ProblemReport,
  type RefundDuePayment,
  type TripSummary,
} from '@vtp/shared-types';
import { ArrowRight, Bus, CircleCheck, LifeBuoy, RotateCcw, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { needsAssignment } from '@/lib/needs-assignment';
import { apiFetch } from '@/lib/server/api';

/** A list the member may read; null when they may not or the API did not answer. */
async function listOrNull<T>(allowed: boolean, path: string): Promise<T[] | null> {
  if (!allowed) return null;
  try {
    return await apiFetch<T[]>(path);
  } catch {
    return null;
  }
}

interface Tile {
  key: string;
  icon: LucideIcon;
  label: string;
  count: number;
  /** What to say about it when there is something to do. */
  hint: string;
  href: string;
}

/**
 * «Para hoy»: what waits for a person in this organization, each with its count and a link to
 * where it gets done: payments to verify, refunds, open incidents, departures without a vehicle or
 * driver. Only what the member's role can open; nothing at all when they can open none of it.
 */
export async function OrgTodo({ membership }: { membership: OrganizationMembershipSummary }) {
  const { organization, permissions } = membership;
  const can = (p: string) => (permissions as string[]).includes(p);
  const base = `/organizations/${encodeURIComponent(organization.id)}`;
  const href = `/portal/organizations/${organization.id}`;
  const onDemand = organization.type === 'taxi_line' || organization.type === 'moto_line';
  const money = can('finance.manage');
  const bookings = can('bookings.view');

  const [reviews, refunds, problems, trips] = await Promise.all([
    listOrNull<PaymentReview>(money, `${base}/payments/review`),
    listOrNull<RefundDuePayment>(money, `${base}/refunds`),
    listOrNull<ProblemReport>(bookings, `${base}/problem-reports?status=open`),
    listOrNull<TripSummary>(bookings && !onDemand, `${base}/trips?date=${todayInVenezuela()}`),
  ]);

  const tiles: Tile[] = [];
  if (reviews)
    tiles.push({
      key: 'reviews',
      icon: Wallet,
      label: 'Pagos por verificar',
      count: reviews.length,
      hint: 'Un pasajero dice que pagó: confírmalo o recházalo.',
      href: `${href}/payments`,
    });
  if (refunds)
    tiles.push({
      key: 'refunds',
      icon: RotateCcw,
      label: 'Devoluciones por hacer',
      count: refunds.length,
      hint: 'Dinero que le debes a pasajeros.',
      href: `${href}/payments`,
    });
  if (problems)
    tiles.push({
      key: 'problems',
      icon: LifeBuoy,
      label: 'Incidencias abiertas',
      count: problems.length,
      hint: 'Reportes de pasajeros o del camino sin resolver.',
      href: `${href}/problems`,
    });
  if (trips)
    tiles.push({
      key: 'unassigned',
      icon: Bus,
      label: 'Salidas sin asignar',
      count: trips.filter(needsAssignment).length,
      hint: 'Hoy salen sin vehículo o sin conductor.',
      href: can('operations.dispatch') ? `${href}/dispatch` : `${href}/trips`,
    });
  if (tiles.length === 0) return null;

  const open = tiles.filter((tile) => tile.count > 0);
  return (
    <section aria-labelledby="org-todo" className="flex flex-col gap-3">
      <h2 id="org-todo" className="text-sm font-semibold tracking-wide uppercase">
        Para hoy
      </h2>
      {open.length === 0 ? (
        <p className="flex items-center gap-2 rounded-lg border border-success/40 bg-success/10 px-4 py-3 text-sm">
          <CircleCheck className="h-4 w-4 shrink-0 text-success" aria-hidden />
          Todo al día: no hay nada pendiente.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {open.map(({ key, icon: Icon, label, count, hint, href: to }) => (
            <li key={key}>
              <Link
                href={to}
                className="group flex h-full flex-col gap-1 rounded-lg border border-warning/40 bg-warning/10 p-4 transition-colors hover:bg-warning/15"
              >
                <span className="flex items-center justify-between">
                  <Icon className="h-5 w-5 text-warning" aria-hidden />
                  <ArrowRight
                    className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </span>
                <span className="text-3xl font-bold tabular-nums">{count}</span>
                <span className="text-sm font-medium">{label}</span>
                <span className="text-xs text-muted-foreground">{hint}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
