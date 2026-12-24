'use client';

import { Pause, Play } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';

const EVERY_MS = 15_000;

/**
 * Keeps the dispatch board current: every 15 s it re-reads the page while the tab is visible,
 * unless the person is typing in it or has paused it (WCAG 2.2.2). Says how old the data is and,
 * when the number of departures that need action changes, tells screen readers.
 */
export function DispatchRefresh({ needing, renderedAt }: { needing: number; renderedAt: string }) {
  const router = useRouter();
  const [paused, setPaused] = useState(false);
  const [now, setNow] = useState(() => Date.parse(renderedAt));
  const previous = useRef(needing);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const active = document.activeElement;
      // Not while a field is focused: a refresh must never get in the way of an assignment.
      if (active && active.closest('form') && active.matches('input, select, textarea')) return;
      router.refresh();
    }, EVERY_MS);
    return () => clearInterval(timer);
  }, [paused, router]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (needing === previous.current) return;
    const text =
      needing > previous.current
        ? `${needing} salidas necesitan acción: hay nuevas.`
        : `${needing} salidas necesitan acción.`;
    previous.current = needing;
    const timer = setTimeout(() => setAnnouncement(text), 0);
    return () => clearTimeout(timer);
  }, [needing]);

  const age = Math.max(0, Math.round((now - Date.parse(renderedAt)) / 1000));
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
      <span>{paused ? 'Actualización en pausa.' : `Actualizado hace ${age} s.`}</span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-pressed={paused}
        onClick={() => setPaused((p) => !p)}
      >
        {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
        {paused ? 'Reanudar actualización' : 'Pausar actualización'}
      </Button>
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>
    </div>
  );
}
