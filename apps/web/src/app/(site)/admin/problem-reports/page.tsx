import type { Metadata } from 'next';
import {
  PROBLEM_KIND_LABELS,
  PROBLEM_REMINDER_GAP_HOURS,
  userHasPermission,
  type PlatformProblemReport,
  type ProblemReportHistoryEntry,
  type ProblemStatus,
} from '@vtp/shared-types';
import { CircleCheck, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { AutoRefresh } from '@/components/portal/auto-refresh';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { waitLabel } from '@/lib/admin-queues';
import { currentTime } from '@/lib/clock';
import { formatDateTime } from '@/lib/labels';
import { LATE_AFTER_HOURS } from '@/lib/problems';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { remindProblemReport } from '../actions';
import { LoadingBlock } from '@/components/ui/loading-block';

function ReportHistory({ history }: { history: ProblemReportHistoryEntry[] }) {
  return (
    <div className="rounded-md border bg-muted/20 p-3">
      <p className="mb-2 text-sm font-medium">Historial de acciones registradas</p>
      <ol className="flex flex-col gap-3">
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
    </div>
  );
}

export const metadata: Metadata = { title: 'Incidencias de pasajeros' };

export default function PassengerProblemReportsPage({
  searchParams,
}: PageProps<'/admin/problem-reports'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Reports searchParams={searchParams} />
    </Suspense>
  );
}

async function Reports({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const staff = await requirePlatformPermission('bookings.search');
  const canRemind = userHasPermission(staff, 'support.manage');
  const query = await searchParams;
  const status: ProblemStatus = query.status === 'resolved' ? 'resolved' : 'open';
  const fetched = await apiFetch<PlatformProblemReport[]>(
    `/admin/problem-reports?status=${status}`,
  );
  const now = currentTime();
  // Pending ones: the one waiting longest first (the answer is owed to them); answered: latest first.
  const reports =
    status === 'open'
      ? fetched.slice().sort((x, y) => Date.parse(x.createdAt) - Date.parse(y.createdAt))
      : fetched;
  const lateCount =
    status === 'open'
      ? reports.filter(
          (report) => (now - Date.parse(report.createdAt)) / 3_600_000 >= LATE_AFTER_HOURS,
        ).length
      : 0;

  return (
    <>
      <AutoRefresh seconds={30} />
      <div className="flex flex-col gap-2">
        <PageTitle>Incidencias de pasajeros</PageTitle>
        <p className="text-sm text-muted-foreground">
          Supervisión transversal de reportes recibidos por las empresas. La empresa conserva la
          responsabilidad de investigar y responder al pasajero desde su portal. Desde aquí no se
          responde por la empresa: solo se le recuerda. La vista se actualiza cada 30 segundos
          mientras la pestaña está abierta.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <TriangleAlert className="h-5 w-5 text-amber-600 dark:text-amber-400" aria-hidden />
            <div>
              <p className="text-sm text-muted-foreground">
                {status === 'open' ? 'Por responder' : 'Respondidos (vista actual)'}
              </p>
              <p className="text-2xl font-semibold">{reports.length}</p>
              {status === 'open' && reports.length > 0 ? (
                <p className="text-xs text-muted-foreground">
                  El más antiguo espera {waitLabel(reports[0]!.createdAt, now)}
                </p>
              ) : null}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <CircleCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" aria-hidden />
            <div>
              <p className="text-sm text-muted-foreground">
                {status === 'open' ? `Sin respuesta en más de ${LATE_AFTER_HOURS} h` : 'Pendientes'}
              </p>
              <p className="text-2xl font-semibold">{status === 'open' ? lateCount : '—'}</p>
              <p className="text-xs text-muted-foreground">
                {status === 'open'
                  ? 'La empresa debe responder; la plataforma supervisa.'
                  : 'Cambia a «Ver pendientes» para verlos.'}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>{status === 'open' ? 'Pendientes de respuesta' : 'Respondidos'}</CardTitle>
            <Button asChild size="sm" variant="outline">
              <Link
                href={
                  status === 'open'
                    ? '/admin/problem-reports?status=resolved'
                    : '/admin/problem-reports'
                }
              >
                {status === 'open' ? 'Ver respondidos' : 'Ver pendientes'}
              </Link>
            </Button>
          </div>
          {reports.length === 0 ? (
            <CardDescription>
              {status === 'open'
                ? 'No hay reportes pendientes.'
                : 'Todavía no hay reportes respondidos.'}
            </CardDescription>
          ) : (
            <ul className="flex flex-col divide-y">
              {reports.map((report) => (
                <li key={report.id} className="flex flex-col gap-2 py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={status === 'open' ? 'warning' : 'success'}>
                      {PROBLEM_KIND_LABELS[report.kind]}
                    </Badge>
                    <span className="font-medium">{report.organization.name}</span>
                    <span className="text-sm text-muted-foreground">
                      {report.route.name} · {report.serviceDate} · reserva {report.bookingCode}
                    </span>
                    {status === 'open' ? (
                      (now - Date.parse(report.createdAt)) / 3_600_000 >= LATE_AFTER_HOURS ? (
                        <Badge variant="destructive">
                          Atrasada · {waitLabel(report.createdAt, now)}
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          Espera {waitLabel(report.createdAt, now)}
                        </span>
                      )
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Recibido {formatDateTime(report.createdAt)}
                    {report.driverName
                      ? ` · Conductor: ${report.driverName}`
                      : ' · Sin conductor asignado'}
                    {report.vehicle ? (
                      <span>
                        {' · Unidad: '}
                        {report.vehicle.label ? `${report.vehicle.label} · ` : ''}
                        {report.vehicle.plate}
                      </span>
                    ) : (
                      ' · Sin unidad asignada'
                    )}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>
                      Estado operativo:{' '}
                      {report.tripStatus.status === 'cancelled'
                        ? 'Cancelado'
                        : report.tripStatus.arrivedAt
                          ? 'Llegó al destino'
                          : report.tripStatus.departedAt
                            ? 'En ruta'
                            : 'Sin salida registrada'}
                    </span>
                    {report.tripStatus.departedAt ? (
                      <span>Salida real: {formatDateTime(report.tripStatus.departedAt)}</span>
                    ) : null}
                    {report.tripStatus.arrivedAt ? (
                      <span>Llegada real: {formatDateTime(report.tripStatus.arrivedAt)}</span>
                    ) : null}
                    {report.tripStatus.status === 'cancelled' &&
                    report.tripStatus.cancellationReason ? (
                      <span>Motivo de cancelación: {report.tripStatus.cancellationReason}</span>
                    ) : null}
                    {report.tripStatus.delayMinutes ? (
                      <span>
                        Retraso anunciado: {report.tripStatus.delayMinutes} min
                        {report.tripStatus.delayReason ? ` · ${report.tripStatus.delayReason}` : ''}
                      </span>
                    ) : null}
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
                        El registro depende de que el conductor comparta GPS y la ruta tenga
                        coordenadas. Un desvío no demuestra conducción peligrosa; la ausencia de
                        registros tampoco confirma que el recorrido se haya completado
                        correctamente.
                      </p>
                    </div>
                  ) : null}
                  <p className="text-xs text-muted-foreground">ID del viaje: {report.tripId}</p>
                  {report.comment ? <p className="text-sm">«{report.comment}»</p> : null}
                  <ReportHistory history={report.history} />
                  {report.status === 'resolved' ? null : (
                    <div className="flex flex-wrap items-center gap-3">
                      <p className="text-sm text-muted-foreground">
                        Pendiente: la empresa debe responder desde su bandeja de incidencias.
                      </p>
                      {canRemind ? (
                        <ActionForm action={remindProblemReport} hidden={{ reportId: report.id }}>
                          <SubmitButton
                            size="sm"
                            variant="outline"
                            confirm={`Le llega un aviso por notificación y correo a quienes responden las incidencias de ${report.organization.name}. Solo se puede recordar una vez cada ${PROBLEM_REMINDER_GAP_HOURS} horas.`}
                            confirmTitle="¿Recordar a la empresa?"
                            confirmLabel="Sí, recordar"
                          >
                            Recordar a la empresa
                          </SubmitButton>
                        </ActionForm>
                      ) : null}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            Se muestran como máximo 200 reportes por estado: los pendientes, del que más espera al
            más reciente; los respondidos, del más reciente. No se exponen teléfonos ni documentos
            de pasajeros en esta vista.
          </p>
        </CardContent>
      </Card>
    </>
  );
}
