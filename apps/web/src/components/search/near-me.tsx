'use client';

import { distanceKm } from '@vtp/shared-types';
import { useState } from 'react';
import { Button } from '@/components/ui/button';

export interface NearMeStop {
  id: string;
  name: string;
  city: string;
  latitude: number;
  longitude: number;
}

export interface NearMeLabels {
  button: string;
  none: string;
  failed: string;
  privacy: string;
  /** Translated template with `{name}` and `{km}`. */
  nearest: string;
}

/** Stops farther than this are not "near": better to let the person choose. */
const MAX_KM = 30;

/**
 * Picks the origin stop closest to the passenger. The GPS position never leaves the phone: the
 * distance is computed here from the stops the page already has (ADR-064).
 */
export function NearMe({ stops, labels }: { stops: NearMeStop[]; labels: NearMeLabels }) {
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function locate() {
    if (!('geolocation' in navigator)) return setMessage(labels.failed);
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setBusy(false);
        let best: { stop: NearMeStop; km: number } | null = null;
        for (const stop of stops) {
          const km = distanceKm(coords, stop);
          if (!best || km < best.km) best = { stop, km };
        }
        if (!best || best.km > MAX_KM) return setMessage(labels.none);
        const select = document.getElementById('from') as HTMLSelectElement | null;
        if (select) {
          select.value = best.stop.id;
          select.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const km = Math.round(best.km * 10) / 10;
        setMessage(labels.nearest.replace('{name}', best.stop.name).replace('{km}', String(km)));
      },
      () => {
        setBusy(false);
        setMessage(labels.failed);
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  }

  return (
    <div className="flex flex-col gap-1 sm:col-span-full">
      <Button type="button" variant="outline" onClick={locate} disabled={busy} className="w-fit">
        {labels.button}
      </Button>
      <p role="status" className="text-sm">
        {message ?? <span className="text-muted-foreground">{labels.privacy}</span>}
      </p>
    </div>
  );
}
