import type { PublicTaxiRide } from '@vtp/shared-types';

/** Half the side of the map, in degrees (about 600 m): a few blocks around the driver. */
const HALF_SPAN = 0.0055;

/** The embedded OpenStreetMap map of a point: a marker in the middle, no script of ours (ADR-337). */
export function embeddedMapUrl(latitude: number, longitude: number): string {
  const bbox = [
    longitude - HALF_SPAN,
    latitude - HALF_SPAN,
    longitude + HALF_SPAN,
    latitude + HALF_SPAN,
  ]
    .map((n) => n.toFixed(5))
    .join(',');
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${latitude.toFixed(5)},${longitude.toFixed(5)}`;
}

/** A small map around a point, refreshed with the page, and a link to open it in a maps app. */
export function PointMap({
  latitude,
  longitude,
  title,
  linkLabel,
}: {
  latitude: number;
  longitude: number;
  title: string;
  linkLabel: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <iframe
        title={title}
        src={embeddedMapUrl(latitude, longitude)}
        loading="lazy"
        referrerPolicy="no-referrer"
        sandbox="allow-scripts allow-same-origin"
        className="h-64 w-full rounded-md border"
      />
      <a
        href={`https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`}
        target="_blank"
        rel="noreferrer"
        className="text-sm underline"
      >
        {linkLabel}
      </a>
    </div>
  );
}

/**
 * Where the driver is while the ride is open (ADR-041, ADR-043): a small map around their last
 * location, refreshed with the page, and a link to open it in a maps app (ADR-337).
 */
export function DriverMap({ ride, label }: { ride: PublicTaxiRide; label: string }) {
  if (!ride.driverLocation) return null;
  const { latitude, longitude } = ride.driverLocation;
  return (
    <div className="flex flex-col gap-2">
      <iframe
        title={label}
        src={embeddedMapUrl(latitude, longitude)}
        loading="lazy"
        referrerPolicy="no-referrer"
        sandbox="allow-scripts allow-same-origin"
        className="h-64 w-full rounded-md border"
      />
      <a
        href={`https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`}
        target="_blank"
        rel="noreferrer"
        className="text-sm underline"
      >
        {label}
      </a>
    </div>
  );
}
