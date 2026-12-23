import type { AdminRoadReport } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { RoadReportInfo } from '@/components/portal/road-report-info';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { rejectRoadReport, resolveRoadReport, verifyRoadReport } from './actions';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata: Metadata = { title: 'Estado de las vías' };

export default function AdminRoadReportsPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <RoadReports />
    </Suspense>
  );
}

/** Road reports waiting for a decision, the ones people say are over first (ADR-128). */
async function RoadReports() {
  await requirePlatformPermission('roads.moderate');
  const reports = await apiFetch<AdminRoadReport[]>('/admin/road-reports');
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Estado de las vías</PageTitle>
        <p className="text-sm text-muted-foreground">
          Reportes de carreteras, puentes, combustible y servicio. Un reporte sin verificar se
          muestra marcado como tal y nunca suspende una ruta. Los reportes vencen solos a las 48
          horas; al verificarlo vuelve a contar el plazo. Las decisiones quedan en la auditoría.
        </p>
      </div>
      {reports.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay reportes activos.</p>
      ) : null}
      {reports.map((report) => (
        <Card key={report.id}>
          <CardContent className="flex flex-col gap-4 p-6">
            <RoadReportInfo report={report} />
            {report.hasEvidence ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`/admin/road-reports/${report.id}/evidence`}
                alt={`Foto del reporte: ${report.place}`}
                className="max-h-64 w-fit rounded-md border"
              />
            ) : null}
            <p className="text-sm text-muted-foreground">
              Reportó {report.reporterName}.
              {report.moderationNote ? ` Nota: ${report.moderationNote}` : ''}
            </p>
            {report.flaggedCleared ? (
              <Badge variant="warning" className="w-fit">
                Varias personas dicen que ya pasó: revísalo primero
              </Badge>
            ) : null}
            <div className="flex flex-wrap items-end gap-2">
              {report.status === 'pending' ? (
                <ActionForm action={verifyRoadReport} hidden={{ reportId: report.id }}>
                  <SubmitButton size="sm">Verificar</SubmitButton>
                </ActionForm>
              ) : null}
              <ActionForm action={resolveRoadReport} hidden={{ reportId: report.id }}>
                <SubmitButton size="sm" variant="outline">
                  Ya se resolvió
                </SubmitButton>
              </ActionForm>
            </div>
            <ActionForm action={rejectRoadReport} hidden={{ reportId: report.id }}>
              <div className="flex flex-wrap items-end gap-2">
                <label className="flex flex-col gap-1 text-sm">
                  Motivo para descartarlo
                  <Input name="note" required minLength={3} maxLength={300} className="w-72" />
                </label>
                <SubmitButton size="sm" variant="outline">
                  Descartar
                </SubmitButton>
              </div>
            </ActionForm>
          </CardContent>
        </Card>
      ))}
    </>
  );
}
