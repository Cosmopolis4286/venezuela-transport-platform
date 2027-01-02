# Liquidaciones y reembolsos

Módulo `apps/api/src/modules/settlements`, contratos en
`packages/shared-types/src/api/settlements.ts`. Es el paso 4 del ADR-018: los pasajeros le pagan a
la plataforma, y la plataforma lleva la cuenta de lo que le debe a cada empresa y de los pagos que
le hace. También aquí están la política de comisión y reembolsos, la cancelación de reservas
pagadas y la cola de los pagos por reembolsar. Decisiones: ADR-024 (libro y comisión) y ADR-025
(política editable y cancelaciones).

## Cómo se gana el dinero

Cuando un pago confirma una reserva (`PaymentsService.receive`), la **misma transacción** escribe
una fila en `settlement_entries` (`recordEarning`, en `ledger.ts`):

| Campo             | Valor                                                                                          |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| `gross`           | Lo que pagó el pasajero (tarifas + cargo por servicio), en la moneda de la tarifa              |
| `commission_rate` | El cargo por servicio de la reserva (ver abajo)                                                |
| `commission`      | El cargo por servicio: `tarifas × rate / 100`, redondeado hacia arriba en la mitad, a céntimos |
| `earned`          | `gross − commission`: las tarifas completas, lo que gana la empresa                            |

**Cargo por servicio encima de la tarifa (ADR-029, decisión del dueño del producto).** El
pasajero paga la tarifa **más** el cargo por servicio de la plataforma; la empresa gana su tarifa
completa. El porcentaje se fija al **apartar** los puestos (`bookings.service_fee` y
`service_fee_rate`) y se le muestra al pasajero antes de pagar. Las reservas hechas antes de este
cambio no tienen esas columnas y conservan el modelo anterior (la comisión salía de la tarifa).

- **En la moneda de la tarifa**, no en la del pago. Una tarifa en dólares pagada por pago móvil en
  bolívares o por PIX en reales le da a la empresa dólares: la tasa la fijó la propia empresa
  (ver [payments.md](payments.md)), así que el riesgo de cambio es suyo hasta el momento de pagar.
- **Una fila por reserva y tipo** (`kind`: `booking` al pagarse, `cancellation` al cancelarse;
  índice único sobre `booking_id, kind`): una notificación repetida del proveedor no gana dos
  veces y una reserva se cancela una sola vez.
- **Tasas de cancelación de taxis y motos** (`kind = 'ride_cancellation_fee'`, ADR-036): con el
  `taxi_ride_id` del viaje cancelado, una fila por línea (índice único sobre
  `taxi_ride_id, kind, organization_id`): la que la gana y, si otra la cobró en efectivo, la que
  la debe (cobrada por ella, `earned = 0`).
- **Las filas no cambian.** Cambiar la comisión solo afecta a las reservas que se paguen después;
  una cancelación agrega su propia fila, con montos negativos.
- Las reservas confirmadas antes de este módulo no tienen fila (no hay datos de producción).

## La política: comisión y reembolsos

La **política general** (`platform_settings`, una sola fila) la editan los administradores de la
plataforma en **Liquidaciones**. Empieza con:

- **cargo por servicio del 15 %** sobre la tarifa, pagado por el pasajero además de ella
  (porcentaje de 0 a 100 con hasta dos decimales; antes de ADR-029 era una comisión del 8 % dentro
  de la tarifa);
- **tramos de reembolso**: 100 % si el pasajero cancela con al menos 24 h de anticipación, 75 % con 6 h, 50 %
  con al menos 2 h, 25 % hasta la salida, nada una vez que sale;
- **tramos de reembolso suburbanos** (rutas suburbanas de todas las empresas, ADR-035): 100 % con
  24 h o más, 75 % con 2 h o más, 50 % con 30 minutos o más, nada en los últimos 30 minutos;
- **cancelación de taxis y motos por tramo** (ADR-036): gratis 3 minutos después de que una línea
  toma el viaje (y si el conductor no recoge en 20 minutos); si no, una tasa del 50 % de su tarifa.

Cada empresa puede tener **su propio cargo, sus propios tramos (de sus rutas interurbanas) o ambos**
(`organization_policies`); lo que deja vacío usa el de la **zona donde sube el pasajero**
([ADR-028](network.md#zonas-operativas)) y, si tampoco hay, la política general. Los cambios se
aplican desde ese momento: el cargo de una reserva queda fijo al apartarse, y los tramos se leen
al cancelar.

Los tramos (1 a 4) van del que pide más horas al que pide menos, con horas de 0 a 720 en cuartos
de hora (0,5 = 30 minutos) y porcentajes enteros. Las horas se cuentan hasta la hora en que el pasajero aborda en su parada.

Las entradas del libro son de una reserva o de un **viaje de taxi o moto pagado con un paquete**
(`settlement_entries.taxi_ride_id`, ADR-035): la línea gana su tarifa del tramo, sin cargo ni
comisión (hasta el tope por viaje del paquete), cuando termina el viaje.

### Historial de cambios (ADR-066)

Cada cambio de la política general, de la política de una empresa o de la comisión de los
independientes queda en `settings_changes` (qué ajuste, de qué a qué, quién, motivo opcional y desde
cuándo rige), en la misma transacción que el cambio. Guardar los mismos valores no deja línea.
`GET /admin/settings-history?organizationId=&scope=platform&key=&before=&limit=` lo lista, y los
tres `PUT` (`settlement-policy`, `organizations/:id/policy`, `independent-commission`) aceptan un
`reason`. Las reservas ya pagadas no cambian: guardan su propia comisión.

### Cambios programados (ADR-068)

`POST /admin/scheduled-settings` deja un cambio para una fecha (`key`: `commission_rate`,
`refund_tiers` o `suburban_refund_tiers`; con `organizationId` es el valor propio de la empresa y
`value: null` la devuelve al de la plataforma). `GET` lista los pendientes con lo que rige hoy al
lado; `DELETE /admin/scheduled-settings/:id` cancela. Al llegar la fecha se escribe en la tabla de
la política con su línea del historial, antes de que `policyFor` o `platformPolicy` lean (y por un
barrido cada 5 minutos), así que ningún cálculo usa un valor vencido. Las reservas ya pagadas no
cambian.

## Saldo y pagos a las empresas

El saldo se calcula por moneda:
`ganado − cobrado por la empresa − pagado a la empresa + pagado por la empresa`, donde los pagos
anulados no cuentan. Si cobra la plataforma, «cobrado por la empresa» es cero y el saldo es lo que
la plataforma le debe. Si cobra la empresa (ADR-027), la empresa ya tiene la tarifa: por cada
reserva el saldo baja en la comisión, y un saldo **negativo** es lo que la empresa le debe a la
plataforma. Cada entrada del libro anota quién cobró (`collected_by`); una cancelación copia el de
su reserva.

### Pago a la línea o al conductor (ADR-030)

Cada ruta es **interurbana** o **urbana/suburbana** (`routes.scope`) y dice quién cobra sus
tarifas (`routes.payee_override`; vacío = el valor por defecto): las interurbanas, la empresa; las
urbanas y suburbanas, el **conductor de cada viaje**. Al pagarse la reserva, la entrada del libro
anota `payee` (`organization` o `driver`); si cobra la empresa (ADR-027) siempre es
`organization`, porque ella les paga a sus conductores.

- El conductor se busca por el viaje (`trips.driver_user_id`) al calcular el saldo, así que una
  venta hecha antes de asignar conductor se le acredita al que el despacho asigne. Mientras no hay
  conductor, aparece como «viajes sin conductor asignado».
- Las tarifas de rutas pagadas a conductores no cuentan en el saldo de la empresa
  (`SettlementBalance.forDrivers` las muestra aparte) y la empresa ve el saldo de cada conductor.
- El conductor indica en la app de transportistas (**Mis cobros**) dónde cobrar
  (`driver_payout_accounts`: medio, banco, cuenta o teléfono, cédula y nombre del titular) y ve su
  saldo (`GET /me/earnings`) y sus movimientos, del más nuevo al más viejo (`GET /me/earnings/history?before=&limit=`, ADR-395).
- Un administrador le paga desde la liquidación de la empresa (`payouts.driver_user_id`); nunca
  más que su saldo (`409 PAYOUT_EXCEEDS_BALANCE`). Se anula igual que cualquier pago.

Un administrador registra cada transferencia que hace a una empresa (`payouts`): moneda, monto,
medio (transferencia, pago móvil, USDT), referencia y una nota. Reglas:

- Un pago **de la empresa a la plataforma** (su comisión) se registra igual, con
  `direction: from_operator`, y nunca por más de lo que debe (`409 COLLECTION_EXCEEDS_DEBT`).
- **Nunca más que el saldo** de esa moneda (`409 PAYOUT_EXCEEDS_BALANCE`). La fila de la
  organización se bloquea mientras se registra, así que dos pagos simultáneos no gastan el mismo
  saldo.
- **Un pago equivocado se anula, no se edita ni se borra** (`POST /admin/payouts/:id/void`, con
  motivo). El saldo lo recupera; anularlo dos veces da `409 PAYOUT_ALREADY_VOIDED`.
- La frecuencia (diaria, semanal) es una decisión de operación: el saldo se calcula igual.

## Reembolsos

Los pagos `refund_due` (dinero que llegó tarde, de menos, en otra moneda o para un pago anulado,
ver [payments.md](payments.md)) aparecen en **Reembolsos**, los más antiguos primero, con el
pasajero, su contacto, lo que se pedía y lo que llegó. El administrador devuelve el dinero por el
mismo medio y lo marca con la referencia de la devolución: el pago pasa a `refunded`
(`refunded_at`, `refund_reference`). Solo un pago `refund_due` se puede marcar
(`409 PAYMENT_NOT_REFUND_DUE`). El pasajero ve en la app que se le devolvió.

Los reembolsos de lo que cobró una empresa (ADR-027) no aparecen aquí: la empresa los devuelve y
los marca en su portal (**Cobros**, `GET /organizations/:id/refunds`).

## Cancelar una reserva pagada

Cada `Booking` trae `refundPolicy`, los tramos vigentes de su empresa, para que el pasajero los
vea antes de pagar (la app los muestra en la reserva apartada y en la confirmada). El monto exacto
se calcula al cancelar, con los tramos de ese momento.

El pasajero ve en la app cuánto se le devolvería **antes** de confirmar
(`GET /me/bookings/:id/cancellation`) y cancela con `POST /me/bookings/:id/cancel`, el mismo
endpoint que libera un apartado. En una sola transacción, con la reserva bloqueada:

1. se calcula el porcentaje con los tramos de la empresa y las horas que faltan;
2. la reserva pasa a `cancelled` y sus puestos quedan libres para otros pasajeros;
3. si hay reembolso, el pago pasa a `refund_due` con `refund_amount` (el porcentaje de la parte
   del pago que corresponde a las tarifas, en su moneda) y entra en la cola de **Reembolsos**;
4. el libro de la empresa recibe una fila `cancellation` negativa.

**Los tramos se aplican a las tarifas y, en la misma proporción, al cargo por servicio** (ADR-329;
antes el cargo no se devolvía, ADR-029): la parte de la tarifa sale de lo que ganó la empresa y la
parte del cargo la asume la plataforma. Ejemplo con una tarifa de US$ 100 y 15 %: el pasajero paga
US$ 115; con 50 % de reembolso recibe US$ 57,50, la empresa se queda US$ 50 y la plataforma
US$ 7,50; con 100 %, recibe US$ 115, la empresa nada y la plataforma nada. El asiento del libro
(`cancellation`) resta la tarifa de `earned`, el cargo de `commission` y ambos de `gross`; la
factura del cargo se reduce, se anula o recibe una nota de crédito (ver [fiscal.md](fiscal.md)). Las reservas anteriores al cargo siguen la regla anterior (el reembolso sale
de lo ganado y, si no alcanza, de la comisión).

No se puede cancelar (`409 BOOKING_NOT_CANCELLABLE`) cuando ya salió el autobús o un pasajero de la
reserva abordó. A menos horas que el último tramo se puede cancelar, sin reembolso: el puesto se
libera igual.

Si la empresa ya cobró y luego un pasajero cancela, su saldo puede quedar **negativo**: la empresa
le debe ese monto a la plataforma, que lo descuenta de los pagos siguientes.

Si la **empresa** cancela la salida completa ([dispatch.md](dispatch.md#cancelar-una-salida)), cada
pasajero recibe el reembolso completo (tarifas **y** cargo por servicio) y la plataforma conserva
su cargo, que asume la empresa: la entrada de cancelación lleva `commission = 0` y descuenta todo
lo pagado de lo ganado.

## Quién ve qué

| Quién                                                  | Ve y hace                                                                                          |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Dueño y administrador de la empresa (`finance.view`)   | Su saldo, sus reservas pagadas por mes y los pagos recibidos (portal → **Liquidaciones**)          |
| Dueño y administrador de la empresa (`finance.manage`) | Si la empresa cobra: sus cuentas, los pagos por verificar y sus reembolsos (portal → **Cobros**)   |
| Administrador de la plataforma (`admin`)               | Todo lo anterior para cada empresa, las políticas, registrar y anular pagos, la cola de reembolsos |
| Revisor de la plataforma (`reviewer`)                  | Nada de esto: el dinero es solo para los administradores (403)                                     |

## Endpoints (`/api/v1`)

| Método y ruta                                                                | Quién            |
| ---------------------------------------------------------------------------- | ---------------- |
| `GET /organizations/:id/settlement`                                          | `finance.view`   |
| `GET /organizations/:id/settlement/entries?month=YYYY-MM&limit&offset`       | `finance.view`   |
| `GET /organizations/:id/settlement/entries/summary?month=YYYY-MM`            | `finance.view`   |
| `GET /organizations/:id/payouts`                                             | `finance.view`   |
| `GET /admin/settlements`                                                     | Administrador    |
| `GET /admin/organizations/:id/settlement`                                    | Administrador    |
| `GET /admin/organizations/:id/settlement/entries?month=YYYY-MM&limit&offset` | Administrador    |
| `GET /admin/organizations/:id/settlement/entries/summary?month=YYYY-MM`      | Administrador    |
| `GET /admin/organizations/:id/payouts`                                       | Administrador    |
| `GET /admin/settlement-policy`, `PUT /admin/settlement-policy`               | Administrador    |
| `GET /admin/settings-history` (ADR-066)                                      | Administrador    |
| `GET`/`POST /admin/scheduled-settings`, `DELETE …/:id` (ADR-068)             | Administrador    |
| `PUT /admin/organizations/:id/policy`                                        | Administrador    |
| `GET /me/bookings/:id/cancellation`                                          | El pasajero      |
| `POST /me/bookings/:id/cancel`                                               | El pasajero      |
| `POST /admin/organizations/:id/payouts`                                      | Administrador    |
| `POST /admin/payouts/:id/void`                                               | Administrador    |
| `GET /admin/refunds`                                                         | Administrador    |
| `POST /admin/refunds/:paymentId`                                             | Administrador    |
| `GET /organizations/:id/refunds`                                             | `finance.manage` |
| `POST /organizations/:id/refunds/:paymentId`                                 | `finance.manage` |

El mes de `entries` es el calendario venezolano (por defecto, el actual) y se cuenta por la fecha
en que se confirmó el pago. `GET /admin/settlements` lista las empresas de autobuses activas y
cualquier otra con ganancias o pagos.

Eventos de auditoría: `settlement.platform_policy_set`, `settlement.organization_policy_set`,
`booking.cancelled` (con `refundPercent` si estaba pagada), `settlement.payout_created`,
`settlement.payout_voided`, `payment.refunded`.

## Todavía no

Comisión sobre los taxis (hoy se pagan directo al conductor), exportar el libro a una hoja de cálculo, y pagar a
las empresas a través de un proveedor en vez de a mano.

## Conductores independientes: comisión y pagos semanales (ADR-045)

Solo en las líneas que opera la plataforma (`organizations.operated_by_platform`):

- **Comisión** (`platform_settings.independent_commission_rate`, 0 % al empezar). Al terminar un
  viaje: si lo pagó el pasajero en efectivo, una fila `ride_commission` (`collected_by = operator`,
  `payee = driver`, `earned` negativo: lo que el conductor debe); si fue con paquete, la fila del
  viaje acredita la tarifa menos la comisión. `PUT /admin/independent-commission`: un aumento se
  guarda como próximo (`…_next_rate`, `…_next_from` = ahora + 30 días) y se avisa a los conductores;
  una baja rige desde ya. `independentCommissionAt(db, momento)` da la que rige.
- **Saldo del conductor** = acreditado − pagado (incluidos los pagos pendientes) + cobrado
  (`payouts` `from_operator` con `driver_user_id`). No entra en el saldo de la línea.
- **Deuda**: con un saldo por debajo de `−DRIVER_DEBT_LIMIT` (US$ 20 / Bs. 800) no se conecta ni
  acepta viajes (`DRIVER_DEBT_LIMIT`). Finanzas registra lo que paga (`COLLECTION_EXCEEDS_DEBT` si
  es más de lo que debe).
- **Pagos semanales** (`IndependentPayoutsService`): cada lunes desde las 9:00 (hora de Venezuela)
  un pago `pending` por conductor, línea y moneda con saldo ≥ `DRIVER_PAYOUT_MINIMUM` (US$ 5 /
  Bs. 200) y cuenta registrada; `run_week` (índice único) evita duplicados. Con
  `PAYOUT_PROVIDER=manual` esperan a que finanzas los marque enviados con la referencia
  (`POST /admin/payouts/:id/sent`); con `simulated` (desarrollo) salen al instante. El conductor
  recibe `payout_sent`.
- **Pago de la deuda** (ADR-046): `GET /me/debts` (deuda por línea y moneda, cuentas de la
  plataforma y el último reporte) y `POST /me/debt-payments`. Finanzas:
  `GET /admin/driver-debt-reports`, `POST …/:id/confirm` (crea el cobro `from_operator`) y
  `POST …/:id/reject` (con motivo).
