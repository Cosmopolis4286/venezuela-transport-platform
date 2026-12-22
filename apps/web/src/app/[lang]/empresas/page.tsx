import { localeSegment } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ReliabilityBadge } from '@/components/site/reliability-badge';
import { OrganizationLogo } from '@/components/site/organization-logo';
import { Card, CardContent } from '@/components/ui/card';
import { getMessages } from '@/i18n/locale';
import { getCatalogCompanies } from '@/lib/server/site';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.catalog.companies.title };
}

/** `/es/empresas`: active bus companies with routes on sale; each opens its public line page. */
export default function CompaniesPage() {
  return (
    <Suspense fallback={<div className="min-h-96" />}>
      <Companies />
    </Suspense>
  );
}

async function Companies() {
  const { t, locale } = await getMessages();
  const c = t.catalog;
  const companies = await getCatalogCompanies();
  return (
    <div className="container flex flex-col gap-6 py-10">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">{c.companies.title}</h1>
        <p className="mt-1 text-muted-foreground">{c.companies.intro}</p>
      </header>
      {companies.length === 0 ? <p className="text-muted-foreground">{c.companies.empty}</p> : null}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {companies.map((company) => (
          <li key={company.id}>
            <Card className="h-full">
              <CardContent className="flex h-full flex-col gap-3 p-4">
                <div className="flex items-center gap-3">
                  <OrganizationLogo
                    type={company.type as 'bus_company' | 'taxi_line' | 'moto_line'}
                    name={company.name}
                  />
                  <p className="font-semibold">{company.name}</p>
                </div>
                <p className="text-sm text-muted-foreground">
                  {[company.city, company.state].filter(Boolean).join(', ')}
                </p>
                <p className="text-xs text-muted-foreground">
                  {company.routes} {c.companies.routes}
                </p>
                <ReliabilityBadge reliability={company.reliability} t={c.reliability} />
                <Link
                  className="mt-auto pt-2 text-sm font-medium text-primary hover:underline"
                  href={`/${localeSegment(locale)}/empresas/${company.id}`}
                >
                  {c.companies.viewLine}
                </Link>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
