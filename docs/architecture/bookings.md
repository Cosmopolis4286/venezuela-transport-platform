# Reservas: viajes y puestos apartados

Módulo `apps/api/src/modules/bookings`, contratos en `packages/shared-types/src/api/bookings.ts`.
Es el paso 2 del ADR-018: los pasajeros eligen puestos y los apartan. El pago, que confirma la
reserva y emite los boletos, se describe en [payments.md](payments.md).

## Conceptos

| Concepto     | Notas                                                                                                                                                                                                                                                                                                                                                            |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Viaje**    | Un horario en una fecha de servicio (el día en que el vehículo sale del origen de la ruta). Se crea con la primera reserva (o al asignarle un vehículo, ver [despacho](dispatch.md)), con una **copia del mapa de puestos** y la capacidad, así que editar el mapa después nunca mueve un puesto vendido. Tiene un vehículo y un conductor asignados, o ninguno. |
| **Reserva**  | Los puestos de una persona en un viaje entre dos paradas. Tiene un código como `VTP-7K3QXA`, la tarifa por pasajero y el total congelados al reservar, y las horas de abordaje y llegada de su tramo.                                                                                                                                                            |
| **Pasajero** | Una fila por puesto: nombre, tipo y número de documento.                                                                                                                                                                                                                                                                                                         |

Estados de una reserva: `held` (puestos apartados hasta `expiresAt`, esperando el pago) →
`confirmed` (pagada, con un boleto por puesto, ver [payments.md](payments.md)), `cancelled`
(cancelada por el pasajero; si estaba pagada, con reembolso según la política, ver
[settlements.md](settlements.md)) o `expired` (se venció el apartado).

## Reglas

- Un puesto queda **ocupado durante todo el viaje**, sea cual sea el tramo del pasajero. Es
  simple y seguro; revender un puesto liberado en una parada intermedia es una mejora futura.
- Los apartados duran `BOOKING_HOLD_MINUTES` (15 por defecto). Hasta 6 puestos por reserva y 3
  apartados sin pagar por persona a la vez, para que no se acaparen puestos.
- Solo se pueden reservar salidas publicadas y **confirmadas para esa fecha** por el transportista:
  horario, ruta y organización activos, una tarifa para el par de paradas y una hora de abordaje
  todavía futura. Asignar un vehículo o conductor no confirma la operación. Si el vehículo asignado
  pasa a averiado o mantenimiento, la disponibilidad pública y la API bloquean nuevas reservas.
  La API vuelve a validar confirmación y disponibilidad dentro de la transacción que toma los puestos.
- Las encomiendas vinculadas a una salida (`tripId` o `scheduleId` + fecha) también requieren esa
  confirmación y una unidad disponible. Una encomienda sin salida asignada puede registrarse para
  vincularla más tarde.
- **Sin doble venta:** un índice único parcial sobre `(viaje, puesto)` de los pasajeros activos
  rechaza un segundo apartado del mismo puesto, incluso cuando dos solicitudes llegan al mismo
  tiempo (probado). La que pierde recibe `409` y un mensaje para elegir otro puesto.
- Los apartados vencidos se liberan al vuelo: las lecturas solo cuentan reservas confirmadas y
  apartados vigentes, y los puestos de los apartados vencidos se liberan antes de tomar puestos
  nuevos.
- Un horario con viajes no se puede borrar (se pausa).
- La búsqueda de salidas devuelve `seatsAvailable` y `operationalStatus` (`pending`, `confirmed`,
  `vehicle_unavailable`) por salida. `trips/availability.bookable` también es falso hasta que la
  salida esté confirmada y su vehículo asignado disponible.
- Asientos elegidos (ADR-175): `PUT /trips/seat-picks` guarda 5 minutos los asientos que alguien
  está llenando en el formulario (tabla `seat_picks`, por `holder` aleatorio del navegador).
  `pickedSeats` los publica y `POST /bookings` con `pickToken` los toma; los de otro `holder`
  responden `SEAT_TAKEN`. Bloquean todo el viaje, sin importar el tramo.

## Boleto abierto (servicio por frecuencia, ADR-032)

- En un horario con `headwayMinutes` (una unidad cada N minutos hasta `lastDepartureTime`) el
  pasajero no elige puesto: `POST /bookings` va **sin** `seatNumber` y la API asigna los números
  libres más bajos del día (1, 2, 3…). Si dos compras numeran a la vez, la que choca se renumera.
- Capacidad del día: puestos por unidad × unidades (`frequencyRuns`). La búsqueda y
  `trips/availability` devuelven `headwayMinutes` y `lastDepartsAt`.
- La reserva guarda `departsAt` = primera unidad y `arrivesAt` = llegada de la última: el boleto
  se valida desde una hora antes de la primera hasta esa llegada. `Booking.trip.headwayMinutes`
  indica que es abierto.
- Se vende hasta que sale la última unidad del día. La cancelación usa la primera unidad como hora
  de salida. No hay recordatorio de viaje.
- Al validarlo, el primer conductor (o inspector) queda en `bookings.boarding_driver_user_id`; en
  una ruta que le paga al conductor, ese es quien cobra (ADR-030).

## Validar sin señal (ADR-049)

- `GET /organizations/:id/tickets/offline` (`tickets.validate`): los boletos pagados de la empresa
  que abordan en las próximas 24 horas (y los que siguen en su ventana), con el documento
  enmascarado. La app de transportistas los guarda en un archivo por empresa
  (`apps/transport-mobile/src/lib/offline-store.ts`) al abrirse, cada 5 minutos y al volver al
  frente, y los borra a los 3 días.
- Sin señal (error de red o sin respuesta en 8 s), el escáner aplica las mismas reglas que la API
  (`inBoardingWindow`, `ticketIdFromQr`, `normalizeBookingCode` en `shared-types`) contra esa
  lista y guarda el abordaje.
- `POST /organizations/:id/tickets/offline-boardings` (`tickets.validate`, hasta 500) recibe esos
  abordajes al volver la señal. El primer abordaje de un boleto cuenta; si otro conductor ya lo
  había usado queda un `boarding_issues` `double_use`, y si la reserva se canceló entretanto,
  `not_paid`. Reenviar lo mismo no repite nada. La hora del abordaje se acepta hasta 48 h atrás y
  nunca en el futuro.
- `GET /organizations/:id/tickets/boarding-issues?date=` (`bookings.view`): lo que la empresa
  revisa; el portal lo muestra en **Salidas y pasajeros**.

## Reservas pagadas con un paquete de viajes (ADR-035)

`POST /bookings` con `tripPackId` paga con un paquete del pasajero: se gasta un viaje por puesto en
la misma transacción que toma los puestos (o numera los boletos abiertos), y la reserva queda
**confirmada** al instante, sin apartado, sin pago y **sin cargo por servicio**. Debe coincidir con
el paquete: tipo de vehículo, una ruta **urbana o suburbana**, el tramo en cualquier sentido, una
empresa que **acepta paquetes** (`organization_policies.accepts_trip_packs`, la activa un
administrador) y una salida antes de que venza el paquete. Límites: 4 reservas futuras por paquete
y una por salida. La empresa (o el conductor, si la ruta le paga a él, ADR-030) gana su tarifa,
hasta el tope por viaje del paquete.

Cancelar hasta 30 minutos antes de abordar devuelve los viajes al paquete (si no venció) y deshace
la ganancia; después, los viajes se pierden y se conserva lo ganado. Si la empresa cancela la
salida, los viajes vuelven al paquete y se deshace la ganancia.

### Abono semanal (ADR-057)

`POST /me/trip-packs/:packId/week` con `outbound` (y `return` opcional: `scheduleId`, `fromStopId`,
`toStopId`), `passenger` y `weekStart` (un lunes de las dos próximas semanas; por defecto el
siguiente) reserva de lunes a viernes con `POST /bookings` interno pagado con el paquete: el mismo
puesto que tomó el primer día si sigue libre, si no el primero libre. Con el abono el paquete admite
hasta 10 reservas futuras. La respuesta lista lo reservado y, por día, lo que no se pudo y por qué
(`NO_DEPARTURE`, `SEAT_TAKEN`, `TRIP_PACK_EXHAUSTED`…).

## Seguimiento y ETA del pasajero

`GET /me/bookings/:id/live` solo devuelve la posición y el estado del viaje al dueño de una
reserva confirmada. Cuando el conductor comparte GPS reciente y la ruta tiene coordenadas y
minutos programados por parada, también devuelve `eta`: una ventana aproximada para la parada
destino del pasajero.

La ETA se calcula con la salida real y el progreso GPS sobre el trazado. Se omite si la posición
está fuera de la ruta, faltan coordenadas, el vehículo ya pasó el destino o el desfase con el horario
no es fiable. No se calcula para embarcaciones ni se usa el retraso anunciado como sustituto del GPS.
La llegada a la parada destino del pasajero se refleja como `arrived`, aunque el viaje siga hacia
otras paradas.

## Endpoints (`/api/v1`)

| Método y ruta                                                              | Quién                                                                                            |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `GET /trips/availability?scheduleId=&serviceDate=&from=&to=`               | Público — mapa de puestos, puestos ocupados, tarifa, si se puede reservar, política de reembolso |
| `POST /bookings`                                                           | Con sesión — apartar puestos                                                                     |
| `GET /me/bookings`, `GET /me/bookings/:id`, `POST /me/bookings/:id/cancel` | El dueño de la reserva                                                                           |
| `GET /me/bookings/:id/live`                                                | El dueño de una reserva confirmada — estado GPS y ETA aproximada                                 |
| `GET /me/bookings/:id/cancellation` (reembolso si cancela ahora)           | El dueño de una reserva pagada                                                                   |
| `GET /organizations/:id/trips?date=`                                       | `bookings.view` (dueño, administrador, despachador, taquillero, inspector)                       |
| `GET /organizations/:id/trips/:tripId/manifest`                            | `bookings.view` — lista de pasajeros con nombres, documentos y hora de abordaje                  |
| `POST /organizations/:id/tickets/validate`                                 | `tickets.validate` — validar un boleto al abordar ([payments.md](payments.md#boletos))           |

Eventos de auditoría: `booking.held`, `booking.cancelled`.

## Privacidad

La lista de pasajeros contiene nombres y números de documento. Solo la ven los roles que la
necesitan para el abordaje (`bookings.view`). El conductor asignado ve la lista de su viaje sin
los documentos ([despacho](dispatch.md#los-conductores)). Los endpoints de reservas nunca
devuelven las reservas de otro usuario.

## Todavía no

Cancelación de un viaje por la empresa y venta de
puestos por tramo.
