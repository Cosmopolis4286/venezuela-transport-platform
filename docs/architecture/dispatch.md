# Despacho: vehículos y conductores de cada viaje

Módulo `apps/api/src/modules/dispatch`, contratos en `packages/shared-types/src/api/dispatch.ts`.
Los despachadores asignan un **vehículo** ([flota](fleet.md#vehículos)) y un **conductor** a cada
salida, y los conductores ven en la app de transportistas los viajes que les tocan y quién viaja.
Los taxis desde y hacia los terminales funcionan aparte, por solicitud: ver [taxis](taxis.md).

## Tablero del día

`GET /organizations/:id/dispatch?date=` (`operations.dispatch`: dueño, administrador,
despachador) devuelve **todas** las salidas de la organización ese día, calculadas desde sus
horarios publicados, tengan reservas o no:

- hora de salida del origen y de llegada a la última parada;
- puestos vendidos y apartados, y el mapa de puestos de la salida;
- el vehículo y el conductor asignados (o ninguno);
- los vehículos activos y los conductores que se pueden asignar.

Una salida con reservas aparece aunque después se haya pausado su horario. La fecha puede ir de 7
días atrás a 180 días adelante.

## Asignar

`PUT /organizations/:id/dispatch/assignment` con `{ scheduleId, serviceDate, vehicleId,
driverUserId }`; `null` quita el vehículo o el conductor. Si nadie ha reservado la salida todavía,
se crea su viaje ([reservas](bookings.md)) con la copia del mapa de puestos, igual que en la
primera reserva. Reglas:

- El vehículo es de la organización y está **activo**.
- El vehículo debe ser del **mismo tipo** que la ruta (bus, carro o moto); si no,
  `409 VEHICLE_MODE_MISMATCH`. El tablero solo ofrece los vehículos que encajan.
- Si el vehículo y la salida tienen mapa de puestos, deben ser **el mismo**: los pasajeros
  eligieron sus puestos en ese mapa. Un vehículo sin mapa sirve para cualquier salida.
- El conductor es un miembro cuyo rol conduce (`trips.drive`: conductor o dueño).
- **Nadie está en dos viajes a la vez:** ni el vehículo ni el conductor pueden tener otro viaje
  cuyo horario (salida del origen → llegada a la última parada) se cruce con este. El conductor
  se revisa en todas sus organizaciones. Un bloqueo por vehículo y por conductor ordena las
  asignaciones simultáneas.
- Solo viajes desde ayer en adelante, y no cancelados.

Cada asignación queda en la auditoría como `trip.assigned`. Si cambia el vehículo o el conductor,
se invalida la confirmación anterior y la salida vuelve a quedar pendiente.

## Confirmación operativa

Asignar no significa que la empresa haya confirmado que el servicio se realizará. Después de
asignar un vehículo disponible y un conductor, un usuario con `operations.dispatch` confirma la
salida exacta con `POST /organizations/:id/dispatch/confirm` (`scheduleId`, `serviceDate`). Se
registra `confirmedAt` y `confirmedByUserId`, y la acción queda en auditoría como
`trip.operationally_confirmed`. La confirmación no se hereda a otras fechas.

El tablero muestra **Pendiente de confirmar**, **Confirmada** o **Vehículo no disponible**.
Si la unidad confirmada pasa a averiada o mantenimiento, la salida queda bloqueada para nuevas
reservas sin borrar el historial de confirmación. Cuando vuelve a estar disponible, la confirmación
sigue vigente; si se cambia la asignación, debe confirmarse de nuevo.

La búsqueda pública muestra el mismo estado. Mientras esté pendiente o el vehículo no esté
disponible, no permite reservar; la API vuelve a comprobarlo dentro de la transacción de reserva.
El conductor que publica una salida con **Voy saliendo** confirma explícitamente esa salida al
publicarla, porque esa acción ya representa su compromiso operativo.

## Los conductores

- `GET /me/driving`: los viajes asignados al usuario, desde los que llegaron hace menos de 12
  horas, mientras siga siendo un miembro que conduce en esa organización. Cada uno trae la
  empresa, la ruta, el origen y el destino, las horas, el vehículo y los puestos ocupados.
- `GET /me/driving/:tripId/passengers`: quién sube y baja en cada parada, con su puesto, si la
  reserva está pagada y si ya abordó. **Sin números de documento**: esos los ven solo los roles
  con `bookings.view`, que revisan los documentos al abordar.

Un viaje de otro conductor, o de una organización de la que ya no conduce, da 404.

## Salida y llegada

El conductor asignado marca en su app **Marcar salida** al dejar el origen
(`POST /me/driving/:tripId/depart`) y **Marcar llegada** al terminar (`…/arrive`):

- la salida se puede marcar desde **2 horas antes** de la hora programada
  (`409 TRIP_TOO_EARLY` antes);
- cada paso se marca una sola vez y en orden (`409 TRIP_WRONG_STEP`): no hay llegada sin salida;
- las horas quedan en el viaje (`departedAt`, `arrivedAt`) y se ven en el tablero de despacho, en
  la lista de viajes del portal y en la app del conductor;
- **después de la salida, los pasajeros ya no pueden cancelar** su reserva, aunque todavía no sea
  la hora de abordar.

Eventos de auditoría: `trip.departed`, `trip.arrived`.

## Seguimiento GPS de una reserva (ADR-062)

La línea configura si comparte el mapa (`liveMap`: apagado, público o solo titulares de boleto) y
si el envío es automático o lo activa el conductor (`liveSharing`). Mientras el viaje está en
curso, la app del conductor puede enviar una posición con
`PUT /me/driving/:tripId/position` cada pocos segundos; también puede pausar o reanudar con
`PUT /me/driving/:tripId/sharing`. El envío requiere permiso de ubicación en primer plano y señal
del dispositivo.

El pasajero autenticado consulta únicamente su propia reserva confirmada mediante
`GET /me/bookings/:bookingId/live`. La respuesta incluye `status` para distinguir por qué no
hay una posición visible:

- `unavailable`: la línea no habilitó el mapa;
- `not_started`: el conductor aún no marcó la salida;
- `paused`: el conductor pausó el envío;
- `no_signal`: no hay una posición reciente (máximo 120 segundos);
- `sharing`: hay una posición reciente y se devuelve con su hora;
- `arrived`: el conductor registró la llegada del viaje.

La API no devuelve la posición cuando el estado no es `sharing`. La ausencia de señal no se
presenta como retraso ni como llegada. Esta información de estado describe el GPS existente; no
es una ETA.

Cuando el viaje comparte una posición reciente, la API puede incluir `eta` en esa misma respuesta.
La estima proyectando el GPS sobre los tramos entre paradas y comparando el avance con los minutos
programados desde la salida real. Solo calcula para buses, carros y motos cuando todas las paradas
hasta el destino tienen coordenadas y el vehículo está a menos de 2 km del trazado aproximado.
Devuelve una ventana de llegada (margen mínimo de 5 minutos o 15 % del tiempo restante), no una
hora exacta. Si la geometría, el horario o el desfase no son fiables, `eta` es `null`. No se inventa
una ETA a partir de la demora anunciada ni se calcula para embarcaciones.

## Cancelar una salida

Un despachador (`operations.dispatch`) puede cancelar una salida que todavía no salió, con un
motivo que ven los pasajeros (`POST /organizations/:id/dispatch/cancel`). Si nadie la había
reservado, se crea su viaje ya cancelado, así deja de venderse. En una sola transacción:

- el viaje pasa a `cancelled` con el motivo, la hora y quién lo canceló;
- cada reserva **apartada** se cancela y sus pagos pendientes se anulan;
- cada reserva **pagada** se cancela con **reembolso completo**: el pago pasa a `refund_due` (a la
  cola de la plataforma o a la de la empresa, según quién cobró, ADR-027). En el libro, todo el
  reembolso sale de lo que ganó la empresa y **la plataforma conserva su comisión**: la causa es
  de la empresa (a diferencia de cuando cancela el pasajero, ADR-025);
- los puestos quedan libres.

Después, cada pasajero recibe un aviso (push y correo) con el motivo y lo que se le devuelve. La
salida desaparece de la búsqueda, no se puede reservar (`409 DEPARTURE_NOT_BOOKABLE`), no se puede
asignar (`409 TRIP_CANCELLED`) y sale de la lista del conductor. Cancelarla otra vez da
`409 TRIP_CANCELLED`; una salida que ya salió, `409 TRIP_WRONG_STEP`. El tablero y la lista de
viajes la muestran como «Cancelada por la empresa». Auditoría: `trip.cancelled`.

## Carro de respaldo (ADR-055)

`POST /organizations/:id/dispatch/move` (`operations.dispatch`) con `fromTripId`, `scheduleId` y
`serviceDate` de otra salida de la misma ruta y día (y, opcional, `bookingIds`). En una sola
transacción mueve las reservas apartadas y pagadas: pasajeros, puestos (el mismo si está libre),
PIN (el mismo si nadie lo usa allí), `trip_id` y horas de la reserva. Se quedan quienes ya abordaron
(`skipped: boarded`) y quienes viajan entre paradas que la otra salida no cubre
(`skipped: not_served`). Sin puestos para todos, `409 SEAT_TAKEN` y no se mueve nadie; una salida
que ya salió, `409 DEPARTURE_NOT_BOOKABLE`; otra ruta, otro día o la misma salida, `400`. Después,
cada pasajero recibe `booking_moved`. Auditoría: `trip.passengers_moved`.

## Documentos de los vehículos

En el tablero de despacho, un vehículo con documentos vencidos o por vencer en 30 días aparece
marcado en la lista ("documentos vencidos", "documentos por vencer"). Si la **póliza RCV** está
vencida el día de la salida, **no se puede asignar** (`409 VEHICLE_INSURANCE_EXPIRED`); los demás
documentos (certificado de circulación, permiso de transporte) solo avisan. Lo decidió el dueño del
producto. Los documentos se cargan en **Vehículos** ([fleet.md](fleet.md#documentos-de-los-vehículos)).

## ETA estimada en Mi Reserva

`GET /me/bookings/:bookingId/live` devuelve `eta` cuando el pasajero consulta su propia reserva
confirmada y el conductor comparte una posición GPS reciente. La estimación usa las coordenadas de
las paradas de la ruta, sus minutos programados desde el origen y la hora real de salida.

- Se calcula para buses, carros y motos; no para embarcaciones.
- Devuelve una ventana de llegada (mínimo ±5 minutos o ±15 %), no una hora exacta.
- Se omite si faltan coordenadas, el GPS está a más de 2 km del trazado, el vehículo ya pasó el
  destino o el desfase con el horario no es fiable.
- La llegada registrada en la parada destino del pasajero cambia su estado a `arrived`, aunque
  el vehículo continúe hacia otras paradas.

La ETA se muestra en Mi Reserva web y móvil. El portal actualiza la información periódicamente;
no se crea historial de ubicaciones ni se usa el retraso anunciado como sustituto del GPS.

## Endpoints (`/api/v1`)

| Método y ruta                                    | Quién                                  |
| ------------------------------------------------ | -------------------------------------- |
| `GET /organizations/:id/vehicles`                | Miembros                               |
| `POST`/`PATCH /organizations/:id/vehicles…`      | `fleet.manage`                         |
| `GET /organizations/:id/dispatch?date=`          | `operations.dispatch`                  |
| `PUT /organizations/:id/dispatch/assignment`     | `operations.dispatch`                  |
| `POST /organizations/:id/dispatch/confirm`       | `operations.dispatch`                  |
| `POST /organizations/:id/dispatch/cancel`        | `operations.dispatch`                  |
| `GET /me/driving`                                | Con sesión — sus viajes como conductor |
| `GET /me/driving/:tripId/passengers`             | El conductor asignado                  |
| `POST /me/driving/:tripId/depart`, `…/arrive`    | El conductor asignado                  |
| `POST /me/driving/:tripId/stops/:stopId/arrived` | El conductor asignado (ADR-052)        |

## Todavía no

Avisar a los pasajeros cuando el autobús sale o se atrasa (hoy se les avisa cuando el conductor
llega a su parada, cuando los pasan a otro carro y cuando la ruta queda sin servicio:
[notifications.md](notifications.md)), y que un despachador marque la salida en nombre del
conductor. Cuando un despachador asigna a un conductor, este recibe un push en la app de
transportistas.
