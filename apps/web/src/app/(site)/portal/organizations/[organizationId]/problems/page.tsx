import {
  PROBLEM_KINDS,
  PROBLEM_KIND_LABELS,
  type ProblemKind,
  type ProblemReport,
  type ProblemReportHistoryEntry,
  type ProblemStatus,
} from '@vtp/shared-types';
import { CircleCheck, Clock, Hourglass, MessageCircle, Phone, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { QuickReplies } from '@/components/portal/quick-replies';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import { formatDate, formatDateTime } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import {
  REPLY_TEMPLATES,
  agoLabel,
  averageResponseHours,
  countByKind,
  durationLabel,
  isLate,
  sortReports,
  waitedHours,
  whatsappNumber,
} from '@/lib/problems';
import { resolveProblem } from './actions';
import { LoadingBlock } from '@/components/ui/loading-block';

function ReportHistory({ history }: { history: ProblemReportHistoryEntry[] }) {
  return (
    <details className="rounded-md border bg-muted/20 p-3">
      <summary className="cursor-pointer text-sm font-medium">
        Historial de acciones registradas ({history.length})
      </summary>
      <ol className="mt-2 flex flex-col gap-3">
        {history.map((entry, index) => (
          <li key={`${entry.action}-${entry.occurredAt}-${index}`} className="text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">
                {entry.action === 'created'
                  ? 'Reporte recibido'
                  : entry.action === 'reopened'
                    ? 'El pasajero contestó'
                    : 'Empresa respondió y cerró'}
              </span>
              <span className="text-xs text-muted-foreground">
                {formatDateTime(entry.occurredAt)}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Responsable: {entry.actorName ?? 'No disponible en el registro histórico'}
              {' · Estado: '}
              {entry.previousStatus ?? '—'}
              {' → '}
              {entry.newStatus}
            </p>
            {entry.details ? <p className="mt-1">Respuesta registrada: {entry.details}</p> : null}
          </li>
        ))}
      </ol>
    </details>
  );
}

export default function ProblemsPage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]/problems'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Problems params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Problems({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { organizationId } = await params;
  const { organization, permissions } = await requireOrganizationPermission(
    organizationId,
    'bookings.view',
  );
  const { status: rawStatus, kind: rawKind } = await searchParams;
  const status: ProblemStatus = rawStatus === 'resolved' ? 'resolved' : 'open';
  const kind: ProblemKind | '' = PROBLEM_KINDS.find((k) => k === rawKind) ?? '';
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const now = new Date();
  // Both lists: the counts of the two tabs and the average answer time need them.
  const [openReports, resolvedReports] = await Promise.all([
    apiFetch<ProblemReport[]>(`${base}/problem-reports?status=open`),
    apiFetch<ProblemReport[]>(`${base}/problem-reports?status=resolved`),
  ]);
  const canAnswer = permissions.includes('operations.dispatch');
  const shown = status === 'open' ? openReports : resolvedReports;
  const counts = countByKind(shown);
  const reports = sortReports(
    shown.filter((r) => !kind || r.kind === kind),
    status,
  );
  const late = openReports.filter((r) => isLate(r, now)).length;
  const oldest = sortReports(openReports, 'open')[0];
  const average = averageResponseHours(resolvedReports, now);
  const pageHref = `/portal/organizations/${organization.id}/problems`;
  const hrefFor = (next: { status?: ProblemStatus; kind?: string }) => {
    const query = new URLSearchParams();
    const nextStatus = next.status ?? status;
    if (nextStatus === 'resolved') query.set('status', 'resolved');
    const nextKind = next.kind === undefined ? kind : next.kind;
    if (nextKind) query.set('kind', nextKind);
    const text = query.toString();
    return text ? `${pageHref}?${text}` : pageHref;
  };

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/portal/organizations/${organization.id}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {organization.tradeName ?? organization.legalName}
        </Link>
        <PageTitle>Incidencias</PageTitle>
        <p className="text-sm text-muted-foreground">
          Lo que los pasajeros cuentan de sus viajes: cobros de más, rutas incompletas, salidas que
          no ocurrieron. Tu respuesta la ven en su reserva. VTP cuenta cuántos tiene cada empresa.
        </p>
      </div>
      <PortalStats>
        <PortalStat
          icon={TriangleAlert}
          tint="amber"
          label="Por responder"
          value={openReports.length}
          note={late > 0 ? `${late} con 2 días o más` : undefined}
          tone={late > 0 ? 'warning' : undefined}
        />
        <PortalStat
          icon={CircleCheck}
          tint="green"
          label="Respondidos"
          value={resolvedReports.length}
        />
        <PortalStat
          icon={Hourglass}
          tint="blue"
          label="Espera más larga"
          value={oldest ? agoLabel(oldest.createdAt, now).replace('hace ', '') : '—'}
          note={oldest ? PROBLEM_KIND_LABELS[oldest.kind] : 'Nada pendiente'}
        />
        <PortalStat
          icon={Clock}
          tint="teal"
          label="Tiempo de respuesta"
          value={average === null ? '—' : durationLabel(average)}
          note={average === null ? 'Aún sin respuestas' : 'en promedio'}
        />
      </PortalStats>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Estado">
            {(
              [
                ['open', 'Por responder', openReports.length],
                ['resolved', 'Respondidos', resolvedReports.length],
              ] as const
            ).map(([value, label, count]) => (
              <Link
                key={value}
                role="tab"
                aria-selected={status === value}
                href={hrefFor({ status: value, kind: '' })}
                className={
                  'rounded-full border px-4 py-1.5 text-sm hover:bg-muted ' +
                  (status === value ? 'border-primary bg-primary/10 font-medium' : '')
                }
              >
                {label} <span className="tabular-nums">({count})</span>
              </Link>
            ))}
          </div>
          {shown.length > 0 ? (
            <nav aria-label="Filtrar por tipo" className="flex flex-wrap gap-2">
              {(
                [
                  ['', 'Todos', shown.length],
                  ...PROBLEM_KINDS.filter((k) => counts[k]).map(
                    (k) => [k, PROBLEM_KIND_LABELS[k], counts[k] ?? 0] as const,
                  ),
                ] as readonly (readonly [string, string, number])[]
              ).map(([value, label, count]) => (
                <Link
                  key={value}
                  href={hrefFor({ kind: value })}
                  aria-current={kind === value ? 'true' : undefined}
                  className={
                    'rounded-full border px-3 py-1 text-sm hover:bg-muted ' +
                    (kind === value ? 'border-primary bg-primary/10 font-medium' : '')
                  }
                >
                  {label} <span className="tabular-nums">({count})</span>
                </Link>
              ))}
            </nav>
          ) : null}
          {reports.length === 0 ? (
            <div className="flex flex-col gap-2 rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
              <p>
                {kind
                  ? 'Ninguna incidencia de ese tipo.'
                  : status === 'open'
                    ? 'No hay problemas por responder. ¡Todo al día!'
                    : 'Todavía no respondes ninguno.'}
              </p>
              {kind ? (
                <Link
                  href={hrefFor({ kind: '' })}
                  className="w-fit font-medium text-foreground underline"
                >
                  Ver todos los tipos
                </Link>
              ) : status === 'open' && resolvedReports.length > 0 ? (
                <Link
                  href={hrefFor({ status: 'resolved' })}
                  className="w-fit font-medium text-foreground underline"
                >
                  Ver los respondidos
                </Link>
              ) : null}
            </div>
          ) : (
            <ul className="flex flex-col divide-y">
              {reports.map((report) => (
                <li key={report.id} className="flex flex-col gap-2 py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={status === 'open' ? 'warning' : 'success'}>
                      {PROBLEM_KIND_LABELS[report.kind]}
                    </Badge>
                    <span className="font-medium">{report.route.name}</span>
                    {isLate(report, now) ? <Badge variant="destructive">Atrasada</Badge> : null}
                    <span className="text-sm text-muted-foreground">
                      {report.status === 'open'
                        ? `Reportado ${agoLabel(report.createdAt, now)}`
                        : `Respondido ${agoLabel(report.resolvedAt ?? report.createdAt, now)} · en ${durationLabel(waitedHours(report, now))}`}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Viaje del {formatDate(`${report.serviceDate}T12:00:00Z`)} · reserva{' '}
                    <span className="font-mono text-xs">{report.bookingCode}</span>
                    {report.driverName ? ` · conductor ${report.driverName}` : ''}
                    {' · '}
                    <Link
                      href={`/portal/organizations/${organization.id}/trips?date=${report.serviceDate}`}
                      className="font-medium text-foreground underline"
                    >
                      Ver las salidas de ese día
                    </Link>
                  </p>
                  {report.kind === 'unsafe_driving' ? (
                    <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
                      <p className="font-medium">Contraste con el seguimiento GPS</p>
                      {report.routeDeviation ? (
                        <>
                          <p>
                            {report.routeDeviation.episodes}{' '}
                            {report.routeDeviation.episodes === 1
                              ? 'episodio de desvío registrado'
                              : 'episodios de desvío registrados'}
                            {' · '}máxima distancia: {report.routeDeviation.maxMeters} m
                          </p>
                          {report.routeDeviation.latest ? (
                            <p className="mt-1 text-xs text-muted-foreground">
                              Episodio más reciente:{' '}
                              {formatDateTime(report.routeDeviation.latest.startedAt)}
                              {' · '}último registro:{' '}
                              {formatDateTime(report.routeDeviation.latest.lastSeenAt)}
                              {report.routeDeviation.latest.endedAt ? (
                                <span>
                                  {' · volvió a la ruta: '}
                                  {formatDateTime(report.routeDeviation.latest.endedAt)}
                                </span>
                              ) : (
                                ' · sin regreso registrado'
                              )}
                            </p>
                          ) : null}
                        </>
                      ) : (
                        <p>No hay episodios de desvío registrados para este viaje.</p>
                      )}
                      <p className="mt-2 text-xs text-muted-foreground">
                        El GPS solo aporta contexto cuando el conductor comparte ubicación y la ruta
                        tiene coordenadas. Un desvío no demuestra conducción peligrosa y no genera
                        sanciones automáticas.
                      </p>
                    </div>
                  ) : null}
                  {report.comment ? <p className="text-sm">«{report.comment}»</p> : null}
                  {report.contactPhone ? (
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                      <span>Contacto: {report.contactPhone}</span>
                      <a
                        href={`tel:${report.contactPhone.replace(/[^\d+]/g, '')}`}
                        className="inline-flex items-center gap-1 font-medium text-foreground underline"
                      >
                        <Phone aria-hidden className="h-3.5 w-3.5" />
                        Llamar
                      </a>
                      {whatsappNumber(report.contactPhone) ? (
                        <a
                          href={`https://wa.me/${whatsappNumber(report.contactPhone)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-foreground underline"
                        >
                          <MessageCircle aria-hidden className="h-3.5 w-3.5" />
                          WhatsApp
                        </a>
                      ) : null}
                    </p>
                  ) : null}
                  {report.messages.length > 0 ? (
                    <ol aria-label="Conversación con el pasajero" className="flex flex-col gap-2">
                      {report.messages.map((message, index) => (
                        <li
                          key={`${message.createdAt}-${index}`}
                          className={
                            message.fromCompany
                              ? 'rounded-md border border-success/30 bg-success/5 p-3 text-sm'
                              : 'rounded-md border bg-muted/40 p-3 text-sm'
                          }
                        >
                          <span className="font-medium">
                            {message.fromCompany ? 'Tu respuesta:' : 'El pasajero contestó:'}
                          </span>{' '}
                          {message.body}
                        </li>
                      ))}
                    </ol>
                  ) : null}
                  <ReportHistory history={report.history} />
                  {report.status === 'resolved' ? null : canAnswer ? (
                    <ActionForm
                      action={resolveProblem}
                      hidden={{ organizationId: organization.id, reportId: report.id }}
                    >
                      <QuickReplies
                        targetId={`reply-${report.id}`}
                        options={REPLY_TEMPLATES[report.kind]}
                      />
                      <div className="flex flex-wrap items-end gap-2">
                        <Textarea
                          id={`reply-${report.id}`}
                          name="resolution"
                          required
                          minLength={3}
                          maxLength={500}
                          rows={2}
                          className="max-w-lg"
                          placeholder="Qué hiciste o qué le respondes (lo ve el pasajero)"
                          aria-label="Respuesta al pasajero"
                        />
                        <SubmitButton size="sm">Responder y cerrar</SubmitButton>
                      </div>
                    </ActionForm>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Tu rol no permite responder: pídeselo a un despachador.
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
