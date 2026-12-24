import type { Metadata } from 'next';
import { localeSegment } from '@vtp/shared-types';
import { Suspense } from 'react';
import { SearchResults } from '@/components/search/search-results';
import { getMessages } from '@/i18n/locale';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.meta.search };
}

export default async function SearchPage({ searchParams }: PageProps<'/[lang]/buscar'>) {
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
      <SearchResults
        searchParams={searchParams}
        locale={locale}
        base={`/${localeSegment(locale)}/buscar`}
      />
    </Suspense>
  );
}
