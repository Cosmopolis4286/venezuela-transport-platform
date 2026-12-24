import { Building2, LogOut, ShieldCheck, Ticket, User } from 'lucide-react';
import Link from 'next/link';
import { logout } from '@/app/(site)/portal/actions';
import { TopMenu } from '@/components/layout/top-menu';
import { Badge } from '@/components/ui/badge';
import type { HeaderProfile } from '@/lib/server/session';

/** The texts of the account menu in the language of the page (`header.user`). */
export interface AccountMenuLabels {
  menu: string;
  panel: string;
  trips: string;
  account: string;
  admin: string;
  signOut: string;
  verified: string;
}

const item =
  'flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none';

/** The account pages as links, then sign out; the same list in the dropdown and in the phone menu. */
function AccountLinks({ profile, labels }: { profile: HeaderProfile; labels: AccountMenuLabels }) {
  return (
    <>
      <div className="flex flex-col gap-0.5 py-2">
        {/* The portal pages are in Spanish: the person lands on their own panel either way. */}
        <Link href="/portal" hrefLang="es" className={item}>
          <Building2 className="h-4 w-4 text-muted-foreground" />
          {labels.panel}
        </Link>
        <Link href="/portal/bookings" hrefLang="es" className={item}>
          <Ticket className="h-4 w-4 text-muted-foreground" />
          {labels.trips}
        </Link>
        <Link href="/portal/account" hrefLang="es" className={item}>
          <User className="h-4 w-4 text-muted-foreground" />
          {labels.account}
        </Link>
        {profile.staff ? (
          <Link href="/admin" hrefLang="es" className={item}>
            <ShieldCheck className="h-4 w-4 text-muted-foreground" />
            {labels.admin}
          </Link>
        ) : null}
      </div>
      <form action={logout} className="border-t pt-2">
        <button type="submit" className={`${item} w-full text-left`}>
          <LogOut className="h-4 w-4 text-muted-foreground" />
          {labels.signOut}
        </button>
      </form>
    </>
  );
}

function Identity({ profile, labels }: { profile: HeaderProfile; labels: AccountMenuLabels }) {
  return (
    <div className="flex items-center gap-3 border-b p-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
        {profile.initials}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold">{profile.name}</span>
        {profile.contact && profile.contact !== profile.name ? (
          <span className="block truncate text-xs text-muted-foreground">{profile.contact}</span>
        ) : null}
        {profile.verified ? (
          <Badge variant="success" className="mt-1">
            {labels.verified}
          </Badge>
        ) : null}
      </span>
    </div>
  );
}

/** The dropdown of the public header: initials and name, and a panel with the account. */
export function PublicAccountMenu({
  profile,
  labels,
}: {
  profile: HeaderProfile;
  labels: AccountMenuLabels;
}) {
  return (
    <TopMenu
      label={labels.menu}
      trigger={
        <>
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
            {profile.initials}
          </span>
          <span className="hidden max-w-32 truncate text-sm font-medium xl:inline">
            {profile.name}
          </span>
        </>
      }
    >
      <Identity profile={profile} labels={labels} />
      <AccountLinks profile={profile} labels={labels} />
    </TopMenu>
  );
}

/** The same account block inside the phone menu of the public header. */
export function PublicAccountList({
  profile,
  labels,
}: {
  profile: HeaderProfile;
  labels: AccountMenuLabels;
}) {
  return (
    <div className="rounded-xl border">
      <Identity profile={profile} labels={labels} />
      <div className="px-2 pb-2">
        <AccountLinks profile={profile} labels={labels} />
      </div>
    </div>
  );
}
