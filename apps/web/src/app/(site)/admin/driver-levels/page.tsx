import {
  DRIVER_LEVEL_BENEFITS_MAX,
  DRIVER_LEVEL_NAME_MAX,
  MAX_ADVANCE_LIMIT,
  MAX_ADVANCE_WEEKLY_PERCENT,
  MAX_LEVEL_COMMISSION_DISCOUNT,
  MAX_DRIVER_LEVELS,
  MAX_PAYMENT_GRACE_DAYS,
  type AdminDriverLevelRow,
  type DriverLevelsConfig,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { DataTable } from '@/components/ui/data-table';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { saveDriverLevels } from './actions';

const HELD_LABELS = {
  suspended: 'Pausado por calificaciones',
  late: 'Pagos atrasados',
  documents: 'Documentos vencidos',
} as const;

export const metadata: Metadata = { title: 'Niveles de conductores' };

/**
 * Levels of the independent drivers (ADR-075): the ladder, the payment rule and the financing
 * switch. With financing off, nothing about it is drawn here.
 */
export default async function DriverLevelsPage() {
  await requirePlatformPermission('independents.manage');
  const [{ settings, levels }, drivers] = await Promise.all([
    apiFetch<DriverLevelsConfig>('/admin/driver-levels'),
    apiFetch<AdminDriverLevelRow[]>('/admin/driver-levels/drivers'),
  ]);
  const financing = settings.financingEnabled;
  const late = drivers.filter((driver) => driver.held === 'late').length;
  const withDocuments = drivers.filter((driver) => driver.held === 'documents').length;
  const rows = Math.min(MAX_DRIVER_LEVELS, levels.length + 2);
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Niveles de conductores</PageTitle>
        <p className="text-sm text-muted-foreground">
          Solo para conductores independientes de la línea de la plataforma. Cada conductor queda en
          el nivel más alto cuyos requisitos cumple (viajes, meses y calificación). Si debe a la
          plataforma más allá de la prórroga, o tiene la licencia o el certificado médico vencidos,
          baja al primer nivel hasta que se ponga al día. Cada nivel puede dar un descuento en la
          comisión que se aplica solo a sus viajes. Ordena los niveles de menor a mayor; deja el
          nombre vacío para quitar uno.
        </p>
      </div>
      <PortalStats>
        <PortalStat label="Conductores" value={drivers.length} />
        <PortalStat
          label="Con documentos vencidos"
          value={withDocuments}
          tone={withDocuments ? 'warning' : 'default'}
          note={withDocuments ? 'Bajan al primer nivel hasta que renueven' : undefined}
        />
        <PortalStat
          label="Con pagos atrasados"
          value={late}
          tone={late ? 'warning' : 'default'}
          note={late ? 'Bajan al primer nivel hasta que paguen' : undefined}
        />
        {levels.map((level) => (
          <PortalStat
            key={level.id}
            label={level.name}
            value={drivers.filter((driver) => driver.level === level.name).length}
          />
        ))}
      </PortalStats>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Escalera y reglas</CardTitle>
          <ActionForm action={saveDriverLevels}>
            <div className="flex flex-col gap-3 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="punctualPayments"
                  defaultChecked={settings.punctualPayments}
                />
                Exigir estar al día con los pagos a la plataforma
              </label>
              <label className="flex items-center gap-2">
                Prórroga
                <Input
                  name="paymentGraceDays"
                  type="number"
                  min={0}
                  max={MAX_PAYMENT_GRACE_DAYS}
                  defaultValue={settings.paymentGraceDays}
                  className="w-20"
                />
                días antes de contar el atraso
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="documentsUpToDate"
                  defaultChecked={settings.documentsUpToDate}
                />
                Exigir licencia y certificado médico vigentes
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" name="financingEnabled" defaultChecked={financing} />
                Activar financiamiento para conductores
              </label>
              {financing && (
                <label className="flex items-center gap-2">
                  Adelantos: se retiene
                  <Input
                    name="advanceWeeklyPercent"
                    type="number"
                    min={1}
                    max={MAX_ADVANCE_WEEKLY_PERCENT}
                    defaultValue={settings.advanceWeeklyPercent}
                    className="w-20"
                  />
                  % de cada pago semanal hasta devolver el adelanto
                </label>
              )}
              {!financing && (
                <CardDescription>
                  Desactivado: no se muestra nada de financiamiento a conductores ni aquí.
                </CardDescription>
              )}
            </div>
            <div className="flex flex-col divide-y">
              {Array.from({ length: rows }, (_, i) => {
                const level = levels[i];
                return (
                  <div key={i} className="flex flex-wrap items-end gap-3 py-3 text-sm">
                    <input type="hidden" name={`id:${i}`} defaultValue={level?.id ?? ''} />
                    <label className="flex flex-col gap-1">
                      Nivel {i + 1}
                      <Input
                        name={`name:${i}`}
                        maxLength={DRIVER_LEVEL_NAME_MAX}
                        defaultValue={level?.name ?? ''}
                        className="w-40"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      Viajes
                      <Input
                        name={`minTrips:${i}`}
                        type="number"
                        min={0}
                        defaultValue={level?.minTrips ?? 0}
                        className="w-24"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      Meses
                      <Input
                        name={`minMonths:${i}`}
                        type="number"
                        min={0}
                        defaultValue={level?.minMonths ?? 0}
                        className="w-20"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      Calificación mín.
                      <Input
                        name={`minRating:${i}`}
                        type="number"
                        step="0.1"
                        min={1}
                        max={5}
                        defaultValue={level?.minRating ?? ''}
                        className="w-24"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      Calificaciones
                      <Input
                        name={`minRatedTrips:${i}`}
                        type="number"
                        min={0}
                        defaultValue={level?.minRatedTrips ?? 0}
                        className="w-24"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      Descuento (puntos)
                      <Input
                        name={`commissionDiscount:${i}`}
                        type="number"
                        step="0.25"
                        min={0}
                        max={MAX_LEVEL_COMMISSION_DISCOUNT}
                        defaultValue={level?.commissionDiscount ?? '0.00'}
                        className="w-28"
                      />
                    </label>
                    <label className="flex min-w-48 flex-1 flex-col gap-1">
                      Para qué sirve
                      <Input
                        name={`benefits:${i}`}
                        maxLength={DRIVER_LEVEL_BENEFITS_MAX}
                        defaultValue={level?.benefits ?? ''}
                      />
                    </label>
                    {financing && (
                      <label className="flex flex-col gap-1">
                        Límite de adelanto (USD)
                        <Input
                          name={`advanceLimit:${i}`}
                          type="number"
                          step="1"
                          min={0}
                          max={MAX_ADVANCE_LIMIT}
                          defaultValue={level?.advanceLimit ?? '0.00'}
                          className="w-28"
                        />
                      </label>
                    )}
                    {financing && (
                      <label className="flex items-center gap-2 pb-2">
                        <input
                          type="checkbox"
                          name={`financing:${i}`}
                          defaultChecked={level?.financing === true}
                        />
                        Financiamiento
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
            <SubmitButton
              confirm="Los conductores se reubican de inmediato en el nivel más alto cuyos requisitos cumplen con estas reglas. Quitar un nivel (nombre vacío) mueve a sus conductores al anterior."
              confirmTitle="¿Guardar los niveles?"
              confirmLabel="Sí, guardar"
            >
              Guardar niveles
            </SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Conductores</CardTitle>
          {drivers.length === 0 ? (
            <CardDescription>Aún no hay conductores independientes.</CardDescription>
          ) : (
            <DataTable
              caption="Conductores independientes y su nivel"
              rows={drivers}
              rowKey={(d) => d.userId}
              columns={[
                { key: 'name', header: 'Conductor', primary: true, cell: (d) => d.name },
                { key: 'level', header: 'Nivel', cell: (d) => d.level ?? '—' },
                { key: 'trips', header: 'Viajes', align: 'right', cell: (d) => d.metrics.trips },
                { key: 'months', header: 'Meses', align: 'right', cell: (d) => d.metrics.months },
                {
                  key: 'rating',
                  header: 'Calificación',
                  cell: (d) =>
                    `${d.metrics.rating.average?.toLocaleString('es-VE') ?? '—'} (${d.metrics.rating.count})`,
                },
                {
                  key: 'payments',
                  header: 'Pagos',
                  cell: (d) => (
                    <Badge variant={d.metrics.lateOnPayments ? 'warning' : 'success'}>
                      {d.metrics.lateOnPayments ? 'Atrasado' : 'Al día'}
                    </Badge>
                  ),
                },
                {
                  key: 'held',
                  header: 'Retenido',
                  cell: (d) =>
                    d.held ? <Badge variant="warning">{HELD_LABELS[d.held]}</Badge> : '—',
                },
                ...(financing
                  ? [
                      {
                        key: 'financing',
                        header: 'Financiamiento',
                        cell: (d: (typeof drivers)[number]) => (d.financingEligible ? 'Sí' : 'No'),
                      },
                    ]
                  : []),
              ]}
            />
          )}
        </CardContent>
      </Card>
    </>
  );
}
