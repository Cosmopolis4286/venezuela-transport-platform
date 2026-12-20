# Apps móviles (Expo)

Dos apps separadas, ambas con Expo SDK 58 + Expo Router (rutas en `src/app/`):

- `apps/passenger-mobile` (_VTP Pasajeros_, en español, inglés y portugués): búsqueda de viajes
  (sin cuenta, con la tarifa oficial al lado), reserva de puestos (también como invitado), pago y
  boletos QR con PIN (guardados para mostrarlos sin señal), cancelación de un viaje pagado con
  reembolso, paquetes de viajes y abono semanal, taxis y motos (desde un terminal o por tramo) con
  el conductor en un mapa, compartir el viaje y Emergencia, reportar un problema, notificaciones
  push, inicio de sesión y cuenta.
- `apps/transport-mobile` (_VTP Transportistas_, en español): conductores y personal de empresas
  de autobuses, líneas de taxis, terminales y **conductores independientes** («Conduce con VTP»).
  Inicio de sesión, invitaciones, la solicitud KYC y la renovación de documentos, el escáner de
  boletos (también sin señal), los viajes del conductor (también sin señal), «Voy saliendo»,
  las ventas en efectivo, las solicitudes de taxi y moto (en línea o desconectado, con ubicación),
  Mis cobros, Mi foto y notificaciones push.

El código que necesitan las dos apps está en `packages/mobile-core` (`@vtp/mobile-core`, ver
ADR-016). Los contratos vienen de `@vtp/shared-types`.

## Pantallas

| App            | Ruta                | Qué                                                                                                                                                                                                                                                                                                                             |
| -------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ambas          | `/sign-in`          | Código por correo (crea la cuenta en el primer uso; los códigos por SMS y WhatsApp aún no existen), o correo + contraseña                                                                                                                                                                                                       |
| Ambas          | `/register`         | Crear una cuenta con correo + contraseña                                                                                                                                                                                                                                                                                        |
| Pasajeros      | `/`                 | Búsqueda de viajes: origen, destino (selector de paradas), fechas de los próximos 7 días; funciona sin sesión                                                                                                                                                                                                                   |
| Pasajeros      | `/stop-picker`      | Búsqueda en ventana modal entre los terminales y paradas activos (`GET /stops?q=`)                                                                                                                                                                                                                                              |
| Pasajeros      | `/results`          | Salidas con horas (`+1 d` si llegan al día siguiente), duración, empresa, clase, puestos y tarifa                                                                                                                                                                                                                               |
| Pasajeros      | `/trip`             | Mapa de puestos de una salida: puestos ocupados deshabilitados, hasta 6 puestos, precio; público hasta apartar                                                                                                                                                                                                                  |
| Pasajeros      | `/passengers`       | Con sesión: nombre y documento por puesto (el primero se llena con la cuenta), luego apartar los puestos                                                                                                                                                                                                                        |
| Pasajeros      | `/booking/:id`      | Código de reserva, estado, cuenta regresiva del apartado; política de cancelación de la empresa; pagar (método, instrucciones, referencia); boleto QR por puesto; **Cancelar viaje** con el reembolso y la política antes de confirmar                                                                                          |
| Pasajeros      | `/bookings`         | "Mis viajes": las reservas del usuario, de la más reciente a la más antigua                                                                                                                                                                                                                                                     |
| Pasajeros      | `/taxi`             | Pedir un taxi desde o hacia un terminal: terminal, sentido, dirección, pasajeros, notas, teléfono; taxis anteriores                                                                                                                                                                                                             |
| Pasajeros      | `/taxi/:id`         | El taxi pedido: estado (se actualiza cada 5 s), placa, conductor, tarifa, y el conductor en un mapa con la llegada estimada (ADR-041, ADR-047); **Compartir mi viaje** y **Emergencia** (ADR-043); cancelar antes de subir                                                                                                      |
| Pasajeros      | `/account`          | Solo con sesión: cuenta y contactos verificados, "Mis viajes", cerrar sesión                                                                                                                                                                                                                                                    |
| Transportistas | `/`                 | "Mis viajes" (conductores), invitaciones pendientes (aceptar / rechazar), mis organizaciones y roles, mi solicitud                                                                                                                                                                                                              |
| Transportistas | `/taxi`             | Taxistas: **Conectarme / Desconectarme** (ADR-040), solicitudes de sus terminales y tramos (las cercanas primero, con la distancia; comparte la ubicación mientras está en línea, ADR-041), tomar una con vehículo y tarifa, pasajero a bordo, terminar o liberar el viaje, **Emergencia** y su calificación (ADR-043, ADR-044) |
| Transportistas | `/trip/:tripId`     | Viaje del conductor: horas, vehículo, puestos ocupados y pasajeros con su tramo, pago y abordaje (sin documentos); **Marcar salida** y **Marcar llegada**                                                                                                                                                                       |
| Transportistas | `/application`      | Datos de la solicitud, documentos requeridos con carga y veredictos de la revisión, enviar a revisión; ya aprobada, **Renovar documento** de la licencia, el certificado y la póliza por vencer (ADR-042)                                                                                                                       |
| Transportistas | `/application/edit` | Carro o moto, datos personales y el vehículo propio («Conduce con VTP», ADR-039)                                                                                                                                                                                                                                                |
| Transportistas | `/scan`             | "Validar boletos" (`tickets.validate`): escaneo del QR con la cámara o código de reserva + puesto; veredicto al instante                                                                                                                                                                                                        |
| Pasajeros      | `/saved-tickets`    | Los boletos pagados guardados en el teléfono (nombres, documento enmascarado, QR y PIN), para mostrarlos sin señal (ADR-050)                                                                                                                                                                                                    |
| Pasajeros      | `/trip-packs`       | Paquetes de viajes: los que se pueden comprar y los propios, con sus viajes y vencimiento (ADR-035)                                                                                                                                                                                                                             |
| Pasajeros      | `/trip-packs/:id`   | Un paquete: viajes que quedan, vencimiento y pago                                                                                                                                                                                                                                                                               |
| Pasajeros      | `/trip-packs/week`  | **Apartar mi semana**: la misma salida de lunes a viernes, pagada con el paquete (ADR-057)                                                                                                                                                                                                                                      |
| Transportistas | `/cash`             | Ventas en efectivo del bus suburbano (solo para reportes, ADR-033)                                                                                                                                                                                                                                                              |
| Transportistas | `/depart-now`       | **Voy saliendo**: publicar una salida de hoy en tres toques (ADR-056)                                                                                                                                                                                                                                                           |
| Transportistas | `/earnings`         | **Mis cobros**: saldo, cuenta de pago, comisión, deuda y su reporte de pago, pagos semanales (ADR-030, ADR-045, ADR-046)                                                                                                                                                                                                        |
| Transportistas | `/photo`            | **Mi foto**: la foto de conductor que ven los pasajeros con la reserva pagada (ADR-053)                                                                                                                                                                                                                                         |

La navegación sigue el estado de la sesión: `Stack.Protected` en cada layout raíz muestra las
pantallas con sesión solo cuando hay sesión, y las de inicio de sesión solo cuando no la hay, así
que ninguna pantalla decide a dónde ir después de iniciar o cerrar sesión. Las pantallas de
búsqueda de pasajeros quedan fuera de ambas protecciones: la búsqueda es pública, y
`useApi(path, { auth: false })` la llama sin sesión.

## Notificaciones push

Al iniciar sesión, `usePushNotifications` (en `@vtp/mobile-core`) pide permiso, obtiene el token
de Expo y lo registra en la API con la app y el idioma (`POST /me/push-devices`); al cerrar
sesión lo quita. Los avisos se muestran también con la app abierta, y tocar uno abre la reserva,
el taxi (pasajeros) o el viaje asignado y el tablero de taxis (transportistas). En la web no hay
push. Qué se avisa y cuándo: [notifications.md](notifications.md).

## Idiomas

La app de pasajeros está en español, inglés y portugués de Brasil: toma el idioma del teléfono y
se puede cambiar en **Idioma** (inicio y Mi cuenta); la elección se recuerda en el dispositivo. La
app de transportistas está fijada en español. Detalles en [i18n.md](i18n.md).

## Manejo de la sesión (`@vtp/mobile-core`)

- `ApiClient` inicia sesión con `client: 'passenger'` o `client: 'transport'`; las sesiones nunca
  se comparten entre apps.
- `secureTokenStore()` guarda los tokens en el Keychain de iOS / Android Keystore, legibles solo
  con el dispositivo desbloqueado y sin restaurarse en otro dispositivo desde una copia de
  seguridad.
- El token de acceso se renueva 30 segundos antes de vencer. Los tokens de renovación rotan y la
  API revoca la sesión cuando se reutiliza uno viejo, así que las solicitudes simultáneas
  comparten **una** renovación en curso, y los tokens rotados se guardan antes de que cualquier
  solicitud los use. Un 401 provoca una renovación y un reintento; si la renovación se rechaza, la
  sesión termina y la app vuelve al inicio de sesión con un aviso. Los errores de red y los 5xx
  conservan la sesión.
- `AuthProvider` restaura la sesión guardada al abrir la app. Si no se puede llegar a la API,
  muestra una pantalla para reintentar en lugar de cerrar la sesión.
- Los errores se muestran en español con `ApiError.userMessage` (los mismos textos que el portal
  web).

## Validación de boletos (app de transportistas)

Los miembros con `tickets.validate` (dueño, administrador, inspector) de una organización activa
ven **Validar boletos** en la pantalla de inicio. La cámara lee el QR del pasajero (`expo-camera`,
cámara trasera, solo códigos QR; si vuelve a leer el mismo código en menos de 4 segundos, lo
ignora), o el inspector escribe el código de reserva y el puesto. El resultado aparece al instante:
verde "puede abordar", ámbar "ya se usó" con la hora de abordaje, o rojo para boletos sin pagar y
de otras salidas (ver [payments.md](payments.md#boletos)). El texto del permiso de cámara está en
`app.json`; no se pide el micrófono.

## Bloqueo de la app con huella o Face ID (las dos apps)

Vive en `@vtp/mobile-core` (`lock/`). Con la sesión abierta, `AppLockGate` cubre la app con una
pantalla de bloqueo al abrirla y después de un minuto en segundo plano (`LOCK_GRACE_MS`). Pide la
huella, la cara (Face ID en iPhone) o el PIN del teléfono; la pantalla nombra lo que el teléfono lee
(`biometricKindOf`). Si falla, ofrece reintentar o **Cerrar sesión**, para quien no puede desbloquear
(teléfono nuevo, sensor dañado). Si el teléfono no tiene bloqueo de pantalla, no bloquea.

- **Transportistas**: encendido por defecto (`APP_LOCK_SETTING`, clave `vtp.appLock.enabled`); `onUnlocked`
  recuerda el desbloqueo para las pantallas con dinero.
- **Pasajeros**: opcional y apagado por defecto; se enciende en «Mi cuenta → Seguridad»
  (`AppLockToggle`). Es independiente del bloqueo de boletos.
- Encender y apagar piden la huella, la cara o el PIN: prueba que funciona antes de depender de él y
  evita que otra persona lo apague. La opción se guarda en `expo-secure-store`.
- No cierra la sesión ni toca los datos guardados; solo impide que otra persona use el teléfono
  desbloqueado. No guarda contraseñas ni tokens nuevos: la sesión sigue en `secureTokenStore`.
- Necesita una compilación nueva en la app de pasajeros si aún no incluía `expo-local-authentication`
  (el plugin y el permiso de Face ID están en `app.json`).

**Acciones sensibles.** `confirmSensitive` (`sensitive-access.ts`) vuelve a pedir la huella, la cara o el
PIN: siempre (`fresh`) antes de cancelar una salida con asientos pagados, y en «Cobros» al entrar si
pasaron más de 5 minutos desde la última confirmación (`RECENT_UNLOCK_MS`). Sirve también cuando el
bloqueo de la app está apagado. Sin bloqueo de pantalla en el teléfono no se puede pedir y se deja pasar.

## Operaciones móviles (app de transportistas)

La app es multi-rol: la pantalla de inicio muestra, por organización, solo lo que el permiso del
miembro permite. Con `operations.dispatch` aparece «Salidas del día» (`/operations`): las salidas de
hoy y mañana, su ocupación y quién conduce, y se asigna vehículo y conductor (los mismos endpoints
del portal), se cancela la salida, se pasan los pasajeros a otra salida y se avisa «sin servicio».
Las acciones que afectan a pasajeros piden confirmación. Sin señal se ve la última copia (`response-cache`), pero asignar exige señal porque
afecta a los pasajeros. Con `reports.view` y `bookings.view` aparece «Supervisión de hoy» (`/supervision`), de solo lectura:
salidas con ocupación y abordajes, boletos con problema y reclamos abiertos. El administrador central
sigue solo en la web.

Con `finance.view` aparece «Cobros de la línea» (`/finances`), también de solo lectura: saldo con VTP
por moneda, últimos pagos y, con `finance.manage`, las devoluciones por hacer. Registrar pagos y
devoluciones queda en el portal.

## Mis viajes (app de transportistas)

Los miembros cuyo rol conduce (`trips.drive`) ven en el inicio los viajes que les asignó el
despachador ([despacho](dispatch.md#los-conductores)), desde los que llegaron hace menos de 12
horas. Al tocar uno ven quién sube y baja en cada parada, si su reserva está pagada y si ya abordó.

## Taxis (las dos apps)

Los pasajeros piden un taxi desde el inicio (**Pedir un taxi**) y siguen su estado; los
conductores de una línea de taxi activa ven **Solicitudes de taxi** en su organización y toman
una con su vehículo y la tarifa. Detalles en [taxis.md](taxis.md).

## Solicitud KYC (app de transportistas)

Solo para **conductores independientes** («Conduce con VTP», ADR-039); el personal de una
empresa entra por invitación.

1. Elige **carro (taxi) o moto (mototaxi)**: la API asigna la línea de VTP de ese vehículo, que la
   app nunca muestra (los independientes ven «VTP · Conductor independiente»).
2. Datos personales y el vehículo propio (obligatorio), y el enlace a las Condiciones para
   Conductores Independientes.
3. Documentos: `requiredDocuments(role, providesVehicle)` de los contratos decide cuáles. Cada uno
   se elige con `expo-document-picker` (JPG, PNG o PDF) y se sube como multipart a
   `PUT /me/application/documents/:kind`, con su fecha de vencimiento si la tiene. La API verifica
   el tipo real por el contenido y el límite de 10 MB.
4. **Enviar a revisión** cuando no falta nada. Las notas de la revisión, los documentos rechazados
   y la decisión final se muestran en la pantalla de la solicitud; al aprobarse ya puede tomar
   viajes desde **Solicitudes de taxi / de moto**.

## Vista previa en el navegador

`app.json` incluye la plataforma `web` para que las dos apps se puedan abrir en un navegador
(`pnpm --filter @vtp/passenger-mobile dev --web`, `pnpm --filter @vtp/transport-mobile dev --web`)
y revisar pantallas sin emulador. Es una ayuda de desarrollo, no un producto:

- En el navegador no hay almacenamiento seguro, así que la sesión vive en memoria y recargar la
  página la cierra. Los tokens nunca se escriben en `localStorage`.
- La API debe permitir el origen: `CORS_ORIGINS` en `apps/api/.env.example` ya incluye
  `http://localhost:8081` y `http://localhost:8082`.
- En la web, `expo-camera` decodifica los códigos QR con `zxing-wasm`, que se descarga de jsDelivr
  la primera vez; los teléfonos usan el escáner nativo. Sin internet, escribe el código de reserva
  y el puesto.

## Sin señal

Cuando la sesión termina sola (caduca o la plataforma la cierra), la app borra las pantallas guardadas
y el perfil guardado (`cache.clear()` en `loadSession` y en `onSessionEnded`), igual que al cerrar sesión
a mano. Lo que sí se conserva es el trabajo hecho sin señal que espera enviarse, que cada app guarda
aparte.

Las dos apps guardan en el teléfono lo mínimo para seguir sirviendo: la de pasajeros, sus boletos
pagados (ADR-050); la de transportistas, el perfil, los viajes, la lista de pasajeros y los boletos
de las salidas de hoy, y la cola de lo que hizo sin señal (marcar salida, abordajes, ventas en
efectivo, Llegué), que envía sola al volver (ADR-049, ADR-051). Los plazos de lo guardado están en
[conservación y borrado](../legal/conservacion-y-borrado.md).

## Rendimiento

- `useRefreshOnFocus` no vuelve a descargar una pantalla si se cargó hace menos de 30 s
  (`REFRESH_MIN_GAP_MS`); la lista de solicitudes de taxi y la del viaje en curso pasan `0` y recargan
  siempre.
- Las listas largas (salidas del día, supervisión) dibujan 20 tarjetas y piden «Ver más»
  (`useShowMore`). No se pasó a `FlatList`: las pantallas son un `ScrollView` con encabezado y varias
  secciones, y con decenas de salidas por día el costo de reescribirlas supera lo que se gana.
- Medido el 14 de diciembre de 2026 con `expo export --platform android`: paquete de JavaScript (Hermes)
  de 3,4 MB, 1394 módulos y 26 recursos. No incluye el tamaño del APK.

## Revisión de la app de pasajeros (enlaces, invitados, tamaño)

- **Enlaces**: el esquema `vtp-passenger://` abre cualquier ruta de la app. La API solo entrega lo que es del
  usuario que pregunta, pero el id del enlace iba sin filtrar al camino de la petición. `safeRouteId`
  (`lib/route-id.ts`) lo limita a `[A-Za-z0-9_-]{1,64}`; reserva, taxi y paquete redirigen a su lista si el id no
  sirve. Lo mismo vale para los ids que traen los avisos. Las pantallas `passengers` y `trip` ya redirigen
  al inicio sin borrador o sin parámetros.
- **Invitados**: son usuarios con la marca `guest`, así que ya tienen el tope de 3 reservas apartadas a la vez
  (`MAX_ACTIVE_HOLDS_PER_USER`, `TOO_MANY_HOLDS`); crear el invitado tiene límite de intentos (`AuthThrottle`)
  y la alerta de invitados nuevos por IP (ADR-082). No hizo falta otro tope.
- **Tamaño**: medido el 14 de diciembre de 2026 con `expo export --platform android`: paquete de JavaScript
  (Hermes) de 3,4 MB. No incluye el tamaño del APK.
- **Sin caché de respuestas**: la app de pasajeros no usa `ResponseCache`; se decidió no agregarla: los boletos
  pagados ya se guardan cifrados (`saved-tickets`) y las demás pantallas piden datos al abrirse.

## Errores de carga y accesibilidad (app de pasajeros)

- `LoadError` (`components/load-error.tsx`) muestra el aviso y «Intentar de nuevo» (`reload` del hook
  `useApi`) en las pantallas donde un fallo dejaba al pasajero sin acción. El texto está en `common.retry`
  en es / en / pt-BR.
- Revisión de accesibilidad: los botones compartidos ya llevan `accessibilityRole="button"` y estado, los
  avisos de error son `alert`, los títulos son `header` y los `Pressable` propios de la app ya tenían
  etiqueta. No se agregaron etiquetas nuevas; falta probarla con TalkBack/VoiceOver en un teléfono.

## Mis reservas (app de pasajeros)

Cada reserva que no está apartada ofrece «Repetir este viaje»: pone las paradas en la búsqueda, la fecha
de hoy y abre las salidas (`/results`); no copia pasajeros ni asientos. Las apartadas muestran el tiempo
que queda para pagar. No hay aviso local antes de que venza: pediría un permiso más
de notificaciones; queda como mejora posible.

## Pasajeros guardados (app de pasajeros)

Al apartar puestos con éxito, `saveTravelers` guarda en `saved-travelers.json` (cifrado con `sealText`)
hasta 6 personas, una por documento. La pantalla «Pasajeros» ofrece «Usar a …» por cada una que aún no
esté en el formulario y «Olvidar estos datos». Se borran al cerrar sesión a propósito o al entrar otra
cuenta, junto con los boletos y las rutas recientes. Nunca salen del teléfono.

### App de pasajeros

- Cinco pantallas consultan cada 5–20 s (pago pendiente, taxi, auto en vivo, ruta en vivo,
  disponibilidad en terminal). `usePolling` (`apps/passenger-mobile/src/lib/use-polling.ts`) las pausa con
  la app en segundo plano o con otra pantalla encima y consulta una vez al volver. No se espacian las
  consultas (backoff): la API no dice si algo cambió.
- `useRefreshOnFocus` tiene el mismo mínimo de 30 s; `trip`, la lista de taxis y el pago recargan siempre.

## Bloqueo de boletos (app de pasajeros)

Opcional y apagado por defecto (`ticket-lock-store.ts`, clave `vtp.ticketLock.enabled` en SecureStore).
`TicketLockToggle` (en «Mi cuenta») pide huella/cara/PIN del teléfono al activarlo y al desactivarlo, para no
dejar a nadie fuera de su boleto. `TicketLockGate` envuelve el QR y el PIN en «Tu reserva» y en «Boletos
guardados»: con el bloqueo activo muestra «Mostrar mi boleto»; una vez mostrado se queda visible hasta salir de
la pantalla. No se bloquean las capturas de pantalla (los pasajeros las usan para mostrar el boleto) ni se
exige a quien no lo quiera. Necesita una compilación nueva por el módulo nativo.

## Compilarlas y probarlas

Expo Go sirve para el trabajo diario, pero no trae todos los módulos nativos. Para el push, el
mapa de Android y compartir un APK, cada app trae su `eas.json`: ver
[Probar las apps en Android](../development/android-testing.md) y las opciones del menú
(`pnpm menu`: túnel, compilar el APK, revisar versiones de Expo).

## Limitaciones conocidas

- Los mensajes de validación de la API están en inglés. Las pantallas reemplazan los más comunes
  (archivo rechazado, documentos faltantes) por texto en español; traducir los mensajes de la API
  queda pendiente.
- Las fechas se escriben como `AAAA-MM-DD`; un selector de fecha nativo puede reemplazarlo más
  adelante.
- El push necesita un proyecto de EAS (`extra.eas.projectId` en `app.json`); hasta crearlo, las
  apps no se registran y solo llegan los correos. En Expo Go el push no funciona en absoluto (ver
  [notifications.md](notifications.md)); la app no se cae, solo no lo registra.
- Los códigos de acceso solo llegan por correo: no hay proveedor de SMS ni de WhatsApp.
