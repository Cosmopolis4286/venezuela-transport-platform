# Taxis desde y hacia los terminales

Módulo `apps/api/src/modules/taxi`, contratos en `packages/shared-types/src/api/taxi.ts`. Un
pasajero pide un taxi para salir de un terminal o para llegar a él; las líneas de taxi que operan
ahí ven la solicitud, y la primera que la toma se queda con el viaje.

## Cómo funciona

1. **La línea elige sus terminales** en el portal (**Taxis → Terminales donde opera la línea**,
   `routes.manage`). Solo ve las solicitudes de esos terminales.
2. **El pasajero pide** en la app (`POST /me/taxi-rides`): el terminal, si va **desde** o
   **hacia** él, la dirección del otro extremo, cuántos pasajeros son, notas y un teléfono de
   contacto (por defecto, el verificado de su cuenta). Solo se ofrecen los terminales con al menos
   una línea activa (`GET /taxi/terminals`, público).
3. **Una línea la toma**, de dos maneras:
   - un **conductor** desde la app de transportistas (`POST /me/taxi/rides/:id/accept`), con su
     vehículo y la tarifa;
   - un **despachador** desde el portal (`POST /organizations/:id/taxi/rides/:id/assign`), que
     elige a un conductor libre y un vehículo.

   Tomarla es atómico: si dos lo intentan a la vez, uno gana y el otro recibe `409`.

4. **El pasajero ve** la placa, el nombre y el teléfono verificado del conductor, la línea y la
   tarifa. Su app consulta cada 5 segundos.
5. **El conductor** marca "Pasajero a bordo" (`pickup`) y "Terminar viaje" (`complete`).

| Estado        | Significado                                                                |
| ------------- | -------------------------------------------------------------------------- |
| `requested`   | Esperando un taxi, hasta `TAXI_REQUEST_MINUTES` (20 minutos)               |
| `accepted`    | Una línea la tomó: conductor, vehículo y tarifa fijados                    |
| `in_progress` | El pasajero va a bordo                                                     |
| `completed`   | Terminado                                                                  |
| `cancelled`   | El pasajero lo canceló antes de subir                                      |
| `expired`     | Nadie la tomó a tiempo; las solicitudes vencidas se marcan al leer o tomar |

Una línea o su conductor pueden **liberar** un viaje aceptado que todavía no empezó ("No puedo
hacer este viaje"): vuelve a `requested` con 20 minutos nuevos, para que lo tome otro taxi.

## Reglas

- Un pasajero tiene **un solo taxi abierto** a la vez; un conductor y un vehículo, **un solo viaje
  activo**. Las garantizan índices únicos parciales de la base de datos, así que se cumplen aunque
  lleguen solicitudes simultáneas.
- El conductor es un miembro de la línea cuyo rol conduce (`trips.drive`); el vehículo es de la
  línea y está activo ([flota](fleet.md#vehículos)). La línea debe estar activa.
- Nadie toma su propia solicitud.
- La tarifa la fija la línea al tomar el viaje (mayor que cero, en US$ o Bs.). **Por ahora el
  pasajero le paga directamente al conductor**; cobrar los taxis dentro de la plataforma es una
  decisión pendiente.

## Avisos

Al pedir un taxi, los conductores de las líneas activas que operan en ese terminal reciben un push
en la app de transportistas; cuando una línea la toma, el pasajero recibe un push con la placa y la
tarifa ([notifications.md](notifications.md)). Las pantallas siguen consultando cada pocos
segundos para mostrar el estado.

## Privacidad

Antes de tomar una solicitud, los conductores y despachadores solo ven el terminal, la dirección,
cuántos pasajeros son, las notas y el nombre de pila del pasajero. El teléfono de contacto y el
apellido aparecen solo para la línea que tomó el viaje. El pasajero ve el teléfono del conductor
solo si está verificado.

## Endpoints (`/api/v1`)

| Método y ruta                                                           | Quién                                          |
| ----------------------------------------------------------------------- | ---------------------------------------------- |
| `GET /taxi/terminals`                                                   | Público                                        |
| `POST /me/taxi-rides`, `GET /me/taxi-rides`, `GET …/:id`                | Con sesión — los taxis del pasajero            |
| `POST /me/taxi-rides/:id/cancel`                                        | El pasajero, antes de subir                    |
| `GET /me/taxi`                                                          | Conductores: su viaje actual y las solicitudes |
| `POST /me/taxi/rides/:id/accept`, `…/pickup`, `…/complete`, `…/release` | El conductor                                   |
| `GET`/`PUT /organizations/:id/taxi/terminals`                           | Miembros / `routes.manage`                     |
| `GET /organizations/:id/taxi`                                           | `operations.dispatch` — tablero de la línea    |
| `POST /organizations/:id/taxi/rides/:id/assign`, `…/release`            | `operations.dispatch`                          |
| `POST /me/taxi-rides/:id/rate`                                          | El pasajero, una vez, con el viaje terminado   |
| `POST`/`GET /admin/taxi-rides`                                          | Personal (`reviewer`): pedidos por WhatsApp    |
| `GET /taxi/track/:token`, `POST …/cancel`, `POST …/rate`                | Público, con el enlace (límite por IP)         |

Eventos de auditoría: `taxi_ride.requested`, `.accepted`, `.picked_up`, `.completed`,
`.cancelled`, `.released`, `taxi_terminals.replaced`, `taxi_ride.requested_for_whatsapp`,
`taxi_ride.cancelled_from_link`.

## Viajes por tramo, bajo demanda (ADR-035)

Además de los taxis de terminal, un pasajero pide un **taxi o una moto entre dos paradas de una
zona activa** (`taxi_rides.kind = 'stretch'`), **ahora o para una hora** (hasta 7
días adelante):

- Escribe la dirección de recogida **cerca de la parada de origen** (sin mapa ni GPS: la línea
  decide si llega). Una moto lleva un pasajero.
- Cada línea de taxis o de mototaxis publica sus **tarifas fijas por tramo** (`on_demand_fares`,
  en los dos sentidos, en su propio tipo de vehículo; portal → Taxis o Mototaxis). El pasajero ve
  antes de pedir el rango de tarifas por vehículo (`GET /taxi/stretch-options`), y la línea que
  toma el viaje cobra la suya: el conductor no escribe la tarifa.
- Solo las líneas con tarifa para ese tramo y vehículo ven la solicitud (y reciben el aviso). Un
  viaje programado se ofrece **desde que se pide** y vence 20 minutos después de la hora pedida si
  nadie lo toma.
- Un viaje **programado y aceptado no ocupa** al conductor ni al vehículo hasta que recoge al
  pasajero: el conductor sigue tomando viajes para ahora, y en su app aparece en "Viajes
  programados". El tablero lo muestra como su viaje actual desde 30 minutos antes.
- Si la zona se pausa (ADR-028), no se piden viajes nuevos (`ZONE_NOT_ACTIVE`) y no se muestran
  las tarifas.
- Se paga **al conductor** o **con un paquete de viajes** del tramo y vehículo (`tripPackId`):
  - pedir el viaje gasta un viaje del paquete por pasajero (en la misma transacción);
  - los viajes vuelven al paquete si nadie toma la solicitud o si el pasajero cancela (siempre;
    una cancelación tardía cuesta la tasa de abajo, ADR-036);
  - solo las líneas que **aceptan paquetes** (política de la empresa) ven y toman esos viajes, y
    el conductor ve "Pagado con paquete" (no cobra);
  - el pasajero ve un **código de recogida** de 4 dígitos (`pickupCode`) y el conductor debe
    escribirlo para iniciar el viaje (`POST …/pickup` con `pickupCode`); tras 5 intentos
    equivocados se bloquea (`TAXI_PICKUP_CODE_LOCKED`). Así una línea no puede cobrarle a la
    plataforma viajes de paquete que no hizo;
  - al terminar el viaje, la línea gana su tarifa del tramo (sin comisión, ADR-029; hasta el tope
    por viaje del paquete): una entrada del
    libro de liquidaciones con `taxi_ride_id` (código `TAXI-…` en sus movimientos).

### Cancelar un viaje que una línea ya tomó (ADR-036)

- **Gratis** antes de que una línea lo tome, durante los primeros **5 minutos** después de que lo
  toma y, en un viaje programado, hasta **30 minutos antes** de la hora pedida. Los minutos y el
  porcentaje los fija un administrador en Liquidaciones → Política general
  (`platform_settings.ride_free_cancel_minutes`, `ride_cancel_fee_percent`).
- Después, el pasajero debe una **tasa de la línea**: la mitad del porcentaje (25 %) durante los
  primeros `RIDE_EARLY_FEE_MINUTES` (10) minutos y el porcentaje completo (50 %) después (ADR-327)
  (`ride_cancellation_fees`), pague en efectivo o con paquete (el viaje del paquete vuelve igual).
  La app le muestra hasta qué hora cancela gratis y cuánto costaría después
  (`freeCancellationUntil`, `lateCancellationFee`).
- La tasa se paga **en efectivo al conductor de su próximo viaje** de taxi o moto (por tramo o de
  terminal): la ve antes de pedir (`GET /me/taxi-fees`) y en el viaje (`feesDue`); el conductor y
  el despachador la ven en la solicitud. Al terminar ese viaje la tasa queda cobrada.
- La tasa es de **la línea que salió a buscarlo**. En el libro, filas `ride_cancellation_fee` con
  el `taxi_ride_id` del viaje cancelado: si la cobró la misma línea, una fila cobrada por ella
  (no debe nada); si la cobró otra, la primera gana la tasa completa (cobrada por la plataforma;
  sin comisión desde el ADR-029) y la segunda tiene una fila cobrada por ella sin ganancia, que le resta la
  tasa de su saldo.
- **Si el conductor se retrasa**, cancelar vuelve a ser gratis: no hay tasa si no lo recogió
  20 minutos después de tomarlo o de la hora pedida (`RIDE_PICKUP_GRACE_MINUTES`,
  `lateCancellationEndsAt`). No hay estado "llegué": es la forma simple de no cobrarle al
  pasajero cuando el conductor no aparece.
- **Viajes abandonados**: un viaje tomado que no se recoge en 2 horas (desde que se tomó o desde la
  hora pedida) se cancela solo, sin tasa y devolviendo los viajes del paquete; uno en curso que
  no se termina en 6 horas se da por terminado (con su ganancia y sus tasas). Así el pasajero no
  queda bloqueado (`RIDE_ABANDONED_HOURS`).
- Si el pasajero no paga la tasa, el conductor termina con **Terminar sin cobrar la tasa**
  (`POST …/complete` con `feesCollected: false`): queda pendiente para el siguiente viaje y a su
  línea no se le descuenta.
- Si el pasajero no vuelve a pedir un viaje, la tasa queda pendiente (no hay cobro forzoso).

| Método y ruta                                     | Quién                          |
| ------------------------------------------------- | ------------------------------ |
| `GET /taxi/stretch-options?from=&to=`             | Público — tarifas por vehículo |
| `GET /me/taxi-fees`                               | El pasajero — tasas pendientes |
| `GET`/`PUT /organizations/:id/taxi/stretch-fares` | Miembros / `routes.manage`     |

## Calificaciones

Al terminar un viaje (de terminal o por tramo), el pasajero lo califica una sola vez, de 1 a 5
estrellas con un comentario opcional, desde la app (`POST /me/taxi-rides/:id/rate`) o desde el
enlace de WhatsApp. La línea ve la calificación en su tablero. Un segundo intento o un viaje sin
terminar responden `409 TAXI_RIDE_WRONG_STEP`.

## Pedidos por WhatsApp (ADR-037)

Para quien escribe al WhatsApp de soporte y no usa la app:

1. El personal (rol `reviewer` o superior) llena **Administración → Taxis por WhatsApp**
   (`POST /admin/taxi-rides`): nombre y teléfono del cliente y el viaje, que puede ser **por
   tramo** (dos paradas de una zona, taxi o moto, con la tarifa fija de la línea) o **desde o
   hacia un terminal**. La API usa el **invitado** de ese teléfono (el de su último pedido por
   WhatsApp, con el nombre que dio ahora) o crea uno (ADR-034), y pide el viaje por él con las mismas reglas que la app (la moto lleva a uno; los paquetes de viajes son
   solo de la app). El viaje queda `channel = 'whatsapp'` con un `tracking_token` aleatorio.
   Así la misma persona tiene un historial, **un viaje abierto a la vez** (si ya tiene uno, el
   personal le reenvía su enlace) y paga las tasas por cancelar tarde que deba (ADR-036). Nunca se
   usa una cuenta registrada: un teléfono escrito por el personal no prueba quién es su dueño.
2. Los conductores lo ven y lo toman como cualquier otro pedido.
3. En la lista (`GET /admin/taxi-rides`, últimas 48 horas, se actualiza cada 20 segundos) el botón
   **Escribirle por WhatsApp** abre el chat con el mensaje del estado: el enlace de seguimiento al
   pedirlo, la placa, el conductor y la tarifa cuando lo toman, el enlace para calificar al
   terminar (`apps/web/src/lib/taxi-whatsapp.ts`).
4. El cliente abre `https://DOMINIO/taxi/<token>` (la web lo lleva a su idioma), sin cuenta: ve el
   estado, la placa, el nombre de pila del conductor, la línea y la tarifa; puede **cancelar**
   antes de que lo recojan (con las mismas reglas y tasa por cancelar tarde que en la app,
   ADR-036) y **calificar** al terminar. No ve teléfonos. El enlace deja de funcionar a los
   `TAXI_TRACKING_DAYS` (7) días.

### WhatsApp automático (ADR-038)

Con `WHATSAPP_DELIVERY=cloud` la persona también puede pedir un viaje por tramo escribiendo al
número: el bot (`apps/api/src/modules/whatsapp`) la guía paso a paso y crea el viaje con
`TaxiService.requestForChat`, a nombre del pasajero invitado de ese número. Cada 30 segundos se
avisan por el mismo chat los viajes de WhatsApp tomados (placa y precio), terminados (estrellas) y
vencidos, solo dentro de las 24 horas siguientes al último mensaje de la persona. Configuración en
[la guía](../guides/whatsapp-automatico.md).

## En línea o desconectado (ADR-040)

- El conductor toca **Conectarme** en la pantalla de taxis de la app (`PUT /me/taxi/availability`).
  Mientras está **en línea** ve las solicitudes de sus terminales y tramos, puede aceptarlas y
  recibe sus avisos; **desconectado** no ve ninguna ni puede aceptar (`DRIVER_OFFLINE`).
- La app consulta el tablero cada pocos segundos y eso lo mantiene en línea; si no la abre en 10
  minutos (`DRIVER_ONLINE_TIMEOUT_MINUTES`), queda desconectado solo.
- Solo se conecta quien conduce para una línea de taxis o de mototaxis activa (`DRIVER_NO_LINE`).
- El tablero de la línea (`GET /organizations/:id/taxi`) dice de cada conductor si está en línea;
  el despachador puede seguir asignando a cualquier conductor libre.

## Primero los cercanos (ADR-041)

- En línea, la app manda la ubicación del conductor cada 15 segundos como mucho
  (`PUT /me/taxi/location`; `DRIVER_OFFLINE` si no está en línea). Se guarda solo la última, vale
  3 minutos y se borra al desconectarse.
- Un pedido para ahora se ofrece primero a los conductores en línea a menos de 5 km del punto de
  recogida (el terminal, o la parada de salida en los viajes por tramo), que reciben el aviso. A los
  45 segundos (`TaxiService.widenRequests`, cada 10 s) se abre a todos y se avisa al resto. Sin
  nadie cerca, programado o sin coordenadas en la parada: a todos desde el principio.
- El tablero del conductor ordena por distancia (`TaxiRequest.distanceKm`).
- Mientras el conductor viene, el pasajero ve `TaxiRide.driverApproach` (ubicación, distancia y
  llegada estimada); a bordo, solo la ubicación. El enlace de seguimiento muestra `etaMinutes`.

## Conductores independientes (ADR-039)

Los taxistas y mototaxistas que no pertenecen a una línea trabajan en una **línea operada por la
plataforma** (`organizations.operated_by_platform`), que solo crea la administración de la
plataforma (`POST /admin/independent-lines`, permiso `independents.manage`) y que su personal
maneja desde el portal como cualquier línea (tarifas por tramo, terminales, despacho,
calificaciones, liquidación).

- Hay **una línea por tipo de vehículo**. Se entra enviando el KYC desde «Conduce con VTP»,
  eligiendo carro o moto y **con vehículo propio** (`INDEPENDENT_NEEDS_VEHICLE` si falta); la API
  elige la línea, que el conductor nunca ve. Al aprobarlo, entra solo y su vehículo pasa a la flota
  con `vehicles.owner_user_id` y su póliza RCV como seguro del vehículo.
- Ningún vehículo con la póliza RCV vencida toma viajes (`VEHICLE_INSURANCE_EXPIRED`), en cualquier
  línea.
- En esas líneas cada conductor toma viajes **solo con su vehículo** (`VEHICLE_NOT_YOURS`, también
  al asignar desde el despacho) y su tablero solo le muestra los suyos.
- El cobro no cambia: el pasajero le paga al conductor; los viajes con paquete se le acreditan al
  conductor (no a la línea) en su saldo.
- Camino a un perfil de conductor independiente propio: la marca de la línea, el dueño de cada
  vehículo y el conductor de cada viaje permiten separarlos más adelante sin perder historial.

## Mapa en vivo (ADR-047)

Mientras el conductor viene y durante el viaje, la app de pasajeros muestra un mapa
(`react-native-maps`: Apple Maps en iOS, Google Maps en Android) con el conductor y, mientras viene,
el punto de recogida (`DriverApproach.pickup`, el terminal o la parada de salida). La pantalla se
recarga cada 5 segundos y el marcador se mueve con él. En la web de la app (`*.web.tsx`) no hay
mapa: queda el enlace **Ver en el mapa**.

## Seguridad: compartir el viaje y Emergencia (ADR-043)

- **Compartir**: `POST /me/taxi-rides/:id/share` (viaje abierto) da `/taxi/shared/<token>`, siempre
  el mismo (`taxi_rides.share_token`). `GET /taxi/shared/:token` (público) muestra lo mismo que el
  enlace de seguimiento, sin cancelar ni calificar, con la ubicación del conductor mientras el viaje
  está abierto; deja de responder 2 horas después de terminar. La web lo muestra en
  `/[lang]/taxi/shared/<token>`.
- **Emergencia**: el pasajero (`POST /me/taxi-rides/:id/sos`) o el conductor
  (`POST /me/taxi/rides/:id/sos`) de un viaje aceptado o en curso. La app llama al 911
  (`EMERGENCY_PHONE`) y la API guarda la alerta (`safety_incidents`) con la última ubicación del
  conductor; avisa (push y correo, `safety_alert`) a los roles con `safety.manage`. Tocarlo otra vez
  con la alerta abierta devuelve la misma, sin avisar dos veces.
- El equipo las ve y las cierra con una nota en `/admin/safety-incidents` (portal: Emergencias).

- **«¿Todo bien?»** (ADR-230): un viaje de la app con 2 horas a bordo pregunta al pasajero; sin respuesta
  en 15 minutos se crea una alerta automática para el equipo. `POST /me/taxi-rides/:id/checkin`.

## Calidad por calificación (ADR-044)

- Al calificar un viaje se evalúa al conductor: promedio de sus últimas 30 calificaciones (a
  partir de 10, y solo las posteriores a su última suspensión levantada).
- Menos de 4,3: aviso al conductor (uno al mes). Menos de 4,0: en una línea de la plataforma,
  suspensión (`driver_quality_actions`, `DRIVER_SUSPENDED`): desconectado y fuera de esa línea;
  en las demás, aviso a sus dueños y administradores.
- `GET /me/taxi` trae `rating` y `suspension`; la plataforma las revisa y levanta en
  `/admin/driver-suspensions` (permiso `independents.manage`; portal: Independientes).

## Todavía no

Cobro del taxi dentro de la plataforma, tarifas fijas por zona para los taxis de terminal (en los
viajes por tramo la tarifa ya es la fija de la línea), y un recordatorio al conductor antes
de un viaje programado.
