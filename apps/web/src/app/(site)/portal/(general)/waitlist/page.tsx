import {
  WAITLIST_HISTORY_DAYS,
  WAITLIST_MAX_ENTRIES,
  type CatalogRouteDetail,
  type WaitlistEntry,
  type WaitlistResumedEntry,
  type WaitlistSuggestion,
} from '@vtp/shared-types';
import { BellRing, CheckCircle2, Search } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/loading-block';
import { lastSeenText } from '@/lib/devices';
import { ApiError, apiRequest } from '@/lib/server/api';
import { joinWaitlist, leaveWaitlist } from '../../actions';

export const metadata = { title: 'Mi lista de espera' };

/**
 * `/portal/waitlist`: routes the passenger waits for, the ones that already run again and other
 * routes that are stopped now; `?route=<id>` offers to join one (ADR-131).
 */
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
  const [entries, resumed, suggestions] = await Promise.all([
    apiRequest<WaitlistEntry[]>('/me/waitlist'),
    apiRequest<WaitlistResumedEntry[]>('/me/waitlist/resumed').catch(() => []),
    apiRequest<WaitlistSuggestion[]>('/me/waitlist/suggestions').catch(() => []),
  ]);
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
  // The route they came for is shown first, so it is not repeated among the suggestions.
  const others = suggestions.filter((s) => s.routeId !== offer?.id);
  const full = entries.length >= WAITLIST_MAX_ENTRIES;

  return (
    <>
      <PageTitle>Mi lista de espera</PageTitle>
      <p className="max-w-2xl text-sm text-muted-foreground">
        Cuando una ruta no tiene servicio, pide que te avisemos y te escribimos apenas vuelva a
        salir. Es gratis y no tienes que volver a revisar.
        {entries.length > 0 ? ` Esperas ${entries.length} de ${WAITLIST_MAX_ENTRIES}.` : ''}
      </p>

      {offer?.serviceNotice ? (
        <Card className="border-primary/40">
          <CardContent className="flex flex-col gap-3 p-6">
            <CardTitle>
              {offer.originCity} → {offer.destinationCity} ({offer.organizationName})
            </CardTitle>
            <CardDescription>Sin servicio por ahora: {offer.serviceNotice.reason}</CardDescription>
            <ActionForm action={joinWaitlist}>
              <input type="hidden" name="routeId" value={offer.id} />
              <SubmitButton disabled={full}>Avísame cuando vuelva</SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      ) : null}

      {resumed.length > 0 ? (
        <section className="flex flex-col gap-3" aria-labelledby="back">
          <h2 id="back" className="flex items-center gap-2 text-lg font-semibold">
            <CheckCircle2 className="h-5 w-5 text-success" aria-hidden />
            Ya volvieron
          </h2>
          <ul className="flex flex-col gap-3">
            {resumed.map((entry) => (
              <li key={entry.routeId}>
                <Card className="border-success/40">
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
                    <div className="flex flex-col gap-1">
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        {entry.routeName} <Badge variant="success">Ya hay servicio</Badge>
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {entry.organizationName} · te avisamos {lastSeenText(entry.notifiedAt)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button asChild size="sm">
                        <Link href={`/es/rutas/${entry.routeId}`} hrefLang="es">
                          Reservar un viaje
                        </Link>
                      </Button>
                      <ActionForm action={leaveWaitlist}>
                        <input type="hidden" name="routeId" value={entry.routeId} />
                        <SubmitButton size="sm" variant="outline">
                          Quitar
                        </SubmitButton>
                      </ActionForm>
                    </div>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            Se quitan solas a los {WAITLIST_HISTORY_DAYS} días.
          </p>
        </section>
      ) : null}

      <section className="flex flex-col gap-3" aria-labelledby="waiting">
        <h2 id="waiting" className="flex items-center gap-2 text-lg font-semibold">
          <BellRing className="h-5 w-5 text-muted-foreground" aria-hidden />
          Esperando · {entries.length}
        </h2>
        {entries.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-start gap-3 p-6">
              <p className="font-medium">No estás esperando ninguna ruta.</p>
              <p className="text-sm text-muted-foreground">
                Si buscas un viaje y la ruta no tiene servicio, toca «Avísame cuando vuelva» y
                aparecerá aquí.
              </p>
              <Button asChild variant="outline" size="sm">
                <Link href="/es" hrefLang="es">
                  <Search className="h-4 w-4" aria-hidden />
                  Buscar viajes
                </Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <ul className="flex flex-col gap-3">
            {entries.map((entry) => (
              <li key={entry.routeId}>
                <Card>
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
                    <div className="flex flex-col gap-1">
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        {entry.routeName}
                        <Badge variant="warning">Sin servicio</Badge>
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {entry.organizationName}
                        {entry.notice ? ` · ${entry.notice.reason}` : ''}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Esperas desde {lastSeenText(entry.joinedAt)}
                        {entry.notice ? ` · parada desde ${lastSeenText(entry.notice.since)}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/es/rutas/${entry.routeId}`} hrefLang="es">
                          Ver la ruta
                        </Link>
                      </Button>
                      <ActionForm action={leaveWaitlist}>
                        <input type="hidden" name="routeId" value={entry.routeId} />
                        <SubmitButton size="sm" variant="outline">
                          Dejar de esperar
                        </SubmitButton>
                      </ActionForm>
                    </div>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        )}
        {full ? (
          <p className="text-sm text-muted-foreground">
            Llegaste al máximo de {WAITLIST_MAX_ENTRIES} rutas; deja de esperar alguna para sumar
            otra.
          </p>
        ) : null}
      </section>

      {others.length > 0 ? (
        <section className="flex flex-col gap-3" aria-labelledby="others">
          <h2 id="others" className="text-lg font-semibold">
            Otras rutas sin servicio ahora
          </h2>
          <ul className="flex flex-col divide-y rounded-xl border">
            {others.map((s) => (
              <li key={s.routeId} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="flex flex-col gap-0.5">
                  <p className="font-medium">{s.routeName}</p>
                  <p className="text-sm text-muted-foreground">
                    {s.organizationName} · {s.notice.reason} · {lastSeenText(s.notice.since)}
                  </p>
                </div>
                <ActionForm action={joinWaitlist}>
                  <input type="hidden" name="routeId" value={s.routeId} />
                  <SubmitButton size="sm" variant="outline" disabled={full}>
                    Avísame
                  </SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
