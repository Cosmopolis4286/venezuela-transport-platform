# Notificaciones: push y correo

Módulo `apps/api/src/modules/notifications`, el mailer en `apps/api/src/mail`, los textos en
`packages/shared-types/src/i18n/notification-messages.ts` y el registro de dispositivos en
`packages/mobile-core/src/push`. Decisión: ADR-026 (push en las apps + correo por SMTP).

## Qué se avisa

| Aviso                           | A quién                                                                                                                                                                                                                           | Push (app)     | Correo |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | ------ |
| Código de acceso                | Quien inicia sesión con su correo (`OTP_DELIVERY=email`)                                                                                                                                                                          | —              | ✅     |
| Pago confirmado                 | El pasajero                                                                                                                                                                                                                       | Pasajeros      | ✅     |
| Pago rechazado                  | El pasajero, cuando un administrador no encontró el pago que informó (con el motivo)                                                                                                                                              | Pasajeros      | ✅     |
| Reserva pagada cancelada        | El pasajero (con el monto a devolver, si corresponde)                                                                                                                                                                             | Pasajeros      | ✅     |
| Salida cancelada por la empresa | Cada pasajero con reserva apartada o pagada (motivo y reembolso completo)                                                                                                                                                         | Pasajeros      | ✅     |
| Cambio de carro                 | Cada pasajero movido a otra salida por el despachador (carro de respaldo, ADR-055), con la nueva hora y la placa                                                                                                                  | Pasajeros      | —      |
| Ruta sin servicio               | Cada pasajero con reserva apartada o pagada vigente en la ruta, cuando la línea publica el aviso de «sin servicio» (ADR-058)                                                                                                      | Pasajeros      | —      |
| Reembolso enviado               | El pasajero (con la referencia de la devolución)                                                                                                                                                                                  | Pasajeros      | ✅     |
| Recordatorio del viaje          | El pasajero, `TRIP_REMINDER_HOURS` (3) horas antes de abordar                                                                                                                                                                     | Pasajeros      | —      |
| Salida real                     | Cada pasajero con reserva confirmada, cuando el conductor marca la salida del origen                                                                                                                                              | Pasajeros      | —      |
| Llegada al destino              | Cada pasajero con reserva confirmada, cuando el conductor registra su parada destino; si no marcó esa parada, al cerrar el viaje                                                                                                  | Pasajeros      | —      |
| Viaje asignado                  | El conductor, cuando un despachador lo asigna a una salida                                                                                                                                                                        | Transportistas | —      |
| Solicitud de taxi               | Los conductores de las líneas activas que operan en ese terminal                                                                                                                                                                  | Transportistas | —      |
| Taxi aceptado                   | El pasajero (placa y tarifa)                                                                                                                                                                                                      | Pasajeros      | —      |
| Carro en tu parada              | Los pasajeros pagados que suben en esa parada y no han abordado, cuando el conductor toca **Llegué** (ADR-052)                                                                                                                    | Pasajeros      | —      |
| Paquete activado / por vencer   | El pasajero: cuando el paquete de viajes se paga (queda activo) y `TRIP_PACK_EXPIRY_NOTICE_DAYS` antes de que venza con viajes sin usar                                                                                           | Pasajeros      | ✅     |
| Documento por vencer / vencido  | El conductor, 30 días antes y al vencer su licencia, certificado médico o póliza RCV; a quienes manejan la flota, por los documentos de sus vehículos (ADR-042)                                                                   | Transportistas | ✅     |
| Documento renovado              | El conductor, cuando el personal aprueba o rechaza la copia nueva (con el motivo) (ADR-042)                                                                                                                                       | Transportistas | ✅     |
| Emergencia                      | El personal de la plataforma con `safety.manage`, cuando un pasajero o un conductor toca **Emergencia** en un viaje (ADR-043)                                                                                                     | Transportistas | ✅     |
| Calidad del conductor           | El conductor cuyo promedio baja de 4,3 o que queda suspendido, y cuando se levanta la suspensión; los dueños de su línea, si no es de la plataforma (ADR-044)                                                                     | Transportistas | ✅     |
| Cambio de comisión              | Los conductores independientes, cuando se anuncia otra comisión (ADR-045)                                                                                                                                                         | Transportistas | ✅     |
| Cambio programado               | Dueños, administradores y contadores de la empresa, cuando finanzas programa o cancela un cambio de su comisión o de sus reembolsos; si es de la política general, los de cada empresa sin valor propio para ese ajuste (ADR-069) |
| Pago semanal enviado            | El conductor independiente, cuando finanzas marca su pago como enviado, con la referencia (ADR-045)                                                                                                                               | Transportistas | ✅     |
| Pago de deuda por verificar     | Finanzas, cuando un conductor reporta que pagó sus comisiones; el conductor, cuando se confirma o se rechaza (ADR-046)                                                                                                            | Transportistas | ✅     |
| Empresa revisada                | Los dueños, cuando la plataforma aprueba, rechaza o suspende su organización (con las notas)                                                                                                                                      | Transportistas | ✅     |
| Solicitud KYC revisada          | La persona que la envió: aprobada, rechazada o con cambios pedidos (con las notas)                                                                                                                                                | Transportistas | ✅     |
| Decisión de la empresa          | El solicitante aprobado, cuando la empresa que eligió lo suma o no                                                                                                                                                                | Transportistas | ✅     |
| Invitación                      | La persona invitada: si ya tiene ese correo o teléfono verificado, push y correo; si no tiene cuenta y la invitaron por correo, un correo a esa dirección (en español); por teléfono sin cuenta, nada (no hay SMS)                | Transportistas | ✅     |

Los textos están en español, inglés y portugués de Brasil. Se usa el idioma del dispositivo con el
que la persona usó la app por última vez; sin dispositivo, español. Los códigos de acceso van en
español (todavía no se sabe el idioma de quien entra).

## Cómo funciona

- **Nunca frenan ni rompen la acción.** El servicio que paga, cancela o asigna llama a
  `NotificationsService.send()` (o `later()`, que también arma el aviso en segundo plano) después de
  su transacción. Si el envío falla, queda registrado y la acción sigue hecha.
- **Registro** (`notifications`): a quién, qué tipo, por qué canal, si salió o falló, y de qué
  reserva, viaje o taxi se trata. No guarda el texto.
- **Dispositivos** (`push_devices`): un token de Expo por teléfono, con la app (`passenger` o
  `transport`) y el idioma. Las apps lo registran al iniciar sesión
  (`POST /me/push-devices`) y lo quitan al salir (`DELETE /me/push-devices`). Si otra persona
  inicia sesión en ese teléfono, el token pasa a ella. Cuando Expo responde que la app ya no está
  instalada (`DeviceNotRegistered`), el token se borra.
- **Recordatorios**: cada 5 minutos, un solo `UPDATE … RETURNING` marca las reservas pagadas que
  salen dentro de `TRIP_REMINDER_HOURS` (`bookings.reminder_sent_at`). Cada reserva se recuerda
  una vez aunque haya varias instancias de la API.
- **Barridos periódicos** (se saltan con `NODE_ENV=test`; las pruebas los llaman a mano): cada
  hora, los vencimientos de documentos; los lunes desde las 9:00, los pagos semanales a los
  conductores independientes; cada 10 segundos, las solicitudes de taxi que se abren a todos
  (ADR-041). Todos usan un registro o un índice único, así que cada aviso sale una sola vez aunque
  haya varias instancias de la API.
- Tocar una notificación abre la reserva, el taxi o el viaje del que habla.

## Proveedores

| Variable        | Valores                        | Por defecto                                     |
| --------------- | ------------------------------ | ----------------------------------------------- |
| `MAIL_DELIVERY` | `console`, `smtp`, `disabled`  | `console` fuera de producción, si no `disabled` |
| `PUSH_DELIVERY` | `console`, `expo`, `disabled`  | `console` fuera de producción, si no `disabled` |
| `OTP_DELIVERY`  | `console`, `email`, `disabled` | `console` (se rechaza en producción)            |

- **Correo**: cualquier servidor SMTP (`SMTP_*`, `MAIL_FROM`), con `nodemailer`. En desarrollo,
  Mailpit (`pnpm infra:up:mail`, ver [instalación local](../development/local-setup.md)). En
  producción hace falta una cuenta SMTP con un dominio propio verificado (SPF y DKIM) para que los
  correos no caigan en spam.
- **Push**: el servicio de push de Expo (`https://exp.host/--/api/v2/push/send`), sin SDK, en
  lotes de 100. Las apps necesitan un **id de proyecto de EAS** (`extra.eas.projectId` en
  `app.json`) para obtener el token: hasta que se cree el proyecto de Expo (`eas init`, ver
  [Probar en Android](../development/android-testing.md)), las apps no se registran y solo llegan
  los correos. En la web no hay push. **En Expo Go tampoco funciona** (le faltan módulos nativos):
  `expo-notifications` se carga solo cuando hace falta y, si no está, la app sigue sin push; se
  prueba con una compilación propia.
- La configuración rechaza `console` en producción para correo, push y códigos.

## Preferencias (ADR-158)

Cada persona apaga grupos de avisos, por canal (teléfono o correo; Telegram sigue al teléfono), desde **Cuenta → Avisos** en la app de pasajeros y desde la pantalla principal de la app de transportistas. Pasajero: mis reservas y pagos, recordatorios, taxis y motos, premios y novedades. Transportista: trabajo y viajes asignados, pagos y deudas, documentos, calidad y nivel. Los avisos de seguridad (SOS), del estado de la cuenta o la empresa, invitaciones y cambios de comisión o condiciones no se pueden apagar (`NOTIFICATION_KIND_CATEGORY` en shared-types los marca con `null`; un tipo nuevo tiene que elegir). Sin fila en `notification_mutes` el grupo está encendido.

## Endpoints (`/api/v1`)

| Método y ruta                           | Quién      |
| --------------------------------------- | ---------- |
| `POST /me/push-devices`                 | Con sesión |
| `DELETE /me/push-devices`               | Con sesión |
| `GET /me/notification-preferences?app=` | Con sesión |
| `PUT /me/notification-preferences`      | Con sesión |

## A dónde lleva cada aviso en la web

`noticeHref` (`apps/web/src/lib/notice-links.ts`) traduce la referencia del aviso a una página del portal:
`bookingId` → `/portal/bookings/:id`, `tripPackId` → `/portal/trip-packs/:id`, `rideId` → `/portal/taxi/:id`
(solo en los avisos escritos para el pasajero del viaje; los del conductor y la línea se trabajan en la app
de transportistas), `tripId`, `organizationId` e `invitationId` como antes. Cada aviso trae además `detail` (ADR-232: paradas y código de lo propio, sin idioma) y se muestra bajo el título. Un aviso sin página muestra solo el
título y se marca como leído al tocarlo. **Un aviso nuevo con referencia debe traer su destino aquí**; la prueba
`notice-links.test.ts` cubre el mapa. Las páginas nuevas son de solo lectura: pedir o cancelar un taxi sigue en la app.

**Destino de los avisos del personal (ADR-343).** Una emergencia (`safety_alert` + `rideId`) abre
`/admin/safety`; «las cuentas no cuadran» y «cambió dónde se cobra» guardan `screen` (`reconciliation`,
`admin-payments`; lista cerrada `NOTICE_SCREENS`, la web pone la ruta) u `orgPaymentsId` (pagos de la empresa).
La campana suma ícono y color por tipo, grupos Hoy/Ayer/Antes, «Tomar la alerta» en las emergencias,
«Marcar como leído», «Ajustar estos avisos» y «Ver todos mis avisos» (`/portal/notices`, `/admin/notices`, con
filtro «Sin leer» y «Ver más»: `GET /me/notices?unread=1&limit=` devuelve `hasMore`). Se refresca cada 30 s.

## Todavía no

Códigos por SMS o WhatsApp, y los recibos de entrega de
Expo (hoy solo se lee la respuesta inmediata).

## Bandeja en las apps (ADR-210)

Además de la campana de la web, las dos apps tienen **Mis avisos** (`NoticeCenter` en `@vtp/mobile-core`):
`GET /me/notices?app=passenger|transport&limit=` lista los avisos de esa app —los de sus grupos más los que
siempre llegan (`noticeKindsForApp`)— y cuenta solo los no leídos de esa app. La portada muestra cuántos hay
y el número también va sobre el ícono (`setAppBadge`, `expo-notifications`; se apaga al cerrar sesión). Cada
aviso abre su pantalla con la misma lógica que tocar el push (`openNotice`). Los títulos salen en el idioma
del teléfono (`noticeTitle`; es/en/pt-BR). Se actualiza cada minuto y al volver a la app.

## Horas de silencio (ADR-212)

En **Cuenta → Avisos → Horas de silencio** cada persona elige una ventana del día (hora de Venezuela). Dentro de ella el push de los grupos que se pueden apagar va sin sonido (`silent` en `PushMessage`, `sound: null` en Expo); los avisos sin grupo siempre suenan. La hora se evalúa al enviar (`quietNow`), también en los reintentos.

## Avisos agrupados

La bandeja pliega los avisos parecidos (mismo tipo, mismo estado, a menos de 6 horas) en una entrada «×N»; abrirla marca todos como leídos. Los avisos de seguridad y del estado de la cuenta nunca se agrupan. El push no se agrupa.

## Estado de entrega (soporte)

En **Administración → Personas y empresas → Entrega de avisos** (permiso `accounts.block`) soporte ve cuántos avisos salieron o fallaron en las últimas 24 horas, la cola de reintentos (con los que se rindieron primero y el botón **Reintentar**) y el registro por persona, canal y estado, con el error de cada intento. Sirve para responder «¿por qué no me llegó?». No muestra el texto de los avisos.

## Alerta cuando un aviso se rinde (ADR-218)

Cuando un aviso agota sus reintentos, el operador recibe un correo en `ALERT_EMAIL` (tipo de aviso, intentos y último error, sin datos de las personas), con el mismo límite de repetición que las demás alertas. La persona igual ve el aviso en «Mis avisos».
