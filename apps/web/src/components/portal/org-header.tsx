import {
  Camera,
  ChartColumn,
  ChevronRight,
  MapPin,
  Route,
  Send,
  ShieldCheck,
  Ticket,
  TriangleAlert,
  UserRound,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import type { OrganizationType } from '@vtp/shared-types';
import { OrganizationLogo } from '@/components/organizations/organization-logo';
import { cn } from '@/lib/utils';

type Tone = 'success' | 'warning' | 'destructive' | 'secondary';

/** Status pills that stay readable on the navy band (the shared outline badge does not). */
const PILL: Record<Tone, string> = {
  success: 'bg-emerald-400/15 text-emerald-100 ring-emerald-300/40',
  warning: 'bg-amber-400/15 text-amber-100 ring-amber-300/40',
  destructive: 'bg-red-400/15 text-red-100 ring-red-300/40',
  secondary: 'bg-white/10 text-white/90 ring-white/25',
};
const DOT: Record<Tone, string> = {
  success: 'bg-emerald-300',
  warning: 'bg-amber-300',
  destructive: 'bg-red-300',
  secondary: 'bg-white/70',
};

/**
 * The top of an organization's panel: who this is (name, type, RIF, city), their state and what
 * the signed-in person can do here, on VenRuta's navy band. Plain props only (Server Component).
 */
export function OrgHeader({
  title,
  name,
  date,
  statusLabel,
  statusTone,
  operatedByPlatform,
  typeLabel,
  legalName,
  rif,
  city,
  roleLabel,
  brandLogoUrl,
  organizationType,
  logoHref,
}: {
  /** The panel's name: "Panel de transporte" for lines, the organization's name otherwise. */
  title: string;
  name: string;
  date: string;
  statusLabel: string;
  statusTone: Tone;
  operatedByPlatform: boolean;
  typeLabel: string;
  legalName: string;
  rif: string;
  city: string | null;
  roleLabel: string;
  brandLogoUrl?: string | null;
  organizationType: OrganizationType;
  /** Where the logo leads to change it; only for people who can manage the organization. */
  logoHref?: string | null;
}) {
  const facts: { icon: LucideIcon; text: string; title: string }[] = [
    { icon: Route, text: typeLabel, title: 'Tipo de organización' },
    { icon: ShieldCheck, text: `RIF ${rif}`, title: legalName },
    ...(city ? [{ icon: MapPin, text: city, title: 'Ciudad' }] : []),
    { icon: UserRound, text: `Tu rol: ${roleLabel}`, title: 'Tu rol en esta organización' },
  ];
  return (
    <header className="overflow-hidden rounded-xl bg-navy text-white">
      <div className="flex flex-wrap items-start justify-between gap-4 p-5 pb-4">
        <div className="flex min-w-0 items-center gap-4">
          {logoHref ? (
            <Link
              href={logoHref}
              title="Cambiar el logo"
              aria-label={`Cambiar el logo de ${name}`}
              className="group relative shrink-0 rounded-xl focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
            >
              <OrganizationLogo
                name={name}
                type={organizationType}
                logoUrl={brandLogoUrl}
                className="h-14 w-14 rounded-xl ring-1 ring-white/20 transition group-hover:brightness-90"
              />
              {/* Always visible: on a phone there is no hover to tell that it can be tapped. */}
              <span
                aria-hidden
                className="absolute -right-1.5 -bottom-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-white text-navy shadow-sm ring-1 ring-black/10"
              >
                <Camera className="h-3.5 w-3.5" />
              </span>
            </Link>
          ) : (
            <OrganizationLogo
              name={name}
              type={organizationType}
              logoUrl={brandLogoUrl}
              className="h-14 w-14 rounded-xl ring-1 ring-white/20"
            />
          )}
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="text-xs font-medium tracking-wide text-white/70 uppercase">{title}</p>
            <h1 className="truncate text-2xl font-semibold tracking-tight">{name}</h1>
            <p className="text-sm text-white/80">{date}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset',
              PILL[statusTone],
            )}
          >
            <span aria-hidden className={cn('h-1.5 w-1.5 rounded-full', DOT[statusTone])} />
            {statusLabel}
          </span>
          {operatedByPlatform ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/90 ring-1 ring-white/25 ring-inset">
              Independientes · operada por VTP
            </span>
          ) : null}
        </div>
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-2 border-t border-white/10 bg-black/10 px-5 py-3 text-sm text-white/85">
        {facts.map(({ icon: Icon, text, title }) => (
          <li key={text} className="flex items-center gap-1.5" title={title}>
            <Icon aria-hidden className="h-4 w-4 shrink-0 text-white/60" />
            {text}
          </li>
        ))}
      </ul>
    </header>
  );
}

const ACTION_ICONS = {
  dispatch: Send,
  trips: Ticket,
  routes: Route,
  problems: TriangleAlert,
  payments: Wallet,
  reports: ChartColumn,
} satisfies Record<string, LucideIcon>;

export type OrgQuickAction = {
  key: keyof typeof ACTION_ICONS;
  label: string;
  href: string;
};

/** The frequent actions as tiles with an icon; the first one is the main one. */
export function OrgQuickActions({ actions }: { actions: OrgQuickAction[] }) {
  if (actions.length === 0) return null;
  return (
    <nav
      aria-label="Acciones frecuentes"
      className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"
    >
      {actions.map((action, index) => {
        const Icon = ACTION_ICONS[action.key];
        const main = index === 0;
        return (
          <Link
            key={action.label}
            href={action.href}
            className={cn(
              'group flex items-center gap-3 rounded-xl border p-3 text-sm font-medium shadow-xs transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              main
                ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90'
                : 'bg-card hover:bg-muted',
            )}
          >
            <span
              aria-hidden
              className={cn(
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                main ? 'bg-white/20' : 'bg-primary/10 text-primary',
              )}
            >
              <Icon className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1 leading-tight">{action.label}</span>
            <ChevronRight
              aria-hidden
              className={cn(
                'hidden h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5 xl:block',
                main ? 'text-white/70' : 'text-muted-foreground',
              )}
            />
          </Link>
        );
      })}
    </nav>
  );
}
