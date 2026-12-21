import {
  ROAD_REPORT_CATEGORIES,
  ROAD_REPORT_CATEGORY_LABELS,
  ROAD_REPORT_NOTE_MAX,
  ROAD_REPORT_PLACE_MAX,
  type RoadReport,
  type RoadReportRoutes,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { RoadReportInfo } from '@/components/portal/road-report-info';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { apiFetch } from '@/lib/server/api';
import { getCatalogRoutes } from '@/lib/server/site';
import { confirmRoadReport, createRoadReport } from './actions';

export const metadata: Metadata = { title: 'Estado de las vías' };

export default function RoadReportsPage() {
  return (
    <>
      <div className="flex flex-col gap-2">
        <PageTitle>Estado de las vías</PageTitle>
        <p className="text-sm text-muted-foreground">
          Avisa de una carretera mala, un puente cerrado, falta de combustible o salidas
          suspendidas. El equipo de la plataforma lo verifica; mientras tanto se ve como «sin
          verificar» y no cambia ninguna ruta. Los pasajeros solo pueden reportar sobre una ruta en
          la que están viajando o viajaron en las últimas 48 horas (hasta 3 reportes al día); el
          personal de las empresas puede enviar hasta 5.
        </p>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">Cargando…</p>}>
        <NewReport />
      </Suspense>
      <Suspense fallback={<p className="text-muted-foreground">Cargando…</p>}>
        <ActiveReports />
      </Suspense>
    </>
  );
}

async function NewReport() {
  const { anyRoute, routes: travelled } =
    await apiFetch<RoadReportRoutes>('/me/road-reports/routes');
  // A passenger with no recent trip cannot report: say why instead of showing a form that fails.
  if (!anyRoute && travelled.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col gap-2 p-6">
          <CardTitle>Nuevo reporte</CardTitle>
          <CardDescription>
            Puedes reportar mientras viajas o hasta 48 horas después de tu viaje, con una reserva
            confirmada. Todavía no tienes un viaje así, por eso por ahora solo puedes ver los
            reportes. «Sigue así» y «Ya pasó» los responden quienes viajan por esa ruta.
          </CardDescription>
        </CardContent>
      </Card>
    );
  }
  const routes = anyRoute ? await getCatalogRoutes() : travelled;
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <CardTitle>Nuevo reporte</CardTitle>
        <ActionForm action={createRoadReport} resetOnSuccess>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm">
              ¿Qué pasa?
              <Select name="category" required defaultValue="bad_road">
                {ROAD_REPORT_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {ROAD_REPORT_CATEGORY_LABELS[category]}
                  </option>
                ))}
              </Select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              ¿Dónde?
              <Input
                name="place"
                required
                minLength={3}
                maxLength={ROAD_REPORT_PLACE_MAX}
                placeholder="Puente sobre el río Caroní, vía Upata"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1 text-sm">
            {anyRoute
              ? 'Ruta afectada (opcional: avisa a quienes viajan en ella cuando se verifique)'
              : 'Ruta en la que viajas o viajaste (últimas 48 horas)'}
            <Select
              name="routeId"
              defaultValue={anyRoute ? '' : routes[0]?.id}
              required={!anyRoute}
            >
              {anyRoute ? <option value="">Ninguna en particular</option> : null}
              {routes.map((route) => (
                <option key={route.id} value={route.id}>
                  {route.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Detalle (opcional)
            <Input name="note" maxLength={ROAD_REPORT_NOTE_MAX} />
          </label>
          <SubmitButton className="w-fit">Enviar reporte</SubmitButton>
        </ActionForm>
      </CardContent>
    </Card>
  );
}

async function ActiveReports() {
  const reports = await apiFetch<RoadReport[]>('/me/road-reports');
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Reportes activos · {reports.length}</CardTitle>
          <CardDescription>
            ¿Sigue así o ya pasó? Tu respuesta ayuda a quien revisa.
          </CardDescription>
        </div>
        {reports.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay reportes activos.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {reports.map((report) => (
              <li key={report.id} className="flex flex-col gap-3 py-4">
                <RoadReportInfo report={report} />
                <div className="flex flex-wrap gap-2">
                  {(['still_there', 'cleared'] as const).map((kind) => (
                    <ActionForm
                      key={kind}
                      action={confirmRoadReport}
                      hidden={{ reportId: report.id, kind }}
                    >
                      <SubmitButton
                        size="sm"
                        variant={report.myConfirmation === kind ? 'default' : 'outline'}
                      >
                        {kind === 'still_there' ? 'Sigue así' : 'Ya pasó'}
                      </SubmitButton>
                    </ActionForm>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
