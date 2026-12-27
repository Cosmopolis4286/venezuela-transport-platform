import type { OrganizationOverview } from '@vtp/shared-types';
import {
  ArrowRight,
  Bus,
  CircleCheck,
  Coins,
  FileWarning,
  MailPlus,
  Route,
  Rows3,
  Users,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { Card, CardContent, CardTitle } from '@/components/ui/card';

interface Props {
  overview: OrganizationOverview;
  base: string;
  permissions: readonly string[];
  /** Buses and vans have seat maps; motorcycles carry one passenger. */
  hasSeatMaps: boolean;
  /** Runs routes (bus company, taxi or moto line) as opposed to a terminal. */
  runsRoutes: boolean;
  /**
   * A taxi or moto line rides on demand: it needs fares by stretch and drivers, not routes and
   * schedules (ADR-312). `fares` is how many stretches it charges.
   */
  onDemand?: { fares: number };
}

/** What still needs doing before the organization can sell: the same list as «Primeros pasos». */
function setupSteps({ overview, base, permissions, runsRoutes, onDemand }: Props) {
  const can = (p: string) => permissions.includes(p);
  const steps: { label: string; done: boolean; href: string }[] = [];
  if (can('organization.manage')) {
    steps.push({
      label: 'Documentos',
      done: overview.documentsMissing === 0,
      href: `${base}/documents`,
    });
  }
  if (runsRoutes && can('fleet.manage')) {
    steps.push({
      label: 'Una unidad',
      done: overview.vehicles.active > 0,
      href: `${base}/vehicles`,
    });
  }
  if (onDemand && can('routes.manage')) {
    steps.push({
      label: 'Tarifas por tramo',
      done: onDemand.fares > 0,
      href: `${base}/taxi`,
    });
  }
  if (onDemand && can('members.manage')) {
    steps.push({ label: 'Un conductor', done: overview.drivers > 0, href: `${base}/team` });
  }
  if (runsRoutes && !onDemand && can('routes.manage')) {
    steps.push({ label: 'Una ruta', done: overview.routes.total > 0, href: `${base}/routes/new` });
    steps.push({
      label: 'Un horario',
      done: overview.routes.schedules > 0,
      href: `${base}/routes`,
    });
    steps.push({
      label: 'Ruta publicada',
      done: overview.routes.active > 0,
      href: `${base}/routes`,
    });
  }
  if (can('members.manage')) {
    steps.push({
      label: 'Tu equipo',
      done: overview.members > 1 || overview.pendingInvitations > 0,
      href: `${base}/team`,
    });
  }
  return steps;
}

/** Progress of the first steps, shown only while something is missing. */
export function OrgSetup(props: Props) {
  const steps = setupSteps(props);
  const done = steps.filter((s) => s.done).length;
  if (steps.length === 0 || done === steps.length) return null;
  const next = steps.find((s) => !s.done)!;
  return (
    <Card className="border-primary/30 bg-primary/5">
      <CardContent className="flex flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">
            Termina de preparar tu organización ({done} de {steps.length})
          </CardTitle>
          <Link
            href={`${props.base}/start`}
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            Ver los primeros pasos <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={done}
          aria-label="Avance de los primeros pasos"
          className="h-2 overflow-hidden rounded-full bg-primary/15"
        >
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${Math.round((done / steps.length) * 100)}%` }}
          />
        </div>
        <ul className="flex flex-wrap gap-2 text-sm">
          {steps.map((step) => (
            <li key={step.label}>
              <Link
                href={step.href}
                className={
                  step.done
                    ? 'inline-flex items-center gap-1 rounded-full bg-success/10 px-3 py-1 text-success'
                    : step === next
                      ? 'inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 font-medium text-primary-foreground'
                      : 'inline-flex items-center gap-1 rounded-full border bg-card px-3 py-1'
                }
              >
                {step.done ? <CircleCheck className="h-3.5 w-3.5" aria-hidden /> : null}
                {step.label}
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/** Things that need the member's attention now, each one a link to where it is solved. */
export function OrgAttention({ overview, base, permissions }: Props) {
  const can = (p: string) => permissions.includes(p);
  const items: { icon: LucideIcon; text: string; href: string }[] = [];
  if (can('organization.manage') && overview.documentsMissing > 0) {
    items.push({
      icon: FileWarning,
      text:
        overview.documentsMissing === 1
          ? 'Falta 1 documento por subir o por renovar.'
          : `Faltan ${overview.documentsMissing} documentos por subir o por renovar.`,
      href: `${base}/documents`,
    });
  }
  if (can('members.manage') && overview.pendingInvitations > 0) {
    items.push({
      icon: MailPlus,
      text:
        overview.pendingInvitations === 1
          ? '1 invitación espera respuesta.'
          : `${overview.pendingInvitations} invitaciones esperan respuesta.`,
      href: `${base}/team`,
    });
  }
  if (items.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2" aria-label="Pendientes">
      {items.map(({ icon: Icon, text, href }) => (
        <li key={href + text}>
          <Link
            href={href}
            className="flex items-center gap-3 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm hover:bg-warning/15"
          >
            <Icon className="h-4 w-4 shrink-0 text-warning" aria-hidden />
            <span className="flex-1">{text}</span>
            <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The organization's resources in one row: how many there are and where to manage them. */
export function OrgAtAGlance({
  overview,
  base,
  permissions,
  hasSeatMaps,
  runsRoutes,
  onDemand,
}: Props) {
  const can = (p: string) => permissions.includes(p);
  const tiles: { icon: LucideIcon; label: string; value: string; note: string; href: string }[] =
    [];
  if (onDemand && (can('routes.manage') || can('operations.dispatch'))) {
    tiles.push({
      icon: Coins,
      label: 'Tarifas por tramo',
      value: String(onDemand.fares),
      note: onDemand.fares ? 'tramos que cobras' : 'sin tarifas, nadie te pide viajes',
      href: `${base}/taxi`,
    });
  }
  if (
    runsRoutes &&
    !onDemand &&
    (can('routes.manage') || can('bookings.view') || can('operations.dispatch'))
  ) {
    tiles.push({
      icon: Route,
      label: 'Rutas',
      value: String(overview.routes.total),
      note: `${overview.routes.active} publicadas · ${overview.routes.schedules} horarios`,
      href: `${base}/routes`,
    });
  }
  if (runsRoutes && (can('fleet.manage') || can('operations.dispatch'))) {
    tiles.push({
      icon: Bus,
      label: 'Flota',
      value: String(overview.vehicles.active),
      note:
        overview.vehicles.stopped > 0
          ? `${overview.vehicles.stopped} parada${overview.vehicles.stopped === 1 ? '' : 's'}`
          : 'todas disponibles',
      href: `${base}/vehicles`,
    });
  }
  if (runsRoutes && !onDemand && hasSeatMaps && can('fleet.manage')) {
    tiles.push({
      icon: Rows3,
      label: 'Mapas de puestos',
      value: String(overview.seatLayouts),
      note: 'distribuciones',
      href: `${base}/seat-layouts`,
    });
  }
  if (can('members.view')) {
    tiles.push({
      icon: Users,
      label: 'Equipo',
      value: String(overview.members),
      note: `${overview.drivers} conductores`,
      href: `${base}/team`,
    });
  }
  if (runsRoutes && !onDemand && (can('finance.view') || can('routes.manage'))) {
    tiles.push({
      icon: Coins,
      label: 'Tasas de cambio',
      value: 'Bs. / R$',
      note: 'con las que se cobra',
      href: `${base}/exchange-rates`,
    });
  }
  if (tiles.length === 0) return null;
  return (
    <section aria-label="Tu organización" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      {tiles.map(({ icon: Icon, label, value, note, href }) => (
        <Link
          key={label}
          href={href}
          className="group flex flex-col gap-1 rounded-xl border bg-card p-4 shadow-xs transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <Icon className="h-4 w-4" aria-hidden />
            {label}
          </span>
          <span className="text-2xl font-semibold tabular-nums">{value}</span>
          <span className="text-xs text-muted-foreground">{note}</span>
        </Link>
      ))}
    </section>
  );
}
