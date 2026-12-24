import type { Metadata } from 'next';
import { Suspense } from 'react';
import {
  PLATFORM_ROLE_LABELS,
  userHasPermission,
  type PlatformPermission,
} from '@vtp/shared-types';
import { BrandedDashboardShell } from '@/components/layout/branded-shell';
import type { NavGroup, NavItem } from '@/components/layout/dashboard-shell';
import { AdminAlerts, AdminSearch } from '@/components/layout/admin-tools';
import { UserCard, UserMenu } from '@/components/layout/user-card';
import { requirePlatformStaff } from '@/lib/server/session';
import { LoadingBlock } from '@/components/ui/loading-block';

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
    <Suspense fallback={<LoadingBlock />}>
      <StaffShell>{children}</StaffShell>
    </Suspense>
  );
}

type Section = [href: string, label: string, permission: PlatformPermission];

/**
 * The admin menu: a few groups in the sidebar, and the pages of the group as tabs above the
 * page. Each page needs its platform permission (the API checks the same); a group with no page
 * the role can open is not shown.
 */
const GROUPS: { label: string; icon: string; sections: Section[] }[] = [
  {
    label: 'Operación',
    icon: 'operations',
    sections: [
      ['/admin/bookings', 'Buscar reserva', 'bookings.search'],
      ['/admin/problem-reports', 'Incidencias de pasajeros', 'bookings.search'],
      ['/admin/safety', 'Emergencias', 'safety.manage'],
      ['/admin/support', 'Solicitudes de soporte', 'support.manage'],
      ['/admin/taxi', 'Taxis por WhatsApp', 'taxi.assist'],
      ['/admin/offline-boarding-incidents', 'Incidencias offline', 'tickets.offline-review'],
      ['/admin/scanner', 'Escáner', 'credentials.read'],
    ],
  },
  {
    label: 'Red y tarifas',
    icon: 'network',
    sections: [
      ['/admin/stops', 'Terminales y paradas', 'network.manage'],
      ['/admin/network-import', 'Carga masiva', 'network.manage'],
      ['/admin/zones', 'Zonas', 'zones.manage'],
      ['/admin/official-fares', 'Tarifas oficiales', 'zones.manage'],
      ['/admin/low-fares', 'Tarifas bajas', 'finance.manage'],
      ['/admin/trip-packs', 'Paquetes de viajes', 'products.manage'],
      ['/admin/river-transport', 'Transporte fluvial', 'network.manage'],
      ['/admin/referrals', 'Invitaciones', 'finance.manage'],
    ],
  },
  {
    label: 'Dinero',
    icon: 'money',
    sections: [
      ['/admin/payments', 'Pagos', 'finance.manage'],
      ['/admin/settlements', 'Liquidaciones', 'finance.manage'],
      ['/admin/refunds', 'Reembolsos', 'finance.manage'],
      ['/admin/fiscal', 'Facturación', 'finance.manage'],
      ['/admin/change-history', 'Historial de cambios', 'finance.manage'],
    ],
  },
  {
    label: 'Personas y empresas',
    icon: 'people',
    sections: [
      ['/admin/accounts', 'Usuarios', 'accounts.block'],
      ['/admin/notification-delivery', 'Entrega de avisos', 'accounts.block'],
      ['/admin/roles', 'Roles y permisos', 'staff.manage'],
      ['/admin/independents', 'Independientes', 'independents.manage'],
      ['/admin/driver-levels', 'Niveles de conductores', 'independents.manage'],
      ['/admin/independent-codes', 'Conductores sin correo', 'applications.review'],
      ['/admin/document-exceptions', 'Excepciones de documentos', 'kyc.configure'],
      ['/admin/rcv', 'Pólizas RCV', 'organizations.view'],
      ['/admin/line-reviews', 'Reseñas', 'reviews.moderate'],
      ['/admin/road-reports', 'Estado de las vías', 'roads.moderate'],
    ],
  },
  {
    label: 'Sitio web',
    icon: 'globe',
    sections: [
      ['/admin/site', 'Página de inicio y menú', 'site.manage'],
      ['/admin/tourism', 'Turismo', 'site.manage'],
      ['/admin/destinations', 'Destinos', 'site.manage'],
      ['/admin/help', 'Centro de ayuda', 'site.manage'],
    ],
  },
  {
    label: 'Métricas',
    icon: 'metrics',
    sections: [['/admin/metrics', 'Métricas', 'metrics.view']],
  },
];

async function StaffShell({ children }: { children: React.ReactNode }) {
  const user = await requirePlatformStaff();
  const groups = GROUPS.map((group) => ({
    ...group,
    sections: group.sections
      .filter(([, , permission]) => userHasPermission(user, permission))
      .map(([href, label]) => ({ href, label })),
  })).filter((group) => group.sections.length > 0);
  // Each group of pages is a submenu; a group with a single page is a plain link.
  const menu: NavItem[] = groups.map((group) =>
    group.sections.length === 1
      ? { ...group.sections[0]!, icon: group.icon }
      : {
          href: group.sections[0]!.href,
          label: group.label,
          icon: group.icon,
          children: group.sections,
        },
  );
  const navGroups: NavGroup[] = [
    { items: [{ href: '/admin', label: 'Resumen', icon: 'dashboard', exact: true }] },
    { label: 'Gestión', items: menu },
  ];
  return (
    <BrandedDashboardShell
      homeHref="/admin"
      homeLabel="Sitio público"
      title="Plataforma"
      subtitle={`Rol: ${PLATFORM_ROLE_LABELS[user.platformRole!]}`}
      groups={navGroups}
      labels={{ openMenu: 'Abrir menú', closeMenu: 'Cerrar menú', menu: 'Menú de administración' }}
      sidebarFooter={
        <Suspense fallback={<p className="text-sm text-muted-foreground">…</p>}>
          <UserCard showAdminLink={false} />
        </Suspense>
      }
      topBar={
        <>
          <AdminSearch user={user} />
          <Suspense fallback={<span className="h-8 w-8" />}>
            <AdminAlerts user={user} />
          </Suspense>
          <Suspense fallback={<span className="h-8" />}>
            <UserMenu
              subtitle={`Rol: ${PLATFORM_ROLE_LABELS[user.platformRole!]}`}
              showAdminLink={false}
              showPortalLink
            />
          </Suspense>
        </>
      }
    >
      <Suspense fallback={<LoadingBlock />}>{children}</Suspense>
    </BrandedDashboardShell>
  );
}
