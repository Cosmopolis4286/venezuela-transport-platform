import { localeSegment } from '@vtp/shared-types';
import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ReliabilityBadge } from '@/components/site/reliability-badge';
import { OrganizationLogo } from '@/components/site/organization-logo';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { getMessages } from '@/i18n/locale';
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
  return (
    <div className="container flex max-w-3xl flex-col gap-6 py-10">
      <Link href={`/${segment}/empresas`} className="text-sm text-muted-foreground hover:underline">
        ← {t.catalog.companies.title}
      </Link>
      <header className="flex items-center gap-4">
        <OrganizationLogo
          type={company.type as 'bus_company' | 'taxi_line' | 'moto_line'}
          name={company.name}
          size="lg"
        />
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{company.name}</h1>
          <p className="mt-1 text-muted-foreground">
            {[company.city, company.state].filter(Boolean).join(', ')}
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
                <CardContent className="flex items-center gap-2 p-4 font-medium">
                  {route.originCity} <ArrowRight className="h-4 w-4 text-muted-foreground" />{' '}
                  {route.destinationCity}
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
