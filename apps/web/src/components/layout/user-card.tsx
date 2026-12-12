import { LogOut } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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

/** Sidebar footer of the panels (VenRuta's user card): who is signed in, and sign out. Reads the session: render inside <Suspense>. */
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
        <span className="min-w-0 flex-1">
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

/** Top-bar identity: initials and name, and sign out on phones (the sidebar holds it on wide screens). Reads the session: render inside <Suspense>. */
export async function UserBadge() {
  const { name, initials } = await profile();
  return (
    <div className="flex items-center gap-2">
      <span className="flex items-center gap-2 text-sm text-muted-foreground">
        <span className="hidden sm:inline">{name}</span>
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-teal text-xs font-bold text-white">
          {initials}
        </span>
      </span>
      <form action={logout} className="lg:hidden">
        <Button type="submit" variant="outline" size="sm">
          <LogOut className="h-4 w-4" />
          Salir
        </Button>
      </form>
    </div>
  );
}
