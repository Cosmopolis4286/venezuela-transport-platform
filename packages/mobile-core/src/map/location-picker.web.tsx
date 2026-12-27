import type { PickedPoint } from './location-picker';

/** The web build has no native map. */
export function LocationPicker(_: {
  value: PickedPoint | null;
  onChange: (point: PickedPoint) => void;
  known?: (PickedPoint & { id: string })[];
  label: string;
  height?: number;
}) {
  return null;
}
