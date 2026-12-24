import { formatMoney, localeSegment, type Currency } from '@vtp/shared-types';
import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { OrganizationLogo } from '@/components/organizations/organization-logo';
import { ReliabilityBadge } from '@/components/site/reliability-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { getMessages } from '@/i18n/locale';
import { fill } from '@/lib/checkout';
import { durationText } from '@/lib/routes-list';
import { getCompanyDetail } from '@/lib/server/site';

export async function generateMetadata({
  params,
}: PageProps<'/[lang]/empresas/[companyId]'>): Promise<Metadata> {
  const { companyId } = await params;
  const company = await getCompanyDetail(companyId);
  return { title: company.name };
}

/** `/es/empresas/<id>`: one bus company, its routes on sale and a link to its reviews. */
export default function CompanyPage({ params }: PageProps<'/[lang]/empresas/[companyId]'>) {
  return (
    <Suspense fallback={<div className="min-h-96" />}>
      <Company params={params} />
    </Suspense>
  );
}

async function Company({ params }: { params: Promise<{ companyId: string }> }) {
  const { companyId } = await params;
  const { t, locale } = await getMessages();
  const d = t.catalog.detail;
  const company = await getCompanyDetail(companyId);
  const segment = localeSegment(locale);
  const r = t.catalog.routes;
  const money = (fare: { amount: string; currency: string }) =>
    formatMoney(fare.amount, fare.currency as Currency, locale);
  return (
    <div className="container flex max-w-3xl flex-col gap-6 py-10">
      <Link href={`/${segment}/empresas`} className="text-sm text-muted-foreground hover:underline">
        ← {t.catalog.companies.title}
      </Link>
      <header className="flex items-start gap-4">
        <OrganizationLogo
          name={company.name}
          type="bus_company"
          logoUrl={company.logoUrl}
          className="h-16 w-16"
        />
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{company.name}</h1>
          <p className="mt-1 text-muted-foreground">
            {[company.city, company.state].filter(Boolean).join(', ')}
          </p>
          <p className="mt-1 text-sm">
            {company.rating.average ? (
              <Link
                href={`/${segment}/lineas/${company.id}`}
                className="font-medium hover:underline"
              >
                {fill(t.catalog.companies.ratingOf, {
                  value: company.rating.average.toFixed(1),
                  n: company.rating.count,
                })}
              </Link>
            ) : (
              <span className="text-muted-foreground">{t.catalog.companies.noRating}</span>
            )}
          </p>
          <div className="mt-2">
            <ReliabilityBadge
              reliability={company.reliability}
              t={t.catalog.reliability}
              detailed
            />
          </div>
        </div>
      </header>
      <h2 className="font-semibold">{d.companyRoutes}</h2>
      <ul className="flex flex-col gap-3">
        {company.routeList.map((route) => (
          <li key={route.id}>
            <Link href={`/${segment}/rutas/${route.id}`}>
              <Card className="transition-colors hover:bg-muted/50">
                <CardContent className="flex flex-col gap-1 p-4">
                  <p className="flex items-center gap-2 font-medium">
                    {route.originCity} <ArrowRight className="h-4 w-4 text-muted-foreground" />{' '}
                    {route.destinationCity}
                  </p>
                  <p className="flex flex-wrap gap-x-4 text-sm text-muted-foreground">
                    {route.fare ? (
                      <span className="font-medium text-foreground">{money(route.fare)}</span>
                    ) : (
                      <span>{r.noFare}</span>
                    )}
                    {route.durationMinutes ? (
                      <span>{durationText(route.durationMinutes, r.hours, r.minutes)}</span>
                    ) : null}
                    <span>
                      {route.scheduleCount === 0
                        ? r.noSchedules
                        : route.scheduleCount === 1
                          ? r.oneSchedule
                          : fill(r.perWeek, { n: route.scheduleCount })}
                      {route.firstTime && route.lastTime && route.firstTime !== route.lastTime
                        ? ` · ${fill(r.between, { first: route.firstTime, last: route.lastTime })}`
                        : ''}
                    </span>
                  </p>
                </CardContent>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
      <div>
        <Button variant="outline" asChild>
          <Link href={`/${segment}/lineas/${company.id}`}>{t.catalog.companies.viewLine}</Link>
        </Button>
      </div>
    </div>
  );
}
