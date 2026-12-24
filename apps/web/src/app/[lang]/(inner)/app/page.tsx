import { localeSegment, whatsappLink } from '@vtp/shared-types';
import {
  BellRing,
  Bus,
  CreditCard,
  Download as DownloadIcon,
  QrCode,
  Search,
  Smartphone,
  Ticket,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Button } from '@/components/ui/button';
import { getMessages } from '@/i18n/locale';
import type { Messages } from '@/i18n/messages';
import { qrSvg } from '@/lib/qr-svg';
import { getSupport } from '@/lib/server/network';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.support.appTitle, description: t.support.appIntro };
}

/** One icon per feature card, in the order of `t.appPage.features`. */
const FEATURE_ICONS = [Search, Bus, CreditCard, QrCode, BellRing, Ticket];

/**
 * `/es/app`: one stable link to share (WhatsApp quick replies, posters) that sends people to the
 * Android app, wherever `ANDROID_APP_URL` points today (the APK during the pilot, Google Play later).
 * It also explains what the app does and how to install it, and says plainly that it is optional:
 * everything works on the web too.
 */
export default async function AppPage() {
  const { t, locale } = await getMessages();
  const seg = localeSegment(locale);
  return (
    <div className="flex flex-col gap-16">
      <section className="grid items-center gap-10 md:grid-cols-[1.2fr_1fr]">
        <div className="flex flex-col gap-5">
          <p className="text-sm font-medium uppercase tracking-wide text-primary">
            {t.appPage.kicker}
          </p>
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
            {t.support.appTitle}
          </h1>
          <p className="max-w-xl text-lg text-muted-foreground">{t.support.appIntro}</p>
          <Suspense fallback={<div className="h-12" aria-hidden />}>
            <Download t={t} />
          </Suspense>
        </div>
        <TicketMockup t={t.appPage} />
      </section>

      <section aria-labelledby="app-features" className="flex flex-col gap-6">
        <h2 id="app-features" className="text-2xl font-semibold tracking-tight">
          {t.appPage.featuresTitle}
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {t.appPage.features.map((feature, i) => {
            const Icon = FEATURE_ICONS[i] ?? Smartphone;
            return (
              <li key={feature.title} className="flex gap-4 rounded-xl border bg-card p-5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="size-5" aria-hidden />
                </span>
                <div>
                  <h3 className="font-semibold">{feature.title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{feature.text}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <Suspense fallback={null}>
        <Steps t={t.appPage} />
      </Suspense>

      <section
        aria-labelledby="app-optional"
        className="grid gap-6 rounded-2xl bg-muted/50 p-6 sm:p-8 md:grid-cols-2"
      >
        <div className="flex flex-col gap-3">
          <h2 id="app-optional" className="text-2xl font-semibold tracking-tight">
            {t.appPage.noAppTitle}
          </h2>
          <p className="text-muted-foreground">{t.appPage.noAppText}</p>
          <div className="mt-2 flex flex-wrap gap-3">
            <Button asChild>
              <Link href={`/${seg}/buscar`}>{t.appPage.searchWeb}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/${seg}/buscar-reserva`}>{t.appPage.myBooking}</Link>
            </Button>
            <Suspense fallback={null}>
              <WhatsApp t={t.support} />
            </Suspense>
          </div>
        </div>
        <div className="flex flex-col gap-2 self-start rounded-xl border bg-background p-5">
          <h3 className="font-semibold">{t.appPage.iphoneTitle}</h3>
          <p className="text-sm text-muted-foreground">{t.appPage.iphoneText}</p>
          <p className="text-sm text-muted-foreground">{t.support.appIphone}</p>
        </div>
      </section>

      <section aria-labelledby="app-faq" className="flex max-w-3xl flex-col gap-4">
        <h2 id="app-faq" className="text-2xl font-semibold tracking-tight">
          {t.appPage.faqTitle}
        </h2>
        <div className="divide-y rounded-xl border bg-card">
          {t.appPage.faq.map((item) => (
            <details key={item.q} className="group p-4">
              <summary className="cursor-pointer list-none font-medium marker:hidden [&::-webkit-details-marker]:hidden">
                <span className="flex items-center justify-between gap-4">
                  {item.q}
                  <span
                    aria-hidden
                    className="text-muted-foreground transition-transform group-open:rotate-45"
                  >
                    +
                  </span>
                </span>
              </summary>
              <p className="mt-2 text-sm text-muted-foreground">{item.a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}

/** The download button and, on a computer, a QR code to take it to the phone. */
async function Download({ t }: { t: Messages }) {
  const { androidApp } = await getSupport();
  if (!androidApp) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-dashed p-4">
        <Smartphone className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <p className="font-medium">{t.support.appSoon}</p>
      </div>
    );
  }
  const qr = qrSvg(androidApp, 2);
  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="flex flex-col gap-2">
        <Button asChild size="lg" className="h-12 px-6 text-base">
          <a href={androidApp} rel="noopener noreferrer">
            <DownloadIcon className="size-5" aria-hidden />
            {t.support.appAndroid}
          </a>
        </Button>
        <span className="text-sm text-muted-foreground">{t.appPage.free}</span>
      </div>
      <figure className="hidden items-center gap-3 rounded-xl border bg-card p-3 md:flex">
        <svg
          viewBox={`0 0 ${qr.size} ${qr.size}`}
          className="size-24 shrink-0"
          role="img"
          aria-label={t.appPage.scanTitle}
          shapeRendering="crispEdges"
        >
          <rect width={qr.size} height={qr.size} fill="#fff" />
          <path d={qr.path} fill="#000" />
        </svg>
        <figcaption className="max-w-40 text-sm">
          <span className="block font-medium">{t.appPage.scanTitle}</span>
          <span className="text-muted-foreground">{t.appPage.scanText}</span>
        </figcaption>
      </figure>
    </div>
  );
}

/** Install steps: the direct-download file needs one extra permission on Android; a store does not. */
async function Steps({ t }: { t: Messages['appPage'] }) {
  const { androidApp } = await getSupport();
  if (!androidApp) return null;
  const isFile = /\.apk(\?|#|$)/i.test(androidApp);
  const steps = isFile ? t.steps : t.stepsStore;
  return (
    <section aria-labelledby="app-steps" className="flex flex-col gap-6">
      <h2 id="app-steps" className="text-2xl font-semibold tracking-tight">
        {t.stepsTitle}
      </h2>
      <ol className="grid gap-4 md:grid-cols-3">
        {steps.map((text, i) => (
          <li key={text} className="flex gap-4 rounded-xl border bg-card p-5">
            <span
              aria-hidden
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground"
            >
              {i + 1}
            </span>
            <p className="text-sm">{text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

async function WhatsApp({ t }: { t: Messages['support'] }) {
  const number = (await getSupport()).whatsapp;
  if (!number) return null;
  return (
    <Button asChild variant="ghost">
      <a href={whatsappLink(number, t.message)} target="_blank" rel="noopener noreferrer">
        {t.whatsapp}
      </a>
    </Button>
  );
}

/** A phone with a sample ticket: decorative, so a screen reader skips it. */
function TicketMockup({ t }: { t: Messages['appPage'] }) {
  const qr = qrSvg('VTP', 2);
  return (
    <div className="mx-auto w-full max-w-64" aria-hidden>
      <div className="rounded-[2.5rem] border-8 border-foreground/90 bg-background p-3 shadow-xl">
        <div className="mx-auto mb-3 h-1.5 w-16 rounded-full bg-foreground/20" />
        <div className="flex flex-col gap-3 rounded-2xl bg-primary p-4 text-primary-foreground">
          <p className="text-xs uppercase tracking-wide opacity-80">{t.sampleLabel}</p>
          <p className="text-lg font-semibold leading-tight">{t.sampleRoute}</p>
          <p className="text-sm opacity-90">{t.sampleSeat}</p>
          <svg
            viewBox={`0 0 ${qr.size} ${qr.size}`}
            className="mx-auto size-32 rounded-lg bg-white p-1"
            shapeRendering="crispEdges"
          >
            <path d={qr.path} fill="#000" />
          </svg>
        </div>
        <p className="mt-3 text-center text-xs text-muted-foreground">{t.sampleCaption}</p>
      </div>
    </div>
  );
}
