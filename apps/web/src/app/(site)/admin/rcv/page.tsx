import { type RcvGap } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { formatDate } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';

export const metadata: Metadata = { title: 'Pólizas RCV' };

/**
 * Cars and motorcycles that take no rides until their RCV policy is on record (ADR-072). The line
 * loads it in Vehículos; staff call the line from here.
 */
export default async function RcvGapsPage() {
  await requirePlatformPermission('organizations.view');
  const gaps = await apiFetch<RcvGap[]>('/admin/vehicles/rcv-gaps');
  const lines = new Map<string, { line: RcvGap['organization']; gaps: RcvGap[] }>();
  for (const gap of gaps) {
    const entry = lines.get(gap.organization.id) ?? { line: gap.organization, gaps: [] };
    entry.gaps.push(gap);
    lines.set(gap.organization.id, entry);
  }
  // The lines with the most vehicles stopped first.
  const groups = [...lines.values()].sort((a, b) => b.gaps.length - a.gaps.length);
  const missing = gaps.filter((gap) => gap.status === 'missing').length;
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Pólizas RCV</PageTitle>
        <p className="text-sm text-muted-foreground">
          Vehículos activos de líneas de taxi y moto que no pueden tomar viajes porque su póliza de
          responsabilidad civil no está registrada o venció. La línea la carga en Vehículos →
          Documentos → Póliza de seguro (RCV). Antes de abrir el piloto esta lista debe estar vacía.
        </p>
      </div>
      <PortalStats>
        <PortalStat
          label="Vehículos sin póliza vigente"
          value={gaps.length}
          tone={gaps.length ? 'warning' : 'default'}
          note={gaps.length ? 'No pueden tomar viajes' : 'Todos al día'}
        />
        <PortalStat label="Sin registrar" value={missing} />
        <PortalStat label="Vencidas" value={gaps.length - missing} />
        <PortalStat label="Líneas afectadas" value={lines.size} />
      </PortalStats>
      {lines.size === 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <CardDescription>
              Todos los vehículos de las líneas activas tienen su póliza vigente.
            </CardDescription>
          </CardContent>
        </Card>
      ) : null}
      {groups.map(({ line, gaps: rows }) => (
        <Card key={line.id}>
          <CardContent className="flex flex-col gap-4 p-6">
            <CardTitle>{line.name}</CardTitle>
            <p className="text-sm text-muted-foreground">
              {line.phone ? (
                <a href={`tel:${line.phone}`} className="underline">
                  {line.phone}
                </a>
              ) : (
                'Sin teléfono'
              )}
              {line.operatedByPlatform ? ' · línea de la plataforma' : ''} · {rows.length}{' '}
              {rows.length === 1 ? 'vehículo' : 'vehículos'} sin póliza vigente
            </p>
            <ul className="flex flex-col gap-1 text-sm">
              {rows.map((gap) => (
                <li key={gap.vehicle.id} className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{gap.vehicle.plate}</span>
                  {gap.vehicle.label ? (
                    <span className="text-muted-foreground">{gap.vehicle.label}</span>
                  ) : null}
                  {gap.status === 'missing' ? (
                    <Badge variant="destructive">Sin registrar</Badge>
                  ) : (
                    <Badge variant="warning">
                      Venció el{' '}
                      {gap.expiredOn ? formatDate(`${gap.expiredOn}T12:00:00-04:00`) : '—'}
                    </Badge>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ))}
    </>
  );
}
