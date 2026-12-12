import Link from 'next/link';
import { Suspense } from 'react';
import { SearchForm } from '@/components/search/search-form';
import { getMessages } from '@/i18n/locale';

export default async function HomePage() {
  const { t } = await getMessages();
  return (
    <>
      <section className="bg-navy text-white">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-6 py-14 lg:py-20">
          <div className="flex flex-col gap-3">
            <h1 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">
              {t.home.heading}
            </h1>
            <p className="max-w-2xl text-lg text-white/80">{t.home.intro}</p>
          </div>
          <Suspense fallback={<div className="h-24 rounded-xl bg-white/10" />}>
            <div className="text-card-foreground">
              <SearchForm />
            </div>
          </Suspense>
        </div>
      </section>
      <section className="mx-auto w-full max-w-5xl px-6 py-8">
        <p className="text-sm text-muted-foreground">
          {t.home.operatorsBefore}{' '}
          <Link href="/portal" hrefLang="es" className="text-teal underline dark:text-teal-300">
            {t.home.operatorsLink}
          </Link>
          .
        </p>
      </section>
    </>
  );
}
