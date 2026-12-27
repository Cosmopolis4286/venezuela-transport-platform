import type { LaunchReadiness } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { LAUNCH_GROUPS, LAUNCH_TEXTS, STRETCH_PROBLEM_TEXTS, summarize } from './launch-checks';

export const metadata: Metadata = { title: 'Listo para abrir' };

const STATUS = {
  ok: { label: 'Listo', variant: 'success' },
  warn: { label: 'Revisar', variant: 'warning' },
  fail: { label: 'Falta', variant: 'destructive' },
} as const;

/**
 * Whether cars and motorcycles can open on a suburban zone: what the server and the data in the
 * admin already have, and what is still missing, with a link to fix each thing.
 */
export default async function LaunchReadinessPage() {
  await requirePlatformPermission('organizations.view');
  const readiness = await apiFetch<LaunchReadiness>('/admin/launch-readiness');
  const { total, ok, fail, warn } = summarize(readiness.checks);
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Listo para abrir</PageTitle>
        <p className="text-sm text-muted-foreground">
          Qué falta para abrir el servicio de carros y motos
          {readiness.zone ? ` en ${readiness.zone.name}` : ''}. Se calcula con la configuración del
          servidor y los datos cargados; no reemplaza la prueba en teléfonos reales ni la revisión
          legal.
        </p>
      </div>
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-6">
          <CardTitle>
            {ok} de {total} listos
          </CardTitle>
          {fail > 0 ? (
            <Badge variant="destructive">{fail} bloquean la apertura</Badge>
          ) : (
            <Badge variant="success">Nada bloquea la apertura</Badge>
          )}
          {warn > 0 ? <Badge variant="warning">{warn} por revisar</Badge> : null}
        </CardContent>
      </Card>
      {LAUNCH_GROUPS.map((group) => {
        const checks = readiness.checks.filter((check) => check.group === group.id);
        if (checks.length === 0) return null;
        return (
          <Card key={group.id}>
            <CardContent className="flex flex-col gap-4 p-6">
              <CardTitle>{group.title}</CardTitle>
              <ul className="flex flex-col gap-4">
                {checks.map((check) => {
                  const text = LAUNCH_TEXTS[check.id];
                  const status = STATUS[check.status];
                  return (
                    <li key={check.id} className="flex flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={status.variant}>{status.label}</Badge>
                        <span className="text-sm font-medium">{text?.title ?? check.id}</span>
                        {check.count !== null ? (
                          <span className="text-sm text-muted-foreground">({check.count})</span>
                        ) : null}
                      </div>
                      {check.status !== 'ok' && text ? (
                        <CardDescription>
                          {text.fix}{' '}
                          {text.href ? (
                            <Link href={text.href} className="underline">
                              Abrir
                            </Link>
                          ) : null}
                        </CardDescription>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        );
      })}
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Tramos de taxi y moto</CardTitle>
          <CardDescription>
            Cada tramo con tarifa cargada y si un pasajero podría pedirlo ahora.
          </CardDescription>
          {readiness.stretches.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Ninguna línea ha cargado tarifas por tramo todavía.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {readiness.stretches.map((stretch) => (
                <li
                  key={`${stretch.fromName}-${stretch.toName}-${stretch.mode}`}
                  className="flex flex-col gap-1"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={stretch.problems.length === 0 ? 'success' : 'warning'}>
                      {stretch.problems.length === 0 ? 'Listo' : 'Revisar'}
                    </Badge>
                    <span className="text-sm font-medium">
                      {stretch.fromName} ({stretch.fromCity}) → {stretch.toName} ({stretch.toCity})
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {stretch.mode === 'car' ? 'Carro' : 'Moto'} · {stretch.lines}{' '}
                      {stretch.lines === 1 ? 'línea' : 'líneas'} · {stretch.driversOnline} en línea
                      {stretch.zoneName ? ` · ${stretch.zoneName}` : ''}
                    </span>
                  </div>
                  {stretch.problems.map((problem) => (
                    <CardDescription key={problem}>
                      {STRETCH_PROBLEM_TEXTS[problem] ?? problem}
                    </CardDescription>
                  ))}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
