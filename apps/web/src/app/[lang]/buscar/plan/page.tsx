import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PlanResults } from '@/components/search/plan-results';
import { getMessages } from '@/i18n/locale';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.plan.pageTitle };
}

export default async function PlanPage({ searchParams }: PageProps<'/[lang]/buscar/plan'>) {
  const { locale, t } = await getMessages();
  return (
    <Suspense
      fallback={
        <>
          <div className="h-56 bg-navy" />
          <p className="container py-8 text-muted-foreground">{t.results.searching}</p>
        </>
      }
    >
      <PlanResults searchParams={searchParams} locale={locale} />
    </Suspense>
  );
}
