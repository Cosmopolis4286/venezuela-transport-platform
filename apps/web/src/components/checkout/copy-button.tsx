'use client';

import { Check, Copy, Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';

/** Copies `value` (a payment reference, account number or booking code) with visible feedback. */
export function CopyButton({
  value,
  label,
  copied,
  aria,
}: {
  value: string;
  label: string;
  copied: string;
  aria: string;
}) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), 2000);
    return () => clearTimeout(timer);
  }, [done]);
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-label={aria}
      className="h-7 gap-1 px-2 text-xs"
      onClick={() => {
        void navigator.clipboard
          ?.writeText(value)
          .then(() => setDone(true))
          .catch(() => undefined);
      }}
    >
      {done ? (
        <Check className="h-3.5 w-3.5" aria-hidden />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden />
      )}
      <span aria-live="polite">{done ? copied : label}</span>
    </Button>
  );
}

/** Opens the browser's print dialog (also "save as PDF") for the ticket page. */
export function PrintButton({ label }: { label: string }) {
  return (
    <Button
      type="button"
      variant="outline"
      className="w-fit print:hidden"
      onClick={() => window.print()}
    >
      <Printer className="h-4 w-4" aria-hidden />
      {label}
    </Button>
  );
}
