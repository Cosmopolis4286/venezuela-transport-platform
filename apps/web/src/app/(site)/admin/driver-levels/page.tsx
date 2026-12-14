import {
  DRIVER_LEVEL_BENEFITS_MAX,
  DRIVER_LEVEL_NAME_MAX,
  MAX_DRIVER_LEVELS,
  MAX_PAYMENT_GRACE_DAYS,
  type AdminDriverLevelRow,
  type DriverLevelsConfig,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { saveDriverLevels } from './actions';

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
          plataforma más allá de la prórroga, baja al primer nivel hasta que pague. Ordena los
          niveles de menor a mayor; deja el nombre vacío para quitar uno.
        </p>
      </div>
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
                <input type="checkbox" name="financingEnabled" defaultChecked={financing} />
                Activar financiamiento para conductores
              </label>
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
                    <label className="flex min-w-48 flex-1 flex-col gap-1">
                      Para qué sirve
                      <Input
                        name={`benefits:${i}`}
                        maxLength={DRIVER_LEVEL_BENEFITS_MAX}
                        defaultValue={level?.benefits ?? ''}
                      />
                    </label>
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
            <SubmitButton>Guardar niveles</SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Conductores</CardTitle>
          {drivers.length === 0 ? (
            <CardDescription>Aún no hay conductores independientes.</CardDescription>
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table w-full text-left text-sm">
                <thead>
                  <tr className="text-muted-foreground">
                    <th className="py-2 pr-4">Conductor</th>
                    <th className="pr-4">Nivel</th>
                    <th className="pr-4">Viajes</th>
                    <th className="pr-4">Meses</th>
                    <th className="pr-4">Calificación</th>
                    <th className="pr-4">Pagos</th>
                    {financing && <th>Financiamiento</th>}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {drivers.map((d) => (
                    <tr key={d.userId}>
                      <td className="py-2 pr-4">{d.name}</td>
                      <td className="pr-4">{d.level ?? '—'}</td>
                      <td className="pr-4">{d.metrics.trips}</td>
                      <td className="pr-4">{d.metrics.months}</td>
                      <td className="pr-4">
                        {d.metrics.rating.average?.toLocaleString('es-VE') ?? '—'} (
                        {d.metrics.rating.count})
                      </td>
                      <td className="pr-4">{d.metrics.lateOnPayments ? 'Atrasado' : 'Al día'}</td>
                      {financing && <td>{d.financingEligible ? 'Sí' : 'No'}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}
