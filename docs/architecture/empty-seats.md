# Asientos vacíos pagados («Salir ya» y «Todo el carro»)

**Estado: API implementada (ADR-220, migración 0149); web, apps y portal pendientes.**

## 1. Para qué

En el por puesto el carro sale cuando se llena. Quien tiene prisa, o quiere viajar sin extraños,
hoy espera o negocia con el conductor, sin que la plataforma lo vea. Lo habitual en la calle es
**pagar los asientos que faltan** para salir ya. Ninguna app lo resuelve:

- **Busi Boletos** es de buses y no cubre Caracas–Valencia ni Caracas–Maracay.
- **PorPuesto** (porpuesto.com, leído el 23 de diciembre de 2026) es el competidor más parecido:
  salidas por puesto Caracas–Valencia con precio por asiento (ejemplo de su página: Terminal La
  Bandera → La Victoria, USD 8, 5 puestos, Fiat Siena), el conductor publica la ruta y «sale
  cuando los puestos están», código de abordaje, documentos del conductor (cédula, licencia,
  certificado médico, circulación, RCV) y viaje urbano aparte. **No menciona** pagar asientos
  vacíos. Sus términos dicen que las apps **todavía no están disponibles** y que el servicio está
  en desarrollo. Es información de su sitio público, no de haber usado el producto.
- **Viajefy**, **Yango**, **Yummy** y **Ridery** no hacen por puesto interurbano.

Ya tenemos la mitad del problema: «sale cuando se llena» (ADR-132), «Voy saliendo» (ADR-056) y
reventa por tramo (ADR-163). Falta que **un pasajero compre los puestos libres**.

## 2. Qué ve cada quien

**Pasajero** (web, app y WhatsApp solo informa, sin datos bancarios):

1. Elige su puesto en una salida que lo permite. Ve un interruptor **«Salir ya: pago los puestos
   vacíos»** con el desglose: «Tu puesto USD 8 + 3 puestos vacíos USD 24 = USD 32 (más el cargo
   por servicio)».
2. Si lo activa, se apartan todos los puestos libres de su tramo durante **5 minutos** (el apartado
   normal dura 15). Paga en línea y recibe **un solo boleto** (el suyo, o uno por cada persona que
   viaja con él).
3. Si la salida es «sale cuando se llena», el mínimo se cuenta completo y a los demás
   pasajeros les llega el aviso de siempre («tu carro se llenó»). Si es de hora fija, la salida no
   se mueve, pero nadie más se sube en su tramo.

**Conductor:** en su lista ve «3 puestos pagados sin pasajero» junto a los pasajeros reales. No hay
boletos que validar para esos puestos. El dinero entra como cualquier reserva.

**Línea o plataforma:** un interruptor por horario, «Permitir comprar los puestos vacíos», apagado por
defecto, y el **porcentaje** de la tarifa que cuesta cada puesto vacío (100 % por defecto). Sale en
su reporte como puestos vendidos.

## 3. Reglas

1. Solo en horarios que se activaron, de vehículos tipo `car` y de **8 puestos o menos**. En buses
   no (el tope de 6 puestos por reserva ya existe y un bus no es «el carro»). **Primera versión:
   solo en las rutas de la línea de independientes «Conduce con VTP»**; abrirlo a otras empresas
   es quitar esa restricción después, sin cambiar datos.
2. Precio = tarifa del tramo × puestos propios + tarifa × porcentaje × puestos vacíos, más el
   cargo por servicio (ADR-029) **sobre todo el total de tarifas, vacíos incluidos**. El porcentaje
   (50 a 100) lo fija el horario y, si no lo fija, el valor por defecto de la plataforma
   (100 %). La tarifa y el total se congelan al apartar, como siempre. Los vacíos son los libres **en ese
   momento y para el tramo del pasajero** (ADR-163).
3. **Solo pago en línea confirmado.** No «pagar al abordar» (ADR-077): apartar todo el carro sin
   compromiso permite bloquear salidas por diversión. Tampoco paquetes de viajes.
4. Un puesto vacío no es una persona: no lleva nombre ni documento, no recibe boleto ni PIN, no
   sube, y no se puede validar.
5. Cancelación: la política normal por tiempo (ADR-024/029) sobre el total de tarifas; el cargo
   por servicio se devuelve en la misma proporción (ADR-327). Cancela todo junto, nunca solo los vacíos. Si la
   empresa cancela la salida, se devuelve todo (ADR-055).
6. Si el conductor marca la salida como salida (`departedAt`), ya no hay reembolso.
7. Si otro pasajero tenía el apartado vigente (sin pagar) y vence después, sus puestos quedan
   libres pero **no** se vuelven a ofrecer en esta reserva: el precio ya está congelado.

## 4. Datos (una migración)

| Cambio                                                                   | Para qué                                          |
| ------------------------------------------------------------------------ | ------------------------------------------------- |
| `route_schedules.allow_empty_seats boolean default false` (+ check ≤ 8)  | La empresa decide                                 |
| `booking_passengers.kind` enum `person` \| `empty`, por defecto `person` | Un puesto vacío ocupa asiento sin ser una persona |
| `bookings.empty_seats smallint default 0`                                | Mostrar y reportar sin recontar                   |

Los puestos vacíos son **filas de `booking_passengers`** con `kind = 'empty'`, nombre fijo
«Puesto pagado» y un documento sin valor. Así reutilizan, sin código nuevo, la restricción que
impide vender dos veces un puesto (`booking_passengers_active_seat_excl`), la ocupación, la
cancelación y el cálculo de dinero por reserva. Alternativa descartada: una marca «salida cerrada»
en el viaje. Es más fácil de leer, pero obliga a tratar aparte el dinero, los reportes y los
tramos.

## 5. API

- `GET /trips/availability` agrega `emptySeatsOffer: { seats, fare, total } | null`. Es `null` si
  el horario no lo permite, no quedan puestos o el vehículo no está disponible.
- `POST /bookings` acepta `buyEmptySeats: true`. La API cuenta los libres **dentro de la
  transacción**, crea las filas vacías y congela el precio. Respuestas `409` con `reason` (CLAUDE.md:
  texto en es, en y pt-BR en `API_ERROR_REASONS`): `EMPTY_SEATS_NOT_ALLOWED`,
  `EMPTY_SEATS_NEED_PAYMENT`, `EMPTY_SEATS_NONE_LEFT`, `EMPTY_SEATS_HOLD_PENDING`.
- Portal y admin: el horario recibe `allowEmptySeats` y `emptySeatsPercent` (permiso `routes.manage`);
  el valor por defecto se edita en Administración (permiso `finance.manage`). `emptySeatsOffer`
  muestra siempre el precio ya calculado, nunca el porcentaje.

## 6. Dónde hay que filtrar `kind = 'person'`

Hay unas 166 referencias a `bookingPassengers` en 17 archivos. Solo importan los que **listan o
avisan a personas**: boletos (`tickets.service`), lista de pasajeros (`trips.service`), recordatorios
(`trip-reminders`), resumen del conductor (`driver-summary`), compartir reserva
(`booking-sharing`), validación sin señal (`offline-incidents`) y el asistente de WhatsApp si lista
pasajeros. Los que **cuentan puestos** (ocupación, reportes, liquidaciones, libro fiscal) deben
seguir contándolos. Esta revisión es lo más delicado de la implementación: una prueba por archivo
que mira que un puesto vacío no genera boleto, aviso ni fila en la lista.

## 7. Abuso

- Un apartado de «todo el carro» sin pagar por persona a la vez, de 5 minutos.
- Compra sin registro sigue permitida, con los límites por IP de invitados que ya existen (ADR-082).
- Alerta al operador si una persona abre y deja vencer ese apartado 3 veces el mismo día (se reutiliza
  el aviso a finanzas/soporte, sin tabla nueva).

## 8. Plan en pull requests

1. **API:** migración, reglas, errores y pruebas e2e (compra, doble venta, cancelación, reembolso,
   un puesto vacío no genera boleto ni aviso).
2. **Web y apps:** el interruptor con el desglose, el interruptor del portal, textos en es/en/pt-BR.
3. **Conductor y docs:** «N puestos pagados sin pasajero» en la lista, guías, ADR.

Fuera de esta versión: el conductor cobra los vacíos en efectivo en la calle (se apoya en las ventas
en efectivo del ADR-033, pero hay que decidir cómo se evita que no se pague), descuento por
comprar todo el carro y mover la hora de una salida de hora fija.

## 9. Decisiones del dueño (tomadas)

1. **Cargo por servicio:** sí, sobre todos los puestos, vacíos incluidos.
2. **Precio de los vacíos:** configurable y editable, **100 % por defecto**; por horario, con un
   valor por defecto de la plataforma.
3. **Dónde empezar:** solo en las líneas de independientes de «Conduce con VTP».

## 10. Qué no está verificado

No se ha escrito código ni probado nada de esto. La cuenta de archivos y de referencias es de una
búsqueda en el repositorio; las reglas de reembolso están descritas a partir de la documentación,
no de una ejecución. La información de PorPuesto es de su sitio público y puede cambiar.
