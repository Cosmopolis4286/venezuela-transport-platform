import {
  runsRoutes,
  type OrganizationMembershipSummary,
  type OrganizationOverview,
  type OrganizationRole,
} from '@vtp/shared-types';
import type { NavGroup, NavItem, NavLeaf } from '@/components/layout/dashboard-shell';

/**
 * What the portal shows each person. Three kinds of signed-in people use the web portal:
 * - an **operator** works an organization from an office (every organization role but driver);
 * - a **driver** drives for one (the role `driver`), or for the platform line, and works in the
 *   app, but sees their trips and passenger lists here;
 * - a **passenger** is everyone else.
 * A person who is both a driver and an operator is an operator. The API checks the real access on
 * every call; these rules only keep menus and pages to what the person can use.
 */
export type PortalKind = 'operator' | 'driver' | 'passenger';

export function portalKindOf(
  roles: readonly OrganizationRole[],
  hasInvitations: boolean,
  usesPortal: (role: OrganizationRole) => boolean,
): PortalKind {
  if (hasInvitations || roles.some(usesPortal)) return 'operator';
  return roles.includes('driver') ? 'driver' : 'passenger';
}

const TAXI: NavItem = { href: '/portal/taxi', label: 'Pedir taxi o moto', icon: 'taxi' };
const SEARCH: NavItem = { href: '/portal/search', label: 'Buscar viajes', icon: 'search' };
const TOURISM: NavItem = {
  href: '/portal/tourism',
  label: 'Reservas de turismo',
  icon: 'tickets',
};
const MY_TRIPS: NavItem = { href: '/portal/bookings', label: 'Mis viajes', icon: 'tickets' };
const WAITLIST: NavItem = { href: '/portal/waitlist', label: 'Mi lista de espera', icon: 'trips' };
const ROADS: NavItem = {
  href: '/portal/road-reports',
  label: 'Estado de las vías',
  icon: 'problems',
};
const ACCOUNT: NavItem = { href: '/portal/account', label: 'Mi cuenta', icon: 'account' };
const HELP: NavItem = { href: '/portal/help', label: 'Ayuda y soporte', icon: 'help' };

/** The sidebar of the portal's own area (`/portal`), by kind of person, in labelled blocks. */
export function portalNavGroups(kind: PortalKind): NavGroup[] {
  const home: NavItem = { href: '/portal', label: 'Inicio', icon: 'dashboard', exact: true };
  const mine: NavGroup = {
    label: 'Mi cuenta',
    items: [{ ...ACCOUNT, exact: kind !== 'operator' }, HELP],
  };
  switch (kind) {
    case 'operator':
      return [
        {
          items: [
            {
              href: '/portal',
              label: 'Mis organizaciones',
              icon: 'organizations',
              exact: true,
              alsoFor: ['/portal/organizations'],
            },
          ],
        },
        { label: 'Como pasajero', items: [SEARCH, TAXI, MY_TRIPS, WAITLIST, TOURISM, ROADS] },
        mine,
      ];
    case 'driver':
      return [
        { items: [home] },
        {
          label: 'Conducir',
          items: [
            { href: '/portal/driving', label: 'Mis salidas', icon: 'trips', exact: true },
            { href: '/portal/driving/localidades', label: 'Mi localidad no está', icon: 'network' },
            { href: '/portal/profit', label: 'Mi ganancia', icon: 'money' },
          ],
        },
        { label: 'Como pasajero', items: [SEARCH, TAXI, MY_TRIPS, WAITLIST, TOURISM, ROADS] },
        mine,
      ];
    default:
      return [
        { items: [home] },
        {
          label: 'Mis viajes',
          items: [SEARCH, TAXI, MY_TRIPS, WAITLIST, TOURISM],
        },
        { label: 'Información', items: [ROADS] },
        mine,
      ];
  }
}

/** The same pages as one flat list. */
export function portalNav(kind: PortalKind): NavItem[] {
  return portalNavGroups(kind).flatMap((group) => group.items);
}

/**
 * The sidebar of an organization: labelled groups with submenus, limited to what the member's role
 * can open (the API checks the same). A submenu with a single page shows as a plain link, and a
 * group with nothing the role can open does not appear.
 */
export function organizationNavGroups(
  membership: OrganizationMembershipSummary,
  overview: OrganizationOverview | null = null,
): NavGroup[] {
  const { organization, permissions } = membership;
  const base = `/portal/organizations/${organization.id}`;
  const can = (permission: string) => (permissions as string[]).includes(permission);
  const routes = runsRoutes(organization.type);
  const taxiLine = organization.type === 'taxi_line' || organization.type === 'moto_line';
  // A taxi or moto line rides on demand: scheduled departures, dispatch and parcels only show
  // once it has a route of its own (ADR-314); «Rutas y horarios» stays so it can create one.
  const scheduled = routes && (!taxiLine || (overview?.routes.total ?? 0) > 0);
  const tourism = organization.type === 'tourism_operator';

  /** A parent with its pages; one page alone is a link, none is nothing. */
  const entry = (label: string, icon: string, pages: (NavLeaf | false)[]): NavItem[] => {
    const children = pages.filter((page): page is NavLeaf => !!page);
    if (children.length === 0) return [];
    if (children.length === 1) return [{ ...children[0]!, label: children[0]!.label, icon }];
    return [{ href: children[0]!.href, label, icon, children }];
  };

  const groups: NavGroup[] = [
    { items: [{ href: base, label: 'Resumen', icon: 'dashboard', exact: true }] },
    {
      label: 'Operación',
      items: [
        // A taxi or moto line works from its request board: it goes first (ADR-313).
        ...(taxiLine ? [{ href: `${base}/taxi`, label: 'Taxis', icon: 'taxi' }] : []),
        ...entry('Viajes', 'trips', [
          scheduled &&
            can('bookings.view') && {
              href: `${base}/trips`,
              label: 'Salidas y pasajeros',
            },
          scheduled && can('bookings.view') && { href: `${base}/problems`, label: 'Incidencias' },
          scheduled &&
            can('tickets.validate') && { href: `${base}/validar`, label: 'Validar boletos' },
        ]),
        ...(scheduled && can('operations.dispatch')
          ? [{ href: `${base}/dispatch`, label: 'Despacho', icon: 'dispatch' }]
          : []),
        ...(tourism && can('organization.manage')
          ? [{ href: `${base}/tourism`, label: 'Mis ofertas', icon: 'trips' }]
          : []),
        ...(scheduled && can('parcels.handle')
          ? [{ href: `${base}/parcels`, label: 'Encomiendas', icon: 'parcels' }]
          : []),
      ],
    },
    {
      label: 'Recursos',
      items: [
        ...entry('Red y rutas', 'network', [
          routes &&
            (can('routes.manage') || can('bookings.view') || can('operations.dispatch')) && {
              href: `${base}/routes`,
              label: 'Rutas y horarios',
            },
          scheduled &&
            organization.type !== 'moto_line' &&
            can('fleet.manage') && { href: `${base}/seat-layouts`, label: 'Mapas de puestos' },
        ]),
        ...(routes && (can('fleet.manage') || can('operations.dispatch'))
          ? [
              {
                href: `${base}/vehicles`,
                label: 'Flota',
                icon: 'fleet',
                badge: overview?.vehicles.stopped || undefined,
              },
            ]
          : []),
      ],
    },
    {
      label: 'Finanzas',
      items: entry('Finanzas', 'money', [
        routes && can('finance.view') && { href: `${base}/payments`, label: 'Cobros' },
        (routes || tourism) &&
          can('finance.view') && { href: `${base}/settlement`, label: 'Liquidaciones' },
        routes && can('reports.view') && { href: `${base}/reports`, label: 'Reportes' },
        scheduled && can('reports.view') && { href: `${base}/closures`, label: 'Caja por viaje' },
        routes &&
          can('finance.view') && { href: `${base}/day-close`, label: 'Caja por carro y día' },
        routes &&
          can('finance.view') && {
            href: `${base}/profitability`,
            label: 'Rentabilidad por salida',
          },
      ]),
    },
    {
      label: 'Organización',
      items: [
        ...(can('members.view')
          ? [
              {
                href: `${base}/team`,
                label: 'Equipo',
                icon: 'people',
                badge: overview?.pendingInvitations || undefined,
              },
            ]
          : []),
        // Set-up that is touched now and then, behind one entry instead of five.
        ...entry('Configuración', 'settings', [
          can('organization.manage') && {
            href: `${base}/documents`,
            label: 'Documentos',
            badge: overview?.documentsMissing || undefined,
          },
          can('organization.manage') && { href: `${base}/brand`, label: 'Identidad comercial' },
          routes &&
            can('organization.manage') && { href: `${base}/terminal-links`, label: 'Terminales' },
          scheduled &&
            can('members.manage') && { href: `${base}/devices`, label: 'Teléfonos de conductores' },
          routes &&
            (can('finance.view') || can('routes.manage')) && {
              href: `${base}/exchange-rates`,
              label: 'Tasas de cambio',
            },
        ]),
      ],
    },
    {
      label: 'Ayuda',
      items: [{ href: `${base}/help`, label: 'Ayuda y soporte', icon: 'help' }],
    },
  ];
  return groups.filter((group) => group.items.length > 0);
}
