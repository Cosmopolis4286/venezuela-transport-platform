'use client';

import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Opens the browser's print dialog; the panel's menus and filters do not print (`print:hidden`). */
export function PrintButton({ label = 'Imprimir' }: { label?: string }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="print:hidden"
      onClick={() => window.print()}
    >
      <Printer aria-hidden className="mr-2 h-4 w-4" />
      {label}
    </Button>
  );
}
