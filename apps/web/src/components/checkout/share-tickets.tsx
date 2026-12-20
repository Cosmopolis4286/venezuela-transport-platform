'use client';

import { MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * "Share on WhatsApp": opens WhatsApp with the booking code and the link to the lookup page
 * (ADR-168). The link is built in the browser, from the address the person is already on. It
 * carries only the code: whoever opens it still needs a passenger's ID number.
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
}) {
  const share = () => {
    const link = `${window.location.origin}/${segment}/buscar-reserva?codigo=${encodeURIComponent(code)}`;
    const text = message
      .replace('{route}', route)
      .replace('{when}', when)
      .replace('{code}', code)
      .replace('{link}', link);
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };
  return (
    <div className="flex flex-col gap-2 print:hidden">
      <h3 className="font-medium">{title}</h3>
      <p className="text-sm text-muted-foreground">{hint}</p>
      <div>
        <Button type="button" variant="outline" onClick={share}>
          <MessageCircle aria-hidden className="size-4" /> {label}
        </Button>
      </div>
    </div>
  );
}
