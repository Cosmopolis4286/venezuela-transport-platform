import {
  effectiveBody,
  effectiveDriver,
  type LayoutSeat,
  type SeatMapShape,
  type VehicleBody,
} from '@vtp/shared-types';
import { cn } from '@/lib/utils';

/** A seat cell and its gap, in rem: the same numbers size the drawing around the seats. */
const CELL = 2.75;
const GAP = 0.5;

/** What `renderCell` gets for each cell of the grid. */
export interface SeatCellInfo {
  seat: LayoutSeat | undefined;
  row: number;
  column: number;
  /** The driver's cell: the map draws a steering wheel there unless the caller says otherwise. */
  driver: boolean;
}

/** A steering wheel: where the driver sits (not sold). */
export function SteeringWheel({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className={cn('h-6 w-6 text-muted-foreground/70', className)}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    >
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="2" />
      <path d="M3.5 10.5 10 12M20.5 10.5 14 12M12 14v7" />
    </svg>
  );
}

/** The driver's cell: a steering wheel, never a button. */
export function DriverCell() {
  return (
    <span
      role="img"
      aria-label="Conductor"
      className="flex h-11 w-11 items-center justify-center rounded-full border border-dashed border-muted-foreground/30"
    >
      <SteeringWheel />
    </span>
  );
}

/** How each vehicle is drawn: how round the nose is, how tall the windshield, wheels, side doors. */
const FRAMES: Record<
  VehicleBody,
  { body: string; hood: string; windshield: string; wheels: boolean; label: string }
> = {
  car: {
    body: 'rounded-t-[3.25rem] rounded-b-[1.75rem]',
    hood: 'pt-9',
    windshield: 'h-2.5 w-3/5',
    wheels: true,
    label: 'Carro',
  },
  suv: {
    body: 'rounded-t-[2.75rem] rounded-b-[1.25rem]',
    hood: 'pt-8',
    windshield: 'h-2.5 w-2/3',
    wheels: true,
    label: 'Camioneta',
  },
  van: {
    body: 'rounded-t-[2rem] rounded-b-xl',
    hood: 'pt-7',
    windshield: 'h-3 w-4/5',
    wheels: true,
    label: 'Van',
  },
  bus: {
    body: 'rounded-t-[2.25rem] rounded-b-2xl',
    hood: 'pt-3',
    windshield: 'h-3 w-[88%]',
    wheels: true,
    label: 'Autobús',
  },
};

/**
 * The seats of one deck drawn inside the vehicle they belong to (ADR-346): a rounded nose with a
 * windshield, wheels on both sides and the steering wheel where the driver sits, instead of a plain
 * rectangle. The caller says what each cell is (a seat to pick, a seat to edit, a plain label);
 * seats and aisle gaps come from the map's grid.
 */
export function VehicleSeatMap({
  map,
  deck = 0,
  renderCell,
  className,
}: {
  map: SeatMapShape;
  deck?: number;
  renderCell: (cell: SeatCellInfo) => React.ReactNode;
  className?: string;
}) {
  const body = effectiveBody(map);
  const frame = FRAMES[body];
  const driver = deck === 0 ? effectiveDriver(map) : null;
  const width = map.columns * CELL + (map.columns - 1) * GAP;
  return (
    <div
      role="group"
      aria-label={frame.label}
      className={cn('relative mx-3 w-fit', className)}
      data-body={body}
    >
      {frame.wheels
        ? (['left', 'right'] as const).flatMap((side) =>
            [0.22, 0.78].map((at) => (
              <span
                key={`${side}${at}`}
                aria-hidden
                className={cn(
                  'absolute h-9 w-2 -translate-y-1/2 rounded-full bg-foreground/70',
                  side === 'left' ? '-left-1.5' : '-right-1.5',
                )}
                style={{ top: `${at * 100}%` }}
              />
            )),
          )
        : null}
      <div
        className={cn(
          'relative flex flex-col items-center gap-2 border-2 bg-gradient-to-b from-muted/70 to-muted/20 px-4 pb-4 shadow-inner',
          frame.body,
          frame.hood,
        )}
      >
        <span
          aria-hidden
          className={cn(
            'absolute top-2 rounded-full border border-sky-300/60 bg-sky-100/70',
            frame.windshield,
          )}
        />
        {body === 'bus' && deck === 0 ? (
          <div className="flex items-center self-stretch pt-3" style={{ width }}>
            <SteeringWheel className="h-7 w-7 shrink-0" />
            <span aria-hidden className="ml-auto h-1 w-8 rounded bg-emerald-500/60" />
          </div>
        ) : null}
        <div
          className="grid"
          style={{
            gridTemplateColumns: `repeat(${map.columns}, ${CELL}rem)`,
            gap: `${GAP}rem`,
          }}
        >
          {Array.from({ length: map.rows }, (_, row) =>
            Array.from({ length: map.columns }, (_, column) => {
              const seat = map.seats.find(
                (s) => s.deck === deck && s.row === row && s.column === column,
              );
              const isDriver = driver?.row === row && driver.column === column && !seat;
              return (
                <div
                  key={`${row}:${column}`}
                  className="flex h-11 w-11 items-center justify-center"
                >
                  {renderCell({ seat, row, column, driver: Boolean(isDriver) })}
                </div>
              );
            }),
          )}
        </div>
        <span aria-hidden className="mt-1 h-1.5 w-2/5 rounded-full bg-foreground/15" />
      </div>
    </div>
  );
}
