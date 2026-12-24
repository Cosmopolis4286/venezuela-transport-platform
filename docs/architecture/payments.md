# Pagos y boletos

Módulo `apps/api/src/modules/payments`, contratos en `packages/shared-types/src/api/payments.ts`.
Es el paso 3 del ADR-018: el pasajero paga una reserva apartada, la plataforma confirma el pago
(un adaptador automático, o un administrador que lo verifica a mano, ADR-027) y cada puesto recibe
un boleto con un código QR que los inspectores escanean al
abordar. Lo que cada reserva pagada le deja a la empresa (tarifa menos comisión) y la cola de
reembolsos están en [settlements.md](settlements.md).

## Flujo

1. El pasajero aparta puestos ([bookings.md](bookings.md)) y abre la reserva.
   1b. Antes de apartar, la web pregunta `GET /payments/available-methods?organizationId=&currency=`
   (pública, ADR-229) con los mismos filtros: si no hay ningún método en línea avisa y no deja
   reservar; si hay, dice con cuáles se podrá pagar.
2. `GET /me/bookings/:id/payment-options` lista los métodos disponibles, cada uno con el monto ya
   convertido: pago móvil y transferencia bancaria en bolívares, PIX en reales, USDT.
3. El pasajero elige uno: `POST /me/bookings/:id/payments`. El monto y la tasa quedan
   **congelados** en el pago, y el proveedor devuelve las instrucciones (cuenta, teléfono, clave
   PIX, billetera) y una **referencia** como `VTP-7K3QXA-4M` para escribir en el concepto de la
   transferencia. Elegir otro método anula el pago pendiente anterior; una reserva tiene como
   máximo un pago pendiente.
4. El adaptador del proveedor informa que llegó el dinero (`PaymentsService.receive`); con el
   proveedor `manual`, el pasajero informa el número de operación y un administrador lo verifica
   ([abajo](#pagos-verificados-a-mano)). La app consulta cada 5 s.
5. Si la reserva sigue apartada, pasa a `confirmed` y cada pasajero recibe un boleto.

## Tasas de cambio

- **Bolívares: siempre la tasa oficial del BCV** (ADR-048). El módulo `bcv-rates` la busca cada
  `BCV_RATE_SYNC_HOURS` (6 por defecto, 8 como máximo: al menos 3 veces al día; una ejecución
  fallida se reintenta a los 15 minutos) en bcv.org.ve y, si la página falla, en
  ve.dolarapi.com, y la guarda en `bcv_rates` por su "fecha valor". Se usa la más reciente cuya
  fecha ya llegó; si tiene más de `BCV_RATE_MAX_AGE_DAYS` (5) días, no se ofrece pagar en
  bolívares. Pública en `GET /exchange-rates/official`; el personal la actualiza en el momento con
  `POST /admin/fiscal/bcv-rates/sync` o la escribe a mano (`PUT /admin/fiscal/bcv-rates`), y una
  tasa escrita a mano no se reemplaza.
- **Reales (PIX)**: la tasa oficial del Banco Central do Brasil (ADR-227). El mismo ritmo
  (`BCV_RATE_SYNC_HOURS`) la busca en PTAX (cotización de venta) y, si falla, en Frankfurter, y la guarda
  en `brl_rates`; pública en `GET /exchange-rates/official-brl`, y el personal la actualiza ya con
  `POST /admin/fiscal/brl-rates/sync`. Se usa mientras tenga a lo sumo `BRL_RATE_MAX_AGE_DAYS` (5)
  días; si no, rige la tasa en reales escrita a mano (operador o plataforma), y sin ninguna no se ofrece PIX.
- **Reales (PIX): la fija cada empresa** en el portal (`PUT /organizations/:id/exchange-rates`,
  `routes.manage`, solo `BRL`) y la plataforma para sus paquetes (vence a las 24 horas).
- USDT va 1:1 con el dólar.

La conversión pasa por el dólar, con tasas de hasta seis decimales, y redondea hacia arriba en la
mitad, a céntimos, con aritmética entera (`money.ts`). Un método que necesita una tasa que falta
no se ofrece. Con una tarifa en bolívares, el pago móvil y la transferencia no necesitan tasa.

| Método        | Recibe | Tasa necesaria para una tarifa en USD | Para una tarifa en VES |
| ------------- | ------ | ------------------------------------- | ---------------------- |
| Pago móvil    | VES    | VES                                   | ninguna                |
| Transferencia | VES    | VES                                   | ninguna                |
| PIX           | BRL    | BRL                                   | VES y BRL              |
| USDT          | USDT   | ninguna                               | VES                    |

## Pagos de paquetes de viajes

Un pago es de una **reserva** o de un **paquete de viajes** (`payments.booking_id` o
`payments.trip_pack_id`, exactamente uno; ADR-035). Los paquetes los vende la plataforma, así que:

- siempre cobra la plataforma (`collector_organization_id` nulo) en sus cuentas;
- el precio se convierte con las **tasas de la plataforma** (`platform_exchange_rates`, que fija
  el administrador en `PUT /admin/exchange-rates`), no con las de una empresa. Una tasa con más
  de `PLATFORM_RATE_MAX_HOURS` (24) horas no se usa: ese medio de pago deja de ofrecerse hasta que
  se guarde de nuevo, para no vender con una tasa vieja;
- cuando llega el dinero, el paquete pasa a `active` y vence a los días de vigencia del producto;
  no se anota nada en el libro de liquidaciones (las empresas ganan cuando se usa cada viaje);
- un paquete espera su pago 24 horas (`TRIP_PACK_LIMITS.paymentHours`); después se anula, salvo que
  tenga un pago informado en verificación. El dinero que llega tarde va a la cola de reembolsos;
- el "Ya pagué", la verificación del administrador y el rechazo funcionan igual que con las
  reservas; la cola de verificación muestra el paquete en vez de la reserva.

## Estados de un pago

| Estado       | Significado                                                                                   |
| ------------ | --------------------------------------------------------------------------------------------- |
| `pending`    | Esperando el dinero; vence con el apartado de la reserva                                      |
| `reported`   | (manual) El pasajero dice que pagó y dio el número de operación; espera la verificación       |
| `confirmed`  | Llegó a tiempo; la reserva queda confirmada                                                   |
| `rejected`   | (manual) El administrador no encontró el dinero; el pasajero ve el motivo y puede reintentar  |
| `cancelled`  | Reemplazado por otro método, o la reserva se canceló o venció antes de que llegara el dinero  |
| `refund_due` | Llegó dinero para una reserva que ya no se puede confirmar, o llegó de menos o en otra moneda |
| `refunded`   | Un administrador de la plataforma devolvió un pago `refund_due` (con su referencia)           |

Un pago `confirmed` también pasa a `refund_due` cuando el pasajero cancela la reserva con derecho a
reembolso; entonces `refundAmount` dice cuánto se devuelve (una parte de lo pagado, ver
[settlements.md](settlements.md)).

Reglas:

- **Unos segundos tarde no importa:** el dinero de un apartado vencido todavía confirma la reserva
  mientras sus puestos no se hayan liberado (nadie más puede apartarlos antes de eso). Los bloqueos
  de fila ordenan la confirmación y la liberación de apartados vencidos.
- El dinero de un pago anulado, o de menos, queda como `refund_due` y nunca confirma la reserva.
  Pagar de más la confirma. Los reembolsos se hacen a mano y se registran en **Reembolsos**
  ([settlements.md](settlements.md)).
- Confirmar una reserva escribe, en la misma transacción, lo que gana la empresa.
- `receive` es idempotente: una notificación repetida no cambia nada.
- Los pagos pendientes de reservas canceladas o vencidas se anulan al vuelo, igual que los
  apartados vencidos.
- El pasajero puede cancelar una reserva pagada hasta abordar; el reembolso sigue la política de
  la empresa ([settlements.md](settlements.md#cancelar-una-reserva-pagada)).
- Confirmar un pago avisa al pasajero por push y correo ([notifications.md](notifications.md)).

## Comprobantes en Mi Reserva

El detalle de una reserva presenta la referencia del proveedor y el importe realmente recibido
cuando están disponibles. En `refund_due` muestra el importe que debe devolverse; solo al pasar a
`refunded` presenta la fecha y la referencia bancaria del reembolso. Si hubo un pago excedente,
muestra el importe pendiente y, al completarse la devolución, su fecha y referencia.

La API expone al dueño de la reserva `providerReference`, `receivedAmount`, `refundedAt`,
`refundReference`, `excessAmount`, `excessRefundedAt` y `excessRefundReference`. No expone
quién del equipo registró la devolución ni información de otros pagos.

## Proveedores

`PaymentProvider` (`payment-provider.ts`) es la interfaz de los adaptadores: qué métodos admite y
las instrucciones para un pago. Los adaptadores reales (un banco o pasarela venezolana, una
institución PIX, un vigilante de billetera USDT) recibirán webhooks o consultarán, y luego
llamarán a `PaymentsService.receive` con la referencia, el monto y su propio id de transacción.
Sus credenciales van en variables de entorno.

`PAYMENT_PROVIDER` elige qué corre hoy:

| Valor       | Por defecto         | Comportamiento                                                                                                                   |
| ----------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `simulated` | fuera de producción | Cuentas ficticias (`Banco Simulado`, `…SIMULADO…`); `POST /me/payments/:id/simulate` informa el dinero (pruebas, demostraciones) |
| `manual`    | en producción       | Las cuentas de cobro de la plataforma; el pasajero informa el número de operación y un administrador verifica (ADR-027)          |
| `disabled`  | —                   | No se ofrece ningún método; los apartados simplemente vencen                                                                     |

La configuración **rechaza `simulated` en producción**, y el endpoint de simulación responde 404
siempre que el simulador está apagado.

## Pagos verificados a mano

Con `PAYMENT_PROVIDER=manual` (ADR-027):

1. Un administrador carga las **cuentas de cobro** en **Pagos** (`PUT /admin/payment-accounts/:method`):
   banco, teléfono y RIF para pago móvil; banco, cuenta, titular y RIF para transferencia; clave
   y favorecido para PIX; red y dirección para USDT. Solo se ofrecen los métodos con una cuenta
   **activa**.
2. El pasajero elige el método y ve esos datos, el monto y el **concepto** (`VTP-7K3QXA-4M`).
3. Paga en su banco y toca **Ya pagué** con el número de operación
   (`POST /me/payments/:id/report`): el pago pasa a `reported` y los puestos quedan apartados
   hasta `PAYMENT_REVIEW_HOLD_HOURS` (6) horas, nunca después de la salida (solo para las primeras `MAX_REVIEW_HOLDS_PER_USER` = 2 reservas en revisión de la misma persona: desde la tercera el pago se registra pero el apartado conserva su tiempo normal, ADR-166). Mientras tanto no se
   puede empezar otro pago (`409 PAYMENT_UNDER_REVIEW`). Un pago anulado porque el apartado venció
   también se puede informar: si el dinero llegó, se reembolsa.
4. El administrador ve la cola en **Pagos** (`GET /admin/payments/review`, los más antiguos
   primero) y busca el pago en el banco:
   - **Confirmar** (`POST /admin/payments/:id/confirm`, con el monto que llegó si es distinto):
     llama a `receive` como un adaptador. Si la reserva sigue apartada y el monto alcanza, queda
     confirmada; si no, el pago queda `refund_due`.
   - **Rechazar** (`POST /admin/payments/:id/reject`, con el motivo): el pago queda `rejected`, el
     pasajero recibe el motivo por push y correo y un apartado nuevo de `BOOKING_HOLD_MINUTES`
     para volver a intentarlo.

Solo los administradores de la plataforma ven las cuentas y la cola (es dinero). Eventos de
auditoría: `payment.reported`, `payment.verified`, `payment.rejected`, `payment_account.saved`,
`payment_account.removed`.

## Métodos permitidos (ADR-103)

Antes de ofrecer un método se mira `payment_method_rules`: lo bloquea la plataforma, o la empresa dueña de la
reserva, y deja de ofrecerse aunque haya una cuenta activa (también al iniciar el pago). Solo el rol `admin`
(`payment-methods.manage`) cambia las reglas, en **Pagos** (todos) y en **Liquidaciones → empresa** (una empresa);
la empresa las ve en **Cobros**. El efectivo al abordar no depende de estas reglas.

**Elección de la empresa (ADR-110).** Entre los métodos que la plataforma liberó, la empresa apaga o vuelve a activar
los que quiera ofrecer (`PUT /organizations/:id/payment-methods/:method`, `finance.manage`). Es una columna aparte
(`disabled_by_organization`): no deshace lo que bloqueó el administrador.

## Cobro por empresa

Por defecto cobra la plataforma. Un administrador puede hacer que una empresa cobre con **sus
propias cuentas** (`PUT /admin/organizations/:id/policy` con `paymentCollection: operator`, en
**Liquidaciones** del panel). Desde ese momento, los pagos que empiezan sus pasajeros:

- muestran las cuentas de la empresa (`/organizations/:id/payment-accounts`, `finance.manage`
  para editarlas) y guardan quién cobra (`payments.collector_organization_id`);
- se verifican en el portal de la empresa (**Cobros**: `GET /organizations/:id/payments/review`,
  `POST …/payments/:id/confirm|reject`, `finance.manage`), no en el panel de la plataforma;
- si hay que devolver dinero, aparecen en los reembolsos de la empresa
  (`GET /organizations/:id/refunds`, `POST …/refunds/:paymentId`), no en los de la plataforma.

Cada endpoint solo acepta pagos de quien cobra: un administrador no confirma ni reembolsa un pago
de una empresa (404), ni una empresa uno de la plataforma o de otra empresa. Lo que la empresa le
debe a la plataforma está en [settlements.md](settlements.md#saldo-y-pagos-a-las-empresas).

## Boletos

Una reserva confirmada devuelve `ticket: { qr, boardedAt }` por cada pasajero. El contenido del QR
es `VTP1.<id del boleto>`: un id aleatorio imposible de adivinar, así que el código no lleva datos
personales ni necesita un secreto. La app de pasajeros lo dibuja con vistas simples
(`qrcode-generator`, sin módulo nativo).

Los inspectores lo escanean con la app de transportistas (**Validar boletos**), que llama a
`POST /organizations/:id/tickets/validate` con `tickets.validate` (dueño, administrador,
inspector). El cuerpo es `{ qr }`, o `{ bookingCode, seatNumber }` escritos a mano cuando no se
puede leer la pantalla del pasajero (el código se acepta con o sin `VTP-`, en mayúsculas o
minúsculas). Un boleto de otra organización, o uno que no existe, da 404. En los demás casos la
respuesta dice qué hacer, con el nombre, el documento, el puesto y el tramo del pasajero:

| `result`          | Significado                                                      |
| ----------------- | ---------------------------------------------------------------- |
| `boarded`         | Válido: el pasajero puede abordar; queda marcado como abordado   |
| `already_boarded` | Ya se usó (`boardedAt` dice cuándo): un QR copiado o reutilizado |
| `not_paid`        | La reserva está apartada, cancelada o vencida                    |
| `other_departure` | El pasajero aborda a más de **12 horas** de ahora                |

Solo la primera validación válida marca el abordaje. La lista de pasajeros muestra la hora de
abordaje.

## Endpoints (`/api/v1`)

| Método y ruta                                 | Quién                                             |
| --------------------------------------------- | ------------------------------------------------- |
| `GET /payments/available-methods`             | Público — métodos en línea de una línea (ADR-229) |
| `GET /admin/payment-collection-gaps`          | `finance.manage` — quién no puede cobrar en línea |
| `GET /me/bookings/:id/payment-options`        | El dueño de la reserva, mientras está apartada    |
| `POST /me/bookings/:id/payments`              | El dueño de la reserva, mientras está apartada    |
| `POST /me/payments/:id/simulate`              | El dueño del pago; solo con el proveedor simulado |
| `POST /me/payments/:id/report`                | El dueño del pago; solo con el proveedor manual   |
| `GET /admin/payment-accounts`                 | Administradores de la plataforma                  |
| `PUT, DELETE /admin/payment-accounts/:method` | Administradores de la plataforma                  |
| `GET /admin/payments/review`                  | Administradores de la plataforma                  |
| `POST /admin/payments/:id/confirm`            | Administradores de la plataforma                  |
| `POST /admin/payments/:id/reject`             | Administradores de la plataforma                  |
| `GET /organizations/:id/exchange-rates`       | Miembros                                          |
| `PUT /organizations/:id/exchange-rates`       | `routes.manage`                                   |
| `POST /organizations/:id/tickets/validate`    | `tickets.validate`                                |

Eventos de auditoría: `payment.created`, `payment.confirmed`, `payment.refund_due`,
`exchange_rates.replaced`, `ticket.boarded`.

| `GET /me/trip-packs/:id/payment-options`, `POST /me/trip-packs/:id/payments` | Con sesión — pagar un paquete propio |
| `GET`/`PUT /admin/exchange-rates` | Administrador — tasas de la plataforma |

## Todavía no

Adaptadores de proveedores reales (primero contratos y revisión legal, ver ADR-018). Los pagos a
las empresas y a los conductores independientes siguen siendo transferencias manuales que finanzas
registra (ADR-024, ADR-045).
