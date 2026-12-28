import type { MfaStatus } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import {
  PLATFORM_ROLE_LABELS,
  type AdminQueueKey,
  userHasPermission,
  type PlatformPermission,
} from '@vtp/shared-types';
import { BrandedDashboardShell } from '@/components/layout/branded-shell';
import type { NavGroup, NavItem } from '@/components/layout/dashboard-shell';
import { AdminAlerts, AdminSearch } from '@/components/layout/admin-tools';
import { UserCard, UserMenu } from '@/components/layout/user-card';
import { ADMIN_QUEUE_INFO } from '@/lib/admin-queues';
import { pendingCounts } from '@/lib/server/admin-pending';
import { Alert } from '@/components/ui/alert';
import { apiFetch } from '@/lib/server/api';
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

type Section = [href: string, label: string, permission: PlatformPermission, section?: string];

/**
 * The admin menu: groups in the sidebar, each with its pages (headings split the long ones). Each
 * page needs its platform permission (the API checks the same); a group with no page the role can
 * open is not shown, and a heading with no page left does not show either.
 */
const GROUPS: { label: string; icon: string; sections: Section[] }[] = [
  {
    label: 'Operación',
    icon: 'operations',
    sections: [
      ['/admin/launch', 'Listo para abrir', 'organizations.view', 'Lanzamiento'],
      ['/admin/bookings', 'Buscar reserva', 'bookings.search', 'Pasajeros'],
      ['/admin/problem-reports', 'Incidencias de pasajeros', 'bookings.search', 'Pasajeros'],
      ['/admin/support', 'Solicitudes de soporte', 'support.manage', 'Pasajeros'],
      ['/admin/trip-pack-extensions', 'Extender un paquete', 'support.manage', 'Pasajeros'],
      ['/admin/safety', 'Emergencias', 'safety.manage', 'En la calle'],
      ['/admin/taxi', 'Taxis por WhatsApp', 'taxi.assist', 'En la calle'],
      ['/admin/scanner', 'Escáner', 'credentials.read', 'En la calle'],
      [
        '/admin/offline-boarding-incidents',
        'Incidencias offline',
        'tickets.offline-review',
        'Sin señal',
      ],
    ],
  },
  {
    label: 'Red y tarifas',
    icon: 'network',
    sections: [
      ['/admin/stops', 'Terminales y paradas', 'network.manage', 'Red'],
      ['/admin/stop-proposals', 'Localidades propuestas', 'network.manage', 'Red'],
      ['/admin/zones', 'Zonas', 'zones.manage', 'Red'],
      ['/admin/network-import', 'Carga masiva', 'network.manage', 'Red'],
      ['/admin/river-transport', 'Transporte fluvial', 'network.manage', 'Red'],
      ['/admin/official-fares', 'Tarifas oficiales', 'zones.manage', 'Tarifas'],
      ['/admin/low-fares', 'Tarifas bajas', 'finance.manage', 'Tarifas'],
      ['/admin/trip-packs', 'Paquetes de viajes', 'products.manage', 'Promociones'],
      ['/admin/referrals', 'Invitaciones', 'finance.manage', 'Promociones'],
      ['/admin/proposals', 'Propuestas para empresas', 'proposals.manage', 'Empresas'],
    ],
  },
  {
    label: 'Dinero',
    icon: 'money',
    sections: [
      ['/admin/payments', 'Pagos', 'finance.manage'],
      ['/admin/refunds', 'Reembolsos', 'finance.manage'],
      ['/admin/settlements', 'Liquidaciones', 'finance.manage'],
      ['/admin/advances', 'Adelantos', 'finance.manage'],
      ['/admin/fiscal', 'Facturación', 'finance.manage'],
      ['/admin/exchange-rates', 'Tasas de cambio', 'finance.manage'],
      ['/admin/change-history', 'Historial de cambios', 'finance.manage'],
    ],
  },
  {
    label: 'Cuentas y accesos',
    icon: 'account',
    sections: [
      ['/admin/accounts', 'Usuarios', 'accounts.block'],
      ['/admin/notification-delivery', 'Entrega de avisos', 'accounts.block'],
      ['/admin/roles', 'Roles y permisos', 'staff.manage'],
    ],
  },
  {
    label: 'Transportistas',
    icon: 'people',
    sections: [
      ['/admin/independents', 'Independientes', 'independents.manage'],
      ['/admin/driver-levels', 'Niveles de conductores', 'independents.manage'],
      ['/admin/independent-codes', 'Conductores sin correo', 'applications.review'],
      ['/admin/document-exceptions', 'Excepciones de documentos', 'kyc.configure'],
      ['/admin/rcv', 'Pólizas RCV', 'organizations.view'],
    ],
  },
  {
    label: 'Comunidad',
    icon: 'community',
    sections: [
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
    sections: [
      ['/admin/metrics', 'Métricas', 'metrics.view'],
      ['/admin/goals', 'Metas', 'goals.view'],
    ],
  },
];

async function StaffShell({ children }: { children: React.ReactNode }) {
  const user = await requirePlatformStaff();
  const [pending, mfa] = await Promise.all([
    pendingCounts(user),
    apiFetch<MfaStatus>('/me/mfa').catch(() => null),
  ]);
  // What waits for a decision, shown where the person would act on it.
  const badges: Record<string, number> = {
    '/admin': Object.values(pending).reduce((n, c) => n + c, 0),
  };
  for (const [key, info] of Object.entries(ADMIN_QUEUE_INFO)) {
    if (info.sidebar) badges[info.sidebar] = pending[key as AdminQueueKey];
  }
  const groups = GROUPS.map((group) => {
    const pages = group.sections.filter(([, , permission]) => userHasPermission(user, permission));
    // Headings only help when the role sees more than one block of pages.
    const headed = new Set(pages.map(([, , , section]) => section)).size > 1;
    return {
      ...group,
      sections: pages.map(([href, label, , section]) => ({
        href,
        label,
        section: headed ? section : undefined,
        badge: badges[href],
      })),
    };
  }).filter((group) => group.sections.length > 0);
  // Each group of pages is a submenu; a group with a single page is a plain link.
  const menu: NavItem[] = groups.map((group) =>
    group.sections.length === 1
      ? { ...group.sections[0]!, section: undefined, icon: group.icon }
      : {
          href: group.sections[0]!.href,
          label: group.label,
          icon: group.icon,
          children: group.sections,
        },
  );
  const navGroups: NavGroup[] = [
    {
      items: [
        {
          href: '/admin',
          label: 'Resumen',
          icon: 'dashboard',
          exact: true,
          badge: badges['/admin'],
        },
      ],
    },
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
      {mfa?.available && !mfa.enabled ? (
        <Alert className="mb-4">
          Tu cuenta da acceso a la administración y aún no tiene verificación en dos pasos.{' '}
          <Link href="/portal/account/security#dos-pasos" className="font-medium underline">
            Actívala ahora
          </Link>
          .
        </Alert>
      ) : null}
      <Suspense fallback={<LoadingBlock />}>{children}</Suspense>
    </BrandedDashboardShell>
  );
}
