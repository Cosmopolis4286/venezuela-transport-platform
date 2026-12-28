import {
  TRIP_PACK_EXTENSION,
  type AdminTripPackLookup,
  type TripPackStatus,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { LoadingBlock } from '@/components/ui/loading-block';
import { formatDateTime } from '@/lib/labels';
import { ApiError, apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { extendTripPack } from './actions';

export const metadata: Metadata = { title: 'Extender un paquete' };

const STATUS_LABELS: Record<TripPackStatus, string> = {
  pending_payment: 'Esperando el pago',
  active: 'Activo',
  exhausted: 'Sin viajes',
  expired: 'Vencido',
  cancelled: 'Cancelado',
};

const PROBLEMS = {
  PACK_ALREADY_EXTENDED: 'Ya se le extendió la vigencia una vez; no se puede extender de nuevo.',
  PACK_NOT_EXTENDABLE:
    'No se puede extender: debe estar activo (o haber vencido hace menos de 7 días) y tener viajes sin usar.',
} as const;

/**
 * Support extends a trip pack's validity once, for a justified reason (ADR-330): the passenger
 * writes to support, staff look the pack up by its code and extend it.
 */
export default function ExtendTripPackPage({
  searchParams,
}: PageProps<'/admin/trip-pack-extensions'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Extend searchParams={searchParams} />
    </Suspense>
  );
}

async function Extend({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePlatformPermission('support.manage');
  const raw = (await searchParams).codigo;
  const code = (Array.isArray(raw) ? raw[0] : raw)?.trim().toUpperCase() ?? '';
  let found: AdminTripPackLookup | null = null;
  if (code) {
    try {
      found = await apiFetch<AdminTripPackLookup>(`/admin/trip-packs/${encodeURIComponent(code)}`);
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) throw error;
    }
  }
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin/support" className="text-sm text-muted-foreground hover:underline">
          ← Solicitudes de soporte
        </Link>
        <PageTitle>Extender un paquete de viajes</PageTitle>
        <p className="text-sm text-muted-foreground">
          Los paquetes vencen y no se devuelven, pero por una causa justificada (una enfermedad, un
          viaje cancelado por la empresa, una falla nuestra) puedes darle más días{' '}
          <strong>una sola vez</strong>. También sirve hasta {TRIP_PACK_EXTENSION.graceDays} días
          después de vencer. Queda anotado quién lo hizo y por qué.
        </p>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-3 p-6">
          <CardTitle>Buscar por código</CardTitle>
          <form className="flex flex-wrap items-end gap-3">
            <Field label="Código del paquete" htmlFor="codigo">
              <Input id="codigo" name="codigo" defaultValue={code} placeholder="PAQ-7K3QXA" />
            </Field>
            <SubmitButton variant="outline">Buscar</SubmitButton>
          </form>
          {code && !found ? (
            <p className="text-sm text-destructive">No hay ningún paquete con el código {code}.</p>
          ) : null}
        </CardContent>
      </Card>

      {found ? <PackCard found={found} /> : null}
    </>
  );
}

function PackCard({ found }: { found: AdminTripPackLookup }) {
  const { pack, holder, problem } = found;
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>
            {pack.code} · {pack.stops[0].city} ↔ {pack.stops[1].city}
          </CardTitle>
          <Badge variant={pack.status === 'active' ? 'success' : 'secondary'}>
            {STATUS_LABELS[pack.status]}
          </Badge>
        </div>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Pasajero</dt>
            <dd>{holder || '—'}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Viajes sin usar</dt>
            <dd>
              {pack.remaining} de {pack.trips}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Vence</dt>
            <dd>{pack.expiresAt ? formatDateTime(pack.expiresAt) : '—'}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Ya extendido</dt>
            <dd>{pack.extendedAt ? formatDateTime(pack.extendedAt) : 'No'}</dd>
          </div>
        </dl>
        {problem ? (
          <p className="text-sm text-muted-foreground">{PROBLEMS[problem]}</p>
        ) : (
          <ActionForm action={extendTripPack} hidden={{ code: pack.code }} className="grid gap-3">
            <Field
              label={`Días más (${TRIP_PACK_EXTENSION.minDays} a ${TRIP_PACK_EXTENSION.maxDays})`}
              htmlFor="days"
            >
              <Input
                id="days"
                name="days"
                type="number"
                inputMode="numeric"
                min={TRIP_PACK_EXTENSION.minDays}
                max={TRIP_PACK_EXTENSION.maxDays}
                defaultValue={30}
                required
              />
            </Field>
            <Field label="Motivo (queda anotado)" htmlFor="reason">
              <Input id="reason" name="reason" minLength={5} maxLength={300} required />
            </Field>
            <div>
              <SubmitButton
                confirm="El paquete vence más tarde y la persona recibe un aviso. Solo se puede hacer una vez."
                confirmTitle="¿Extender la vigencia?"
                confirmLabel="Sí, extender"
              >
                Extender vigencia
              </SubmitButton>
            </div>
          </ActionForm>
        )}
      </CardContent>
    </Card>
  );
}
