import {
  TOURISM_DEPARTURE_CAPACITY_MAX,
  TOURISM_DEPARTURE_STATUS_LABELS,
  TOURISM_DEPARTURE_STATUSES,
  type TourismDeparture,
} from '@vtp/shared-types';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { formatDateTime } from '@/lib/labels';
import { addTourismDeparture, deleteTourismDeparture, updateTourismDeparture } from './actions';

/** An instant as the value of a datetime-local field in Venezuelan time (UTC-4). */
const caracasLocal = (iso: string) =>
  new Date(Date.parse(iso) - 4 * 3_600_000).toISOString().slice(0, 16);

/** The dated departures of an offer, with their seat limit (ADR-254). */
export function Departures({
  itemId,
  departures,
}: {
  itemId: string;
  departures: TourismDeparture[];
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div>
          <h2 className="text-lg font-semibold">Salidas</h2>
          <p className="text-sm text-muted-foreground">
            Fechas con cupo. La web muestra las próximas abiertas con los cupos que quedan. Hora de
            Venezuela.
          </p>
        </div>
        {departures.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay salidas.</p>
        ) : null}
        <ul className="flex flex-col gap-3">
          {departures.map((departure) => (
            <li key={departure.id} className="rounded-lg border p-3">
              <p className="mb-2 text-xs text-muted-foreground">
                {formatDateTime(departure.startsAt)} · vendidos {departure.booked} de{' '}
                {departure.capacity}
              </p>
              <ActionForm action={updateTourismDeparture}>
                <input type="hidden" name="id" value={departure.id} />
                <Fields departure={departure} />
                <SubmitButton>Guardar</SubmitButton>
              </ActionForm>
              <ActionForm action={deleteTourismDeparture}>
                <input type="hidden" name="id" value={departure.id} />
                <SubmitButton variant="ghost">Borrar</SubmitButton>
              </ActionForm>
            </li>
          ))}
        </ul>
        <div className="rounded-lg border border-dashed p-3">
          <p className="mb-2 text-sm font-medium">Nueva salida</p>
          <ActionForm action={addTourismDeparture} resetOnSuccess>
            <input type="hidden" name="itemId" value={itemId} />
            <Fields />
            <SubmitButton>Agregar salida</SubmitButton>
          </ActionForm>
        </div>
      </CardContent>
    </Card>
  );
}

function Fields({ departure }: { departure?: TourismDeparture }) {
  return (
    <div className="mb-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className="flex flex-col gap-1 text-xs">
        Fecha y hora
        <Input
          type="datetime-local"
          name="startsAt"
          required
          defaultValue={departure ? caracasLocal(departure.startsAt) : ''}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs">
        Cupos
        <Input
          type="number"
          name="capacity"
          required
          min={Math.max(1, departure?.booked ?? 1)}
          max={TOURISM_DEPARTURE_CAPACITY_MAX}
          defaultValue={departure?.capacity ?? 10}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs">
        Precio por persona (US$; vacío: el «desde» de la oferta)
        <Input
          name="price"
          inputMode="decimal"
          pattern="\d{1,8}([.,]\d{1,2})?"
          defaultValue={departure?.ownPrice ?? ''}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs">
        Estado
        <Select name="status" defaultValue={departure?.status ?? 'open'}>
          {TOURISM_DEPARTURE_STATUSES.map((status) => (
            <option key={status} value={status}>
              {TOURISM_DEPARTURE_STATUS_LABELS[status]}
            </option>
          ))}
        </Select>
      </label>
    </div>
  );
}
