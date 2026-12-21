'use client';

import { Check, Link2, MessageCircle, Share2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';

/**
 * "Share your tickets" card: WhatsApp, copy the link, and (as `children`) the e-mail form (ADR-168).
 * The link is built in the browser, from the address the person is already on. It carries only the
 * code: whoever opens it still needs a passenger's ID number.
 */
export function ShareTickets({
  segment,
  code,
  route,
  when,
  label,
  message,
  title,
  hint,
  copyLabel,
  copiedLabel,
  emailHeading,
  children,
}: {
  segment: string;
  code: string;
  route: string;
  when: string;
  label: string;
  /** With `{route}`, `{when}`, `{code}` and `{link}`. */
  message: string;
  title: string;
  hint: string;
  copyLabel: string;
  copiedLabel: string;
  /** Heading above `children`. */
  emailHeading?: string;
  /** The e-mail form, when the page has one. */
  children?: ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const link = () =>
    `${window.location.origin}/${segment}/buscar-reserva?codigo=${encodeURIComponent(code)}`;
  const share = () => {
    const text = message
      .replace('{route}', route)
      .replace('{when}', when)
      .replace('{code}', code)
      .replace('{link}', link());
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };
  const copy = () => {
    void navigator.clipboard
      ?.writeText(link())
      .then(() => setCopied(true))
      .catch(() => undefined);
  };
  return (
    <section
      aria-labelledby="share-title"
      className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-sm print:hidden"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Share2 aria-hidden className="size-5" />
        </span>
        <div className="flex flex-col gap-0.5">
          <h2 id="share-title" className="text-lg font-semibold leading-tight">
            {title}
          </h2>
          <p className="text-sm text-muted-foreground">{hint}</p>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button
          type="button"
          onClick={share}
          className="bg-emerald-600 text-white hover:bg-emerald-700"
        >
          <MessageCircle aria-hidden className="size-4" /> {label}
        </Button>
        <Button type="button" variant="outline" onClick={copy}>
          {copied ? (
            <Check aria-hidden className="size-4 text-emerald-600" />
          ) : (
            <Link2 aria-hidden className="size-4" />
          )}{' '}
          <span aria-live="polite">{copied ? copiedLabel : copyLabel}</span>
        </Button>
      </div>
      {children ? (
        <div className="flex flex-col gap-2 border-t pt-4">
          {emailHeading ? <h3 className="text-sm font-medium">{emailHeading}</h3> : null}
          {children}
        </div>
      ) : null}
    </section>
  );
}
