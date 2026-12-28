import {
  NOTICE_TITLES,
  NOTIFICATION_KIND_CATEGORY,
  todayInVenezuela,
  toNetworkIso,
  type InboxNotice,
  type NotificationCategory,
  type NotificationKind,
} from '@vtp/shared-types';
import {
  Bell,
  Briefcase,
  Car,
  Clock,
  FileText,
  Gift,
  OctagonAlert,
  ShieldAlert,
  Star,
  Ticket,
  TriangleAlert,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

/** How loud a notice looks: `urgent` asks for action now, `warning` is bad news, the rest is plain. */
export type NoticeTone = 'urgent' | 'warning' | 'plain';

const CATEGORY_ICONS: Record<NotificationCategory, LucideIcon> = {
  bookings: Ticket,
  reminders: Clock,
  taxi: Car,
  rewards: Gift,
  work: Briefcase,
  money: Wallet,
  documents: FileText,
  quality: Star,
};

/** Kinds that need somebody now. */
const URGENT: ReadonlySet<NotificationKind> = new Set(['safety_alert', 'ride_checkin']);

/** Bad news for the person: something was refused, cancelled, delayed or stopped. */
const WARNING: ReadonlySet<NotificationKind> = new Set([
  'payment_rejected',
  'booking_cancelled',
  'departure_cancelled',
  'trip_delayed',
  'service_suspended',
  'taxi_expired',
  'taxi_no_driver',
  'taxi_no_show',
  'document_expiring',
  'connection_at_risk',
  'driver_balance_owed',
]);

/** The icon and tone of a kind of notice: what it is about, and how much it asks. */
export function noticeStyle(kind: NotificationKind): { icon: LucideIcon; tone: NoticeTone } {
  if (URGENT.has(kind))
    return { icon: kind === 'safety_alert' ? ShieldAlert : OctagonAlert, tone: 'urgent' };
  const category = NOTIFICATION_KIND_CATEGORY[kind];
  const icon = WARNING.has(kind) ? TriangleAlert : category ? CATEGORY_ICONS[category] : Bell;
  return { icon, tone: WARNING.has(kind) ? 'warning' : 'plain' };
}

/** Classes of the round badge behind the icon, by tone. */
export const NOTICE_TONE_CLASSES: Record<NoticeTone, string> = {
  urgent: 'bg-destructive/10 text-destructive',
  warning: 'bg-amber-100 text-amber-700',
  plain: 'bg-primary/10 text-primary',
};

/** «Hoy», «Ayer» or «Antes», by the calendar day in Venezuela (not by hours ago). */
export function noticeDayLabel(iso: string, now: number = Date.now()): 'Hoy' | 'Ayer' | 'Antes' {
  const day = toNetworkIso(iso).slice(0, 10);
  if (day === todayInVenezuela(new Date(now))) return 'Hoy';
  if (day === todayInVenezuela(new Date(now - 86_400_000))) return 'Ayer';
  return 'Antes';
}

/**
 * The headline of a notice. «Aviso de seguridad» also carries two money notices (ADR-207, 215),
 * and they say what they are about once they point to their screen.
 */
export function noticeTitle(notice: InboxNotice): string {
  if (notice.kind === 'safety_alert' && notice.reference) {
    const { key, id } = notice.reference;
    if (key === 'screen' && id === 'reconciliation') return 'Las cuentas no cuadran';
    if ((key === 'screen' && id === 'admin-payments') || key === 'orgPaymentsId')
      return 'Cambió dónde o cómo se cobra';
    if (key === 'rideId') return 'Emergencia en un viaje';
  }
  return NOTICE_TITLES[notice.kind];
}
