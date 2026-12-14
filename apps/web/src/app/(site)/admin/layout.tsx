import type { Metadata } from 'next';
import { Suspense } from 'react';
import {
  PLATFORM_ROLE_LABELS,
  platformRoleHasPermission,
  type PlatformPermission,
} from '@vtp/shared-types';
import { DashboardShell } from '@/components/layout/dashboard-shell';
import { UserBadge, UserCard } from '@/components/layout/user-card';
import { requirePlatformStaff } from '@/lib/server/session';

export const metadata: Metadata = {
  title: 'Administración',
  robots: { index: false, follow: false },
};

/**
 * Nothing of the admin area is sent, not even its header, until the user is known to be platform
 * staff: others are redirected to /portal before any byte of it streams. The API enforces the
 * same rule on every call.
 */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<p className="p-6 text-muted-foreground">Cargando…</p>}>
      <StaffShell>{children}</StaffShell>
    </Suspense>
  );
}

/** Each section and the platform permission that opens it (the API checks the same). */
const SECTIONS: [href: string, label: string, permission: PlatformPermission][] = [
  ['/admin/stops', 'Terminales y paradas', 'network.manage'],
  ['/admin/network-import', 'Carga masiva de red', 'network.manage'],
  ['/admin/bookings', 'Buscar reserva', 'bookings.search'],
  ['/admin/taxi', 'Taxis por WhatsApp', 'taxi.assist'],
  ['/admin/safety', 'Emergencias', 'safety.manage'],
  ['/admin/offline-boarding-incidents', 'Incidencias offline', 'tickets.offline-review'],
  ['/admin/scanner', 'Escáner del personal', 'credentials.read'],
  ['/admin/accounts', 'Cuentas', 'accounts.block'],
  ['/admin/rcv', 'Pólizas RCV', 'organizations.view'],
  ['/admin/zones', 'Zonas', 'zones.manage'],
  ['/admin/official-fares', 'Tarifas oficiales', 'zones.manage'],
  ['/admin/payments', 'Pagos', 'finance.manage'],
  ['/admin/settlements', 'Liquidaciones', 'finance.manage'],
  ['/admin/refunds', 'Reembolsos', 'finance.manage'],
  ['/admin/fiscal', 'Facturación', 'finance.manage'],
  ['/admin/change-history', 'Historial de cambios', 'finance.manage'],
  ['/admin/low-fares', 'Tarifas bajas', 'finance.manage'],
  ['/admin/trip-packs', 'Paquetes', 'products.manage'],
  ['/admin/independents', 'Independientes', 'independents.manage'],
  ['/admin/driver-levels', 'Niveles', 'independents.manage'],
  ['/admin/independent-codes', 'Sin correo', 'applications.review'],
  ['/admin/document-exceptions', 'Excepciones de documentos', 'kyc.configure'],
  ['/admin/line-reviews', 'Reseñas', 'reviews.moderate'],
  ['/admin/metrics', 'Métricas', 'metrics.view'],
];

async function StaffShell({ children }: { children: React.ReactNode }) {
  const user = await requirePlatformStaff();
  const items = [
    { href: '/admin', label: 'Resumen', icon: 'dashboard', exact: true },
    ...SECTIONS.filter(([, , permission]) =>
      platformRoleHasPermission(user.platformRole, permission),
    ).map(([href, label]) => ({ href, label })),
  ];
  return (
    <DashboardShell
      homeHref="/admin"
      homeLabel="Sitio público"
      title={`Administración · ${PLATFORM_ROLE_LABELS[user.platformRole!]}`}
      items={items}
      labels={{ openMenu: 'Abrir menú', closeMenu: 'Cerrar menú', menu: 'Menú de administración' }}
      sidebarFooter={
        <Suspense fallback={<p className="text-sm text-muted-foreground">…</p>}>
          <UserCard showAdminLink={false} />
        </Suspense>
      }
      topBar={
        <Suspense fallback={<span className="h-8" />}>
          <UserBadge />
        </Suspense>
      }
    >
      <Suspense fallback={<p className="text-muted-foreground">Cargando…</p>}>{children}</Suspense>
    </DashboardShell>
  );
}
