import type { RoutePoint } from '@vtp/shared-types';
import { previewPoints } from '@/lib/route-track-preview';

const WIDTH = 360;
const HEIGHT = 140;

/** A drawing of the line a route follows (the panel has no map): start in green, end in red. */
export function RouteTrackPreview({ points }: { points: RoutePoint[] }) {
  const drawn = previewPoints(points, WIDTH, HEIGHT);
  if (drawn.length < 2) return null;
  const first = drawn[0]!;
  const last = drawn.at(-1)!;
  return (
    <svg
      role="img"
      aria-label="Trazado de la ruta"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="h-auto w-full max-w-md rounded-md border bg-muted/30"
    >
      <polyline
        points={drawn.map((p) => `${p.x},${p.y}`).join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
        strokeLinejoin="round"
        strokeLinecap="round"
        className="text-primary"
      />
      <circle cx={first.x} cy={first.y} r={5} className="fill-green-600" />
      <circle cx={last.x} cy={last.y} r={5} className="fill-red-600" />
    </svg>
  );
}
