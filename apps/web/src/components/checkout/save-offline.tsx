'use client';

import { CloudOff, Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { connectionText } from '@/i18n/connection';

/** Must match `TICKETS_CACHE` in `public/sw.js`. */
const CACHE = 'vtp-saved-tickets-v1';

type State = 'unknown' | 'off' | 'saving' | 'saved' | 'failed';

async function store(path: string): Promise<boolean> {
  const response = await fetch(path, {
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'text/html' },
  });
  if (!response.ok || !(response.headers.get('content-type') ?? '').includes('text/html')) {
    return false;
  }
  const headers = new Headers(response.headers);
  headers.set('x-saved-at', String(Date.now()));
  const saved = new Response(await response.blob(), { status: 200, headers });
  await (await caches.open(CACHE)).put(path, saved);
  return true;
}

/**
 * "Save ticket for offline use": keeps this booking page in the device's cache (the service worker
 * serves it when the network fails). It is opt-in, kept 30 days, and refreshed each time the page
 * is opened online while saved, so the boarding status stays current. Same idea as the mobile
 * app's saved tickets (ADR-050); the page already hides most of the document number.
 */
export function SaveOffline({ segment }: { segment: string }) {
  const text = connectionText(segment);
  const [state, setState] = useState<State>('unknown');

  useEffect(() => {
    if (typeof caches === 'undefined') return;
    const path = window.location.pathname;
    let alive = true;
    void caches
      .open(CACHE)
      .then((cache) => cache.match(path))
      .then(async (hit) => {
        if (!alive) return;
        if (!hit) {
          setState('off');
          return;
        }
        setState('saved');
        if (navigator.onLine) await store(path).catch(() => false);
      })
      .catch(() => alive && setState('off'));
    return () => {
      alive = false;
    };
  }, []);

  if (state === 'unknown' || typeof caches === 'undefined') return null;
  const path = () => window.location.pathname;
  const save = () => {
    setState('saving');
    store(path())
      .then((ok) => setState(ok ? 'saved' : 'failed'))
      .catch(() => setState('failed'));
  };
  const remove = () => {
    void caches
      .open(CACHE)
      .then((cache) => cache.delete(path()))
      .finally(() => setState('off'));
  };
  const saved = state === 'saved';
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-dashed p-4 print:hidden">
      <div className="flex flex-wrap items-center gap-3">
        {saved ? (
          <span className="flex items-center gap-2 text-sm font-medium text-emerald-700">
            <Check aria-hidden className="size-4" /> {text.saved}
          </span>
        ) : (
          <Button type="button" variant="outline" onClick={save} disabled={state === 'saving'}>
            <CloudOff aria-hidden className="size-4" /> {text.saveTicket}
          </Button>
        )}
        {saved ? (
          <Button type="button" variant="ghost" size="sm" onClick={remove}>
            {text.removeSaved}
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground">{saved ? text.savedHint : text.saveHint}</p>
      {state === 'failed' ? (
        <p role="alert" className="text-sm text-destructive">
          {text.saveFailed}
        </p>
      ) : null}
    </div>
  );
}
