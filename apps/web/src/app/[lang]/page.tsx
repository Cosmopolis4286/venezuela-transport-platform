import { Check, Clock, ShieldCheck, Tag } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { SearchForm } from '@/components/search/search-form';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { getMessages } from '@/i18n/locale';

const TRUST_ICONS = [ShieldCheck, Clock, Tag];

export default async function HomePage() {
  const { t } = await getMessages();
  const l = t.landing;
  return (
    <>
      <section className="relative overflow-hidden bg-navy text-white">
        <div className="absolute inset-0 bg-gradient-to-b from-navy/80 via-navy/90 to-navy" />
        <div className="container relative py-16 lg:py-24">
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl lg:text-5xl">
              {t.home.heading}
            </h1>
            <p className="mt-4 text-lg text-balance text-white/80">{t.home.intro}</p>
          </div>
          <div className="mx-auto mt-8 max-w-5xl text-card-foreground">
            <Suspense fallback={<div className="h-24 rounded-xl bg-white/10" />}>
              <SearchForm />
            </Suspense>
          </div>
          <ul className="mx-auto mt-6 flex max-w-3xl flex-wrap items-center justify-center gap-6">
            {l.trust.map((label, i) => {
              const Icon = TRUST_ICONS[i]!;
              return (
                <li key={label} className="flex items-center gap-2 text-sm text-white/80">
                  <Icon className="h-5 w-5 text-teal-300" />
                  {label}
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section aria-labelledby="how-heading" className="py-12 lg:py-16">
        <div className="container">
          <div className="mx-auto mb-10 max-w-2xl text-center">
            <h2
              id="how-heading"
              className="text-2xl font-bold tracking-tight text-navy sm:text-3xl dark:text-foreground"
            >
              {l.howTitle}
            </h2>
            <p className="mt-2 text-muted-foreground">{l.howIntro}</p>
          </div>
          <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {l.steps.map(([title, description], i) => (
              <li key={title}>
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-lg font-bold text-primary-foreground">
                  {i + 1}
                </div>
                <h3 className="mt-4 text-lg font-semibold">{title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{description}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="benefits-heading" className="bg-navy py-12 text-white lg:py-16">
        <div className="container">
          <h2 id="benefits-heading" className="text-2xl font-bold tracking-tight sm:text-3xl">
            {l.benefitsTitle}
          </h2>
          <p className="mt-2 text-white/70">{l.benefitsIntro}</p>
          <div className="mt-8 grid gap-8 lg:grid-cols-2">
            {(
              [
                [l.forPassengers, l.passengerBenefits],
                [l.forCompanies, l.companyBenefits],
              ] as const
            ).map(([heading, items]) => (
              <div key={heading}>
                <h3 className="mb-4 text-lg font-semibold">{heading}</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  {items.map(([title, description]) => (
                    <div key={title} className="rounded-lg border border-white/10 bg-white/5 p-4">
                      <h4 className="flex items-center gap-2 font-medium">
                        <Check className="h-4 w-4 text-teal-300" />
                        {title}
                      </h4>
                      <p className="mt-1 text-sm text-white/70">{description}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-12 lg:py-16">
        <div className="container">
          <Card>
            <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
              <h2 className="text-2xl font-bold tracking-tight text-navy dark:text-foreground">
                {l.ctaTitle}
              </h2>
              <p className="text-muted-foreground">{l.ctaIntro}</p>
              <Button variant="accent" size="lg" asChild>
                <Link href="/portal" hrefLang="es">
                  {t.home.operatorsLink}
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </section>
    </>
  );
}
