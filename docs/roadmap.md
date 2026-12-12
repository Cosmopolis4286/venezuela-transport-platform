# Progreso y hoja de ruta

Qué hace hoy la plataforma, qué viene después y qué falta. Se actualiza con cada pull request que
lo cambia; el historial de cambios está en el [CHANGELOG](../CHANGELOG.md) y las razones en las
[decisiones (ADR)](architecture/decisions.md), hasta el ADR-060.

**Estado (2026-12-06): lista para el piloto de la primera versión (web + Android), sin desplegar.**
Funcionan de punta a punta, con un proveedor de pagos simulado o con pagos verificados a mano:

- la venta de boletos: búsqueda (con la tarifa oficial al lado), puestos en el mapa, pago, QR con
  PIN y abordaje, también como invitado y con los boletos guardados para mostrarlos sin señal;
- la operación de las empresas: vehículos, vehículo y conductor por salida, carro de respaldo,
  avisos de «sin servicio», «Voy saliendo» y los problemas que reportan los pasajeros;
- el dinero: lo que gana cada empresa por reserva pagada, los pagos que le hace la plataforma, la
  cancelación con una política de reembolso editable y los reembolsos; la tasa del BCV se actualiza
  sola; la facturación de la tarifa por servicio en borrador y los libros de ventas y compras;
- el servicio urbano y suburbano: boleto abierto y ventas en efectivo, mototaxis, paquetes de
  viajes y abono semanal, y taxis y motos desde un terminal o por tramo, con tasa de cancelación;
- los **conductores independientes** («Conduce con VTP»): solicitud, línea de la plataforma, en
  línea o desconectado, pedidos primero a los cercanos con su ubicación, vencimiento y renovación de
  documentos, compartir el viaje y Emergencia, calificación y suspensión, comisión, deuda y pagos
  semanales;
- el bot de WhatsApp para pedir taxis y motos, y las notificaciones por push y correo;
- las dos apps trabajan sin señal y están listas para empaquetarse con EAS (falta crear la cuenta
  y el proyecto de Expo);
- para el pasajero, en español, inglés y portugués de Brasil.

**Primera versión (v1):** web para buscar y app Android para comprar, con un piloto en una ruta
suburbana. Qué contratar y en qué orden: [guía de lanzamiento](deployment/launch-guide.md); cómo
probarlo: [guion del piloto](guides/piloto-suburbano.md).

Nada está listo todavía para usuarios reales ni dinero real; ver
[Antes de producción](#antes-de-producción). Lo que necesita una decisión del dueño del producto
está en [Decisiones pendientes](#decisiones-pendientes), y lo que cuesta deshacer en
[Lo que no se puede deshacer fácil](#lo-que-no-se-puede-deshacer-fácil).

Leyenda: ✅ listo · 🟡 parcial · ⏭️ siguiente · ⬜ pendiente

## Por usuario

| Quién                                                   | Puede hacer hoy                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Le falta                                                         |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| **Pasajero** (app, web)                                 | Buscar salidas sin cuenta (con la tarifa oficial al lado), elegir puestos, apartarlos 15 min y pagar (pago móvil, transferencia, PIX o USDT, verificado a mano o simulado), con o sin cuenta; boletos QR con PIN, también sin señal; cancelar con reembolso; paquetes de viajes y abono semanal; pedir un taxi o una moto (terminal o tramo), verlo venir en un mapa, compartir el viaje y pedir ayuda; reportar un problema; ver al conductor con su foto; recibir avisos por push y correo | Pagos reales, pagar el taxi en la app                            |
| **Empresa de autobuses / línea de taxis** (portal)      | Registrarse y ser aprobada, invitar personal con ocho roles, publicar rutas, tarifas, horarios y mapas de puestos, fijar tasas de cambio, asignar vehículo y conductor, mover pasajeros a otro carro, avisar que una ruta no funciona, responder los problemas reportados, ver su saldo, reportes y cobros; las líneas de taxi y moto: terminales, tarifas por tramo, despacho, calificaciones; ver la tarifa oficial de sus rutas                                                           | Reportes de taxis, gráficos                                      |
| **Inspector** (app de transportistas)                   | Escanear boletos al abordar (cámara o código + puesto, o el PIN), también sin señal                                                                                                                                                                                                                                                                                                                                                                                                          | —                                                                |
| **Conductor / personal** (app de transportistas)        | Entrar por invitación; ver sus viajes y quién viaja (también sin señal), marcar salida, llegada y «Llegué», publicar «Voy saliendo», registrar ventas en efectivo; en taxi y moto: conectarse, tomar solicitudes (las cercanas primero) y llevarlas hasta el final, Emergencia, su calificación; su foto y Mis cobros                                                                                                                                                                        | Ubicación en vivo de los autobuses                               |
| **Conductor independiente** (app de transportistas)     | Enviar su solicitud con su vehículo y documentos, entrar solo a la línea de VTP al aprobarse, renovar documentos por vencer, ver su comisión, su deuda y pagarla (reportándola), recibir su pago semanal                                                                                                                                                                                                                                                                                     | Pagos automáticos por un proveedor (hoy los transfiere finanzas) |
| **Personal de la plataforma** (panel de administración) | Cuatro roles con su matriz de permisos: el administrador (todo), el revisor (organizaciones, KYC y renovaciones), finanzas (pagos, liquidaciones, reembolsos, facturación, comisión y pagos de independientes) y soporte (consulta y Emergencias); además zonas, paradas, tarifas oficiales, paquetes, la línea de independientes y sus suspensiones, métricas                                                                                                                               | Gráficos y comparación entre períodos                            |

## Por área

| Área                       | Estado | Notas                                                                                                                                                                                                                                                                              |
| -------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Base del proyecto          | ✅     | Monorepo, Docker Compose (PostgreSQL + PostGIS, y modos híbrido y completo), OpenAPI, lint, pruebas, imágenes de producción, CI en GitHub Actions (repositorio público), menú local ([instalación](development/local-setup.md))                                                    |
| Cuentas e inicio de sesión | 🟡     | Funcionan correo + contraseña y los códigos de un solo uso, que llegan por correo (SMTP); todavía no hay proveedor de SMS / WhatsApp ([authentication](architecture/authentication.md))                                                                                            |
| Organizaciones y roles     | ✅     | Empresas de autobuses, líneas de taxis y de mototaxis, terminales; ocho roles de organización y cuatro de la plataforma con su matriz de permisos; invitaciones; revisión de la plataforma ([organizations](architecture/organizations.md))                                        |
| KYC y documentos           | ✅     | Solicitudes de conductores independientes, documentos, revisión, foto del conductor, vencimiento y renovación ([onboarding](architecture/onboarding.md))                                                                                                                           |
| Red de transporte          | ✅     | Paradas, rutas, tarifas por par de paradas, horarios semanales, búsqueda de salidas, zonas, tarifa oficial ([network](architecture/network.md))                                                                                                                                    |
| Mapas de puestos           | ✅     | Editor con plantillas; los horarios toman su capacidad del mapa ([fleet](architecture/fleet.md))                                                                                                                                                                                   |
| Reservas                   | ✅     | Puestos apartados en el mapa del bus, sin doble venta, listas de pasajeros, boleto con PIN, recogida en la puerta, abono semanal ([bookings](architecture/bookings.md))                                                                                                            |
| Pagos                      | 🟡     | Tasas de cambio (la del BCV, sola), cuatro métodos; verificación a mano a las cuentas de la plataforma (ADR-027) o simulada; faltan los adaptadores automáticos ([payments](architecture/payments.md))                                                                             |
| Boletos y abordaje         | ✅     | Un QR y un PIN por puesto, escáner en la app de transportistas, abordaje sin señal                                                                                                                                                                                                 |
| Liquidaciones y comisión   | ✅     | Lo que gana cada empresa por reserva pagada, en la moneda de la tarifa; cargo por servicio por defecto (15 %) y por empresa o zona; pagos a las empresas; saldo en el portal; comisión, deuda y pagos semanales de los independientes ([settlements](architecture/settlements.md)) |
| Reembolsos                 | ✅     | Política editable en general y por empresa; cola de reembolsos para la administración ([settlements](architecture/settlements.md))                                                                                                                                                 |
| Despacho                   | ✅     | Placas y mapa de puestos por vehículo, tablero del día, sin cruces de horario, carro de respaldo, «Voy saliendo», «sin servicio», documentos de los vehículos con vencimiento ([dispatch](architecture/dispatch.md))                                                               |
| Taxis y motos              | ✅     | Terminales y tramos, la primera línea que lo toma, en línea / desconectado, cercanía y ubicación, mapa en vivo, compartir el viaje, Emergencia, calificaciones y suspensión ([taxis](architecture/taxis.md)). El pago es directo al conductor                                      |
| Conductores independientes | ✅     | Línea de la plataforma, comisión, deuda con límite y pagos semanales ([ADR-039](architecture/decisions.md) a ADR-047)                                                                                                                                                              |
| Sin señal                  | ✅     | Boletos del pasajero guardados y el conductor trabaja con una cola que envía al volver (ADR-049 a ADR-051)                                                                                                                                                                         |
| WhatsApp                   | ✅     | El bot de taxis y motos con la API en la nube de Meta y sus avisos ([whatsapp-automatico](guides/whatsapp-automatico.md))                                                                                                                                                          |
| Facturación                | 🟡     | Borrador de la factura de la tarifa por servicio y libros; falta contratar una imprenta digital ([fiscal](architecture/fiscal.md))                                                                                                                                                 |
| Notificaciones             | 🟡     | Push (Expo) y correo (SMTP) sobre pagos, viajes, taxis, vencimientos, calidad y pagos; códigos por correo ([notifications](architecture/notifications.md)). Falta: proyecto de EAS para el push (no funciona en Expo Go), proveedor de SMS/WhatsApp para los códigos               |
| Reportes                   | ✅     | Ventas por ruta y día y ocupación por salida para las empresas, con CSV; métricas de la plataforma ([reports](architecture/reports.md))                                                                                                                                            |
| Idiomas                    | ✅     | Web pública y app de pasajeros en español, inglés y portugués de Brasil ([i18n](architecture/i18n.md)); portal y app de transportistas solo en español                                                                                                                             |
| Empaquetado de las apps    | 🟡     | `eas.json` en cada app y menú para compilar; falta la cuenta de Expo, `eas init`, las variables de EAS y probar una compilación real ([Probar en Android](development/android-testing.md))                                                                                         |
| Despliegue                 | ⬜     | Preparación documentada ([VPS](deployment/vps-preparation.md)); nada desplegado                                                                                                                                                                                                    |

## Próximos pasos

En orden. La v1 no agrega funciones: lo que falta es contratar, configurar y probar.

1. ⏭️ **Lanzamiento** según la [guía](deployment/launch-guide.md): dominio, VPS, correo, copias de
   seguridad, datos de la plataforma y app Android en prueba cerrada (tiene costo; lo contrata el
   dueño del producto).
2. **Cuenta de Expo y primera compilación**: `eas init` en cada app, las variables de EAS y un
   APK de prueba en teléfonos reales (el push y el mapa de Android solo se ven así).
3. **Revisiones** del abogado y del contador, con sus cambios aplicados.
4. **Piloto suburbano** según el [guion](guides/piloto-suburbano.md).
5. Después de la v1, según lo que muestre el piloto: app de iPhone, monedero y pago al subir,
   ubicación en vivo de los autobuses, pases y descuentos, pagos automáticos.

## Pendientes menores

- Reservas: revender un puesto liberado en una parada intermedia.
- Red: excepciones a los horarios (feriados, salidas canceladas sueltas), andenes dentro de los
  terminales, estado en tiempo real.
- Móvil: selector de fecha nativo; texto en español para todos los mensajes de validación de la
  API.
- Pagos: limpieza periódica de los apartados vencidos (hoy se liberan al vuelo).
- Idiomas: traducir el portal y la app de transportistas si llegan empresas o conductores que no
  hablen español; mensajes de validación de la API en el idioma del usuario.
- Taxis: cobro dentro de la plataforma, tarifas fijas por zona para los taxis de terminal, la
  ubicación del pasajero en el mapa, avisos push de cada cambio de estado.
- Despacho: avisar a los pasajeros cuando el autobús se atrasa (cuando sale ya se avisa); subir el archivo de cada
  documento de los vehículos.
- Independientes: que los pagos semanales los envíe un proveedor y que el conductor adjunte el
  comprobante de su pago de deuda.
- Notificaciones: cola persistente (BullMQ) para no perder avisos en un reinicio; preferencias
  para apagar tipos de aviso; SMS o WhatsApp para los códigos.

## Decisiones pendientes

Ordenadas por lo que bloquean. La recomendación es un punto de partida, no una decisión.

### Negocio y dinero

| Decisión                                                                                                                               | Bloquea                             | Recomendación                                                                                               |
| -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| **Pago a las empresas**: cada cuánto (diario, semanal) y por qué medio (transferencia, pago móvil, USDT)                               | Operación de las liquidaciones      | Semanal y por transferencia en bolívares al principio; el saldo se calcula igual sea cual sea la frecuencia |
| **Comisión de los independientes**: hoy 0 %. ¿Cuánto cobrar y desde cuándo?                                                            | Ingresos de la plataforma           | Empezar con un porcentaje bajo; una subida solo rige 30 días después de anunciarla (Condiciones, 4.2)       |
| **Cobro de los taxis**: ¿la plataforma cobra el taxi (y con qué comisión) o se sigue pagando al conductor?                             | Pagos de taxis                      | Seguir con pago directo hasta tener liquidaciones; después ofrecer el cobro en la app como opción           |
| **Tarifa del taxi de terminal**: ¿la escribe la línea al tomar el viaje (hoy), o hay tarifas fijas? (por tramo ya son fijas por línea) | Confianza del pasajero en los taxis | Tarifas fijas publicadas por cada línea, y que el pasajero confirme la tarifa antes de que el taxi salga    |
| **Proveedores de pago** a contratar: banco o pasarela para pago móvil y transferencias, institución PIX, red de USDT                   | Pagos reales                        | Empezar con un solo banco para pago móvil (lo más usado en Venezuela) y sumar los demás después             |
| **Revisión legal**: cobrar por cuenta de terceros y aceptar criptomonedas en Venezuela y Brasil (ADR-018)                              | Producción                          | Hacerla antes de contratar proveedores de pago                                                              |

### Operación y producto

| Decisión                                                                                                                 | Bloquea                                 | Recomendación                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **Proveedor de correo** (SMTP) para los códigos de acceso y avisos: cuál contratar y desde qué dominio                   | Producción                              | Cualquier SMTP con dominio propio verificado (SPF/DKIM); decidido: push en las apps + correo                     |
| **Cuenta de Expo (EAS)** y confirmar los nombres de los paquetes: hoy `ve.vtp.pasajeros` y `ve.vtp.transportistas`       | APK de prueba y las tiendas             | Confirmarlos antes de publicar: cambiar un nombre de paquete después de publicar obliga a publicar una app nueva |
| **Clave de Google Maps** para el mapa de la app de pasajeros en Android                                                  | El mapa en las compilaciones de Android | Crearla en Google Cloud y restringirla al paquete de la app (`GOOGLE_MAPS_ANDROID_API_KEY`)                      |
| **Servidor y dominio** para la API y la web (VPS, proveedor, dominio `.com.ve` o `.com`)                                 | Despliegue y APK de release             | Un VPS pequeño con Caddy, como describe la [preparación del VPS](deployment/vps-preparation.md)                  |
| **Aviso de privacidad y términos de uso** (se guardan cédulas de pasajeros, datos KYC y la ubicación de los conductores) | Producción                              | Borradores listos en [docs/legal](legal/README.md); falta la revisión de un abogado                              |

### Valores por defecto para confirmar

Hoy funcionan con estos valores; cambiarlos es sencillo, pero conviene confirmarlos:

| Valor                                                                | Hoy                                | Dónde se cambia                                               |
| -------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------- |
| Minutos que un puesto queda apartado esperando el pago               | 15                                 | `BOOKING_HOLD_MINUTES` (configuración)                        |
| Puestos por reserva / apartados sin pagar por persona                | 6 / 3                              | Código (`bookings`)                                           |
| Ventana para abordar con un boleto                                   | ±12 horas de la salida             | Código (`tickets`)                                            |
| Minutos que espera una solicitud de taxi                             | 20                                 | Código (`TAXI_REQUEST_MINUTES`)                               |
| Pasajeros por taxi                                                   | hasta 6                            | Código (`MAX_TAXI_PASSENGERS`)                                |
| Monedas de las tarifas de buses y taxis                              | US$ y Bs.                          | Código (`CURRENCIES`)                                         |
| Un puesto se ocupa durante todo el viaje, sea cual sea el tramo      | sí                                 | Código (reventa por tramo: pendiente)                         |
| Distancia y espera de «los cercanos primero»                         | 5 km / 45 s                        | `shared-types` (`TAXI_NEARBY_KM`, `TAXI_NEARBY_SECONDS`)      |
| Minutos sin abrir la app para desconectar a un conductor             | 10                                 | `shared-types` (`DRIVER_ONLINE_TIMEOUT_MINUTES`)              |
| Aviso y suspensión por calificación (mínimo de 10 de las últimas 30) | 4,3 / 4,0                          | `shared-types` (`DRIVER_RATING_*`)                            |
| Aviso de vencimiento de documentos                                   | 30 días antes                      | `shared-types` (`DOCUMENT_EXPIRY_NOTICE_DAYS`)                |
| Pago semanal mínimo / límite de deuda de un independiente            | US$ 5 · Bs. 200 / US$ 20 · Bs. 800 | `shared-types` (`DRIVER_PAYOUT_MINIMUM`, `DRIVER_DEBT_LIMIT`) |
| Aviso para subir la comisión de los independientes                   | 30 días                            | `shared-types` (`INDEPENDENT_COMMISSION_NOTICE_DAYS`)         |

### Técnicas (para el mantenedor)

Ninguna abierta. Las actualizaciones de Dependabot se fusionan una por una cuando su CI pasa en
verde.

## Lo que no se puede deshacer fácil

Cosas que, una vez hechas, cuestan mucho cambiar. Conviene decidirlas con calma.

- **Los nombres de los paquetes de las apps** (`ve.vtp.pasajeros`, `ve.vtp.transportistas`, en
  `android.package` e `ios.bundleIdentifier`): después de publicar, cambiarlos obliga a publicar una
  app nueva y los usuarios pierden la instalación. Antes de publicar se cambian en el `app.json`; un
  APK de prueba con otro nombre es otra app en el teléfono.
- **La URL de la API dentro de cada compilación** (`EXPO_PUBLIC_API_BASE_URL`): se incrusta al
  compilar. Cambiar de dominio exige compilar y publicar de nuevo, y las apps viejas siguen
  llamando al anterior durante semanas: asume que los clientes móviles van atrasados y no apagues
  un dominio mientras haya apps que lo usen.
- **Los contratos de la API** (`/api/v1` y sus códigos `reason`): agregar es compatible; quitar o
  renombrar rompe a las apps instaladas, así que un cambio así necesita otra versión del endpoint.
- **Las migraciones ya aplicadas no se editan**: un cambio es una migración nueva.
- **La versión de los documentos legales**: cualquier cambio material sube `version` y
  `LEGAL_VERSION` y **todos los usuarios deben aceptar de nuevo** (hoy 2026-11-22).
- **El libro de liquidaciones es inmutable** (ADR-024): un pago equivocado se anula, no se edita ni
  se borra, y los montos quedan en la moneda de la tarifa.
- **Borrar una cuenta anonimiza a la persona y no se deshace** (`DELETE /me`), y los plazos de
  conservación (reservas y pagos 10 años, KYC mientras trabaja y 5 años más) vienen de la ley:
  [conservación y borrado](legal/conservacion-y-borrado.md).
- **Subir la comisión de los independientes** solo rige 30 días después de anunciarla (Condiciones
  para Conductores, 4.2), y el dinero que cobraron en efectivo queda como su deuda.
- **La Emergencia llama al 911 y VTP no es un servicio de emergencias** (Términos, 6.10): el aviso
  al personal no garantiza un tiempo de respuesta.
- **Una cuenta personal nueva de Google Play** debe pasar una prueba cerrada de al menos 12
  probadores durante 14 días antes de publicar ([guía de lanzamiento](deployment/launch-guide.md)).

## Riesgos y deuda técnica

Lo que hoy funciona pero conviene corregir antes de crecer:

- **Pruebas de navegador parciales.** La CI corre con Playwright la portada, las páginas legales,
  el registro e inicio de sesión, la búsqueda, la lista de pasajeros de una reserva pagada y el
  seguimiento de un taxi por enlace; la compra dentro de la app, el despacho y los pagos manuales
  siguen probándose con guiones manuales. Ampliarla con cada pantalla importante.
- **Funciones nativas sin probar en teléfonos reales.** El mapa, la ubicación, la cámara, el
  guardado sin señal y el push se comprueban con pruebas unitarias y con el empaquetado de la CI,
  pero no en una compilación propia en un teléfono; hacerlo es parte de la primera compilación.
- **La tasa del BCV depende de una página.** Se lee de bcv.org.ve (o de DolarApi si falla): si
  cambian su formato, el job falla y, sin una tasa de los últimos 5 días, no se ofrece pagar en
  bolívares ([ADR-048](architecture/decisions.md)).
- **Transferencias manuales.** Los pagos a las empresas y a los independientes, y la verificación
  de los pagos y de la deuda, los hace una persona; un proveedor con dispersión los automatizaría.
- **Consultas periódicas.** Las apps consultan cada 5 segundos (pagos y taxis) y el tablero de
  taxis cada 10; los push avisan de los cambios importantes, pero las pantallas abiertas siguen
  consultando. Con muchos usuarios conviene WebSockets.
- **Avisos y barridos en memoria.** Las notificaciones se envían en segundo plano dentro del
  proceso de la API, y los recordatorios, los vencimientos, los pagos semanales y la apertura de
  solicitudes de taxi son barridos con un temporizador: si el proceso se reinicia en ese momento, un
  aviso se pierde (la acción no) y el barrido corre en el siguiente turno. Cada uno deja un
  registro, así que no se repite. Una cola persistente lo resolvería cuando el volumen lo justifique.
- **Vencimientos al leer.** Los apartados y las solicitudes de taxi vencidos se marcan cuando
  alguien lee o escribe, no con una tarea programada. Es correcto, pero los reportes podrían ver
  estados viejos.
- **El selector de terminales del portal** muestra todos los terminales en una lista; con cientos
  de terminales hará falta una búsqueda.

## Antes de producción

Lo que falta (y lo ya resuelto):

- [ ] Revisión legal: cobrar dinero por cuenta de terceros y aceptar criptomonedas en Venezuela y
      Brasil (ADR-018).
- [x] Pagos verificados a mano a las cuentas de la plataforma (`PAYMENT_PROVIDER=manual`,
      ADR-027): falta cargar las cuentas reales.
- [x] Cobro con las cuentas de cada empresa, configurable por empresa (ADR-027).
- [ ] Adaptadores de proveedores de pago reales, con sus claves en la configuración del servidor.
- [x] Códigos de acceso y avisos por correo (ADR-026): falta contratar la cuenta SMTP con dominio
      propio y configurar `OTP_DELIVERY=email` y `MAIL_DELIVERY=smtp`.
- [ ] Proyecto de EAS (`eas init` en cada app; los nombres de los paquetes ya están en
      `app.json`) para activar el push (`PUSH_DELIVERY=expo`), con las credenciales de Firebase
      (FCM) para Android.
- [x] Liquidaciones y cola de reembolsos (ADR-024).
- [x] Comisión de la plataforma y política de reembolsos (ADR-025), editables en la web.
- [x] Reportes para las empresas y métricas de la plataforma.
- [x] Varias ciudades: zonas operativas que se activan desde `/admin/zones` (ADR-028); falta
      usar «paradas cerca de mí» en la app de pasajeros (permiso de ubicación).
- [x] Tasa oficial del BCV automática (ADR-048); la de reales (PIX) la fija cada empresa.
- [ ] `PAYOUT_PROVIDER=manual` en producción y una comisión definida para los independientes.
- [ ] Servidor, HTTPS, copias de seguridad con restauración probada, monitoreo
      ([preparación del VPS](deployment/vps-preparation.md)); alertas de errores por correo, guía
      de [monitoreo gratuito](deployment/monitoring.md), scripts de
      [copias de seguridad](deployment/backups.md) probados y
      [revisión de seguridad](deployment/security-review.md) listos.
- [ ] Apps móviles firmadas y publicadas (EAS) con la URL de la API de producción
      (`EXPO_PUBLIC_API_BASE_URL` con `/api/v1`, en HTTPS) y la clave de Google Maps de Android.
- [x] Borradores de términos, privacidad, reembolsos, condiciones para empresas y para conductores
      independientes y cookies, con su aceptación y el borrado de la cuenta
      ([docs/legal](legal/README.md)).
- [ ] **Revisión de un abogado venezolano** de esos documentos y de la
      [lista de puntos abiertos](legal/README.md#lista-para-el-abogado) (incluye la Emergencia, la
      suspensión por calificación y la deuda de comisiones); completar `docs/legal/empresa.json`
      (razón social, RIF, domicilio, correos).
- [x] Tarea programada que purgue o anonimice los datos vencidos
      ([conservación y borrado](legal/conservacion-y-borrado.md)).
