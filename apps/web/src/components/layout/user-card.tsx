import {
  BadgeCheck,
  Bell,
  Building2,
  ExternalLink,
  HelpCircle,
  LogOut,
  ShieldCheck,
  User,
} from 'lucide-react';
import Link from 'next/link';
import type { MfaStatus } from '@vtp/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ThemeChoice } from '@/components/layout/theme-choice';
import { TopMenu } from '@/components/layout/top-menu';
import { apiFetch } from '@/lib/server/api';
import { logout } from '@/app/(site)/portal/actions';
import { getCurrentUser } from '@/lib/server/session';

async function profile() {
  const user = await getCurrentUser();
  const name =
    [user.firstName, user.lastName].filter(Boolean).join(' ') ||
    user.email ||
    user.phone ||
    'Mi cuenta';
  const initials =
    [user.firstName, user.lastName]
      .filter(Boolean)
      .map((part) => part![0])
      .join('')
      .toUpperCase() || name[0]!.toUpperCase();
  return { user, name, initials };
}

/**
 * Who is signed in, at the foot of the wide sidebar: initials, name, e-mail or phone, and a link to
 * the account. Signing out stays in the account menu of the top bar. Reads the session: render
 * inside <Suspense>.
 */
export async function SidebarUser() {
  const { user, name, initials } = await profile();
  return (
    <Link
      href="/portal/account"
      title={name}
      className="flex w-full items-center gap-3 rounded-xl p-2 transition-colors hover:bg-muted"
    >
      <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-navy text-sm font-bold text-white">
        {initials}
        {user.identityVerified ? (
          <BadgeCheck
            className="absolute -right-1 -bottom-1 h-4 w-4 rounded-full bg-background text-success"
            aria-label="Identidad verificada"
          />
        ) : null}
      </span>
      <span className="min-w-0 flex-1" data-card-text>
        <span className="block truncate text-sm font-semibold text-navy dark:text-foreground">
          {name}
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {user.email ?? user.phone ?? 'Mi cuenta'}
        </span>
      </span>
    </Link>
  );
}

/** User card of the phone drawer (the wide screens use the top-bar menu): who is signed in, and sign out. Reads the session: render inside <Suspense>. */
export async function UserCard({ showAdminLink = true }: { showAdminLink?: boolean }) {
  const { user, name, initials } = await profile();
  return (
    <div className="flex flex-col gap-3">
      <Link
        href="/portal/account"
        className="flex items-center gap-3 rounded-lg p-2 hover:bg-muted"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-navy text-sm font-bold text-white">
          {initials}
        </span>
        <span className="min-w-0 flex-1" data-card-text>
          <span className="block truncate text-sm font-medium text-navy dark:text-foreground">
            {name}
          </span>
          {user.identityVerified ? (
            <Badge variant="success" className="mt-0.5">
              Verificado
            </Badge>
          ) : null}
        </span>
      </Link>
      {user.platformRole && showAdminLink ? (
        <Button asChild variant="outline" size="sm">
          <Link href="/admin">Administración</Link>
        </Button>
      ) : null}
      <form action={logout}>
        <Button type="submit" variant="outline" size="sm" className="w-full">
          <LogOut className="h-4 w-4" />
          Salir
        </Button>
      </form>
    </div>
  );
}

/**
 * The one place that says who is signed in: initials and name in the top bar, and a panel with the
 * account, the other area the person can open, the public site and sign out (ADR-122). Reads the
 * session: render inside <Suspense>.
 */
export async function UserMenu({
  subtitle,
  showAdminLink = true,
  showPortalLink = false,
}: {
  /** The role or context shown under the name. */
  subtitle?: string;
  showAdminLink?: boolean;
  showPortalLink?: boolean;
}) {
  const [{ user, name, initials }, mfa] = await Promise.all([
    profile(),
    // A failure here never breaks the menu: the dot just does not show.
    apiFetch<MfaStatus>('/me/mfa').catch(() => null),
  ]);
  // Admin screens (the only ones with the portal link) have their own notices and help pages.
  const admin = showPortalLink;
  const needsTwoStep = Boolean(mfa?.available && !mfa.enabled && !user.guest);
  const item =
    'flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none';
  return (
    <TopMenu
      label="Menú de la cuenta"
      trigger={
        <>
          <span className="hidden max-w-40 truncate text-sm font-medium sm:inline">{name}</span>
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
            {initials}
          </span>
        </>
      }
    >
      <div className="flex items-center gap-3 border-b p-3 pb-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
          {initials}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{name}</span>
          {user.email ? (
            <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
          ) : null}
          {subtitle ? (
            <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>
          ) : null}
          {user.identityVerified ? (
            <Badge variant="success" className="mt-1">
              Verificado
            </Badge>
          ) : null}
        </span>
      </div>
      <div className="flex flex-col gap-0.5 py-2">
        <Link href="/portal/account" className={item}>
          <User className="h-4 w-4 text-muted-foreground" />
          Mi cuenta
        </Link>
        <Link href="/portal/account/security" className={item}>
          <ShieldCheck className="h-4 w-4 text-muted-foreground" />
          Seguridad
          {needsTwoStep ? (
            <span className="ml-auto flex items-center gap-1.5 text-xs text-warning">
              <span className="h-2 w-2 rounded-full bg-warning" aria-hidden />
              Activa los dos pasos
            </span>
          ) : null}
        </Link>
        <Link href={admin ? '/admin/notices' : '/portal/notices'} className={item}>
          <Bell className="h-4 w-4 text-muted-foreground" />
          Mis avisos
        </Link>
        <Link href={admin ? '/admin/help' : '/portal/help'} className={item}>
          <HelpCircle className="h-4 w-4 text-muted-foreground" />
          Ayuda
        </Link>
        {showPortalLink ? (
          <Link href="/portal" className={item}>
            <Building2 className="h-4 w-4 text-muted-foreground" />
            Portal de operadores
          </Link>
        ) : null}
        {user.platformRole && showAdminLink ? (
          <Link href="/admin" className={item}>
            <ShieldCheck className="h-4 w-4 text-muted-foreground" />
            Administración
          </Link>
        ) : null}
        <Link href="/es" hrefLang="es" className={item}>
          <ExternalLink className="h-4 w-4 text-muted-foreground" />
          Ver el sitio público
        </Link>
      </div>
      <div className="border-t">
        <ThemeChoice />
      </div>
      <form action={logout} className="border-t pt-2">
        <button
          type="submit"
          className={`${item} w-full text-left text-destructive hover:bg-destructive/10`}
        >
          <LogOut className="h-4 w-4" />
          Salir
        </button>
      </form>
    </TopMenu>
  );
}
