import type { CatalogRouteDetail, WaitlistEntry } from '@vtp/shared-types';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { ApiError, apiRequest } from '@/lib/server/api';
import { joinWaitlist, leaveWaitlist } from '../../actions';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata = { title: 'Mi lista de espera' };

/** `/portal/waitlist`: routes the passenger waits for; `?route=<id>` offers to join one. */
export default function WaitlistPage({ searchParams }: PageProps<'/portal/waitlist'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Waitlist searchParams={searchParams} />
    </Suspense>
  );
}

async function Waitlist({
  searchParams,
}: {
  searchParams: Promise<{ route?: string | string[] }>;
}) {
  const { route } = await searchParams;
  const routeId = typeof route === 'string' ? route : undefined;
  const entries = await apiRequest<WaitlistEntry[]>('/me/waitlist');
  let offer: CatalogRouteDetail | null = null;
  if (routeId && !entries.some((e) => e.routeId === routeId)) {
    try {
      offer = await apiRequest<CatalogRouteDetail>(
        `/catalog/routes/${encodeURIComponent(routeId)}`,
      );
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
    }
  }
  return (
    <>
      <PageTitle>Mi lista de espera</PageTitle>
      {offer?.serviceNotice ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-6">
            <CardTitle>
              {offer.originCity} → {offer.destinationCity} ({offer.organizationName})
            </CardTitle>
            <CardDescription>Sin servicio por ahora: {offer.serviceNotice.reason}</CardDescription>
            <ActionForm action={joinWaitlist}>
              <input type="hidden" name="routeId" value={offer.id} />
              <SubmitButton>Avísame cuando vuelva</SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      ) : null}
      {entries.length === 0 ? (
        <p className="text-muted-foreground">
          No estás esperando ninguna ruta. Cuando una ruta no tenga servicio, puedes pedir que te
          avisemos desde su página.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {entries.map((entry) => (
            <li key={entry.routeId}>
              <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
                  <div className="flex flex-col gap-1">
                    <p className="font-medium">{entry.routeName}</p>
                    <p className="text-sm text-muted-foreground">
                      {entry.organizationName}
                      {entry.notice ? ` · ${entry.notice.reason}` : ''}
                    </p>
                  </div>
                  <ActionForm action={leaveWaitlist}>
                    <input type="hidden" name="routeId" value={entry.routeId} />
                    <SubmitButton variant="outline">Dejar de esperar</SubmitButton>
                  </ActionForm>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
