import {
  DRIVER_RATING_MIN_COUNT,
  DRIVER_RATING_SUSPEND_BELOW,
  DRIVER_RATING_WINDOW,
  localPhone,
  type DriverSuspension,
  type IndependentLine,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { formatDate } from '@/lib/labels';
import { createIndependentLine, liftDriverSuspension } from './actions';

export const metadata: Metadata = { title: 'Conductores independientes' };

/**
 * The lines the platform runs for taxi and motorcycle drivers who belong to no line (ADR-039).
 * Each line is managed from the portal like any other; this page creates them and shows totals.
 */
export default async function IndependentsPage() {
  await requirePlatformPermission('independents.manage');
  const [lines, suspensions] = await Promise.all([
    apiFetch<IndependentLine[]>('/admin/independent-lines'),
    apiFetch<DriverSuspension[]>('/admin/driver-suspensions'),
  ]);
  const active = suspensions.filter((s) => !s.liftedAt);
  // Open ones first (the work), then the lifted ones as history, latest 10.
  const lifted = suspensions.filter((s) => s.liftedAt).slice(0, 10);
  const shownSuspensions = [...active, ...lifted];
  const sum = (pick: (line: IndependentLine) => number) =>
    lines.reduce((total, line) => total + pick(line), 0);
  const pendingKyc = sum((line) => line.pendingApplications);
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Conductores independientes</PageTitle>
        <p className="text-sm text-muted-foreground">
          Los taxistas y mototaxistas que trabajan por su cuenta «conducen con VTP», como en las
          apps de viajes: en la app de transportistas eligen carro o moto, envían su KYC con su
          propio vehículo y, al aprobarlo, entran solos a la línea de VTP de ese vehículo. Nunca ven
          una «línea» ni eligen empresa; los pasajeros ven el nombre comercial (VTP). Hay una línea
          por tipo de vehículo, y cada una se administra desde el portal: tarifas por tramo,
          terminales, despacho, equipo y liquidación.
        </p>
      </div>

      <PortalStats>
        <PortalStat label="Conductores" value={sum((line) => line.drivers)} />
        <PortalStat label="Vehículos activos" value={sum((line) => line.vehicles)} />
        <PortalStat
          label="Solicitudes KYC en revisión"
          value={pendingKyc}
          tone={pendingKyc ? 'warning' : 'default'}
        />
        <PortalStat
          label="Suspendidos por calificación"
          value={active.length}
          tone={active.length ? 'warning' : 'default'}
        />
      </PortalStats>

      {lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">Todavía no hay líneas de independientes.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {lines.map(({ organization, drivers, vehicles, pendingApplications }) => (
            <Card key={organization.id}>
              <CardContent className="flex flex-col gap-4 p-6">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle>{organization.tradeName ?? organization.legalName}</CardTitle>
                  <Badge variant="outline">
                    {organization.type === 'moto_line' ? 'Mototaxis' : 'Taxis'}
                  </Badge>
                </div>
                <CardDescription>
                  {drivers} conductores · {vehicles} vehículos activos · {pendingApplications}{' '}
                  solicitudes en revisión
                </CardDescription>
                <div className="flex flex-wrap gap-4 text-sm">
                  <Link
                    href={`/portal/organizations/${organization.id}`}
                    className="hover:underline"
                  >
                    Administrar en el portal →
                  </Link>
                  <Link href="/admin" className="hover:underline">
                    Revisar solicitudes KYC
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Suspendidos por calificación · {active.length}</CardTitle>
          <CardDescription>
            Con al menos {DRIVER_RATING_MIN_COUNT} calificaciones, si el promedio de las últimas{' '}
            {DRIVER_RATING_WINDOW} baja de {DRIVER_RATING_SUSPEND_BELOW.toFixed(1)}, el conductor
            queda suspendido y desconectado (ADR-044). Revisa los comentarios, habla con la persona
            y, si corresponde, levanta la suspensión escribiendo qué acordaron: lo ve el conductor,
            y su promedio vuelve a contar desde cero.
          </CardDescription>
          {shownSuspensions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Ningún conductor ha sido suspendido.</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {shownSuspensions.map((suspension) => (
                <li key={suspension.id} className="flex flex-col gap-2 py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{suspension.driver.name}</p>
                    <Badge variant={suspension.liftedAt ? 'secondary' : 'destructive'}>
                      {suspension.liftedAt ? 'Levantada' : 'Suspendido'}
                    </Badge>
                    <span className="text-sm text-muted-foreground">
                      {suspension.line.name} · promedio{' '}
                      {suspension.average?.toLocaleString('es-VE') ?? '—'} en {suspension.ratings}{' '}
                      viajes · desde {formatDate(suspension.createdAt)}
                      {suspension.driver.phone ? ` · ${localPhone(suspension.driver.phone)}` : ''}
                    </span>
                  </div>
                  {suspension.comments.length ? (
                    <ul className="list-disc pl-5 text-sm text-muted-foreground">
                      {suspension.comments.map((c) => (
                        <li key={c.ratedAt}>
                          {'★'.repeat(c.rating)} «{c.comment}» · {formatDate(c.ratedAt)}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {suspension.liftedAt ? (
                    <p className="text-sm">
                      Levantada {formatDate(suspension.liftedAt)}: {suspension.liftNotes}
                    </p>
                  ) : (
                    <ActionForm
                      action={liftDriverSuspension}
                      hidden={{ suspensionId: suspension.id }}
                    >
                      <Textarea
                        name="notes"
                        required
                        minLength={3}
                        placeholder="Qué revisaste o acordaste con el conductor (lo verá)"
                      />
                      <div>
                        <SubmitButton
                          size="sm"
                          confirm="El conductor puede volver a conectarse y recibir viajes, y su promedio de calificación empieza de cero. Lo que escribiste lo verá él."
                          confirmTitle="¿Levantar la suspensión?"
                          confirmLabel="Sí, levantar"
                        >
                          Levantar la suspensión
                        </SubmitButton>
                      </div>
                    </ActionForm>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Nueva línea de independientes</CardTitle>
          <CardDescription>
            Una por tipo de vehículo (taxis y motos). Queda activa al crearla y tú como su dueña o
            dueño. El nombre comercial es lo que ven pasajeros y conductores. Cada organización
            necesita su propio RIF.
          </CardDescription>
          <ActionForm action={createIndependentLine} resetOnSuccess>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tipo" htmlFor="type">
                <Select id="type" name="type" defaultValue="moto_line">
                  <option value="moto_line">Mototaxis</option>
                  <option value="taxi_line">Taxis</option>
                </Select>
              </Field>
              <Field label="RIF" htmlFor="rif">
                <Input id="rif" name="rif" maxLength={20} required placeholder="J-12345678-9" />
              </Field>
              <Field label="Razón social" htmlFor="legalName">
                <Input
                  id="legalName"
                  name="legalName"
                  maxLength={200}
                  minLength={2}
                  required
                  placeholder="VTP Conductores Independientes – Mototaxis"
                />
              </Field>
              <Field
                label="Nombre comercial (lo que ven pasajeros y conductores)"
                htmlFor="tradeName"
              >
                <Input id="tradeName" name="tradeName" maxLength={120} defaultValue="VTP" />
              </Field>
            </div>
            <SubmitButton
              confirm="Se crea una organización nueva, activa y a tu nombre, con ese RIF. No se puede borrar desde aquí; revisa el tipo y el RIF."
              confirmTitle="¿Crear la línea?"
              confirmLabel="Sí, crear"
            >
              Crear línea
            </SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>
    </>
  );
}
