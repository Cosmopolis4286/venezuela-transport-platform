import { platformRoleHasPermission, type PlatformRole } from '@vtp/shared-types';
import { Bell, Search } from 'lucide-react';
import Link from 'next/link';
import { TopMenu } from '@/components/layout/top-menu';
import { apiFetch } from '@/lib/server/api';

/** Look up a booking by its code from any admin page (the page behind it is `/admin/bookings`). */
export function AdminSearch({ platformRole }: { platformRole: PlatformRole | null }) {
  if (!platformRoleHasPermission(platformRole, 'bookings.search')) return null;
  return (
    <form
      action="/admin/bookings"
      method="get"
      role="search"
      className="hidden items-center gap-2 rounded-lg border bg-muted/40 px-3 py-1.5 text-sm focus-within:ring-2 focus-within:ring-primary/60 md:flex"
    >
      <Search className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      <input
        name="code"
        type="search"
        placeholder="Código de reserva"
        aria-label="Buscar una reserva por su código"
        autoComplete="off"
        className="w-40 bg-transparent outline-none placeholder:text-muted-foreground"
      />
    </form>
  );
}

interface Pending {
  label: string;
  href: string;
  count: number;
}

/** What waits for a decision of this person's role: the same lists the admin home shows. */
async function pendingWork(platformRole: PlatformRole | null): Promise<Pending[]> {
  const can = (permission: Parameters<typeof platformRoleHasPermission>[1]) =>
    platformRoleHasPermission(platformRole, permission);
  const count = async (allowed: boolean, path: string) => {
    if (!allowed) return 0;
    try {
      return (await apiFetch<unknown[]>(path)).length;
    } catch {
      return 0;
    }
  };
  const [organizations, applications, renewals, photos] = await Promise.all([
    count(can('organizations.view'), '/admin/organizations?status=pending_review'),
    count(can('applications.view'), '/admin/applications?status=submitted'),
    count(can('applications.review'), '/admin/document-renewals'),
    count(can('applications.review'), '/admin/driver-photos'),
  ]);
  return [
    { label: 'Empresas por revisar', href: '/admin', count: organizations },
    { label: 'Solicitudes de conductores', href: '/admin', count: applications },
    { label: 'Documentos renovados', href: '/admin', count: renewals },
    { label: 'Fotos de conductores', href: '/admin', count: photos },
  ].filter((item) => item.count > 0);
}

/** The bell: how many things wait for this person, and where. Reads the API: render inside <Suspense>. */
export async function AdminAlerts({ platformRole }: { platformRole: PlatformRole | null }) {
  const items = await pendingWork(platformRole);
  const total = items.reduce((sum, item) => sum + item.count, 0);
  return (
    <TopMenu
      label={total ? `Pendientes: ${total}` : 'Pendientes'}
      trigger={
        <span className="relative flex h-8 w-8 items-center justify-center">
          <Bell className="h-5 w-5" />
          {total ? (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-orange px-1 text-[10px] font-bold text-white">
              {total > 99 ? '99+' : total}
            </span>
          ) : null}
        </span>
      }
    >
      <p className="px-3 py-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
        Por revisar
      </p>
      {items.length === 0 ? (
        <p className="px-3 pb-3 text-sm text-muted-foreground">
          Todo al día. No hay nada pendiente.
        </p>
      ) : (
        <ul className="flex flex-col gap-0.5 pb-1">
          {items.map((item) => (
            <li key={item.label}>
              <Link
                href={item.href}
                className="flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm hover:bg-muted"
              >
                {item.label}
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                  {item.count}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </TopMenu>
  );
}
