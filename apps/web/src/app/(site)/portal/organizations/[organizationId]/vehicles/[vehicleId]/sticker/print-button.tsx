'use client';

import { Button } from '@/components/ui/button';

/** Opens the browser's print dialog; only the sticker is printed (see the page's print styles). */
export function PrintButton() {
  return <Button onClick={() => window.print()}>Imprimir pegatina</Button>;
}
