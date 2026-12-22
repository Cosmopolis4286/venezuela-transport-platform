import {
  PROBLEM_KIND_LABELS,
  type OrganizationMembershipSummary,
  type ProblemReport,
  type ProblemReportHistoryEntry,
  type ProblemStatus,
} from '@vtp/shared-types';
import { CircleCheck, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import { formatDate, formatDateTime } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { resolveProblem } from './actions';

function ReportHistory({ history }: { history: ProblemReportHistoryEntry[] }) {
  return (
    <div className="rounded-md border bg-muted/20 p-3">
      <p className="mb-2 text-sm font-medium">Historial de acciones registradas</p>
      <ol className="flex flex-col gap-3">
        {history.map((entry, index) => (
          <li key={`${entry.action}-${entry.occurredAt}-${index}`} className="text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">
                {entry.action === 'created' ? 'Reporte recibido' : 'Empresa respondió y cerró'}
              </span>
              <span className="text-xs text-muted-foreground">
                {formatDateTime(entry.occurredAt)}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Responsable: {entry.actorName ?? 'No disponible en el registro histórico'}
              {' · Estado: '}{entry.previousStatus ?? '—'}{' → '}{entry.newStatus}
            </p>
            {entry.details ? <p className="mt-1">Respuesta registrada: {entry.details}</p> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function ProblemsPage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]/problems'>) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Cargando…</p>}>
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
  const { permissions } = await requireOrganizationPermission(organizationId, 'bookings.view');
  const { status: rawStatus } = await searchParams;
  const status: ProblemStatus = rawStatus === 'resolved' ? 'resolved' : 'open';
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const [{ organization }, reports] = await Promise.all([
    apiFetch<OrganizationMembershipSummary>(base),
    apiFetch<ProblemReport[]>(`${base}/problem-reports?status=${status}`),
  ]);
  const canAnswer = permissions.includes('operations.dispatch');

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/portal/organizations/${organization.id}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {organization.tradeName ?? organization.legalName}
        </Link>
        <PageTitle>Problemas reportados</PageTitle>
        <p className="text-sm text-muted-foreground">
          Lo que los pasajeros cuentan de sus viajes: cobros de más, rutas incompletas, salidas que
          no ocurrieron. Tu respuesta la ven en su reserva. VTP cuenta cuántos tiene cada empresa.
        </p>
      </div>
      <PortalStats>
        <PortalStat
          icon={status === 'open' ? TriangleAlert : CircleCheck}
          tint={status === 'open' ? 'amber' : 'green'}
          label={status === 'open' ? 'Por responder' : 'Respondidos'}
          value={reports.length}
        />
      </PortalStats>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>{status === 'open' ? 'Por responder' : 'Respondidos'}</CardTitle>
            <Button asChild size="sm" variant="outline">
              <Link
                href={`/portal/organizations/${organization.id}/problems${
                  status === 'open' ? '?status=resolved' : ''
                }`}
              >
                {status === 'open' ? 'Ver respondidos' : 'Ver por responder'}
              </Link>
            </Button>
          </div>
          {reports.length === 0 ? (
            <CardDescription>
              {status === 'open'
                ? 'No hay problemas por responder.'
                : 'Todavía no respondes ninguno.'}
            </CardDescription>
          ) : (
            <ul className="flex flex-col divide-y">
              {reports.map((report) => (
                <li key={report.id} className="flex flex-col gap-2 py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={status === 'open' ? 'warning' : 'success'}>
                      {PROBLEM_KIND_LABELS[report.kind]}
                    </Badge>
                    <span className="font-medium">{report.route.name}</span>
                    <span className="text-sm text-muted-foreground">
                      {formatDate(`${report.serviceDate}T12:00:00Z`)} · reserva {report.bookingCode}
                      {report.driverName ? ` · conductor ${report.driverName}` : ''}
                    </span>
                  </div>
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
                    <p className="text-sm text-muted-foreground">Contacto: {report.contactPhone}</p>
                  ) : null}
                  <ReportHistory history={report.history} />
                  {report.status === 'resolved' ? (
                    <p className="text-sm text-muted-foreground">
                      Respuesta ({formatDate(report.resolvedAt!)}): {report.resolution}
                    </p>
                  ) : canAnswer ? (
                    <ActionForm
                      action={resolveProblem}
                      hidden={{ organizationId: organization.id, reportId: report.id }}
                    >
                      <div className="flex flex-wrap items-end gap-2">
                        <Textarea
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
