import type { RoadReport } from '@vtp/shared-types';
import { TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { getMessages } from '@/i18n/locale';
import { getRoadReports } from '@/lib/server/site';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.roads.title };
}

/** `/es/estado-vias`: active road and service notices; unverified ones are marked (ADR-128). */
export default function RoadConditionsPage() {
  return (
    <Suspense fallback={<div className="min-h-96" />}>
      <RoadConditions />
    </Suspense>
  );
}

async function RoadConditions() {
  const { t, locale } = await getMessages();
  const r = t.roads;
  const reports: RoadReport[] = await getRoadReports();
  // Checked ones first: they are the ones to trust.
  const sorted = [...reports].sort(
    (a, b) => Number(b.status === 'verified') - Number(a.status === 'verified'),
  );
  const when = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Caracas',
  });
  return (
    <div className="container flex flex-col gap-8 py-10">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">{r.title}</h1>
        <p className="mt-1 max-w-3xl text-muted-foreground">{r.intro}</p>
      </header>
      {sorted.length === 0 ? <p className="text-muted-foreground">{r.empty}</p> : null}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {sorted.map((report) => (
          <li key={report.id}>
            <Card className="h-full">
              <CardContent className="flex flex-col gap-2 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <TriangleAlert className="h-4 w-4 text-warning" aria-hidden />
                  <p className="font-semibold">{r.categories[report.category]}</p>
                  <Badge variant={report.status === 'verified' ? 'success' : 'warning'}>
                    {report.status === 'verified' ? r.verified : r.pending}
                  </Badge>
                </div>
                <p className="text-sm">
                  {report.place}
                  {report.routeName ? ` · ${report.routeName}` : ''}
                </p>
                {report.note ? (
                  <p className="text-sm text-muted-foreground">{report.note}</p>
                ) : null}
                <p className="text-xs text-muted-foreground">
                  {r.seen} {when.format(new Date(report.createdAt))} · {report.stillThere} {r.still}{' '}
                  · {report.cleared} {r.cleared}
                </p>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">{r.how}</p>
    </div>
  );
}
