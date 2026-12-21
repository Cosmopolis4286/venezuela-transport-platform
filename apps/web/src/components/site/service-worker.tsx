'use client';

import { useEffect } from 'react';

/** Registers the service worker (`public/sw.js`) in production builds only: in development it would cache stale code. */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    void navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined);
  }, []);
  return null;
}
