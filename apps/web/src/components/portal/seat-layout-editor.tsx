'use client';

import {
  SEAT_LAYOUT_LIMITS,
  SEAT_LAYOUT_PRESET_LABELS,
  SEAT_LAYOUT_PRESETS,
  VEHICLE_BODIES,
  VEHICLE_BODY_LABELS,
  effectiveBody,
  effectiveDriver,
  layoutProblem,
  presetLayout,
  renumberSeats,
  type LayoutSeat,
  type SeatLayoutInput,
  type SeatLayoutPreset,
  type VehicleBody,
} from '@vtp/shared-types';
import { useState } from 'react';
import { DriverCell, VehicleSeatMap } from '@/components/seats/vehicle-seat-map';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import type { FormState } from '@/lib/form-state';
import { cn } from '@/lib/utils';

const DECK_LABELS = ['Planta baja', 'Planta alta'];

/**
 * Grid editor for a seat map: click a cell to add or remove a seat. Seats are renumbered
 * front to back after every change; the layout is sent to the action as JSON.
 */
export function SeatLayoutEditor({
  action,
  hidden,
  initial,
  submitLabel,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  hidden: Record<string, string>;
  initial?: SeatLayoutInput;
  submitLabel: string;
}) {
  const [layout, setLayout] = useState<SeatLayoutInput>(() => initial ?? presetLayout('car_4'));
  // What a tap on a cell does: put or remove a seat, or say where the driver sits.
  const [tool, setTool] = useState<'seat' | 'driver'>('seat');
  const problem = layoutProblem(layout);
  const driver = effectiveDriver(layout);
  const body = effectiveBody(layout);

  const resize = (patch: Partial<Pick<SeatLayoutInput, 'decks' | 'rows' | 'columns'>>) =>
    setLayout((current) => {
      const next = { ...current, ...patch };
      // Drop seats that no longer fit.
      const seats = current.seats.filter(
        (s) => s.deck < next.decks && s.row < next.rows && s.column < next.columns,
      );
      const keepsDriver =
        next.driver && next.driver.row < next.rows && next.driver.column < next.columns;
      return { ...next, seats: renumberSeats(seats), driver: keepsDriver ? next.driver : null };
    });

  const toggle = (deck: number, row: number, column: number) =>
    setLayout((current) => {
      if (tool === 'driver') {
        // The driver sits in a free cell of the lower deck; tapping it again takes it away.
        if (deck !== 0) return current;
        const here = effectiveDriver(current);
        const same = here?.row === row && here.column === column;
        const seats = current.seats.filter(
          (s) => !(s.deck === 0 && s.row === row && s.column === column),
        );
        return {
          ...current,
          seats: renumberSeats(seats),
          driver: same ? null : { row, column },
        };
      }
      const exists = current.seats.some(
        (s) => s.deck === deck && s.row === row && s.column === column,
      );
      const seats: LayoutSeat[] = exists
        ? current.seats.filter((s) => !(s.deck === deck && s.row === row && s.column === column))
        : [...current.seats, { number: '', deck, row, column }];
      // A seat where the driver was takes the driver's place.
      const here = effectiveDriver(current);
      const onDriver = deck === 0 && here?.row === row && here.column === column;
      return {
        ...current,
        seats: renumberSeats(seats),
        driver: onDriver && !exists ? null : (current.driver ?? (here ? here : null)),
      };
    });

  return (
    <ActionForm action={action} hidden={{ ...hidden, layout: JSON.stringify(layout) }}>
      <div className="grid gap-4 sm:grid-cols-[2fr_1fr_1fr_1fr]">
        <Field label="Nombre" htmlFor="layout-name">
          <Input
            id="layout-name"
            value={layout.name}
            onChange={(e) => setLayout((c) => ({ ...c, name: e.target.value }))}
            placeholder="Buscama 2-1"
          />
        </Field>
        <Field label="Pisos" htmlFor="layout-decks">
          <Select
            id="layout-decks"
            value={layout.decks}
            onChange={(e) => resize({ decks: Number(e.target.value) })}
          >
            <option value={1}>1</option>
            <option value={2}>2</option>
          </Select>
        </Field>
        <Field label="Filas" htmlFor="layout-rows">
          <Input
            id="layout-rows"
            type="number"
            min={1}
            max={SEAT_LAYOUT_LIMITS.maxRows}
            value={layout.rows}
            onChange={(e) => resize({ rows: Number(e.target.value) })}
          />
        </Field>
        <Field label="Columnas" htmlFor="layout-columns">
          <Input
            id="layout-columns"
            type="number"
            min={SEAT_LAYOUT_LIMITS.minColumns}
            max={SEAT_LAYOUT_LIMITS.maxColumns}
            value={layout.columns}
            onChange={(e) => resize({ columns: Number(e.target.value) })}
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-[2fr_1fr_1fr_1fr]">
        <Field label="Forma del vehículo" htmlFor="layout-body">
          <Select
            id="layout-body"
            value={body}
            onChange={(e) =>
              setLayout((c) => ({
                ...c,
                body: e.target.value as VehicleBody,
                // A coach draws its cab in front: no driver cell among the seats.
                driver: e.target.value === 'bus' ? null : effectiveDriver(c),
              }))
            }
          >
            {VEHICLE_BODIES.map((option) => (
              <option key={option} value={option}>
                {VEHICLE_BODY_LABELS[option]}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {initial ? null : (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Empezar desde:</span>
          {SEAT_LAYOUT_PRESETS.map((preset: SeatLayoutPreset) => (
            <Button
              key={preset}
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setLayout(presetLayout(preset))}
            >
              {SEAT_LAYOUT_PRESET_LABELS[preset]}
            </Button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Al tocar una casilla:</span>
        <Button
          type="button"
          size="sm"
          variant={tool === 'seat' ? 'default' : 'outline'}
          aria-pressed={tool === 'seat'}
          onClick={() => setTool('seat')}
        >
          Poner o quitar puesto
        </Button>
        <Button
          type="button"
          size="sm"
          variant={tool === 'driver' ? 'default' : 'outline'}
          aria-pressed={tool === 'driver'}
          onClick={() => setTool('driver')}
        >
          Marcar al conductor
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        {tool === 'driver'
          ? 'Toca la casilla donde va el conductor (no se vende); tócala otra vez para quitarlo.'
          : 'Toca una casilla para poner o quitar un puesto; las casillas vacías son pasillo.'}{' '}
        El frente del vehículo está arriba. {layout.seats.length} puestos para vender
        {driver ? ' (el conductor no cuenta)' : ''}.
      </p>

      <div className="flex flex-wrap gap-6">
        {Array.from({ length: layout.decks }, (_, deck) => (
          <SeatGrid key={deck} layout={layout} deck={deck} onToggle={toggle} />
        ))}
      </div>

      {problem ? <p className="text-sm text-destructive">{problem}</p> : null}
      <div>
        <SubmitButton disabled={Boolean(problem) || layout.name.trim().length < 2}>
          {submitLabel}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

function SeatGrid({
  layout,
  deck,
  onToggle,
}: {
  layout: SeatLayoutInput;
  deck: number;
  onToggle?: (deck: number, row: number, column: number) => void;
}) {
  return (
    <figure className="flex flex-col gap-2">
      {layout.decks > 1 ? (
        <figcaption className="text-sm font-medium">{DECK_LABELS[deck]}</figcaption>
      ) : null}
      <VehicleSeatMap
        map={layout}
        deck={deck}
        renderCell={({ seat, row, column, driver }) => {
          const label = seat
            ? `Puesto ${seat.number}, fila ${row + 1}, columna ${column + 1}`
            : driver
              ? `Conductor, fila ${row + 1}, columna ${column + 1}`
              : `Pasillo, fila ${row + 1}, columna ${column + 1}`;
          if (!onToggle) {
            if (driver) return <DriverCell />;
            return seat ? (
              <div
                aria-label={label}
                className="flex h-10 w-10 items-center justify-center rounded-md border bg-background text-xs font-medium"
              >
                {seat.number}
              </div>
            ) : null;
          }
          return (
            <button
              type="button"
              aria-label={label}
              aria-pressed={Boolean(seat)}
              onClick={() => onToggle(deck, row, column)}
              className={cn(
                'flex h-10 w-10 items-center justify-center rounded-md text-xs font-medium transition-colors',
                seat
                  ? 'border border-primary bg-primary text-primary-foreground'
                  : driver
                    ? 'rounded-full border border-dashed border-primary/60 bg-primary/5'
                    : 'border border-dashed border-muted-foreground/30 text-transparent hover:border-muted-foreground',
              )}
            >
              {seat ? seat.number : driver ? <DriverCell /> : '+'}
            </button>
          );
        }}
      />
    </figure>
  );
}

/** Read-only seat map, for members who cannot edit. */
export function SeatLayoutView({ layout }: { layout: SeatLayoutInput }) {
  return (
    <div className="flex flex-wrap gap-6">
      {Array.from({ length: layout.decks }, (_, deck) => (
        <SeatGrid key={deck} layout={layout} deck={deck} />
      ))}
    </div>
  );
}
