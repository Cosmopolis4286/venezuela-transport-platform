import {
  TOURISM_BOOKING_STATUS_LABELS,
  TOURISM_DEPARTURE_CAPACITY_MAX,
  TOURISM_DEPARTURE_STATUS_LABELS,
  TOURISM_DEPARTURE_STATUSES,
  type AdminTourismBooking,
  type TourismDeparture,
} from '@vtp/shared-types';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { formatDateTime } from '@/lib/labels';
import type { FormState } from '@/lib/form-state';
import { addTourismDeparture, deleteTourismDeparture, updateTourismDeparture } from './actions';

type Action = (state: FormState, form: FormData) => Promise<FormState>;

/** The three departure actions; an operator's own pass its organization along (ADR-261). */
export interface DepartureActions {
  add: Action;
  update: Action;
  remove: Action;
}

const PLATFORM_ACTIONS: DepartureActions = {
  add: addTourismDeparture,
  update: updateTourismDeparture,
  remove: deleteTourismDeparture,
};

/** An instant as the value of a datetime-local field in Venezuelan time (UTC-4). */
const caracasLocal = (iso: string) =>
  new Date(Date.parse(iso) - 4 * 3_600_000).toISOString().slice(0, 16);

/** The dated departures of an offer, with their seat limit (ADR-254). */
export function Departures({
  itemId,
  departures,
  travelers,
  actions = PLATFORM_ACTIONS,
  hidden = {},
  refund,
}: {
  itemId: string;
  departures: TourismDeparture[];
  travelers: Record<string, AdminTourismBooking[]>;
  actions?: DepartureActions;
  hidden?: Record<string, string>;
  /** Finance's refund of a paid booking (ADR-264); operators do not have it. */
  refund?: Action;
}) {
  const extra = Object.entries(hidden).map(([name, value]) => (
    <input key={name} type="hidden" name={name} value={value} />
  ));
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
              <ActionForm action={actions.update}>
                {extra}
                <input type="hidden" name="id" value={departure.id} />
                <Fields departure={departure} />
                <SubmitButton>Guardar</SubmitButton>
              </ActionForm>
              <Travelers bookings={travelers[departure.id] ?? []} refund={refund} />
              <ActionForm action={actions.remove}>
                {extra}
                <input type="hidden" name="id" value={departure.id} />
                <SubmitButton
                  confirm="Se borra esta salida."
                  confirmTitle="¿Borrar la salida?"
                  confirmLabel="Sí, borrar"
                  variant="ghost"
                >
                  Borrar
                </SubmitButton>
              </ActionForm>
            </li>
          ))}
        </ul>
        <div className="rounded-lg border border-dashed p-3">
          <p className="mb-2 text-sm font-medium">Nueva salida</p>
          <ActionForm action={actions.add} resetOnSuccess>
            {extra}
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

/** Who booked this departure (staff): the list to call or to check at the door. */
function Travelers({ bookings, refund }: { bookings: AdminTourismBooking[]; refund?: Action }) {
  if (bookings.length === 0) return null;
  return (
    <div className="my-3 overflow-x-auto rounded-md border">
      <table className="w-full text-left text-xs">
        <thead className="bg-muted/50">
          <tr>
            <th className="p-2">Código</th>
            <th className="p-2">Viajero</th>
            <th className="p-2">Contacto</th>
            <th className="p-2">Cupos</th>
            <th className="p-2">Estado</th>
            {refund ? <th className="p-2">Reembolso</th> : null}
          </tr>
        </thead>
        <tbody>
          {bookings.map((booking) => (
            <tr key={booking.id} className="border-t">
              <td className="p-2 font-mono">{booking.code}</td>
              <td className="p-2">{booking.traveler.name}</td>
              <td className="p-2">
                {booking.contactName} · {booking.contactPhone}
              </td>
              <td className="p-2">{booking.seats}</td>
              <td className="p-2">{TOURISM_BOOKING_STATUS_LABELS[booking.status]}</td>
              {refund ? (
                <td className="p-2">
                  {booking.status === 'confirmed' ? (
                    <ActionForm action={refund}>
                      <input type="hidden" name="id" value={booking.id} />
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          name="seats"
                          type="number"
                          min={1}
                          max={booking.seats}
                          placeholder={`Cupos (todos: ${booking.seats})`}
                          aria-label="Cupos a cancelar"
                          className="w-36"
                        />
                        <Select name="refundPercent" defaultValue="100" aria-label="Porcentaje">
                          {[100, 75, 50, 25, 0].map((percent) => (
                            <option key={percent} value={percent}>
                              {percent === 0 ? 'Sin reembolso' : `${percent} %`}
                            </option>
                          ))}
                        </Select>
                        <SubmitButton
                          confirm="Se cancela la salida y se devuelve el dinero a todos los viajeros con reserva. No se puede deshacer."
                          confirmTitle="¿Cancelar la salida y reembolsar?"
                          confirmLabel="Sí, cancelar y reembolsar"
                          variant="outline"
                        >
                          Cancelar y reembolsar
                        </SubmitButton>
                      </div>
                    </ActionForm>
                  ) : null}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
