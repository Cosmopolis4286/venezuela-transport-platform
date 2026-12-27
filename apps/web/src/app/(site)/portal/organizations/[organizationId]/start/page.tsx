import {
  ORGANIZATION_TYPE_LABELS,
  runsRoutes,
  type OrganizationDocumentsResponse,
  type OrganizationOverview,
  type OrganizationType,
} from '@vtp/shared-types';
import { ArrowRight, CircleCheck, Circle, MessageCircle } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/loading-block';
import { ORGANIZATION_STATUS_LABELS } from '@/lib/labels';
import { ApiError, apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { organizationOverview } from '@/lib/server/organization-overview';

export const metadata: Metadata = { title: 'Primeros pasos' };

export default function StartPage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/start'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Start params={params} />
    </Suspense>
  );
}

interface Step {
  title: string;
  text: string;
  href: string;
  action: string;
  done: boolean;
  /** «2 de 3 documentos» and the like. */
  progress?: string;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What comes next for each kind of organization, after the documents and the team. */
function operationSteps(
  type: OrganizationType,
  base: string,
  overview: OrganizationOverview | null,
  fares: number | null,
): Step[] {
  if (type === 'tourism_operator') {
    return [
      {
        title: 'Publica tu primera oferta',
        text: 'Fotos, qué incluye, precio y salidas con cupo. La plataforma la revisa y la muestra en la web de turismo.',
        href: `${base}/tourism/new`,
        action: 'Crear oferta',
        done: false,
      },
    ];
  }
  if (!runsRoutes(type)) {
    return [
      {
        title: 'Vincula las empresas de tu terminal',
        text: 'Las empresas que salen de tu terminal aparecen en la búsqueda de pasajeros.',
        href: `${base}/terminal-links`,
        action: 'Ir a vínculos',
        done: false,
      },
    ];
  }
  if (type === 'taxi_line' || type === 'moto_line') {
    // They ride on demand: fares by stretch and drivers, not routes and schedules (ADR-313).
    return [
      {
        title: 'Registra tus vehículos',
        text: 'Placa y capacidad de cada unidad.',
        href: `${base}/vehicles`,
        action: 'Ir a flota',
        done: (overview?.vehicles.active ?? 0) > 0,
        progress: overview ? count(overview.vehicles.active, 'unidad', 'unidades') : undefined,
      },
      {
        title: 'Pon tus tarifas por tramo',
        text:
          type === 'taxi_line'
            ? 'Entre dos paradas de la zona, y a qué terminales sirves. Sin tarifa en un tramo no te llegan sus solicitudes.'
            : 'Entre dos paradas de la zona. Sin tarifa en un tramo no te llegan sus solicitudes.',
        href: `${base}/taxi`,
        action: 'Ir a taxis',
        done: (fares ?? 0) > 0,
        progress: fares === null ? undefined : count(fares, 'tramo', 'tramos'),
      },
      {
        title: 'Suma a tus conductores',
        text: 'Cada conductor se conecta en la app de transporte y ve las solicitudes de tus tramos.',
        href: `${base}/team`,
        action: 'Ir al equipo',
        done: (overview?.drivers ?? 0) > 0,
        progress: overview ? count(overview.drivers, 'conductor', 'conductores') : undefined,
      },
    ];
  }
  const steps: Step[] = [
    {
      title: 'Registra tus vehículos',
      text: 'Placa, capacidad y mapa de asientos de cada unidad.',
      href: `${base}/vehicles`,
      action: 'Ir a flota',
      done: (overview?.vehicles.active ?? 0) > 0,
      progress: overview ? `${overview.vehicles.active} unidades` : undefined,
    },
    {
      title: 'Crea tu primera ruta',
      text: 'Paradas, tarifas y horarios: lo que verán los pasajeros al buscar.',
      href: `${base}/routes/new`,
      action: 'Crear ruta',
      done: (overview?.routes.total ?? 0) > 0,
      progress: overview
        ? `${overview.routes.total} rutas, ${overview.routes.schedules} horarios`
        : undefined,
    },
  ];
  return steps;
}

async function Start({ params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params;
  const membership = await requireOrganizationPermission(organizationId);
  const { organization, permissions } = membership;
  const base = `/portal/organizations/${organization.id}`;
  const canManage = permissions.includes('organization.manage');

  const documents = canManage
    ? await apiFetch<OrganizationDocumentsResponse>(
        `/organizations/${encodeURIComponent(organization.id)}/documents`,
      ).catch((error: unknown) => (error instanceof ApiError ? null : Promise.reject(error)))
    : null;
  const overview = await organizationOverview(organization.id);
  const onDemand = organization.type === 'taxi_line' || organization.type === 'moto_line';
  const fares = onDemand
    ? await apiFetch<unknown[]>(`/organizations/${organization.id}/taxi/stretch-fares`)
        .then((list) => list.length)
        .catch(() => null)
    : null;
  const uploaded = documents ? documents.required.length - documents.missing.length : 0;

  const steps: Step[] = [
    {
      title: 'Sube los documentos',
      text: 'RIF, representante legal y lo que corresponda a tu tipo. VTP los revisa antes de afiliarte.',
      href: `${base}/documents`,
      action: documents && uploaded > 0 ? 'Seguir subiendo' : 'Subir documentos',
      done: documents?.complete ?? false,
      progress: documents
        ? `${uploaded} de ${documents.required.length} subidos${documents.complete ? ' y aceptados' : ''}`
        : undefined,
    },
    {
      title: 'Invita a tu equipo',
      text: 'Despachadores, taquilleros y conductores entran con su propia cuenta y solo ven lo de su rol.',
      href: `${base}/team`,
      action: 'Invitar',
      done: (overview?.members ?? 1) > 1 || (overview?.pendingInvitations ?? 0) > 0,
      progress: overview
        ? `${overview.members} en el equipo, ${overview.pendingInvitations} invitaciones pendientes`
        : undefined,
    },
    ...operationSteps(organization.type, base, overview, fares),
    {
      title: 'Pon tu nombre y tu logo',
      text: 'Cómo te ven los pasajeros en la búsqueda y en sus boletos.',
      href: `${base}/brand`,
      action: 'Identidad comercial',
      done: Boolean(organization.brandLogoUrl),
    },
  ];
  const finished = steps.filter((step) => step.done).length;
  const name = organization.tradeName ?? organization.legalName;

  return (
    <>
      <PageTitle>Primeros pasos de {name}</PageTitle>
      <Card className="border-primary/30 bg-primary/5">
        <CardContent className="flex flex-col gap-2 p-5 text-sm">
          <p className="font-medium">
            Registramos tu {ORGANIZATION_TYPE_LABELS[organization.type].toLowerCase()}. Estado:{' '}
            {ORGANIZATION_STATUS_LABELS[organization.status]}.
          </p>
          <p className="text-muted-foreground">
            {organization.status === 'pending_review'
              ? 'La administración revisa tus datos y documentos. Mientras tanto puedes invitar a tu equipo y preparar lo demás, pero no vender, despachar ni validar boletos hasta que te aprueben. Te avisamos por correo y en la campana cuando haya novedades.'
              : 'Tu organización ya está en marcha. Estos pasos te ayudan a dejarla completa.'}
          </p>
        </CardContent>
      </Card>

      <section aria-label="Lista de pasos" className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">
          {finished} de {steps.length} listos
        </h2>
        <ol className="flex flex-col gap-3">
          {steps.map((step, index) => (
            <li key={step.title}>
              <Card>
                <CardContent className="flex flex-wrap items-center gap-4 p-4">
                  {step.done ? (
                    <CircleCheck className="h-6 w-6 shrink-0 text-success" aria-label="Listo" />
                  ) : (
                    <Circle
                      className="h-6 w-6 shrink-0 text-muted-foreground"
                      aria-label="Pendiente"
                    />
                  )}
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <CardTitle className="text-base">
                      {index + 1}. {step.title}
                    </CardTitle>
                    <CardDescription>{step.text}</CardDescription>
                    {step.progress ? (
                      <p className="text-xs font-medium text-muted-foreground">{step.progress}</p>
                    ) : null}
                  </div>
                  <Button asChild variant={step.done ? 'outline' : 'default'} size="sm">
                    <Link href={step.href}>
                      {step.action} <ArrowRight aria-hidden />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            </li>
          ))}
        </ol>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="outline">
          <Link href={base}>Ir al panel de la organización</Link>
        </Button>
        <Button asChild variant="ghost">
          <Link href={`${base}/help`}>
            <MessageCircle aria-hidden /> ¿Dudas? Ayuda y soporte
          </Link>
        </Button>
      </div>
    </>
  );
}
