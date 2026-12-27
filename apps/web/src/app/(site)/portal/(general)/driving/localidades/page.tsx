import { STOP_PROPOSAL_STATUS_LABELS, type Stop, type StopProposal } from '@vtp/shared-types';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { LocalityForm } from '@/components/portal/locality-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/loading-block';
import { formatDateTime } from '@/lib/labels';
import { apiFetch, apiRequest } from '@/lib/server/api';
import { requireDriver } from '@/lib/server/portal-access';

export const metadata = { title: 'Mi localidad no está' };

/**
 * `/portal/driving/localidades` (ADR-319): a driver going to a place that is not in VTP marks it on
 * a map and sends it to review; VTP approves it (it becomes a stop in a zone), joins it to one that
 * exists or rejects it, and the driver is told.
 */
export default function LocalitiesPage() {
  return (
    <>
      <PageTitle>Mi localidad no está</PageTitle>
      <Suspense fallback={<LoadingBlock />}>
        <Localities />
      </Suspense>
    </>
  );
}

async function Localities() {
  await requireDriver();
  const [mine, stops] = await Promise.all([
    apiFetch<StopProposal[]>('/me/stop-proposals'),
    apiRequest<Stop[]>('/stops', { auth: false }).catch(() => [] as Stop[]),
  ]);
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <p className="text-sm text-muted-foreground">
        ¿Sales a un lugar que no aparece al buscar? Márcalo en el mapa y VTP lo revisa. Si lo
        aprobamos, queda en la red y en la zona que le toca; si ya existía con otro nombre, te
        decimos cuál.
      </p>
      <Card>
        <CardContent className="p-6">
          <LocalityForm stops={stops} />
        </CardContent>
      </Card>
      {mine.length > 0 ? (
        <section className="flex flex-col gap-2" aria-labelledby="mine">
          <h2 id="mine" className="text-lg font-semibold">
            Lo que has enviado
          </h2>
          <ul className="flex flex-col gap-2">
            {mine.map((p) => (
              <li key={p.id}>
                <Card>
                  <CardContent className="flex flex-col gap-1 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="text-base">
                        {p.name} · {p.city}
                      </CardTitle>
                      <Badge variant={p.status === 'rejected' ? 'destructive' : 'secondary'}>
                        {STOP_PROPOSAL_STATUS_LABELS[p.status]}
                      </Badge>
                    </div>
                    <CardDescription>
                      {formatDateTime(p.createdAt)}
                      {p.status === 'merged' && p.stop
                        ? ` · ya existía: ${p.stop.name} (${p.stop.city})`
                        : ''}
                      {p.status === 'rejected' && p.reviewNote ? ` · ${p.reviewNote}` : ''}
                    </CardDescription>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
