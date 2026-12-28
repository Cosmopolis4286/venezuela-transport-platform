import { SHARED_MESSAGES } from '../i18n/shared-messages.js';

/** Kinds of organization on the platform. Each one only allows the roles in ROLES_BY_ORGANIZATION_TYPE. */
export const ORGANIZATION_TYPES = [
  'bus_company',
  'taxi_line',
  'moto_line',
  'terminal',
  /** Agency, guide or lodging that sells its own tourism offers on the platform (ADR-261). */
  'tourism_operator',
] as const;
export type OrganizationType = (typeof ORGANIZATION_TYPES)[number];

/**
 * `pending_review` → created, staff can be invited, but nothing operational is allowed until a
 * platform reviewer approves it (`active`). `suspended` and `rejected` block operations.
 */
export const ORGANIZATION_STATUSES = ['pending_review', 'active', 'suspended', 'rejected'] as const;
export type OrganizationStatus = (typeof ORGANIZATION_STATUSES)[number];

export const ORGANIZATION_ROLES = [
  'owner',
  'admin',
  'dispatcher',
  'ticket_agent',
  'driver',
  'inspector',
  /** Money without operations: balance, settlements, collections, refunds and sales reports. */
  'accountant',
  /** Yard or terminal chief: dispatch, ticket checks and occupancy, without money or routes. */
  'supervisor',
] as const;
export type OrganizationRole = (typeof ORGANIZATION_ROLES)[number];

/** Spanish labels for UIs. */
export const ORGANIZATION_ROLE_LABELS: Record<OrganizationRole, string> = {
  owner: 'Dueño',
  admin: 'Administrador',
  dispatcher: 'Despachador',
  ticket_agent: 'Taquillero',
  driver: 'Conductor',
  inspector: 'Inspector de boletos',
  accountant: 'Contador',
  supervisor: 'Supervisor',
};

export const ORGANIZATION_ROLE_DESCRIPTIONS: Record<OrganizationRole, string> = {
  owner:
    'Responsable legal y máximo responsable de la organización. Administra miembros, operaciones, flota y finanzas.',
  admin:
    'Administra la organización y su operación diaria. No asume automáticamente las funciones de conducción.',
  dispatcher: 'Coordina despachos, viajes, reservas y seguimiento operativo.',
  ticket_agent: 'Atiende pasajeros y vende boletos; no administra la organización ni sus finanzas.',
  driver: 'Conduce los viajes asignados y realiza las validaciones de campo habilitadas.',
  inspector: 'Verifica boletos, credenciales y vehículos; registra inspecciones.',
  accountant:
    'Gestiona cobros, conciliaciones, reembolsos e informes financieros sin dirigir despachos.',
  supervisor:
    'Supervisa personal y operaciones en terminal, sin acceso a la administración financiera.',
};

/** Agrupa responsabilidades; no implica que un rol herede los permisos del grupo superior. */
export const ORGANIZATION_ROLE_GROUPS = [
  {
    label: 'Dirección',
    roles: ['owner', 'admin'] as const,
    description: 'Gobierno y administración de la organización.',
  },
  {
    label: 'Coordinación y control',
    roles: ['supervisor', 'dispatcher', 'accountant'] as const,
    description: 'Supervisión, despacho o gestión financiera con permisos separados.',
  },
  {
    label: 'Atención y campo',
    roles: ['ticket_agent', 'driver', 'inspector'] as const,
    description: 'Atención al pasajero y tareas operativas específicas.',
  },
] as const;

export const ORGANIZATION_TYPE_LABELS: Record<OrganizationType, string> =
  SHARED_MESSAGES.es.organizationType;

export const ORGANIZATION_STATUS_LABELS: Record<OrganizationStatus, string> = {
  pending_review: 'En revisión',
  active: 'Activa',
  suspended: 'Suspendida',
  rejected: 'Rechazada',
};

export const ROLES_BY_ORGANIZATION_TYPE: Record<OrganizationType, readonly OrganizationRole[]> = {
  bus_company: [
    'owner',
    'admin',
    'dispatcher',
    'ticket_agent',
    'driver',
    'inspector',
    'accountant',
    'supervisor',
  ],
  taxi_line: ['owner', 'admin', 'dispatcher', 'driver', 'accountant'],
  moto_line: ['owner', 'admin', 'dispatcher', 'driver', 'accountant'],
  terminal: ['owner', 'admin', 'dispatcher', 'inspector', 'accountant', 'supervisor'],
  tourism_operator: ['owner', 'admin', 'accountant'],
};

/** What a member may do inside their organization. Future modules add their own permissions here. */
export const ORGANIZATION_PERMISSIONS = [
  'organization.manage',
  'members.view',
  'members.manage',
  'operations.dispatch',
  'routes.manage',
  'fleet.manage',
  'bookings.view',
  'tickets.sell',
  'tickets.validate',
  'trips.drive',
  'finance.view',
  /** Operating reports without money (occupancy); sales reports also need `finance.view`. */
  'reports.view',
  /** Receive passengers' payments in the organization's own accounts (ADR-027): accounts, verification, refunds. */
  'finance.manage',
  /** Check a colleague's staff QR credential (ADR-087). Reading one grants nothing. */
  'credentials.verify',
  /** Check a vehicle's QR sticker (ADR-088). Reading one grants nothing. */
  'vehicles.verify',
  /** Record an inspection of a vehicle after scanning its sticker (ADR-089). */
  'vehicles.inspect',
  /** Receive, move and deliver parcels (ADR-126). */
  'parcels.handle',
] as const;
export type OrganizationPermission = (typeof ORGANIZATION_PERMISSIONS)[number];

export const ORGANIZATION_PERMISSION_LABELS: Record<OrganizationPermission, string> = {
  'organization.manage': 'Administrar la organización',
  'members.view': 'Consultar miembros',
  'members.manage': 'Invitar y administrar miembros',
  'operations.dispatch': 'Coordinar despachos',
  'routes.manage': 'Administrar rutas',
  'fleet.manage': 'Administrar flota y vehículos',
  'bookings.view': 'Consultar reservas',
  'tickets.sell': 'Vender boletos',
  'tickets.validate': 'Validar boletos',
  'trips.drive': 'Conducir viajes asignados',
  'finance.view': 'Consultar finanzas',
  'reports.view': 'Consultar informes operativos',
  'finance.manage': 'Gestionar cobros y liquidaciones',
  'credentials.verify': 'Verificar credenciales del personal',
  'vehicles.verify': 'Verificar identificación de vehículos',
  'vehicles.inspect': 'Registrar inspecciones de vehículos',
  'parcels.handle': 'Recibir y entregar encomiendas',
};

export const ROLE_PERMISSIONS: Record<OrganizationRole, readonly OrganizationPermission[]> = {
  owner: ORGANIZATION_PERMISSIONS,
  admin: ORGANIZATION_PERMISSIONS.filter((p) => p !== 'trips.drive'),
  dispatcher: [
    'members.view',
    'operations.dispatch',
    'bookings.view',
    'reports.view',
    'parcels.handle',
  ],
  ticket_agent: ['tickets.sell', 'bookings.view', 'parcels.handle'],
  driver: ['trips.drive', 'tickets.validate', 'vehicles.verify', 'parcels.handle'],
  inspector: [
    'tickets.validate',
    'bookings.view',
    'credentials.verify',
    'vehicles.verify',
    'vehicles.inspect',
  ],
  accountant: ['bookings.view', 'reports.view', 'finance.view', 'finance.manage'],
  supervisor: [
    'members.view',
    'operations.dispatch',
    'bookings.view',
    'tickets.validate',
    'reports.view',
    'credentials.verify',
    'vehicles.verify',
    'vehicles.inspect',
  ],
};

export function roleAllowedFor(type: OrganizationType, role: OrganizationRole): boolean {
  return ROLES_BY_ORGANIZATION_TYPE[type].includes(role);
}

/** Roles whose permissions include `permission`, e.g. who can drive (`trips.drive`). */
export function rolesWith(permission: OrganizationPermission): OrganizationRole[] {
  return ORGANIZATION_ROLES.filter((role) => roleHasPermission(role, permission));
}

/** What a role does in the field (the app), not at a desk: driving, checking tickets and stickers, parcels. */
const FIELD_PERMISSIONS: readonly OrganizationPermission[] = [
  'trips.drive',
  'tickets.validate',
  'vehicles.verify',
  'parcels.handle',
];

/**
 * Whether the role works in the web portal. A driver only drives and checks tickets: that is the
 * transport app, so a driver-only member has no portal; every other role manages something there.
 */
export function roleUsesPortal(role: OrganizationRole): boolean {
  return ROLE_PERMISSIONS[role].some((permission) => !FIELD_PERMISSIONS.includes(permission));
}

export function roleHasPermission(
  role: OrganizationRole,
  permission: OrganizationPermission,
): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/**
 * Platform staff (not tied to an organization). `admin` can do everything; the others are
 * scoped: `reviewer` approves organizations and KYC and curates stops, `finance` handles the money
 * (payments, settlements, refunds, invoices) and `support` helps passengers (bookings, WhatsApp
 * taxis) and can see organizations and applications without deciding on them.
 */
export const PLATFORM_ROLES = ['admin', 'reviewer', 'finance', 'support'] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];

export const PLATFORM_ROLE_LABELS: Record<PlatformRole, string> = {
  admin: 'Administración',
  reviewer: 'Revisión',
  finance: 'Finanzas',
  support: 'Soporte',
};

/** What platform staff may do. The API checks one of these on every admin route. */
export const PLATFORM_PERMISSIONS = [
  /** List organizations and their state. */
  'organizations.view',
  /** Approve, reject or suspend organizations. */
  'organizations.review',
  /** List KYC applications (who, for which organization, status): no ID numbers or documents. */
  'applications.view',
  /** Open an application (ID number, birth date, documents) and decide on it. */
  'applications.review',
  /** See zones and the stop catalog. */
  'network.view',
  /** Create and edit stops. */
  'network.manage',
  /** Create and edit operating zones (where the platform sells). */
  'zones.manage',
  /** Find a booking by its code (support at the counter or on WhatsApp). */
  'bookings.search',
  /** Ask for taxis and motorcycles for WhatsApp customers. */
  'taxi.assist',
  /** Payments, receiving accounts, rates, settlements, payouts, refunds and invoices. */
  'finance.manage',
  /** Trip pack products. */
  'products.manage',
  /** Proposals and agreements printed for transport companies (ADR-331). */
  'proposals.manage',
  /** See and attend the emergency alerts (SOS) sent from taxi and motorcycle rides (ADR-043). */
  'safety.manage',
  /** Platform metrics. */
  'metrics.view',
  /** Read and answer the support requests people send from the help center (ADR-237). */
  'support.manage',
  /** Review offline boarding reports rejected after a trip reassignment. */
  'tickets.offline-review',
  /** Read staff credentials and vehicle stickers of any organization (ADR-092). */
  'credentials.read',
  /** Create the lines the platform runs for independent drivers (ADR-039). */
  'independents.manage',
  /** Hide or show a line's review that breaks the rules (ADR-073). */
  'reviews.moderate',
  /** Choose which required documents can be waived for a limited time, and for how long (ADR-072). */
  'kyc.configure',
  /** Find an account and block or unblock it, with a reason (ADR-078). */
  'accounts.block',
  /** Give or take away platform staff roles (ADR-147). Admins only. */
  'staff.manage',
  /** Allow or block each payment method for the platform and for each organization (ADR-103). */
  'payment-methods.manage',
  /** Edit the public landing page, its modules and the header menu (ADR-116). */
  'site.manage',
  /** Verify, resolve or discard road reports (ADR-128). */
  'roads.moderate',
  /** See the platform's goals and how close they are (ADR-307). */
  'goals.view',
  /** Create, edit and delete the platform's goals (ADR-307). */
  'goals.manage',
] as const;
export type PlatformPermission = (typeof PLATFORM_PERMISSIONS)[number];

export const PLATFORM_ROLE_DESCRIPTIONS: Record<PlatformRole, string> = {
  admin: 'Administración global de VTP. Gestiona la plataforma y asigna roles internos.',
  reviewer: 'Revisa organizaciones, solicitudes, documentación y asuntos de red.',
  finance: 'Gestiona pagos, tarifas, liquidaciones e indicadores financieros de VTP.',
  support: 'Atiende incidencias, cuentas, seguridad y soporte operativo.',
};

export const PLATFORM_ROLE_PERMISSIONS: Record<PlatformRole, readonly PlatformPermission[]> = {
  admin: PLATFORM_PERMISSIONS,
  reviewer: [
    'organizations.view',
    'organizations.review',
    'applications.view',
    'applications.review',
    'network.view',
    'network.manage',
    'bookings.search',
    'taxi.assist',
    'roads.moderate',
  ],
  finance: [
    'organizations.view',
    'network.view',
    'bookings.search',
    'finance.manage',
    'metrics.view',
    'goals.view',
  ],
  support: [
    'organizations.view',
    'applications.view',
    'network.view',
    'bookings.search',
    'taxi.assist',
    'safety.manage',
    'support.manage',
    'reviews.moderate',
    'roads.moderate',
    'accounts.block',
    'tickets.offline-review',
    'credentials.read',
  ],
};

/** Permissions only admins hold, whatever is configured (so nobody can lock everyone out). */
export const ADMIN_ONLY_PERMISSIONS: readonly PlatformPermission[] = ['staff.manage'];

/** A change from a role's default permissions, edited by admins (ADR-154). */
export interface PlatformPermissionOverride {
  role: PlatformRole;
  permission: PlatformPermission;
  granted: boolean;
}

let effective: Record<PlatformRole, ReadonlySet<PlatformPermission>> = buildEffective([]);

function buildEffective(
  overrides: readonly PlatformPermissionOverride[],
): Record<PlatformRole, ReadonlySet<PlatformPermission>> {
  const result = {} as Record<PlatformRole, ReadonlySet<PlatformPermission>>;
  for (const role of PLATFORM_ROLES) {
    const set = new Set<PlatformPermission>(PLATFORM_ROLE_PERMISSIONS[role]);
    if (role !== 'admin') {
      for (const o of overrides) {
        if (o.role !== role || ADMIN_ONLY_PERMISSIONS.includes(o.permission)) continue;
        if (o.granted) set.add(o.permission);
        else set.delete(o.permission);
      }
    }
    result[role] = set;
  }
  return result;
}

/** Replaces the edited permissions in this process (the API loads them from the database). */
export function setPlatformPermissionOverrides(
  overrides: readonly PlatformPermissionOverride[],
): void {
  effective = buildEffective(overrides);
}

/** What a role may do now: its defaults plus the admins' edits. */
export function effectivePlatformPermissions(role: PlatformRole): PlatformPermission[] {
  return PLATFORM_PERMISSIONS.filter((p) => effective[role].has(p));
}

export function platformRoleHasPermission(
  role: PlatformRole | null | undefined,
  permission: PlatformPermission,
): boolean {
  return !!role && effective[role].has(permission);
}

/** For a signed-in profile: its own list (the web process does not hold the edits). */
export function userHasPermission(
  user: { platformRole: PlatformRole | null; platformPermissions?: readonly PlatformPermission[] },
  permission: PlatformPermission,
): boolean {
  if (!user.platformRole) return false;
  return user.platformPermissions
    ? user.platformPermissions.includes(permission)
    : platformRoleHasPermission(user.platformRole, permission);
}

/** `GET /api/v1/admin/platform-roles` and the answer of `PUT …/:role` (ADR-154). */
export interface PlatformRoleSetting {
  role: PlatformRole;
  /** What the role may do now. */
  permissions: PlatformPermission[];
  /** What it may do out of the box. */
  defaults: PlatformPermission[];
  /** Admins keep everything and cannot be edited. */
  locked: boolean;
}

/** `PUT /api/v1/admin/platform-roles/:role` */
export interface SetRolePermissionsRequest {
  permissions: PlatformPermission[];
}

export const PLATFORM_PERMISSION_LABELS: Record<PlatformPermission, string> = {
  'organizations.view': 'Ver empresas',
  'organizations.review': 'Aprobar, rechazar o suspender empresas',
  'applications.view': 'Ver la lista de solicitudes KYC',
  'applications.review': 'Abrir y decidir solicitudes KYC (cédulas y documentos)',
  'network.view': 'Ver zonas y paradas',
  'network.manage': 'Crear y editar paradas',
  'zones.manage': 'Crear y editar zonas',
  'bookings.search': 'Buscar reservas por código',
  'taxi.assist': 'Pedir taxis y motos por WhatsApp',
  'finance.manage': 'Dinero: pagos, tasas, liquidaciones, reembolsos y facturas',
  'products.manage': 'Paquetes de viajes',
  'proposals.manage': 'Propuestas y acuerdos para empresas',
  'safety.manage': 'Atender emergencias (SOS)',
  'metrics.view': 'Ver métricas de la plataforma',
  'support.manage': 'Atender las solicitudes de soporte',
  'tickets.offline-review': 'Revisar abordajes offline rechazados',
  'credentials.read': 'Leer credenciales y calcomanías de cualquier empresa',
  'independents.manage': 'Crear las líneas de conductores independientes',
  'reviews.moderate': 'Ocultar o mostrar reseñas',
  'kyc.configure': 'Elegir qué documentos se pueden exonerar',
  'accounts.block': 'Buscar, ver y bloquear cuentas',
  'staff.manage': 'Gestionar usuarios y roles (solo administradores)',
  'payment-methods.manage': 'Permitir o bloquear métodos de pago',
  'site.manage': 'Editar la página pública y su menú',
  'roads.moderate': 'Verificar, resolver o descartar reportes de vías',
  'goals.view': 'Ver las metas de la plataforma',
  'goals.manage': 'Crear y editar las metas de la plataforma',
};

export interface Organization {
  id: string;
  type: OrganizationType;
  legalName: string;
  tradeName: string | null;
  /** Null means the client must show its bus/taxi/mototaxi default mark. */
  brandLogoUrl?: string | null;
  /** Venezuelan tax id, normalized as `J-12345678-9`. */
  rif: string;
  status: OrganizationStatus;
  phone: string | null;
  email: string | null;
  state: string | null;
  city: string | null;
  /** A line the platform runs for independent drivers (ADR-039). */
  operatedByPlatform: boolean;
  createdAt: string;
}

/** An organization as seen by one of its members. */
export interface OrganizationMembershipSummary {
  organization: Organization;
  role: OrganizationRole;
  permissions: OrganizationPermission[];
}

/**
 * `GET /organizations/:id/overview` — what the panel's home needs in one call (ADR-250): the
 * counts that drive the "first steps" list, the sidebar badges and the alerts. Counts only; a
 * member sees them whatever their role, the pages they link to check the permission.
 */
export interface OrganizationOverview {
  routes: { total: number; active: number; schedules: number };
  vehicles: { active: number; stopped: number };
  seatLayouts: number;
  members: number;
  drivers: number;
  pendingInvitations: number;
  /** Required documents not yet uploaded or approved (0 while the organization is active). */
  documentsMissing: number;
}

export interface OrganizationMember {
  userId: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  role: OrganizationRole;
  joinedAt: string;
  /** Joined with an access code: no e-mail, phone or password (ADR-061). */
  codeOnly: boolean;
}

export type InvitationStatus = 'pending' | 'accepted' | 'declined' | 'revoked';

export interface OrganizationInvitation {
  id: string;
  organizationId: string;
  contactKind: 'email' | 'phone';
  /** Full destination for organization admins; masked when shown to the invitee. */
  destination: string;
  role: OrganizationRole;
  status: InvitationStatus;
  expiresAt: string;
  createdAt: string;
}

/** An invitation addressed to one of the signed-in user's verified contacts. */
export interface ReceivedInvitation {
  id: string;
  organization: Pick<Organization, 'id' | 'type' | 'legalName' | 'tradeName'>;
  role: OrganizationRole;
  expiresAt: string;
}

/**
 * `POST /api/v1/admin/independent-lines` (ADR-039): a taxi or motorcycle line the platform runs
 * for independent drivers. Active at once; the admin who creates it becomes its owner.
 */
export interface CreateIndependentLineRequest {
  type: 'taxi_line' | 'moto_line';
  legalName: string;
  tradeName?: string;
  /** The platform's RIF for this line (each organization needs its own). */
  rif: string;
}

/** `GET /api/v1/admin/independent-lines`: each line with its drivers and vehicles. */
export interface IndependentLine {
  organization: Organization;
  drivers: number;
  vehicles: number;
  /** Approved independent drivers' applications still in review. */
  pendingApplications: number;
}

/** `POST /api/v1/organizations` — the creator becomes owner; status starts as `pending_review`. */
export interface CreateOrganizationRequest {
  type: OrganizationType;
  legalName: string;
  tradeName?: string;
  rif: string;
  phone?: string;
  email?: string;
  state?: string;
  city?: string;
}

/** `PATCH /api/v1/organizations/:organizationId` */
export type UpdateOrganizationRequest = Partial<Omit<CreateOrganizationRequest, 'type' | 'rif'>>;

/** `POST /api/v1/organizations/:organizationId/invitations` */
export interface CreateInvitationRequest {
  contactKind: 'email' | 'phone';
  destination: string;
  role: OrganizationRole;
}

/** `PATCH /api/v1/organizations/:organizationId/members/:userId` */
export interface UpdateMemberRoleRequest {
  role: OrganizationRole;
}

/** `POST /api/v1/admin/organizations/:organizationId/review` */
export interface ReviewOrganizationRequest {
  decision: 'approve' | 'reject' | 'suspend';
  /** Required for reject/suspend; shown to the organization owner. */
  notes?: string;
}
