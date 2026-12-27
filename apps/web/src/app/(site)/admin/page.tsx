import {
  ADMIN_QUEUE_LATE_HOURS,
  adminQueueIsLate,
  formatMoney,
  DOCUMENT_KIND_LABELS,
  ORGANIZATION_ROLE_LABELS,
  ORGANIZATION_TYPE_LABELS,
  PLATFORM_ROLE_LABELS,
  userHasPermission,
  type PlatformPermission,
  type AdminDayFigures,
  type AdminDaySummary,
  type AdminQueue,
  type DocumentRenewalForReview,
  type DriverPhotoForReview,
  type Organization,
  type ProviderApplication,
} from '@vtp/shared-types';
import {
  Banknote,
  Building2,
  Camera,
  CheckCircle2,
  FileCheck,
  LifeBuoy,
  MapPin,
  MessageSquareWarning,
  Route,
  ShieldAlert,
  TriangleAlert,
  UserCheck,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { cn } from '@/lib/utils';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { DriverPhotoQueue } from '@/components/portal/driver-photo-queue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ADMIN_QUEUE_INFO, deltaLabel, waitLabel } from '@/lib/admin-queues';
import { formatDate } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { currentTime } from '@/lib/clock';
import { adminOverview } from '@/lib/server/admin-pending';
import { requirePlatformStaff } from '@/lib/server/session';
import { reviewDriverPhoto, reviewOrganization, reviewRenewal } from './actions';

/** Said under a list cut at the inline limit. */
function MoreNote({ shown, total }: { shown: number; total: number }) {
  return total > shown ? (
    <p className="text-sm text-muted-foreground">
      Se muestran las {shown} más antiguas de {total}; al decidir aparecen las siguientes.
    </p>
  ) : null;
}

/** One figure of the day, with how it compares with yesterday at this hour. */
function DayStat({
  label,
  value,
  today,
  yesterday,
  note,
}: {
  label: string;
  value: React.ReactNode;
  today?: number;
  yesterday?: number;
  note?: React.ReactNode;
}) {
  const delta =
    today !== undefined && yesterday !== undefined ? deltaLabel(today, yesterday) : null;
  const up = today !== undefined && yesterday !== undefined && today > yesterday;
  const down = today !== undefined && yesterday !== undefined && today < yesterday;
  return (
    <PortalStat
      label={label}
      value={value}
      note={
        <>
          {note}
          {delta ? (
            <span className={cn('block', up && 'text-success', down && 'text-muted-foreground')}>
              {delta}
            </span>
          ) : null}
        </>
      }
    />
  );
}

/** Sales of a day per currency, "US$ 120,00 · Bs. 4.500,00"; a dash when nothing was sold. */
function salesText(figures: AdminDayFigures): string {
  return figures.sales.length
    ? figures.sales.map((sale) => formatMoney(sale.amount, sale.currency)).join(' · ')
    : '—';
}

function DaySection({ day }: { day: AdminDaySummary }) {
  const usd = (figures: AdminDayFigures) =>
    Number(figures.sales.find((sale) => sale.currency === 'USD')?.amount ?? 0);
  const trips = day.trips;
  const departures = trips.scheduled + trips.inRoute + trips.arrived + trips.cancelled;
  return (
    <section aria-labelledby="day-title" className="flex flex-col gap-3">
      <h2 id="day-title" className="text-lg font-semibold">
        Hoy
      </h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <DayStat
          label="Reservas pagadas"
          value={day.today.bookings}
          today={day.today.bookings}
          yesterday={day.yesterday.bookings}
        />
        <div className="col-span-2 lg:col-span-1">
          <DayStat
            label="Ventas"
            value={<span className="text-lg">{salesText(day.today)}</span>}
            today={usd(day.today)}
            yesterday={usd(day.yesterday)}
            note="Tarifas pagadas, sin descontar reembolsos"
          />
        </div>
        <DayStat
          label="Personas nuevas"
          value={day.today.newUsers}
          today={day.today.newUsers}
          yesterday={day.yesterday.newUsers}
        />
        <DayStat
          label="Taxis pedidos"
          value={day.today.taxiRides}
          today={day.today.taxiRides}
          yesterday={day.yesterday.taxiRides}
        />
      </div>
      <Card>
        <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2 p-4 text-sm">
          <span className="font-medium">Salidas de hoy: {departures}</span>
          <span>Por salir: {trips.scheduled}</span>
          <span>En ruta: {trips.inRoute}</span>
          <span>Llegaron: {trips.arrived}</span>
          <span className={trips.cancelled ? 'text-destructive' : undefined}>
            Canceladas: {trips.cancelled}
          </span>
        </CardContent>
      </Card>
    </section>
  );
}

const QUEUE_ICONS: Record<AdminQueue['key'], LucideIcon> = {
  safety: ShieldAlert,
  refunds: Banknote,
  applications: UserCheck,
  organizations: Building2,
  renewals: FileCheck,
  photos: Camera,
  problem_reports: MessageSquareWarning,
  support: LifeBuoy,
  road_reports: Route,
  stop_proposals: MapPin,
};

/** The most the home lists inline per queue: the oldest first; deciding brings the next ones up. */
const INLINE_LIMIT = 10;

/** Pages the role may want in one tap; each shown only if the role can open it. */
const SHORTCUTS: { href: string; label: string; permission: PlatformPermission }[] = [
  { href: '/admin/bookings', label: 'Buscar reserva', permission: 'bookings.search' },
  { href: '/admin/launch', label: 'Listo para abrir', permission: 'organizations.view' },
  { href: '/admin/payments', label: 'Pagos', permission: 'finance.manage' },
  { href: '/admin/settlements', label: 'Liquidaciones', permission: 'finance.manage' },
  { href: '/admin/advances', label: 'Adelantos', permission: 'finance.manage' },
  { href: '/admin/metrics', label: 'Métricas', permission: 'metrics.view' },
  { href: '/admin/goals', label: 'Metas', permission: 'goals.view' },
  { href: '/admin/accounts', label: 'Usuarios', permission: 'accounts.block' },
];

export default async function AdminPage({ searchParams }: PageProps<'/admin'>) {
  const user = await requirePlatformStaff();
  const can = (permission: PlatformPermission) => userHasPermission(user, permission);
  const denied = (await searchParams).denied === '1';
  const overview = await adminOverview(user);
  const now = currentTime();
  const queues = overview?.queues ?? [];
  const countOf = (key: AdminQueue['key']) => queues.find((q) => q.key === key)?.count ?? 0;
  // The inline lists are read only when their queue has something (all of them if the overview
  // could not be read), so an empty day costs no list at all.
  const wants = (key: AdminQueue['key']) => (overview ? countOf(key) > 0 : true);
  const [organizations, applications, renewals, photos] = await Promise.all([
    can('organizations.view') && wants('organizations')
      ? apiFetch<Organization[]>('/admin/organizations?status=pending_review')
      : null,
    can('applications.view') && wants('applications')
      ? apiFetch<ProviderApplication[]>('/admin/applications?status=submitted')
      : null,
    can('applications.review') && wants('renewals')
      ? apiFetch<DocumentRenewalForReview[]>('/admin/document-renewals')
      : null,
    can('applications.review') && wants('photos')
      ? apiFetch<DriverPhotoForReview[]>('/admin/driver-photos')
      : null,
  ]);
  const total = queues.reduce((sum, queue) => sum + queue.count, 0);
  const late = queues.filter((queue) => adminQueueIsLate(queue, now));
  const emergencies = queues.find((queue) => queue.key === 'safety');
  // Late first, then the biggest.
  const ordered = queues
    .slice()
    .sort(
      (x, y) =>
        Number(adminQueueIsLate(y, now)) - Number(adminQueueIsLate(x, now)) || y.count - x.count,
    );
  const day = overview?.day ?? null;
  const shortcuts = SHORTCUTS.filter((shortcut) => can(shortcut.permission));
  return (
    <>
      <div className="flex flex-col gap-1">
        <PageTitle>Resumen</PageTitle>
        <p className="text-sm text-muted-foreground">
          {!overview
            ? 'No se pudo leer el estado de las colas; se muestran las listas completas.'
            : total === 0
              ? 'No hay nada pendiente en tus colas.'
              : `${total} ${total === 1 ? 'asunto espera' : 'asuntos esperan'} tu decisión${late.length ? `; ${late.length} ${late.length === 1 ? 'lleva' : 'llevan'} más tiempo del debido` : ''}.`}
          {overview ? (
            <span className="ml-1">
              Actualizado a las{' '}
              {new Intl.DateTimeFormat('es-VE', {
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
                timeZone: 'America/Caracas',
              }).format(new Date(overview.generatedAt))}
              .
            </span>
          ) : null}
        </p>
      </div>

      {emergencies && emergencies.count > 0 ? (
        <Link
          href="/admin/safety"
          className="flex items-center gap-3 rounded-xl border-2 border-destructive bg-destructive/10 p-4 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <TriangleAlert className="h-6 w-6 shrink-0 text-destructive" />
          <span>
            {emergencies.count}{' '}
            {emergencies.count === 1 ? 'emergencia abierta' : 'emergencias abiertas'}
            {emergencies.oldestAt
              ? ` · la más antigua, hace ${waitLabel(emergencies.oldestAt, now)}`
              : ''}
            . Atiéndelas primero.
          </span>
        </Link>
      ) : null}

      {day ? <DaySection day={day} /> : null}

      {ordered.length > 0 ? (
        <section aria-labelledby="queues-title" className="flex flex-col gap-3">
          <h2 id="queues-title" className="text-lg font-semibold">
            Por decidir
          </h2>
          <PortalStats>
            {ordered.map((queue) => {
              const info = ADMIN_QUEUE_INFO[queue.key];
              const isLate = adminQueueIsLate(queue, now);
              return (
                <PortalStat
                  key={queue.key}
                  href={info.href}
                  icon={QUEUE_ICONS[queue.key]}
                  tint={queue.key === 'safety' ? 'amber' : 'blue'}
                  label={info.label}
                  value={queue.count}
                  tone={isLate ? 'warning' : 'default'}
                  meter={
                    queue.count > 0 && queue.oldestAt && ADMIN_QUEUE_LATE_HOURS[queue.key] > 0
                      ? {
                          value: (now - Date.parse(queue.oldestAt)) / 3_600_000,
                          max: ADMIN_QUEUE_LATE_HOURS[queue.key],
                          label: `Espera de la más antigua frente al límite de ${ADMIN_QUEUE_LATE_HOURS[queue.key]} horas`,
                        }
                      : undefined
                  }
                  note={
                    queue.count === 0 ? (
                      'Al día'
                    ) : (
                      <>
                        La más antigua: {waitLabel(queue.oldestAt!, now)}
                        {isLate ? (
                          <Badge variant="warning" className="ml-1.5">
                            Atrasada
                          </Badge>
                        ) : null}
                      </>
                    )
                  }
                />
              );
            })}
          </PortalStats>
        </section>
      ) : null}
      {overview && queues.length > 0 && total === 0 ? (
        <Card>
          <CardContent className="flex items-center gap-3 p-6 text-sm">
            <CheckCircle2 className="h-5 w-5 text-success" />
            <span>
              Todo al día: no hay solicitudes, documentos, reembolsos ni reportes por atender.
            </span>
          </CardContent>
        </Card>
      ) : null}

      {shortcuts.length > 0 ? (
        <nav aria-label="Accesos rápidos" className="flex flex-wrap gap-2">
          {shortcuts.map((shortcut) => (
            <Button key={shortcut.href} asChild size="sm" variant="outline">
              <Link href={shortcut.href}>{shortcut.label}</Link>
            </Button>
          ))}
        </nav>
      ) : null}
      {denied ? (
        <p role="alert" className="rounded-md border border-destructive/40 px-3 py-2 text-sm">
          Tu rol ({PLATFORM_ROLE_LABELS[user.platformRole!]}) no permite abrir esa sección.
        </p>
      ) : null}
      {!can('organizations.review') && !can('applications.review') ? (
        <p className="text-sm text-muted-foreground">
          Puedes ver las colas, pero las aprobaciones las hace el equipo de revisión.
        </p>
      ) : null}

      {applications?.length ? (
        <Card id="kyc" className="scroll-mt-20">
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-col gap-1">
              <CardTitle>
                Solicitudes de conductores y personal (KYC) · {applications.length}
              </CardTitle>
              <CardDescription>
                Revisa los documentos de cada persona antes de aprobar.
              </CardDescription>
            </div>
            {applications.length === 0 ? (
              <p className="text-sm text-muted-foreground">No hay solicitudes por revisar.</p>
            ) : (
              <>
                <ul className="flex flex-col divide-y">
                  {applications.slice(0, INLINE_LIMIT).map((application) => (
                    <li
                      key={application.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                      <div>
                        <p className="font-medium">
                          {application.firstName} {application.lastName} ·{' '}
                          {ORGANIZATION_ROLE_LABELS[application.desiredRole]}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {application.organization
                            ? `${application.organization.legalName} · `
                            : 'Sin organización · '}
                          enviada{' '}
                          {application.submittedAt ? formatDate(application.submittedAt) : ''} ·{' '}
                          {application.documents.length} documentos
                        </p>
                      </div>
                      {can('applications.review') ? (
                        <Button asChild size="sm">
                          <Link href={`/admin/applications/${application.id}`} prefetch>
                            Revisar
                          </Link>
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
                <MoreNote shown={INLINE_LIMIT} total={applications.length} />
              </>
            )}
          </CardContent>
        </Card>
      ) : null}

      {renewals?.length ? (
        <Card id="renovaciones" className="scroll-mt-20">
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-col gap-1">
              <CardTitle>Documentos renovados · {renewals.length}</CardTitle>
              <CardDescription>
                Conductores aprobados que subieron una copia nueva de su licencia, certificado
                médico o póliza RCV. Al aprobarla reemplaza la anterior; con la licencia o el
                certificado vencidos no pueden conectarse.
              </CardDescription>
            </div>
            {renewals.length === 0 ? (
              <p className="text-sm text-muted-foreground">No hay documentos por revisar.</p>
            ) : (
              <ul className="flex flex-col divide-y">
                {renewals.map((renewal) => (
                  <li key={renewal.id} className="flex flex-col gap-3 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">
                        {renewal.firstName} {renewal.lastName}
                      </p>
                      <Badge variant="outline">{DOCUMENT_KIND_LABELS[renewal.kind]}</Badge>
                      <span className="text-sm text-muted-foreground">
                        vence el {formatDate(`${renewal.expiresOn}T12:00:00Z`)}
                        {renewal.currentExpiresOn
                          ? ` (la actual: ${formatDate(`${renewal.currentExpiresOn}T12:00:00Z`)})`
                          : ''}{' '}
                        · subida {formatDate(renewal.uploadedAt)}
                      </span>
                      <a
                        href={`/admin/renewals/${renewal.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sm underline"
                      >
                        Ver archivo
                      </a>
                    </div>
                    <ActionForm action={reviewRenewal} hidden={{ renewalId: renewal.id }}>
                      <div className="flex flex-wrap gap-2">
                        <Input
                          name="reason"
                          maxLength={500}
                          minLength={3}
                          placeholder="Motivo (obligatorio para rechazar)"
                          className="max-w-sm"
                        />
                        <SubmitButton name="decision" value="accept" size="sm">
                          Aprobar
                        </SubmitButton>
                        <SubmitButton
                          confirm="Se rechaza la renovación y la persona recibe el motivo que escribiste. Tendrá que enviarla de nuevo."
                          confirmTitle="¿Rechazar la renovación?"
                          confirmLabel="Sí, rechazar"
                          name="decision"
                          value="reject"
                          size="sm"
                          variant="outline"
                        >
                          Rechazar
                        </SubmitButton>
                      </div>
                    </ActionForm>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : null}

      {photos?.length ? (
        <div id="fotos" className="scroll-mt-20">
          <DriverPhotoQueue
            photos={photos}
            photoHref={(id) => `/admin/driver-photos/${id}`}
            action={reviewDriverPhoto}
          />
        </div>
      ) : null}

      {organizations?.length ? (
        <Card id="organizaciones" className="scroll-mt-20">
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-col gap-1">
              <CardTitle>Organizaciones en revisión · {organizations.length}</CardTitle>
              <CardDescription>
                Verifica el RIF y los datos de contacto. Para rechazar indica el motivo.
              </CardDescription>
            </div>
            {organizations.length === 0 ? (
              <p className="text-sm text-muted-foreground">No hay organizaciones por revisar.</p>
            ) : (
              <>
                <ul className="flex flex-col divide-y">
                  {organizations.slice(0, INLINE_LIMIT).map((organization) => (
                    <li key={organization.id} className="flex flex-col gap-3 py-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{organization.legalName}</p>
                        <Badge variant="outline">
                          {ORGANIZATION_TYPE_LABELS[organization.type]}
                        </Badge>
                        <span className="text-sm text-muted-foreground">
                          {[
                            `RIF ${organization.rif}`,
                            [organization.city, organization.state].filter(Boolean).join(', '),
                            `registrada ${formatDate(organization.createdAt)}`,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </div>
                      <Link
                        href={`/admin/organizations/${organization.id}/documents`}
                        className="text-sm underline"
                      >
                        Ver documentos
                      </Link>
                      {can('organizations.review') ? (
                        <ActionForm
                          action={reviewOrganization}
                          hidden={{ organizationId: organization.id }}
                        >
                          <div className="flex flex-wrap gap-2">
                            <Input
                              name="notes"
                              maxLength={1000}
                              placeholder="Motivo (obligatorio para rechazar)"
                              className="max-w-sm"
                            />
                            <SubmitButton
                              confirm="La empresa queda aprobada y puede empezar a operar en la plataforma."
                              confirmTitle="¿Aprobar la empresa?"
                              confirmLabel="Sí, aprobar"
                              name="decision"
                              value="approve"
                              size="sm"
                            >
                              Aprobar
                            </SubmitButton>
                            <SubmitButton
                              confirm="Se rechaza la solicitud de esta empresa y se le avisa con tu nota."
                              confirmTitle="¿Rechazar la empresa?"
                              confirmLabel="Sí, rechazar"
                              name="decision"
                              value="reject"
                              size="sm"
                              variant="outline"
                            >
                              Rechazar
                            </SubmitButton>
                          </div>
                        </ActionForm>
                      ) : null}
                    </li>
                  ))}
                </ul>
                <MoreNote shown={INLINE_LIMIT} total={organizations.length} />
              </>
            )}
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
