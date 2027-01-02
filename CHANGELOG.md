# Registro de cambios

Cambios importantes de la Venezuela Transport Platform, del más reciente al más antiguo. El
formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/); el proyecto todavía no
tiene versiones publicadas, así que los cambios se agrupan por la fecha en que llegaron a `main`,
con el pull request que los trajo. Lo que está hecho y lo que falta se sigue en
[docs/roadmap.md](docs/roadmap.md).

## Sin publicar

### Corregido

- **Fotos de la web en caché (ADR-409)**: el navegador las guarda un día en vez de volver a pedir 1,2 MB en cada visita.
- **Captcha en la imagen publicada (ADR-406)**: la clave pública de Turnstile no llegaba a la imagen web de producción, y el captcha no se dibujaba; ahora es un argumento de compilación (`VTP_TURNSTILE_SITE_KEY`).
- **Web pública (ADR-405)**: las fotos de la portada, de «Destinos» y de la banda de taxi ya se sirven desde el propio sitio en vez de `images.pexels.com`: ninguna visita entrega su IP a un tercero y no dependen de que otro servidor responda.
- **Web pública**: el pie y la portada ya no muestran un correo y un teléfono inventados cuando la administración no los llenó; «Buscar viajes», «Iniciar sesión» y «Crear cuenta» tienen título `h1`; los enlaces del pie son más grandes al tacto; el `hreflang` equivocado de cada página se quitó.
- **Mis cobros (app de transportistas)**: al deslizar para refrescar también se recargan los movimientos, no solo los saldos.
- **Foto de perfil en las apps**: la foto de la galería se subía tal cual (varios MB) y con poca señal fallaba con «No pudimos conectar con el servidor». Ahora se reduce a 720 px en JPEG antes de enviarla, igual que ya se hacía con los documentos.
- **Las apps ya no se cierran en «Mis avisos»**: la pantalla usaba `Intl.RelativeTimeFormat` para «Hoy» y «Ayer», que Android (Hermes) no tiene. Ahora esas palabras salen de los diccionarios (es/en/pt-BR).
- **Pantallas de entrada en modo oscuro**: el fondo, la tarjeta del formulario y el pie quedaban claros y con letras casi invisibles; ahora siguen el tema oscuro.
- **Proponer una localidad: el mapa ya no acepta puntos fuera de Venezuela (ADR-320)**: antes solo se descartaba lo que caía fuera de un rectángulo, así que el mar de La Guajira o el interior de Colombia y Guyana pasaban. Ahora se compara con el contorno del país (con unos 17 km de margen para los pueblos de frontera y las islas de Margarita, Los Roques y las demás). Vale para la app de conductores, el portal y la API.
- **Web: horas en hora de Venezuela**: la línea de tiempo de la reserva, el comprobante de pago, la posición y la hora estimada de llegada en vivo, la hora de abordaje del manifiesto del conductor, el viaje de taxi programado y su cancelación gratis, y la llegada estimada de una encomienda mostraban la hora UTC como si fuera de Venezuela (4 horas de más, y el día equivocado de noche). Ahora usan la hora de Caracas, igual que la app.
- **Apps: horas en hora de Venezuela y pago por Pago Móvil más claro**: la línea de tiempo de la reserva, el comprobante de pago, los boletos guardados y la supervisión del conductor mostraban la hora UTC como si fuera de Venezuela (4 horas de más, y el día equivocado de noche); ahora usan la hora de Caracas. Con un pago automático pendiente, «Ya pagué, comprobar» avisa «Todavía no vemos tu pago» en vez de quedarse mudo, y la referencia ya no sale repetida en las instrucciones.
- **Apps: el contador de avisos de la barra se actualiza al marcarlos como leídos**: la campana de la barra inferior y la pantalla de avisos tenían cada una su copia, y la campana seguía mostrando el número viejo hasta el siguiente minuto. Ahora se recarga al instante (`useInbox` en `@vtp/mobile-core`; vale para las dos apps).
- **App de pasajeros: detalles de las reservas con salida provisional (ADR-322)**: una reserva con pago a bordo ya no dice «¡Pago confirmado!» (solo el pago en línea); una reserva que la empresa canceló ya no dice «El cargo por servicio no se reembolsa si cancelas» (el reembolso es total); y una localidad rechazada deja de mostrarse como «(por confirmar)» en las reservas viejas.
- **Detalles de las salidas hacia una localidad en revisión (ADR-322)**: la lista de paradas de la búsqueda se renueva cada 30 segundos (antes, unos minutos), así que una parada aprobada o en revisión se ve con su nombre al poco tiempo; y el mapa de asientos de los carros de una línea de taxis dice «Frente del carro» (con ícono de carro) en lugar de «Frente del bus».
- **Salidas hacia una localidad en revisión, vistas por el pasajero (ADR-322)**: probado como pasajero en pantalla (buscar, reservar, pagar y ver la cancelación). Los selectores de origen y destino ahora también marcan la parada como «(por confirmar)»; una empresa ya no puede agregar una parada en revisión a sus rutas; y cuando la empresa cancela una salida, la reserva dice **la empresa canceló la salida, con el motivo, y que se devuelve el monto completo**, en lugar de «Cancelaste esta reserva» (valía para cualquier salida cancelada por la empresa).
- **El aviso «No tienes conductores» del resumen de taxis y mototaxis ya aparece (ADR-314)**: el tablero cuenta al dueño como conductor (puede manejar su propia línea), así que el aviso nunca salía. Ahora cuenta los miembros con el rol de conductor y calla solo si alguien, el dueño incluido, está en línea; sin nadie en línea dice «No tienes conductores: invítalos desde Equipo, o conéctate tú en la app».
- **Gráficos en modo oscuro (ADR-299)**: el verde azulado (teal) y el ámbar de las barras segmentadas y de los medidores se aclaran en modo oscuro (de 3:1 a más de 6:1 de contraste sobre la tarjeta); en modo claro quedan igual.
- **Datos de ejemplo (`pnpm seed:demo`) al día**: arreglados los siete pasos que ya no cargaban con la API actual (la flota de Aerobuses no se devolvía, el bus de Barquisimeto usaba el mapa de puestos equivocado, un conductor asignado a dos salidas a la vez, los vehículos sin seguro RCV vigente, la reseña del viaje que aún no había llegado, la reserva en efectivo sin teléfono verificado y el campo del horario que cambió de nombre y rompía la segunda ejecución). Ahora termina sin advertencias, también al repetirlo.

- **«Mi lista de espera» y «Reservas de turismo» en el menú de todos**: solo las veía quien es únicamente pasajero; las personas con una organización o que conducen (que también viajan) no tenían el acceso, aunque la página funciona igual para ellas. Ahora aparecen en «Como pasajero» para los tres tipos de persona (y «Reservas de turismo» también para el pasajero).

- **Apps móviles: fuga de datos, tiempos de espera y consumo (auditoría de rendimiento)**: el borrador de reserva de la app del pasajero se borra al cerrar sesión o cambiar de cuenta; el tiempo de espera de la API cubre también el cuerpo de la respuesta; `useApi` ya no muestra la respuesta de otra ruta ni deja que una recarga vieja pise una nueva; el taxi del conductor y la bandeja de avisos no piden datos en segundo plano; el archivo de respuestas guardadas se escribe una vez por tanda y tiene tope; las rutas de ventas en efectivo se piden juntas; las fotos de la galería se suben a calidad 0,7. Informe en `docs/analisis/auditoria-rendimiento-apps-moviles-2026-12.md`.

- **500 intermitente al elegir o reservar asientos a la vez (ADR-231)**: elegir asientos ahora bloquea el viaje en el mismo orden que una reserva y una reserva se reintenta si Postgres detecta un deadlock.

### Agregado

- **App de transportistas: franja «Viaje en curso» (ADR-415)**: mientras haces un viaje, un toque desde cualquier pantalla te devuelve a él.
- **App de transportistas: inicio más corto (ADR-413)**: primero los avisos de documentos y el próximo viaje, con los demás viajes plegados; «Trabajas con» en una sola tarjeta; «Mi actividad» plegable; la foto de perfil pasa a «Más».
- **Mapas con proveedor propio (ADR-406)**: variables `NEXT_PUBLIC_MAP_TILE_URL` y `NEXT_PUBLIC_MAP_TILE_CREDIT` para pasar de OpenStreetMap público a un proveedor de teselas sin tocar código.
- **Web lista para producción (ADR-404)**: `robots.txt`, `sitemap.xml` con los tres idiomas, vista previa al compartir enlaces (título, descripción e imagen), página 404 con marca en cada idioma, y la [auditoría del portal web](docs/analisis/auditoria-portal-web-2027-01.md) con lo que falta para abrir. Variable nueva `PUBLIC_WEB_URL` (Compose la pone sola).
- **«Ventas en efectivo» más rápida (ADR-402)**: **Repetir: A → B** rellena el tramo de tu última venta de hoy, una línea con una sola ruta ya la trae elegida, los pasajeros se cuentan con − y + (hasta 60) y **Anular** pide confirmar.
- **«Mi ganancia» más cómoda (ADR-398)**: al anotar una carrera o un gasto el formulario se cierra con un aviso, borrar pide confirmación, **Repetir** rellena un gasto anterior, las listas muestran 5 con «Ver los N», hay esqueleto al cargar y un estado vacío con botón, y un enlace a Mis cobros.
- **Movimientos en «Mis cobros» (ADR-395)**: la app de transportistas lista cada viaje o carrera cobrada, cancelación, comisión y pago recibido o de comisiones, del más reciente al más viejo y de a 20; los pagos semanales muestran «En camino» hasta que se transfieren. API nueva: `GET /me/earnings/history`.
- **«Mis cobros» más claro en la app de transportistas (ADR-392)**: un bloque por moneda con lo que te deben o debes, la fecha del próximo pago y lo que falta para el mínimo, una barra del límite de deuda, cada empresa con su estado, tu cuenta de cobro resumida (con «Cambiar»), recibos plegados y las reglas en un desplegable.
- **«¿Vuelves?» en tu reserva (ADR-388)**: con la reserva confirmada, dos enlaces buscan el regreso con un toque (ese mismo día o al siguiente). En el portal, «Buscar viajes» de una reserva vencida o cancelada ya no sale a la web pública.
- **Reservar: política de cancelación a la vista y pasajeros plegables (ADR-385)**: antes de elegir asientos se ve cuánto devuelven si cancelas y qué llevar; con varios pasajeros, cada uno completo se pliega en una línea. La disponibilidad del viaje (`GET /trips/availability`) incluye `refundPolicy`.
- **Reservar dentro del portal (ADR-383)**: con sesión iniciada, «Reservar» en la búsqueda del portal abre la reserva dentro del panel (con el menú) y sigue en «Mis viajes», sin saltar al sitio público. Usa la misma página y el mismo formulario que la web pública.
- **«Voy saliendo» más claro (ADR-380)**: la ruta se elige en tarjetas, los puestos con botones − y +, hay un resumen antes de publicar y, si tu empresa aún no te habilitó rutas, la pantalla lo explica y te lleva a Salidas libres o a Ayuda.
- **Menú de la cuenta con atajos y tema (ADR-376)**: trae el correo, atajos a Seguridad (con aviso si faltan los dos pasos), Mis avisos y Ayuda, y el selector de tema; «Salir» va en rojo. Los menús de la cabecera se manejan con teclado (flechas, Inicio, Fin, Esc).
- **El tema se elige en un menú (ADR-374)**: el botón de tema de los paneles abre un menú con Claro, Oscuro y Sistema (igual que tu dispositivo), en vez de rotar entre iconos.
- **Activar los dos pasos desde las apps (ADR-370)**: en la cuenta de la app de pasajeros y en «Más» de la de transportistas puedes activar la verificación en dos pasos, guardar los códigos de recuperación, generar nuevos o desactivarla.
- **Dos pasos en las apps y obligatorio para el personal (ADR-366)**: las apps de pasajeros y de transportistas piden el código de verificación en dos pasos al entrar; si la contraseña pide captcha, ofrecen entrar con un código. El personal de la plataforma ve un aviso si no tiene los dos pasos, y se puede exigir con `MFA_REQUIRED_FOR_STAFF`.
- **Interruptor para exigir los dos pasos al personal (ADR-369)**: en Roles y permisos, los administradores deciden si la verificación en dos pasos es obligatoria para el personal; viene apagada (piloto). Reemplaza a la variable `MFA_REQUIRED_FOR_STAFF`.
- **Dos pasos en las apps y obligatorio para el personal (ADR-366)**: las apps de pasajeros y de transportistas piden el código de verificación en dos pasos al entrar; si la contraseña pide captcha, ofrecen entrar con un código. El personal de la plataforma ve un aviso si no tiene los dos pasos, y se puede exigir desde Roles y permisos (ADR-369).
- **Pantallas de entrada más atractivas (ADR-359)**: panel con una ruta animada, garantías en tarjetas de vidrio y titular con degradado; fondo suave detrás del formulario, tarjetas flotantes y un pie nuevo con la marca y los enlaces legales. Con «reducir movimiento» activado, todo queda quieto.
- **Llaves de acceso (ADR-357)**: se puede entrar con la huella, la cara o el PIN del teléfono o computador, sin contraseña ni código. Se agregan y quitan en Mi cuenta → Seguridad; el botón «Entrar con huella o llave de acceso» está en la pantalla de entrada. Entrar así cuenta también como verificación en dos pasos.
- **Captcha tras varias contraseñas erradas (ADR-354)**: con Cloudflare Turnstile configurado, después de 3 contraseñas erradas de un correo el inicio de sesión pide confirmar que eres una persona. Apagado si no hay clave.
- **Un solo campo para entrar con código (ADR-353)**: ya no hay que elegir SMS, WhatsApp o correo antes de escribir; el campo «Correo o teléfono» lo reconoce, y solo para un teléfono ofrece elegir entre SMS y WhatsApp.
- **Verificación en dos pasos (ADR-352)**: en Mi cuenta → Seguridad se puede activar un código de 6 dígitos de una app de autenticación (con QR y 10 códigos de recuperación). Al entrar, tras la contraseña o el código, se pide ese código. Exige configurar `MFA_ENCRYPTION_KEY`. Las apps móviles aún no la piden.
- **Seguridad de la cuenta (ADR-350)**: si alguien entra a tu cuenta desde un dispositivo que no habías usado, te llega un correo con cuál fue y qué hacer; y al crear o cambiar una contraseña se rechazan las que aparecen en filtraciones de datos conocidas.
- **Pantalla de entrada más clara (ADR-351)**: tras demasiados intentos se ve cuánto falta con una cuenta regresiva; el código se escribe en seis casillas (se puede pegar o autocompletar); la pantalla explica por qué pide entrar según a dónde ibas; la pestaña, el formulario y el error se animan (se respeta «reducir movimiento»); y el panel de marca ya no depende de una foto externa. En el teléfono la cabecera lleva la marca.
- **Soporte recibe un aviso cuando alguien escribe (ADR-348)**: al abrirse una solicitud, o cuando la persona vuelve a escribir a una ya respondida o cerrada, los roles de soporte reciben una notificación en la campana y un correo con el código y el asunto, que lleva a la bandeja. Se puede apagar en las preferencias de avisos.
- **Soporte: cómo va el soporte, en la bandeja (ADR-347)**: arriba de las solicitudes se ven las que esperan ahora (con la más antigua y cuántas pasan de 24 y 72 horas), el tiempo mediano de la primera respuesta, las solicitudes de los últimos 30 días con el tema más frecuente y la valoración promedio.
- **Incidencias: el pasajero puede contestar la respuesta de la empresa (ADR-345)**: si la respuesta no resolvió el problema, en su reserva (web y app) puede escribirle de nuevo a la empresa, hasta 3 veces y dentro de los 7 días de su respuesta. La incidencia vuelve a quedar pendiente, la empresa recibe un aviso y ve la conversación en su bandeja de Incidencias.
- **Soporte: la solicitud de un operador dice de qué empresa es, y se limpian las cerradas (ADR-344)**: la bandeja y la ficha de soporte muestran la empresa en las solicitudes de «Mi empresa, línea o terminal» (la del portal desde donde escribe, o la única que tiene). Reabrir una solicitud cerrada respeta el máximo de 5 abiertas, y las cerradas hace más de 2 años se borran con sus mensajes.
- **Incidencias de pasajeros: la empresa recibe un aviso al instante y soporte puede recordárselo (ADR-342)**: al reportar un problema, el dueño y quienes coordinan despachos reciben notificación y correo, sin tener que abrir el portal. En `/admin/problem-reports`, soporte tiene el botón «Recordar a la empresa» en las incidencias pendientes (una vez cada 24 horas por incidencia).
- **Localidades propuestas en el resumen del admin**: el resumen, la campana y el menú muestran cuántas localidades propuestas por conductores esperan decisión (y avisan si la más antigua lleva más de 48 horas), para quienes pueden decidirlas (`network.manage`).
- **«Mi localidad no está» en la app de conductores (ADR-322)**: en **Mi turno** el conductor marca con el mapa (toca, arrastra el pin o usa su ubicación; los círculos son las paradas que VTP ya tiene) el lugar que no está cargado, lo nombra y lo envía a revisión; ve el estado de lo que envió y, mientras se revisa, publica una salida hacia allá (parada de salida cercana, día, hora, puestos y precio). Es el mismo flujo del portal web, con la misma API.
- **Salida hacia una localidad que VTP todavía revisa (ADR-322)**: en **Mi localidad no está**, el conductor de una línea de taxis puede **publicar ya una salida** (origen, día de hoy o mañana, hora, puestos y precio por puesto en dólares) hacia la localidad que propuso. Los pasajeros la encuentran y reservan con el destino marcado «(por confirmar)». Si VTP **aprueba** la localidad, esa misma parada pasa a ser la real (con el nombre y la zona que se decidan) y las reservas siguen valiendo; si la **une** a otra, no se venden más pasajes ahí pero los ya vendidos se respetan; si la **rechaza**, las salidas se cancelan y a los pasajeros se les avisa y se les devuelve el dinero.
- **«Mi localidad no está»: el conductor marca en un mapa un lugar que VTP no tiene y VTP lo revisa (ADR-320)**: un conductor (el taxista independiente de «Conduce con VTP» incluido) entra a **Mi localidad no está** en su portal, marca el punto en un mapa de OpenStreetMap (o usa su ubicación), escribe el nombre, la ciudad y el estado y lo envía; hasta 5 en revisión a la vez. En el admin, **Red y tarifas → Localidades propuestas** muestra cada una con su mapa, quién la propuso y las paradas que ya hay cerca: se **aprueba** (se crea la parada con coordenadas y la zona que contiene el punto, o la que se elija), se **une** a una parada que ya existía o se **rechaza** con motivo, y el conductor recibe el aviso. Todavía no se publica una salida hacia una localidad en revisión ni existe en la app de conductores (siguen en las próximas entregas).
- **Moto y taxi por tramo desde la web sin crear cuenta (ADR-316)**: la página pública `/es/taxi/pedir` (en español, inglés y portugués) deja pedir la moto o el taxi entre dos paradas de la zona con teléfono y aceptando los Términos, como en la app (ADR-306): crea la sesión de invitado de la web (ADR-034) y lleva a `/es/taxi/viaje/<id>`, donde se sigue el viaje, se cancela y se califica (solo lo ve el navegador que lo pidió). La portada y `/es/taxi` apuntan ahí; quien ya inició sesión pasa al formulario del portal. El formulario se comparte con el del portal.
- **Resumen de taxis y mototaxis que se actualiza solo y menú sin lo del bus (ADR-314)**: el «ahora mismo» del resumen se vuelve a leer cada 15 segundos mientras la pestaña está visible, y el menú de una línea de taxis o mototaxis ya no muestra Salidas y pasajeros, Incidencias, Cierres de caja, Teléfonos, Despacho, Encomiendas ni Mapas de puestos hasta que la línea tenga una ruta propia («Rutas y horarios» sigue para crearla).
- **Portal de las líneas de taxis y mototaxis pensado para pedidos bajo demanda (ADR-313)**: el resumen de una línea de taxis o de mototaxis ya no muestra ventas de boletos ni salidas: muestra **ahora mismo** (solicitudes abiertas y cuánto espera la más antigua, viajes en curso, viajes de 24 horas, conductores en línea) y avisa por qué nadie recibe solicitudes (sin tarifas por tramo, sin conductores, ninguno en línea). Los primeros pasos pasan a ser documentos, unidad, **tarifas por tramo** y **un conductor** (antes pedían una ruta, un horario y publicarla); la acción principal es **Atender solicitudes** y **Taxis** abre el menú de Operación.
- **Moto y taxi por tramo desde la web, y la zona en la página pública (ADR-310)**: en el portal, **Pedir taxi o moto** tiene ahora la pestaña **Moto o taxi por tramo** (antes solo existía en la app): eliges la zona, las dos paradas, ves los vehículos con la tarifa de las líneas que hacen el tramo, **ahora o para más tarde**, un teléfono para el conductor (obligatorio si tu cuenta no tiene uno verificado) y, si quieres, dónde te buscan. Donde hay una zona activa, la portada muestra una franja «En {zona}: bus, taxi y moto» con el acceso, y `/es/taxi` ofrece el botón **Pedir moto o taxi por tramo** y ya no dice que el pedido es solo desde la app.
- **Moto y taxi sin crear cuenta, con teléfono y paradas fáciles de elegir (ADR-306)**: en la app de pasajeros, «Pedir taxi o moto» ya no manda a iniciar sesión con correo: ofrece **Continuar sin crear cuenta** (un invitado en el teléfono, como al comprar un boleto de bus). El pedido por tramo pide un **teléfono** (obligatorio si la cuenta no tiene uno verificado) para que el conductor pueda llamar si no te encuentra. Las paradas de origen y destino se eligen con una lista corta y un buscador, y el origen puede llenarse con **Usar mi ubicación** (la parada más cercana, calculada en el teléfono).
- **Gráficos según lo que muestran (ADR-299)**: las series en el tiempo (comisión, usuarios y pedidos de Métricas; ventas, ingresos, gastos y ocupación de los portales) pasan de barras a **línea con área**, con el valor más alto escrito y el detalle al pasar el cursor; las divisiones de un total (medios de pago, resultado de los taxis, organizaciones por tipo) son una **barra segmentada con leyenda**; las cifras de resumen pueden llevar una **mini línea** de los últimos días; y en el Resumen de la administración cada cola muestra un **medidor** de su espera frente al límite. Las barras se quedan para comparar empresas y rutas.
- **Métricas de la plataforma con comparación y enlaces (ADR-299)**: cuatro cifras de resumen con la variación frente al periodo anterior de la misma duración, atajo de periodo resaltado, cifras que llevan a su pantalla (reembolsos, problemas, usuarios, taxis) y empresas con más problemas sin responder primero. Si la comparación falla, la página muestra igual el periodo actual.
- **Pantallas de Sitio web del panel con cifras, filtros y confirmaciones (ADR-297)**: **Turismo** cuenta ofertas, publicadas, borradores y publicadas sin traducir, filtra por tipo y estado y marca qué idioma falta. **Destinos** pone primero las ciudades sin texto y las cuenta. **Centro de ayuda** cuenta publicadas, borradores y programadas. Piden confirmar: guardar el nombre de la marca, guardar la página de inicio y el menú, y cargar el contenido base de ayuda.
- **Pantallas de Comunidad del panel con cifras, vistas y confirmaciones (ADR-296)**: **Reseñas** muestra visibles con su promedio, de 1 o 2 estrellas y ocultas, con vistas para filtrarlas, solo las 50 más recientes y confirmación al ocultar o restaurar. **Estado de las vías** cuenta los reportes sin verificar, los que dicen que ya pasó y los que traen foto, pone primero los que más urgen, dice cuánto falta para que venza cada uno y pide confirmar al verificar, resolver o descartar.
- **Pantallas de Transportistas del panel con cifras y confirmaciones (ADR-295)**: **Independientes** abre con conductores, vehículos, solicitudes KYC y suspendidos, pone primero a los suspendidos (y solo las 10 últimas levantadas) y pide confirmar al levantar una suspensión o crear una línea. **Pólizas RCV** cuenta vehículos sin registrar y vencidos, ordena las líneas por vehículos detenidos y enlaza su teléfono. **Niveles de conductores** muestra cuántos hay por nivel y cuántos con pagos atrasados, y pide confirmar al guardar. **Excepciones de documentos** y **Conductores sin correo** piden confirmar al guardar las reglas y al generar un código.
- **Pantallas de Cuentas y accesos con cifras y confirmaciones (ADR-292)**: **Entrega de avisos** muestra enviados, fallidos, en espera y rendidos como cifras que filtran el registro, con el porcentaje de entrega de 24 horas y confirmación al reintentar. **Roles y permisos** abre con los permisos de cada rol y sus cambios sobre el rol de fábrica. Piden confirmar: guardar los permisos de un rol, y en la ficha de un usuario guardar sus datos, cambiar su rol de la plataforma y desbloquear la cuenta.
- **Pantallas de Dinero y las que faltaban de Red y tarifas, más claras y con confirmación (ADR-291)**: **Reembolsos** muestra cuántos hay por reembolsar y desde cuándo el más antiguo, cuántos son por cancelación o por excedente y el monto a devolver por moneda. **Liquidaciones** abre con las cifras que piden acción (pagos a conductores por hacer, pagos de deuda por revisar, empresas que piden cobrar solas). **Historial de cambios** filtra con botones. Piden confirmar: cargar el archivo de **Carga masiva**, guardar **Transporte fluvial** con el servicio activo, **Dejar de vender** un paquete de viajes, guardar las **tasas de respaldo**, los **datos fiscales** y **Reemplazar la tasa escrita a mano**.
- **Pantallas de Red y tarifas del panel de la plataforma más completas (ADR-289)**: **Terminales y paradas** suma cifras (total, terminales, sin ubicación, inactivas) que filtran la lista, filtros por tipo, zona y estado con chips y paginación, y **Editar datos** de cada parada (antes solo se podía cambiar la zona o desactivarla). **Zonas** cuenta por estado y las paradas sin zona, y pide confirmar al pausar o dejar de vender. **Tarifas oficiales** ordena las líneas que cobran más por el porcentaje sobre la oficial y filtra las cargadas por vehículo. **Tarifas bajas** muestra cuánto por debajo de lo usual cobró cada viaje, de mayor a menor, y los conductores que repiten. **Invitaciones** muestra los resultados como cifras y pide confirmar al guardar con el programa activo.
- **Pantallas de Operación del panel de la plataforma más claras y con cámara (ADR-285)**: **Emergencias** muestra cuántas hay abiertas, cuánto lleva la más antigua y cuántas se atendieron hoy, con las abiertas primero (la que más espera arriba, «hace X min»), teléfonos para llamar, solo las 10 últimas atendidas y confirmación al marcar como atendida. **Taxis por WhatsApp** suma cifras (sin conductor, en camino, completados, cancelados), pone primero los pedidos sin conductor y los marca en rojo pasados 10 minutos. **Solicitudes de soporte** muestra cuántas hay en cada pestaña y cuánto espera cada una (rojo desde 24 h), y las cerradas ahora salen de la más reciente (antes mostraba las más viejas). **Incidencias offline** separa pendientes de revisadas (la cifra «revisadas» contaba también las pendientes), con la espera y confirmación al decidir. **Incidencias de pasajeros** ordena por espera y marca las atrasadas. **Escáner del personal** ahora lee con la **cámara** (la misma que usa Validar boletos, ahora un componente compartido). **Buscar reserva** deja llamar o escribir al cliente con un toque. Nuevo `GET /admin/support/tickets/counts`.
- **Resumen de la administración más útil y más liviano (ADR-283)**: la pantalla de inicio del panel de la plataforma ahora muestra, según el rol, un aviso de emergencias abiertas, las cifras de **hoy** comparadas con ayer a la misma hora (reservas pagadas, ventas por moneda, personas nuevas, taxis pedidos, salidas por estado) y nueve colas de trabajo (emergencias, reembolsos, KYC, organizaciones, documentos renovados, fotos, incidencias de pasajeros, soporte y vías), cada una con **la antigüedad del asunto más viejo** y la marca «Atrasada» cuando pasa de su límite. Las listas para decidir se muestran de a 10 y solo se leen si su cola tiene algo. Nuevo `GET /admin/overview` (cualquier rol de la plataforma ve solo lo que su permiso permite) que reemplaza cinco lecturas de listas completas que hacían la página, el menú y la campana en cada pantalla del panel; se guarda 10 s por rol. El número del menú y la campana ahora cubren también emergencias, incidencias, soporte y vías.
- **Validar boletos desde el portal web, con la cámara del celular o de la computadora (ADR-278)**: nueva página **Viajes → Validar boletos** (`/portal/organizations/:id/validar`) para quien tenga el permiso `tickets.validate`, y un botón en cada salida. Lee el QR con la cámara (el lector del navegador si lo tiene, y si no, `jsQR`), o se escribe el código de reserva y el puesto, o el PIN de 4 dígitos de una salida. Muestra el mismo veredicto que la app de transportistas (válido, ya se usó, no pagado, otra salida, aviso de menores y efectivo por cobrar), con vibración y tono, y un historial de la sesión. Hace falta HTTPS para abrir la cámara; el encabezado `Permissions-Policy` de Caddy ahora permite la cámara a la propia web (`camera=(self)`). Sin señal no funciona: para eso sigue la app. Los textos del veredicto pasaron a `@vtp/shared-types` y la app los reutiliza.
- **Menos trabajo repetido en la búsqueda y el catálogo (ADR-271)**: las búsquedas públicas idénticas (salidas, próxima salida, viajes con trasbordo) se responden desde memoria durante 8 segundos y las simultáneas comparten una sola consulta; las listas y fichas de Rutas, Empresas, Destinos y Terminales, 30 segundos (editar un destino lo vacía). Las reservas siguen verificando los puestos. Nuevos índices (migración `0162`): paradas cercanas con `ST_DWithin` sobre `geography` (antes no usaba índice), viajes por fecha y por ruta, y pagos, incidencias y códigos por usuario. Una segunda migración (`0163`) agrega cuatro índices parciales medidos con ~480 mil reservas de prueba: reservas confirmadas por ventana de fechas (paquetes de boletos sin señal y «a bordo ahora»: de 227 a 23 ms), reservas con efectivo pendiente por pasajero (de 30 ms a menos de 1), la cola de reembolsos de cada empresa (de 34 ms a menos de 1) y los viajes que terminó cada conductor. La conciliación diaria ahora mira solo los pagos y ganancias de los últimos 30 días (migración `0165` con dos índices), para que no se encarezca con el historial: de unos 190–220 ms a unos 55–70 ms (cada una de las dos revisiones) con 480 mil pagos repartidos en dos años.
- **Listo para abrir (`/admin/launch`, ADR-270)**: lista de comprobación del servicio de carros y motos en una zona suburbana. Revisa la configuración del servidor (correo, push, pagos manuales, alertas, Redis) y los datos cargados (zona con centro, paradas, tarifas por tramo, tarifa oficial, líneas, conductores, vehículos sin póliza RCV, cuentas de cobro, datos fiscales, tasa BCV, comisión de independientes) y dice qué bloquea, qué conviene revisar y dónde corregirlo. Solo lectura, sin mostrar valores.
- **Datos de ejemplo para la web y las apps recientes**: textos de ciudades en tres idiomas, estrellas de las líneas, direcciones de terminales, avisos de las vías (verificados, sin verificar, de carretera y de río), una ruta sin servicio con lista de espera y un boleto con un menor autorizado. `VTP_SEED_PSQL` permite cargarlos sin Docker.

- **Página de estado de las vías, al siguiente nivel (ADR-264)**: resumen arriba, los avisos que pueden detener el viaje marcados y primero, hace cuánto se reportó y cuánto falta para que venza, enlace al mapa, búsqueda sin acentos, filtros por tipo, ruta y solo verificados, y orden por importancia, recientes o más confirmados, todo en la dirección. Sin cambios en la API.

- **Página de terminales, al siguiente nivel (ADR-263)**: cada terminal muestra rutas, empresas y enlace al mapa; búsqueda sin acentos, filtros por estado y tipo, y orden. Nueva página de cada terminal (`/terminales/<id>`) con empresas, rutas con tarifa, duración, horarios y puntualidad, otras terminales de la ciudad y accesos a la búsqueda. `GET /catalog/terminals` devuelve además `kind`, `latitude`, `longitude` y `companies` (y cuenta solo rutas interurbanas) y nuevo `GET /catalog/terminals/:id`.

- **Página de destinos, al siguiente nivel (ADR-261)**: tarjetas con foto, frase de la ciudad, rutas que llegan y salen, empresas y tarifa más baja; búsqueda sin acentos, filtro por estado y orden (nombre, rutas, empresas, precio) en la dirección. El detalle suma la foto, las empresas, tarifa y duración de cada ruta y los botones «Viajar a» y «Salir de». `GET /catalog/destinations` devuelve además `routesOut`, `companies`, `cheapestFare` y `summaries`.

- **Página de empresas, al siguiente nivel (ADR-260)**: cada empresa muestra logo, estrellas, puntualidad, ciudades que cubre, tarifa más baja y horarios por semana; búsqueda sin acentos, filtro por ciudad y orden (nombre, valoración, puntualidad, rutas, precio) en la dirección. El detalle suma el logo, las estrellas y tarifa, duración y horarios de cada ruta. `GET /catalog/companies` devuelve además `logoUrl`, `rating`, `cities`, `cheapestFare` y `scheduleCount`.

- **Página de rutas del sitio, al siguiente nivel (ADR-259)**: las rutas se agrupan por recorrido con las empresas lado a lado (tarifa, duración, horarios, paradas y puntualidad), con búsqueda sin acentos, filtros por origen, destino, empresa y transporte, y orden por precio, duración o salidas, todo en la dirección. `GET /catalog/routes` ahora devuelve `fare`, `durationMinutes`, `scheduleCount`, `firstTime`, `lastTime` y `reliability`.

- **Resumen de la organización, más claro (ADR-250)**: el panel deja de ser una página larga. El resumen muestra el avance de los primeros pasos, los pendientes (documentos, invitaciones) y una fila con los recursos y su conteo; el equipo, las rutas, los mapas de puestos y las tasas de cambio pasan a páginas propias con entrada en el menú lateral, con números en Flota, Equipo y Documentos. Nuevo `GET /organizations/:id/overview`. «Primeros pasos» marca como hechos los pasos que ya lo están.

- **Menores que viajan en una reserva (ADR-247)**: el pasajero declara si es menor de 18 años y da su fecha de nacimiento; un niño menor de 12 años necesita un adulto en la misma reserva y un adolescente sin adulto, la autorización de su representante. El conductor y el operador ven la insignia «Menor» (también sin señal) con el aviso de pedir documento y autorización escrita. La fecha de nacimiento se guarda solo de los menores y se borra con los demás datos del pasajero (migración 0153).

- **Consulta de reserva más completa y segura (ADR-235)**: el resultado muestra el pase de abordar de cada pasajero, calendario, imprimir, línea de tiempo y, si falta pagar, cuánto tiempo queda; indica a qué hora se cierra la consulta; el código pegado se limpia solo. La API ya no entrega pago, factura ni teléfono, enmascara el documento y limita los intentos fallidos por código y dirección, por código desde cualquier lugar y por dirección, para que nadie pueda bloquear el código de otra persona con facilidad.
- **«¿Todo bien?» en los viajes a pedido (ADR-230)**: un viaje de taxi o moto pedido desde la app que lleva 2 horas a bordo le pregunta al pasajero si está bien (botón **Estoy bien**); si no responde en 15 minutos, el equipo de seguridad recibe una alerta automática con la última ubicación del conductor, marcada en Emergencias. Migración `0151`.
- **Control de abuso (ADR-228)**: quien deja vencer 6 reservas sin pagar en un día (4 si es invitado) no puede apartar más puestos por unas horas (`HOLD_COOLDOWN`); los invitados ya no aplican códigos de invitación; y Usuarios muestra «Cuentas con señales de abuso» (apartados vencidos, reservas en efectivo sin abordar, pagos rechazados) con enlace para revisar o bloquear.
- **Verificación progresiva del pasajero (ADR-225)**: sin pedir documentos, reservar para pagar en efectivo ahora depende de la confianza ganada: quien no ha abordado ningún viaje necesita un teléfono verificado (código por WhatsApp, ahí mismo en la app o en «Mi cuenta») y reserva hasta 2 puestos; quien aborda lo libera, y con 5 viajes sin faltar puede tener 3 reservas abiertas. Nuevo `GET /me/cash-reservation` y avisos en la app antes de tocar el botón.
- **KYC más sólido (ADR-222)**: el revisor ve «Señales para la revisión» (archivo repetido entre documentos o en otra solicitud, vencimiento cercano, rechazos anteriores, contacto sin verificar); en la app del conductor se puede tomar la foto del documento con la cámara, las fotos se reducen antes de subirlas, el formulario valida cédula, edad y placa al escribir y la solicitud muestra el avance.
- **Base para el segundo factor (MFA)**: columnas `users.mfa_secret_encrypted`/`mfa_enabled_at`, `sessions.mfa_verified_at` y la tabla `mfa_recovery_codes` (solo hashes); aún sin rutas ni pantallas. Migración `0148`.
- **Conservación de los documentos de las organizaciones** (ADR-219): los archivos de una organización rechazada se borran a los 5 años de la decisión, y el registro (tipo, nombre, tamaño, huella SHA-256 y decisión) se conserva como prueba para auditoría; las organizaciones en revisión, activas o suspendidas conservan sus archivos. Al reemplazar un documento se anota su huella en la auditoría. Migración `0147`.
- **Pruebas más estables y errores de base de datos visibles**: la prueba de efectivo (`cash-reservations`) instalaba un disparador que hacía fallar _todo_ insert en `settlement_entries` durante unos segundos, y los otros archivos de e2e que corren en paralelo recibían un 500 al pagar (causa del 500 intermitente en `reports`); ahora solo afecta a su propia reserva. El filtro de errores registra además el código y el mensaje de PostgreSQL de una consulta fallida. Sin cambios para usuarios.
- **Aviso de vencimiento del permiso de transporte** (ADR-204): quienes administran una organización activa reciben push y correo 30 días antes de que venza el permiso y otro al vencer; se envía una vez por fecha de vencimiento. Sin migración.
- **Aviso al despacho cuando un conductor devuelve una salida con pasajeros** (ADR-205): dueños, administradores y despachadores de la línea reciben una notificación en la app de transporte con la ruta, la fecha y cuántos pasajeros tienen reserva. Migración `0144`.
- **Reparto por socio** (ADR-209): en las líneas con unidades de varios dueños, cada vehículo puede llevar el nombre de su socio y la página **Liquidaciones** muestra, por mes, lo que ganó cada socio según la unidad que hizo cada viaje (`GET /organizations/:id/settlement/partners`). Es solo un reporte: los pagos siguen saliendo a la empresa. Migración `0143`.
- **Confirmación operativa de la salida** (API, web, app del pasajero; ADR-208): el despacho confirma cada salida con vehículo y conductor asignados (`POST /organizations/:id/dispatch/confirm`); la búsqueda muestra si está confirmada, pendiente o con vehículo no disponible. Con `DEPARTURE_CONFIRMATION_REQUIRED=true` no se reserva, no se registra una encomienda ni se marca la salida sin confirmación; viene apagada por defecto. Migración `0141_departure_operational_confirmation`.
- **Salidas libres para independientes** (API, app de transporte; ADR-205): en la línea que opera la plataforma, el conductor independiente ve las salidas programadas sin conductor (hoy y los 2 días siguientes) y toma la que le sirva con su propio vehículo, por ejemplo Casacoima–Tucupita; si dos piden a la vez gana el primero, y puede devolverla antes de salir. Se aplican las mismas validaciones que cuando asigna el despacho (RCV vigente, mapa de asientos, solapes). Sin migración.
- **Papeles de la empresa o línea al afiliarse** (API, web; ADR-204): la organización sube RIF, acta constitutiva (autobuses y terminales), permiso de transporte (con vencimiento) y cédula del representante en **Documentos** (`/portal/organizations/:id/documents`); la plataforma los revisa uno por uno en `/admin/organizations/:id/documents` (cada apertura se audita) con enlace desde la cola de revisión. Con `ORGANIZATION_DOCUMENTS_REQUIRED=true` no se puede aprobar una organización sin todos aceptados y vigentes (`ORGANIZATION_DOCUMENTS_INCOMPLETE`). Migración `0139_organization_documents`. La lista de papeles hay que confirmarla con un abogado.
- **Formularios que no pierden lo escrito con señal mala** (web): los formularios del portal y de la reserva (`ActionForm`) ya no te mandan a la pantalla de error si falla la conexión al enviar. Si el dispositivo no tiene red, no se envía y avisa; si la conexión se cae a medio envío, muestra un aviso (es/en/pt-BR) para que revises si la acción ya se hizo antes de repetirla, y lo que escribiste sigue ahí. Redirecciones y «no encontrado» siguen funcionando igual. El tiempo de apartado para Casacoima ya se ajusta por zona en `/admin/zones` (ADR-094): no hace falta código.
- **La web aguanta mejor la falta de señal** (web): el sitio se puede instalar en la pantalla de inicio (manifiesto) y tiene un service worker (`public/sw.js`) que guarda los archivos estáticos y muestra `/offline.html` si no hay red. En la reserva pagada aparece **Guardar boleto sin conexión** (opcional): la página se guarda en el dispositivo, se abre aunque no haya señal (o si la red tarda más de 6 s), se actualiza cada vez que se abre con conexión y se borra a los 30 días o con **Quitar del dispositivo**. Una franja avisa cuando el dispositivo se queda sin red, y las páginas públicas tienen su propia pantalla de error en es/en/pt-BR con «Intentar de nuevo». Nada se guarda sin que la persona lo pida. Sin migración ni cambios en la API.
- **Reserva: sin «Cancelar» en viajes que ya salieron y tarjeta «Comparte tus boletos» renovada** (web): la opción de cancelar ya no aparece (ni abriendo `?cancelar=1`) si la salida pasó o un pasajero ya abordó; la API sigue siendo la autoridad. El bloque de compartir es ahora una tarjeta con icono, botón de WhatsApp, **Copiar enlace** y el envío por correo con el campo y el botón en la misma fila. Textos en es/en/pt-BR.
- **«Mis organizaciones» renovada** (web, `/portal` de operadores): saludo con la fecha y cuatro totales de hoy en todas tus organizaciones (organizaciones, salidas por hacer, puestos vendidos, salidas sin vehículo o conductor); un bloque **«Requiere tu atención»** con las invitaciones (aceptar o rechazar ahí mismo), las organizaciones en revisión, suspendidas o rechazadas con lo que significa, y las salidas de hoy sin asignar con enlace a Despacho; y una tarjeta por organización con su tipo, estado, tu rol, las salidas de hoy, la ocupación, la próxima salida y accesos directos (Viajes, Despacho, Ventas) según tu rol. Con 4 o más organizaciones aparece un buscador por nombre o RIF. Solo lee datos que la API ya daba; sin migración.
- **Campana de avisos y barra lateral automática** (web): en la barra superior de todos los paneles hay una campana con los avisos de la persona (pago confirmado, recordatorios, cambios de su viaje…): contador de no leídos, lista que abre lo que cada aviso menciona, «Marcar todo como leído» y actualización sola cada minuto. API nueva: `GET /me/notices`, `POST /me/notices/read` y `POST /me/notices/:id/read`; tabla `inbox_notices` (migración 0122; guarda el tipo y a qué se refiere, no el texto; se purga a los 90 días y al borrar la cuenta). La barra lateral ya no se abre ni se cierra a mano: completa desde 1280 px, solo iconos entre 1024 y 1280 px y cajón en pantallas pequeñas; abajo muestra la persona con sesión (nombre, correo o teléfono, verificada) en lugar del botón «Contraer menú». En «Administración», el icono de «Pendientes» pasa a ser una lista para no confundirse con la campana.
- **«Mis viajes» y migas de pan renovadas** (web): `/portal/bookings` ahora muestra contadores (próximos, por pagar, hechos, cancelados), el aviso de pago con los minutos que quedan, una tarjeta destacada del próximo viaje («Sale en 3 h»), pestañas (Próximos · Pasados · Cancelados y vencidos) con búsqueda por código, ciudad o empresa, y tarjetas con fecha, estado real («Viaje realizado», «Salida cancelada», retraso) y acciones (Pagar, Ver boletos, Cancelar, **Volver a reservar**). Las migas de pan de todos los paneles parten del inicio del panel (ya no de «Sitio público», que pasó a la barra superior), cada paso es un enlace y las páginas de detalle suman su nombre (la reserva, la salida, «Seguridad»…). La API no cambia: `GET /me/bookings` solo devuelve las reservas de quien consulta (las de invitado hechas en ese navegador pasan a la cuenta al iniciar sesión). Sin migración.
- **Reserva web más viva y con tus datos**: con sesión iniciada, el primer pasajero se llena con el nombre de tu cuenta (casilla **«Yo soy el pasajero»**, que puedes desmarcar para reservar a otra persona) y el teléfono de contacto con el de tu cuenta; si ya recordaste tu documento en este navegador, también se completa. La página se rediseña: encabezado con degradado (empresa, clase, horas de salida y llegada, duración, precio y bolívares, aviso de pocos asientos), mapa de asientos con forma de bus y animaciones al elegir, tarjetas numeradas por pasajero y un resumen fijo a la derecha en pantallas grandes con el total animado y el tiempo de apartado. Sin cambios en la API ni migración.
- **«Mi cuenta» renovada** (web): cuatro secciones con su propia dirección — **Perfil** (nombre editable, avance del perfil, correo y teléfono con insignia «Verificado» y alta o verificación con código, organizaciones), **Seguridad** (cambiar o crear la contraseña con medidor de fuerza, y lista de dispositivos con sesión abierta con «Cerrar sesión» y «Cerrar las demás»), **Avisos** (interruptores por grupo y canal, los de conductor solo para quien trabaja con una organización) y **Privacidad** (Términos y borrar la cuenta). API nueva: `PUT /me/password` (pide la actual si ya hay una; cierra las otras sesiones; razón `WRONG_PASSWORD`), `GET /me/sessions`, `DELETE /me/sessions/:id` y `POST /me/sessions/close-others`. Sin migración.
- **Paneles web por rol y menús según permisos**: el portal distingue operador, conductor y pasajero (`portalKindOf`). El **conductor** (miembro con rol «Conductor» o de la línea de la plataforma) tiene su panel con salidas asignadas, resumen de 7 días, «Mis salidas» y la lista de pasajeros de cada salida (`/portal/driving`), sin entrar al portal de la empresa; el **pasajero** gana contadores (próximos, por pagar, hechos, lista de espera), otras reservas y viajes recientes. En el portal de cada organización, «Flota» ya solo aparece a quien administra la flota o despacha. El menú de cada rol tiene pruebas (`portal-menu.test.ts`). Sin migración.
- **Panel web del pasajero**: quien no opera una organización entra a `/portal` y ve su propio panel (hola, próximo viaje confirmado, reservas por pagar, buscar viajes, mis viajes, lista de espera, ayuda) con su menú «Inicio · Mis viajes · Mi cuenta…»; la app móvil es opcional. Desaparece de su cuenta la opción de registrar empresa o línea (queda para quien llega desde el pie del sitio público o el enlace directo). Sin migración.
- **Un solo botón de acceso en el encabezado público**: «Iniciar sesión» (en el idioma de la página) lleva al panel de acceso (`/login`) en lugar de los dos botones «Mi cuenta» y «Soy transportista»; cada persona llega a su área (cuenta o portal) según su rol. Sin migración.
- **El portal de operadores ya no se abre a pasajeros ni conductores**: quien no es miembro de una organización con rol de oficina (ni tiene una invitación) ve en la web solo «Mi cuenta» (con lista de espera, estado de las vías y ayuda) y la opción de registrar su empresa; `/portal` y las páginas de una organización lo devuelven a su cuenta. El rol «Conductor» trabaja desde la app (`roleUsesPortal` en shared-types). La API no cambia: ya comprobaba la pertenencia en cada llamada. Sin migración.
- **Reserva en la app de pasajeros más cuidada**: resumen del viaje (ruta, fecha, hora, empresa, puestos) sobre los datos de los pasajeros; validación al escribir con los mismos mensajes que la web (nombres solo con letras, cédula de 5 a 9 dígitos, pasaporte de 5 a 15, documento repetido, celular válido) y errores bajo cada campo; «Sugerir puestos juntos» en el mapa; y botones **Copiar** en los datos de pago y la referencia. Las reglas viven ahora en `@vtp/shared-types` (`validatePassengers`, `suggestSeats`, `seatGrid`, `cleanPhone`…), compartidas con la web. Agrega `expo-clipboard`: la app necesita compilación nueva. Sin migración.
- **Consulta de reserva más fácil y segura** (ADR-176): «Mi reserva» está en el menú de la web (editable en el panel como las demás entradas); el formulario valida el código y el documento (cédula con o sin V/E, o pasaporte) antes de enviar y también en el servidor, muestra dónde encontrar el código, el estado con color y un aviso claro si hay demasiados intentos; la consulta se guarda en una cookie `__Host-` `SameSite=Strict` de 30 minutos que un enlace externo ya no lee, y la página no se cachea ni envía `Referer`.

- **La app de pasajeros también guarda el asiento elegido 5 minutos** (ADR-175): la pantalla del viaje llama a `PUT /trips/seat-picks`, muestra ocupados los asientos que otros están llenando y envía `pickToken` al reservar. Sin cambios en la API.
- **El asiento elegido en la web se guarda 5 minutos mientras se llenan los datos** (ADR-175): `PUT /trips/seat-picks` (pública), tabla `seat_picks` (migración 0112), `pickedSeats` en la disponibilidad y `pickToken` en `POST /bookings`. Quien llega tarde ve el asiento ocupado desde que otro lo elige, no al reservar. La app móvil queda para otro pull request.
- **Las apps móviles usan las versiones de React y React Native que pide Expo** (ADR-174): catálogo `expo` en `pnpm-workspace.yaml` (react 19.3.0, react-native 0.88.1, safe-area-context 5.11) para las dos apps y `mobile-core`; la web sigue con react 19.3.1. El menú detecta y ofrece desactivar las reglas del firewall de Windows que bloquean a `node.exe` (ganan a cualquier permiso) y muestra los dos enlaces de «Todo junto».

- **Instrucciones de pago en tu idioma** (web y app de pasajeros, ADR-173): al pagar con transferencia o pago móvil, los nombres de cada dato (Banco, Teléfono, Concepto…) ahora salen en español, inglés o portugués según el idioma. Cierra un hallazgo de la auditoría de compra.
- **Todas las tablas del portal usan `DataTable`**: tasas del BCV, libros de ventas y compras, reportes de la empresa, pasajeros del viaje, precios de la ruta, saldo y reservas pagadas de liquidaciones; en pantallas pequeñas ocultan columnas secundarias. Sin cambios de datos ni migración.
- **Centro de ayuda editable y para pasajeros** (ADR-172): el panel de administración tiene «Centro de ayuda» (Sitio web) para crear, editar, publicar u ocultar preguntas, guías y novedades por público (empresas, conductores, pasajeros) y por idioma (es/en/pt-BR). La app de pasajeros estrena «Ayuda y soporte»; el portal y la app de transportistas leen el mismo contenido. Nueva tabla `help_entries` (migración 0111).

- **Tabla común del portal y filtros de usuarios por empresa y rol**: nuevo componente `DataTable` (encabezado, vacío, columnas que se ocultan en pantallas chicas) con `Pagination` y `ActiveFilters`, usado en Usuarios, Personal de la plataforma, Niveles de conductores y Tarifas bajas. Usuarios filtra además por **rol en una empresa** y por **empresa o línea**, muestra a qué empresas pertenece cada cuenta y ofrece vistas rápidas. `GET /admin/accounts/list?orgRole=&organizationId=` (los ítems traen `memberships`) y `GET /admin/accounts/organizations`. Sin migración.
- **Centro de ayuda para operadores y conductores** (ADR-171): sección «Ayuda y soporte» en el menú del portal (general y de cada organización) y en la app de transportistas, con preguntas frecuentes, guías paso a paso, novedades, soporte por WhatsApp y envío de sugerencias. El contenido es común (`@vtp/shared-types`, solo español).

- **El tope de 3 apartados sin pagar ya no se salta con peticiones simultáneas** (ADR-170): la cuenta se repite dentro de la transacción de la reserva con un candado por persona. Cierra un hallazgo de la auditoría de compra.
- **App de pasajeros: compartir boletos, enviarlos por correo y consultar una reserva sin sesión** (ADR-169): en una reserva pagada, «Compartir boletos» (WhatsApp u otra app, con el código y el enlace) y «Enviar por correo»; nueva pantalla «Consultar una reserva con mi código» desde el inicio, con el código y el documento de un pasajero. Textos en es/en/pt-BR.
- **Boleto web detallado y pago más claro**: cada pasajero tiene su boleto con operador y clase, salida y llegada, paradas con ciudad, fecha, documento enmascarado, asiento o número de boleto, código, QR con PIN, conductor y vehículo; debajo, «Antes de viajar», resumen del pago, desglose con equivalente en bolívares y política de reembolso, avisos de retraso o viaje cancelado, y botones para imprimir, agregar al calendario (.ics) y compartir por WhatsApp (nunca lleva el QR ni el PIN). En el pago: tarjeta «Tu viaje», ejemplo del número de operación y una línea de tiempo mientras la empresa verifica. Sin migración.
- **Salidas que ya partieron ya no salen en los resultados**: la búsqueda y la reserva descartan el viaje cuya última salida pasó (`hasLeft`); en servicios por frecuencia la tarjeta muestra la próxima salida en vez de la primera del día.
- **Compartir los boletos y consultar una reserva sin iniciar sesión** (ADR-168): al pagar una reserva (también como invitado) se puede compartir por WhatsApp o enviar el enlace por correo (hasta 5 correos al día por reserva). Nueva página pública `/es/buscar-reserva`: con el código de la reserva y el documento de cualquier pasajero se ven el estado y los boletos desde cualquier navegador; no muestra datos de pago y está limitada por IP.
- **La limpieza de pagos vencidos solo toca los pagos de quien hace la petición** (ADR-167): ver las opciones de pago, crear un pago o informarlo ya no anula en la misma sentencia los pagos pendientes de todos los usuarios; eso queda al barrido periódico. Cierra un hallazgo de la auditoría de compra.
- **Menú: «Red del teléfono» y arranque de «Todo junto» listo para el teléfono**: Expo Go se quedaba «cargando» en Windows porque el firewall bloqueaba Metro (8081/8082), y «Todo junto» no fijaba la IP del QR ni la URL de la API. Ahora el menú revisa el firewall y la red «Pública» antes de arrancar (crea las reglas solo para redes privadas, con permiso de administrador), fija la IP de la red local en el QR y en las apps, y la opción `pnpm menu network` hace solo esa revisión. Además, las dos apps dejan de esperar para siempre a una API que no responde: tras 20 s (80 s en subidas de archivos) la petición falla como error de red, con el botón de reintentar de siempre.
- **Tope de reservas con apartado extendido en revisión de pago** (ADR-166): informar un pago ya no mantiene más de 2 reservas de la misma persona apartadas hasta 6 horas; desde la tercera el apartado conserva su tiempo normal. Cierra un hallazgo de la auditoría de compra.
- **Reserva web: asientos juntos, datos recordados y cuenta para el invitado**: «Sugerir asientos juntos» (`suggestSeats`: misma fila, sin pasillo en medio; si no hay, los más cercanos); casilla opcional «Recordar estos datos en este navegador» (localStorage, hasta 6 personas, con «Borrar los datos guardados»); en la página de la reserva, un invitado puede crear su cuenta con correo y contraseña (`POST /me/account`) y, al iniciar sesión en la web (contraseña, código o registro) con un invitado en el navegador, sus reservas pasan a la cuenta (`POST /me/claim-guest`). Sin migración.
- **Ubicación del pasajero en el mapa del conductor** (ADR-165): al pedir un taxi o moto, el pasajero puede tocar «Compartir mi ubicación»; el conductor que toma el viaje ve «Ver al pasajero en el mapa» mientras va a recogerlo. Es opcional, solo la ve ese conductor y se borra cuando el viaje termina, se cancela o vence.
- **Reserva web renovada** (`/es/reservar` y `/es/reserva/<id>`): barra de pasos (asientos, pasajeros, pago, boleto); el precio muestra siempre su equivalente en bolívares a la tasa oficial del BCV (por pasajero, en el resumen, en el total, en cada método de pago y en el boleto), con la tasa y su fecha; validación al escribir y también en el servidor (nombres solo con letras, cédula de 5 a 9 dígitos o pasaporte de 5 a 15, documento repetido, celular venezolano o internacional); asientos elegidos como etiquetas que se quitan; total y botón fijos en el teléfono; botones **Copiar** en los datos de pago y el código; aviso de poco tiempo para pagar; **Imprimir o guardar boleto**. Sin migración.
- **Avisos de taxi y barrido de solicitudes vencidas** (ADR-164): un barrido cada minuto marca las solicitudes que nadie tomó y avisa al pasajero («Nadie tomó tu solicitud»), una sola vez; el pasajero también recibe aviso cuando el conductor lo recoge, y el conductor cuando el pasajero cancela el viaje que había tomado.
- **Reventa de puestos por tramo** (ADR-163): un puesto ya no se ocupa todo el viaje, solo entre la parada donde sube el pasajero y donde baja. Si alguien viaja de Alfa a Beta, ese puesto se vende de Beta a Gamma; el mapa de puestos muestra como ocupados solo los del tramo que se busca. Los boletos abiertos (servicio por frecuencia) siguen cubriendo el día.
- **Huella y Face ID para abrir la app** (pasajeros y transportistas): el bloqueo pasa a `@vtp/mobile-core`, nombra lo que lee el teléfono (Face ID, huella, iris), ofrece «Cerrar sesión» si no se puede desbloquear y se enciende o apaga siempre tras confirmar. La app de pasajeros lo gana como opción en «Mi cuenta» (apagado por defecto); transportistas lo mantiene encendido. Sin migración; la app de pasajeros necesita compilación nueva si no traía el módulo.
- **Inicio de sesión más seguro y cómodo** (web y las dos apps): botón Mostrar/Ocultar en las contraseñas, aviso de mayúsculas activadas en la web, medidor de fortaleza al crear o cambiar la contraseña (`passwordStrength` en shared-types, solo una guía: la API sigue exigiendo 10 caracteres), el código de 6 dígitos entra solo al teclear el sexto dígito, y la web gana «Reenviar código» con cuenta regresiva y «Usar otro número o correo». Sin migración.
- **Comprobante del pago de la deuda** (ADR-162): el conductor independiente adjunta la foto o el PDF de su transferencia al pago que reportó (app de transportistas, «Adjuntar comprobante»), y finanzas lo abre desde «Liquidaciones» con «Ver comprobante». `PUT|GET /me/debt-payments/:id/receipt`, `GET /admin/driver-debt-reports/:id/receipt`, `DriverDebtReport.hasReceipt`. Migración 0106.
- **Archivo de cada documento del vehículo** (portal de la empresa, Vehículos → Documentos, ADR-161): con el documento registrado se sube la foto o el PDF (JPG, PNG o PDF, validado por contenido) y se ve con «Ver archivo»; «Quitar» borra también el archivo. Cualquier miembro lo ve; solo quien maneja la flota lo sube.
- **Control de cumplimiento: reportes de los pasajeros y CSV** (portal de la empresa, Reportes, ADR-160): bajo la puntualidad se ve, por ruta, cuántos pasajeros reportaron un problema y de qué tipo, y todo se descarga en CSV. Sin migración.
- **Limpieza periódica de apartados vencidos** (ADR-159): cada minuto la API libera los apartados cuyo tiempo se acabó (`expired`), anula sus pagos pendientes y vence los paquetes de viajes sin pagar, aunque nadie abra la reserva; así los reportes no ven apartados viejos. Sin migración.
- **Preferencias de avisos** (ADR-158): en «Cuenta → Avisos» (pasajeros) y en la pantalla principal (transportistas) se apagan grupos de avisos, por teléfono o por correo. Los de seguridad, estado de la cuenta y cambios de condiciones siempre llegan. Tabla `notification_mutes` (migración 0105), `GET|PUT /me/notification-preferences`.
- **Puntualidad por ruta y por parada** (portal de la empresa, Reportes, ADR-157): compara el horario con lo que marcan los conductores («Salí», «Llegué»): salidas puntuales, retraso promedio y peor, y el detalle por parada. Nuevo `GET /organizations/:id/reports/punctuality`.
- **Búsqueda vacía: te decimos cuándo es la próxima salida** (web y app de pasajeros, ADR-156): si no hay salidas el día buscado, aparece «La próxima salida es el …» con un botón para verlo (hasta 7 días adelante). Nuevo `GET /search/next-departure`.
- **Cola persistente de avisos** (ADR-155): cada aviso se guarda en la tabla `notification_outbox` antes de enviarse y se borra al entregarse; si el push o el correo fallan (Expo o SMTP caídos) o la API se reinicia a mitad del envío, un barrido cada 30 s reintenta solo el canal pendiente (1 min, 5 min, 30 min y 3 h) y luego lo marca `dead` y lo conserva un mes para soporte. Sin Redis nuevo. Migración 0104.
- **Temporizador de pago con la hora del servidor** (app de pasajeros): el tiempo para pagar una reserva (y los conteos del taxi) ya no depende del reloj del teléfono; el cliente de la API aprende la hora del servidor del encabezado `Date` de sus respuestas. Con el reloj del teléfono adelantado o atrasado, el contador deja de mostrar minutos de más o de menos.
- **Roles y permisos editables** (ADR-154): nueva pantalla «Roles y permisos» del admin donde los administradores marcan qué puede hacer cada rol (revisión, finanzas, soporte). Rigen desde ya; administración conserva todo y `staff.manage` es solo suyo. Tabla `platform_role_permissions` (migración 0103), `GET /admin/platform-roles`, `PUT /admin/platform-roles/:role`, `UserProfile.platformPermissions`.
- **Compra de boletos desde la web, sin app** (ADR-153): cada salida de la búsqueda lleva a «Reservar»: se eligen los asientos, se escriben los datos de los pasajeros y se aparta la reserva; la página de la reserva muestra el tiempo para pagar, las instrucciones del pago (pago móvil, transferencia, etc.), el aviso «Ya pagué» y, al confirmarse, el boleto con QR y PIN. Funciona sin cuenta (invitado de la web, `POST /auth/guest` acepta `client: web`) y en español, inglés y portugués.
- **Usuarios: CRUD completo** (ADR-152): los administradores crean usuarios (correo o teléfono, contraseña opcional), editan nombre y contactos (un contacto nuevo queda sin verificar y cierra sus sesiones), cierran todas sus sesiones y borran la cuenta (mismas reglas y anonimización que al borrarla su dueño). La lista pasa a tener filtros (texto, rol, estado) y páginas. API: `GET /admin/accounts/list`, `POST /admin/accounts`, `PATCH|DELETE /admin/accounts/:id`, `POST /admin/accounts/:id/close-sessions`; razones `ACCOUNT_NOT_EDITABLE` y `ACCOUNT_CONTACT_REQUIRED`.
- **Menos compras perdidas por un asiento ocupado** (app de pasajeros): el mapa de asientos se actualiza solo cada 20 s; si alguien toma un asiento que elegiste, se avisa en el mapa y se conservan los demás asientos y los datos ya escritos de los pasajeros. Si el servidor rechaza la reserva por asiento ocupado, la app vuelve al mapa en vez de mostrar un error suelto, y con 3 reservas pendientes ofrece «Ver mis reservas».
- **Búsqueda y reserva más rápidas** (API): la búsqueda de salidas ya no lee todo el historial de viajes de cada horario (solo las fechas que pueden aparecer) y sus consultas independientes, las del mapa de asientos y las de crear una reserva se hacen a la vez en vez de una tras otra. Mismo resultado, menos espera.
- **«Tu actividad» en la app del conductor** (ADR-151): viajes terminados, pasajeros, carreras de taxi o moto y lo cobrado en ellas, de los últimos 7 o 30 días, con barras por día (`GET /me/driving/summary`).
- **Aviso y lista de unidades paradas** (ADR-150): al marcar una unidad como averiada o en mantenimiento, el dueño y los administradores reciben un aviso, y el portal de la empresa muestra la tarjeta «Unidades paradas».
- **Viajes con dos cambios** (ADR-149): si hay pocos viajes con un cambio, el buscador ofrece también viajes de tres tramos (misma parada para cambiar, 45 min mínimos). `Journey.legs` es una lista y `Journey.changes` detalla cada cambio; las pantallas web y de la app suman las tarifas de todos los tramos.
- **Gráficas en las métricas del admin** (ADR-148): comisión por día/semana/mes, empresas que más vendieron, usuarios nuevos y taxis pedidos por periodo, con atajos de fechas (`PlatformMetrics.salesByDay`, `salesByOrganization`, `activityByDay`).
- **Estado operativo de los vehículos** (ADR-146): el despachador marca una unidad como disponible, averiada o en mantenimiento (con el motivo) desde «Vehículos»; las que no están disponibles no se pueden asignar a una salida y quedan en el historial con los días fuera de servicio.
- **Módulo «Usuarios» del admin** (ADR-147): «Cuentas» pasa a «Usuarios»; lista de registrados recientes, personal de la plataforma con su rol, ficha de cada usuario (empresas, reservas, bloqueo) y asignación de roles de plataforma desde la web (solo admins, nunca sobre uno mismo; permiso nuevo `staff.manage`). API: `GET /admin/accounts/recent|staff|:id`, `PUT /admin/accounts/:id/platform-role`.
- **Gráficas en los reportes del portal**: ventas y ocupación por día, semana o mes según el periodo (antes solo hasta 14 días), barras por ruta (vendido y ocupación) y atajos de periodo (7, 30, 90 días, este mes). Sin librerías nuevas.
- **Cambio entre paradas cercanas en los viajes con conexión** (ADR-144): si la primera salida llega a una parada y la segunda sale de otra a 500 m o menos, el viaje se ofrece con «Camina unos N m hasta…» y un margen mayor para cambiar. `Journey` suma `transferTo` y `walkMeters`; textos en es, en y pt-BR. Las paradas necesitan ubicación.
- **«Faltan N pasajeros» en la app del conductor** (ADR-132): en «Mis viajes» y en el viaje, una salida «sale cuando se llena» muestra cuántos pasajeros pagados faltan para el mínimo (`DriverTrip.fillToDepart`).
- **Recibos de pagos de deuda** (ADR-143): `GET /me/debt-receipts` lista las comisiones que finanzas confirmó (número `RC-…`, monto, operación, fecha); «Mis cobros» los muestra con «Compartir recibo».
- **Botón «Avisar un retraso»** (ADR-142): en el tablero de despacho del portal y en Operaciones de la app de transportistas; muestra la etiqueta «Retraso N min» en la salida.
- **Avisos de retraso** (ADR-142): `POST /organizations/:id/dispatch/delay` anuncia que una salida sale 5–240 min tarde (0 la devuelve a su hora); quienes tienen boleto reciben el aviso (es/en/pt-BR) y lo ven en su reserva. Migración `0100_trip_delay`.
- **Viajes con una conexión en la web y la app del pasajero** (ADR-141): bajo las salidas directas aparece «Con una conexión» con los dos tramos, el cambio, la espera y el total, y el aviso de que cada tramo es una compra aparte y la conexión no está garantizada. Textos en es, en y pt-BR.
- **«Quitar la foto» en las apps** (ADR-140): la autora de un reporte de vía quita su foto desde la app del pasajero y la del conductor.
- **Viajes con una conexión** (ADR-141): `GET /search/journeys` sugiere viajes con un transbordo uniendo dos salidas (45 min a 8 h de espera); cada tramo se reserva por separado. Solo API por ahora.
- **Fotos de reportes viales más livianas y con reintentos**: en las dos apps, cualquier foto (JPG, PNG, HEIC) se reduce a un JPEG liviano antes de enviarse (hasta 1600 px, bajando la calidad si hace falta) y el envío se repite hasta 3 veces si no hay señal.
- **Privacidad de las fotos de reportes de vía** (ADR-140): la autora puede quitar su foto (`DELETE /me/road-reports/:id/evidence`); la foto se borra al resolver o rechazar el reporte y al eliminar la cuenta; la respuesta lleva `nosniff`.
- **Foto del reporte de vía desde la app del pasajero** (ADR-139): elegir una foto de la galería (JPG o PNG, hasta 5 MB) en un reporte propio; requiere un nuevo build de EAS.
- **Foto del reporte de vía desde la app del conductor** (ADR-138): «Adjuntar una foto» en los reportes propios; privada hasta que el equipo verifica el reporte.
- **Editar el mínimo de «sale cuando se llena»** (ADR-132): cada horario del portal tiene un campo para cambiar o quitar el mínimo de pasajeros.
- **Foto como evidencia de un reporte de vía** (ADR-137): la API acepta una foto del reportante, privada hasta que un moderador verifica el reporte (el panel de moderación la muestra); se borra al rechazar y a los 30 días. Las apps aún no la ofrecen.
- **Ruta afectada al reportar una vía desde la app del pasajero** (ADR-136): opcional, para que los pasajeros de esa ruta reciban el aviso al verificarse.
- **Estado de las vías en la app del conductor** (ADR-135): ver reportes, «Sigue así» / «Ya pasó» y reportar con la ruta afectada y GPS opcional, para que los pasajeros de esa ruta reciban el aviso al verificarse.
- **Estado de las vías en la app del pasajero** (ADR-134): pantalla pública con los reportes activos, «Sigue así» / «Ya pasó» y reportar con ubicación GPS opcional, en es, en y pt-BR.
- **«Sale cuando se llena»** (ADR-132): un horario puede salir solo con un mínimo de pasajeros pagados; la búsqueda (web y app) muestra cuántos faltan y cada pasajero recibe un aviso cuando se llena.
- **Lista de espera e indicador de cumplimiento** (ADR-131): el pasajero pide "avísame cuando vuelva" en una ruta sin servicio y recibe la notificación al levantarse el aviso (`/portal/waitlist`); cada empresa y ruta muestra su cumplimiento de los últimos 30 días (Muy cumplidor / Cumple casi siempre / Falla seguido).
- **Cumplimiento en la app del pasajero y en el portal de la empresa** (ADR-131): la app muestra la etiqueta de cumplimiento en los resultados y el botón "Avísame cuando vuelva" en las salidas sin servicio; el portal de la empresa (Reportes) muestra lo que ve el público, en total y por ruta (`GET /organizations/:id/reports/reliability`, permiso `reports.view`).
- **Cumplimiento en la búsqueda** (ADR-131): cada salida de la búsqueda web muestra la etiqueta de cumplimiento de su línea (`operator.reliability`); el cálculo se guarda un minuto en memoria porque lo piden el catálogo y todas las búsquedas.
- **Lista de espera en la app del pasajero** (ADR-131): pantalla "Mi lista de espera" para ver y dejar las rutas que esperas; el acceso aparece en el inicio solo si tienes alguna.
- **Lista de espera e indicador de cumplimiento** (ADR-130): el pasajero pide "avísame cuando vuelva" en una ruta sin servicio y recibe la notificación al levantarse el aviso (`/portal/waitlist`); cada empresa y ruta muestra su cumplimiento de los últimos 30 días (Muy cumplidor / Cumple casi siempre / Falla seguido).
- **Cumplimiento en la app del pasajero y en el portal de la empresa** (ADR-130): la app muestra la etiqueta de cumplimiento en los resultados y el botón "Avísame cuando vuelva" en las salidas sin servicio; el portal de la empresa (Reportes) muestra lo que ve el público, en total y por ruta (`GET /organizations/:id/reports/reliability`, permiso `reports.view`).
- **Cumplimiento en la búsqueda** (ADR-130): cada salida de la búsqueda web muestra la etiqueta de cumplimiento de su línea (`operator.reliability`); el cálculo se guarda un minuto en memoria porque lo piden el catálogo y todas las búsquedas.
- **Estado de las vías** (ADR-128, ADR-129, ADR-130 y ADR-133): pasajeros, personal y empresas activas reportan según su elegibilidad; cualquier cuenta autenticada puede confirmar. Los pasajeros requieren reserva confirmada en los últimos 30 días y tienen límite de 3 reportes por 24 horas (5 para personal y empresas). Los reportes sensibles de tarifas, recorrido y seguridad permanecen privados hasta su verificación. La página pública está disponible en español, inglés y portugués; la verificación notifica a pasajeros con reservas próximas de la ruta afectada. Los reportes no suspenden rutas por sí solos y vencen a las 48 horas.
- **Aviso a pasajeros por reportes de su ruta** (ADR-130): al verificar un reporte que tiene ruta, quienes tienen una reserva confirmada en una salida de esa ruta en las próximas 48 horas reciben un aviso en la app (en su idioma). Los reportes sin verificar no avisan a nadie y nada cambia en las reservas.
- **Página pública del estado de las vías** (ADR-129): `/es/estado-vias` (también en inglés y portugués) muestra los avisos activos, los verificados primero y los demás marcados «sin verificar», con enlace en el pie de página.
- **Pie de una línea en los paneles** (ADR-127): la administración, el portal y el acceso ya no llevan el pie grande de la web pública debajo; y el encabezado público ya no se sale del ancho a 1280 px.

- **Encomiendas** (ADR-126): las empresas reciben paquetes y cargas en sus rutas desde el portal («Encomiendas»): remitente, destinatario, tamaño y monto en efectivo; cada una tiene un código de seguimiento (público en `/es/encomiendas`, sin cuenta ni datos personales) y un PIN que el destinatario dice al recibir. Estados: recibida, en camino, llegó, entregada o cancelada. Permiso nuevo `parcels.handle` (dueño, administrador, despachador, taquillero y conductor). Primer paso: sin comisión ni liquidación todavía.
- **Resumen de administración como bandeja de trabajo** (ADR-126b): «Por decidir» con una tarjeta por cola ordenada por pendientes, que lleva directo a cada una; las colas vacías no ocupan espacio y quien tiene finanzas ve los reembolsos. El portal de transporte abre con acciones frecuentes según el rol.

- **Pie de página como el de VenRuta** (ADR-125): seis columnas (marca con contacto, Plataforma, Cuenta, Transportistas, Legal y soporte) y año actual; la descripción, el correo, el teléfono y la ubicación se editan en `/admin/site` («Pie de página»). La sección «Ayuda y contacto» usa los mismos iconos que VenRuta.
- **Portada completa al estilo VenRuta** (ADR-124): destinos populares (con foto), rutas destacadas, turismo, taxi, preguntas frecuentes y «Ayuda y contacto», todo con datos reales de VTP. Cada sección se enciende, ordena y edita (textos, listas, imágenes) en `/admin/site`; las fotos de cada destino y de cada oferta de turismo se ponen en `/admin/destinations` y `/admin/tourism`. Sin migración.
- **Revisión de solicitudes con vista previa** (ADR-123): botones Aceptar y Rechazar por documento, el motivo se pide solo al rechazar, «Aceptar todos», contador de revisados y la foto del documento al lado (los PDF se abren en otra pestaña).
- **Barra superior y menú de cuenta de los paneles** (ADR-122): un solo lugar para el usuario (nombre, rol, mi cuenta, salir), camino de navegación, y en la administración un buscador de reservas por código y una campana con lo pendiente. El logo ya no parece tener un aviso.
- Web y apps vuelven a la paleta de VenRuta (azul, navy, teal), fuente Inter, fotos en la portada y el acceso, y sección «Ayuda y contacto» editable desde la administración; reemplaza los colores de ADR-118 (ADR-121). Imágenes y textos del acceso y de la portada se editan en /admin/site.
- **Nombre y logo de la marca editables desde la administración** (ADR-120): en `/admin/site` el administrador cambia el nombre, el lema y sube el logo (JPG o PNG); la web los muestra en el menú, el pie, el acceso, los paneles y el título de la pestaña. Sin datos se usa «VTP». Falta llevarlo a las apps, los correos y los textos largos. También arregla la entrada «Turismo» del menú, que mostraba la clave en crudo.
- Barra lateral rediseñada en el portal de organización y en la administración: grupos con título, submenús desplegables según el rol y los permisos, tarjeta de contexto (organización/rol), iconos, modo contraído a iconos que se recuerda en el navegador y cajón móvil con la misma navegación (ADR-120).
- **Colores de la marca en la web y las dos apps**: azul de marca, azul marino, azul cielo y naranja de acento en lugar del azul de VenRuta y el verde azulado; una sola paleta, con contraste medido (ver `docs/development/diseno-venruta.md`). Solo cambian colores; ninguna pantalla se mueve.
- **Menú local: cada servidor en su ventana y Expo Go de verdad.** Las opciones que dejan algo corriendo (API y web, las apps en el teléfono, túnel, todo junto, empezar, monitor) se abren en una ventana nueva (Windows, macOS o Linux con terminal gráfica) y el menú queda libre; `VTP_MENU_INLINE=1` las ejecuta en el mismo lugar. Las apps móviles ya no salían en Expo Go ni se podía escanear el QR porque, con `expo-dev-client` instalado, `expo start` apunta al cliente de desarrollo y no a Expo Go: ahora `dev`, `tunnel`, `android` e `ios` usan `--go`, y `dev:client` queda para el cliente de desarrollo.

- **Pantallas del viaje y de taxi de la app de transportistas con el diseño de VenRuta** (ADR-115): el viaje del conductor muestra la tarjeta con línea de tiempo, y las solicitudes y viajes de taxi o moto unen origen y destino con la línea de puntos. En el portal de administración, las cifras de Métricas y Pagos llevan icono.

- **Menú y portada de la web gestionables desde la administración** (ADR-116): el menú público ahora trae Buscar pasajes, Rutas, Destinos, Empresas, Terminales, Taxi y La app (páginas nuevas `/rutas`, `/destinos`, `/empresas`, `/terminales` y `/taxi`, con listas públicas `GET /catalog/*`), y en `/admin/site` (permiso `site.manage`, solo `admin`) se elige qué entradas y secciones se muestran, su orden y sus textos en español, inglés y portugués (`GET /site`, `GET/PUT /admin/site`, tablas `site_menu_items` y `site_modules`, historial de cambios `site_content`).
- **Resto de pantallas internas del portal con el diseño de VenRuta Pro** (ADR-115): Despacho (salidas, asignadas, sin asignar y conductores, con la hora en recuadro), Cobros (pagos por verificar y reembolsos), Incidencias, Taxis (solicitudes, viajes y conductores en línea) y Saldo muestran sus cifras con icono. Terminales no cambia.

- **Pantallas internas del portal con el diseño de VenRuta Pro** (ADR-115): «Viajes y pasajeros» muestra cada salida con la hora en un recuadro, la barra de ocupación (vendidos, apartados, libres) y cifras con icono; «Reportes» lleva las cifras de venta con icono y un gráfico por día cuando el rango es corto; «Flota» muestra la placa en un recuadro.

- **Portal de operadores con el diseño de VenRuta Pro** (ADR-115): cada organización tiene su propia barra lateral (Resumen, Viajes, Incidencias, Despacho, Flota, Reportes, Cobros…) con su tarjeta abajo, y el Resumen pasa a ser el «Panel de transporte»: cifras del día con icono, próximas salidas, acciones rápidas, ventas de la semana y alertas operativas (viajes sin vehículo o conductor). Cada bloque aparece solo si el rol puede verlo. Las páginas de administración y del portal (todos los roles) usan el mismo título azul marino, y el resumen de administración lleva cifras con icono.
- **Turismo, páginas de detalle y taxi, gestionados desde la administración** (ADR-117): página pública `/turismo` (paquetes, experiencias y establecimientos, con filtro y detalle `/turismo/<dirección>`; se consulta por WhatsApp), detalle de cada ruta (`/rutas/<id>`: paradas, horarios y tarifa), empresa (`/empresas/<id>`) y destino (`/destinos/<id>`: texto de la plataforma, terminales y rutas), y `/taxi` con terminales y conductores visibles (límites de privacidad de ADR-063). En la administración: `/admin/tourism` (crear, editar, publicar, destacar y borrar ofertas en tres idiomas), `/admin/destinations` (resumen y descripción por ciudad) y los textos de las páginas de taxi y turismo en `/admin/site`; el menú gana «Turismo». API: `GET /tourism`, `GET /tourism/:slug`, `GET /catalog/{routes,companies,destinations}/:id`, `/admin/tourism`, `/admin/destinations` (permiso `site.manage`); tablas `tourism_items` y `destination_profiles`.

- **Menú y portada de la web gestionables desde la administración** (ADR-115): el menú público ahora trae Buscar pasajes, Rutas, Destinos, Empresas, Terminales, Taxi y La app (páginas nuevas `/rutas`, `/destinos`, `/empresas`, `/terminales` y `/taxi`, con listas públicas `GET /catalog/*`), y en `/admin/site` (permiso `site.manage`, solo `admin`) se elige qué entradas y secciones se muestran, su orden y sus textos en español, inglés y portugués (`GET /site`, `GET/PUT /admin/site`, tablas `site_menu_items` y `site_modules`, historial de cambios `site_content`).

- **App de transportistas con el diseño de VenRuta** (etapa 3 de 3): «Mis viajes» y «Salidas del día» usan la tarjeta con línea de tiempo (hora de salida, puntos y hora de llegada, con las dos paradas debajo) y la inicial de la línea; las organizaciones del inicio llevan su inicial. Solo cambia la presentación (ADR-114).

- **Resultados de la app de pasajeros con el diseño de VenRuta** (etapa 2 de 3): filtros por horario de salida y tipo de
  servicio, orden (más temprano, menor precio, más rápido), conteo de viajes y tarjetas con línea de tiempo y precio por
  pasajero. En es, en y pt-BR.
- Programa de referidos: cada pasajero tiene un código de invitación; el amigo que lo escribe antes de su primera reserva pagada no paga cargo por servicio en esa reserva y, cuando paga su primer viaje, quien lo invitó gana lo mismo en su próxima reserva (vale 60 días, hasta 10 por mes). `GET /me/referrals`, `POST /me/referrals/apply`, pantalla «Invita a un amigo» en la app de pasajeros, aviso a quien gana la exención, interruptor en `/admin/referrals` (`GET/PUT /admin/referrals`, permiso `finance.manage`; viene **desactivado**: sin él nadie ve códigos, no se aplican exenciones ni premios) y tablas `referral_codes`, `referrals` y `fee_credits` (ADR-113).
- Copias de seguridad de PostgreSQL en producción: `restore.sh` (restauración guiada con confirmación, copia de lo actual, verificación y reinicio de servicios), sumas de control en cada copia, aviso por latido si la copia falla o no corre, `backup-status.sh` (edad, suma y tamaño de la última copia), RPO/RTO documentados y registro de pruebas de restauración (ADR-112).
- Apps: los resultados de una acción (guardado, registrado, enviado) salen como aviso emergente y ya no ocupan espacio en la pantalla; los errores y advertencias siguen como franja junto a lo que hay que corregir (componente `Notice` de `@vtp/mobile-core`). Los estados persistentes (reserva confirmada, solicitud aprobada) se quedan como franja.
- **Búsqueda de la web con el diseño de VenRuta** (etapa 1 de 3: web, app de pasajeros, app de transportistas): banda azul marino con la tarjeta de búsqueda (iconos, botón para intercambiar origen y destino), resultados con filtros de horario y tipo de servicio, orden, y tarjetas con línea de tiempo y precio por pasajero. Funciona sin JavaScript y en es, en y pt-BR.

- **Conductores disponibles cerca de tu parada** (ADR-111): al pedir un taxi o una moto por tramo, la app dice cuántos conductores
  hay en línea cerca de la parada de origen, con las mismas reglas de privacidad que en el terminal.

- Apps móviles: los campos aplican reglas al escribir (importes con solo dígitos y punto, teléfonos, números enteros, fechas `AAAA-MM-DD` y horas `HH:MM` con formato automático) y un largo máximo por tipo de campo; la fecha de nacimiento, el vencimiento de documentos y el año del vehículo se validan en un rango creíble (ADR-109).
- **La empresa elige entre los métodos de pago liberados** (ADR-110): en Cobros, el dueño, administrador o contador
  puede dejar de ofrecer un método que la plataforma liberó y volver a activarlo. No deshace lo que el administrador
  bloqueó; el efectivo sigue sin interruptor. Migración `0088`.

- **Pedir taxi o moto por tramo con menos pasos** (ADR-106): la dirección de recogida es opcional (vacía, te esperan en la
  parada de origen), la app recuerda el último tramo, vehículo y pasajeros, y el conductor con una sola línea y un solo
  vehículo toma un viaje de tarifa fija con un toque. Siempre manual: no hay aceptación automática.
- Formularios del portal: todos los campos tienen un largo máximo (y mínimo donde la API lo exige), los de importe aceptan solo números con punto decimal, los teléfonos y los días tienen formato y rango válidos, y las fechas «desde/hasta» (reportes, métricas, vigencia de rutas) no se pueden invertir ni pasar de un año (ADR-108).
- Validaciones y avisos: el origen y el destino no pueden ser la misma parada (el buscador web los excluye entre sí, el selector de la app de pasajeros oculta la otra parada y la API lo rechaza en reservas, ventas en efectivo, tarifas y taxi con `@DiffersFrom`); avisos emergentes (toast) para las confirmaciones en el portal web y en las apps, con un `ToastProvider`/`useToast` compartido en `@vtp/mobile-core` (ADR-105).
- **La tasa del BCV manda siempre** (ADR-104): cuando el trabajo trae la tasa oficial de un día, la guarda aunque haya
  una escrita a mano y sin importar la diferencia (antes la conservaba y solo avisaba en el registro). El cambio queda en
  el historial y «Actualizar ahora desde el BCV» lo informa. Sigue el control de salto de 15 % (ADR-099).

- Fotos en las inspecciones de vehículos: el inspector adjunta hasta 4 fotos (en los 30 minutos siguientes), la lectura de la pegatina muestra las de la última inspección y se borran al año (ADR-104).
- **Métodos de pago permitidos por jerarquía** (ADR-103): el administrador bloquea o permite pago móvil, transferencia,
  PIX y USDT para todos (Administración → Pagos) o para una empresa (Liquidaciones → la empresa); la empresa ve lo que
  tiene permitido en Cobros. Un método bloqueado no se ofrece aunque tenga cuenta activa. El efectivo al abordar no se
  puede apagar en ningún nivel. Nuevo permiso `payment-methods.manage` (solo `admin`) y migración `0086`.

- App de pasajeros: el inicio pregunta «¿Qué necesitas?» (viaje largo, bus de mi zona o moto/taxi; la moto y el taxi del terminal quedan en una sola entrada), muestra tu nombre y tu viaje en curso al iniciar sesión, y el botón de pedir moto o taxi dice qué falta cuando está desactivado. La búsqueda de salidas trae el tipo de ruta (`scope`) (ADR-102).
- **Pasajeros: enlaces y avisos con ids raros** (seguridad, app de pasajeros): `vtp-passenger://booking/…`, taxi y
  paquete (y los avisos que traen un id) solo aceptan ids con letras, números, guion y guion bajo; cualquier
  otra cosa (`../`, `?`, texto largo) lleva a la lista en lugar de armar una petición. Medido: el paquete de
  Android pesa 3,4 MB; invitados ya tienen el tope de 3 reservas apartadas.

- **Pasajeros: errores y listas vacías con salida** (app de pasajeros): cuando una pantalla no carga
  (salidas, puestos, reservas, paradas, paquetes, taxi) ahora trae el botón «Intentar de nuevo» en lugar de
  solo el aviso, y «Mis viajes» vacío ofrece «Buscar un viaje».

- **Pasajeros: repetir un viaje y ver cuánto falta para pagar** (app de pasajeros): en «Mis reservas», cada
  reserva que no está por pagar trae «Repetir este viaje» (llena origen y destino y abre las salidas de
  hoy), y las que están apartadas muestran cuánto tiempo queda para pagar sin abrirlas.

- **Pasajeros: no volver a escribir los datos** (app de pasajeros): al apartar puestos, los nombres y
  documentos quedan guardados en el teléfono (cifrados, hasta 6 personas) y la próxima vez aparece un botón
  «Usar a …» por cada una; hay un botón para olvidarlos y se borran al cerrar sesión. Los campos de nombre
  y teléfono usan el teclado y el autocompletado que corresponden.

- **Rendimiento de la app de pasajeros**: las pantallas que se actualizan solas (pago pendiente, taxi, auto
  en vivo, ruta en vivo, disponibilidad en terminal) dejan de consultar cuando la app queda en segundo
  plano o la pantalla no se ve, y piden una vez al volver (`usePolling`). Al volver a una pantalla no se
  descarga de nuevo si pasaron menos de 30 s; el pago, la lista de taxis y el viaje recargan siempre.

- Menú local simplificado: de 32 opciones a 18; las parecidas se juntan en una que pregunta lo que falta (app en el teléfono, datos de ejemplo, compilar, versiones de Expo, verificar, estado en vivo). Los nombres anteriores siguen funcionando.
- Menú local (`menu.sh`, `menu.cmd`): estado de lo encendido arriba, búsqueda por palabra, `list`, sugerencia si te equivocas de nombre, y las opciones `backup` (copia verificada de la base), `restore` y `open`; los lanzadores buscan fnm, aceptan wget y muestran los errores en Windows.
- **Pasajeros: bloqueo opcional de los boletos** (app de pasajeros): en «Mi cuenta», «Pedir huella para ver
  mis boletos» esconde el QR y el PIN hasta que la persona pone su huella, su cara o el PIN del teléfono
  (funciona sin señal). Viene apagado, no bloquea las capturas de pantalla y el PIN lleva un aviso de no
  compartirlo. Usa `expo-local-authentication`: requiere una compilación nueva (no llega por OTA).

- Menú de administración reorganizado: 24 opciones sueltas pasan a 5 grupos (Operación, Red y tarifas, Dinero, Personas y empresas, Métricas) con íconos y las pantallas del grupo como pestañas (ADR-101).
- Pantalla Administración → Escáner del personal: verifica credenciales de personal y calcomanías de vehículos de cualquier empresa (ADR-092).
- **Rendimiento de la app de transportistas**: al volver a una pantalla no se descarga de nuevo si pasaron
  menos de 30 segundos (la lista de taxis y la del viaje en curso siguen recargando al instante), y
  «Salidas del día» y «Supervisión» muestran 20 tarjetas y un botón «Ver más» en vez de dibujar todas.
  Medido: el paquete de JavaScript de Android pesa 3,4 MB (1394 módulos).

- **Pantallas guardadas se borran si la sesión termina sola** (seguridad, etapa 4): cuando la sesión
  caduca o la plataforma la cierra, la app borra las pantallas guardadas (saldos, reclamos, pasajeros)
  y el perfil guardado; antes solo se borraban al cerrar sesión a mano. El trabajo hecho sin señal que
  espera enviarse se conserva. Además, una prueba comprueba que cancelar una salida deja el registro
  de auditoría (quién y cuántas reservas).

- Aviso por correo (`ALERT_EMAIL`) cuando falla una tarea periódica: tasa del BCV (dos fallos seguidos) y pagos semanales a conductores (ADR-100).
- Tasa del BCV: una tasa traída que se aleja más de 15 % de la anterior se rechaza como probable error; se confirma con «Reemplazar la escrita a mano» (ADR-099).
- Tasa del BCV: la API revisa si está vieja (al pedirla y cada 30 minutos) y la actualiza sola; avisa si una tasa escrita a mano difiere de la oficial y permite reemplazarla; el error de red dice su causa; la siembra de demostración ya no deja una tasa escrita a mano (ADR-097).
- Pantalla Administración → Historial de cambios (filtro por tipo) sobre el historial de ADR-098.
- Tasa del BCV: la API revisa si está vieja (al pedirla y cada 30 minutos) y la actualiza sola; avisa si una tasa escrita a mano difiere de la oficial y permite reemplazarla; el error de red dice su causa; la siembra de demostración ya no deja una tasa escrita a mano (ADR-098).
- **Confirmación reforzada en la app de transportistas** (seguridad, etapa 3): cancelar una salida con
  asientos pagados pide la huella, la cara o el PIN del teléfono (siempre, aunque se haya desbloqueado
  hace un momento), y la pantalla de Cobros la pide al entrar y de nuevo tras 5 minutos sin
  confirmar. No se cierra la sesión: se vuelve a pedir la confirmación. Si el teléfono no tiene bloqueo
  de pantalla, no se puede pedir y se deja pasar.

- **Freno y aviso al cancelar o mover salidas** (seguridad, etapa 2, ADR-096): una cuenta puede cancelar
  o mover salidas hasta 5 veces en 10 minutos; la sexta recibe «demasiadas peticiones». Cuando se cancela
  una salida con reservas, los dueños y administradores (menos quien la canceló) reciben un aviso en la
  app y por correo con la ruta, la hora, las reservas afectadas y el motivo.

- **Bloqueo de la app de transportistas** (seguridad, etapa 1): al abrir la app y tras un minuto en
  segundo plano pide la huella, la cara o el PIN del teléfono (`expo-local-authentication`). Si el
  teléfono no tiene bloqueo de pantalla no se bloquea, para no dejar a nadie afuera. Se apaga desde
  «Seguridad» en el inicio, y apagarlo pide la huella o el PIN. La sesión y los datos guardados no
  cambian.

- Historial de cambios (quién, qué y valor anterior) de tasas por operador y de la plataforma, cuentas de cobro, tarifas oficiales, tasa del BCV y ajustes de zonas: `GET /admin/change-history` y `GET /organizations/:id/change-history` (ADR-098).
- Tasa del BCV: la API revisa si está vieja (al pedirla y cada 30 minutos) y la actualiza sola; avisa si una tasa escrita a mano difiere de la oficial y permite reemplazarla; el error de red dice su causa; la siembra de demostración ya no deja una tasa escrita a mano (ADR-096).
- Avisos (push y correo) a quien administra la otra organización cuando se pide, acepta, rechaza, retira o termina un vínculo línea ↔ terminal (ADR-091).

- Emergencia sin señal: las apps reintentan el aviso a VTP durante 20 minutos y dicen qué hacer mientras tanto (ADR-095).
- Cada zona puede fijar el tiempo de apartado (5–60 minutos) desde la administración; vacío usa `BOOKING_HOLD_MINUTES` (ADR-094).
- **Operaciones móviles, etapa 4: cobros** (app de transportistas): «Cobros de la línea» muestra, solo
  para leer, el saldo con VTP por moneda (quién debe a quién), los últimos pagos recibidos y, con
  permiso de finanzas, las devoluciones por hacer. Lo ven quienes tienen `finance.view` (dueño,
  administrador, contador). Los pagos y devoluciones se siguen registrando en el portal. Sin cambios
  en la API.

- Administración: carga masiva de la red desde un CSV (paradas, rutas, tarifas y horarios), con revisión previa, sin duplicar lo que ya existe (ADR-093).
- **Operaciones móviles, etapa 3: supervisión** (app de transportistas): «Supervisión de hoy» muestra,
  solo para leer, las salidas del día con su ocupación, quién conduce y cuántos pasajeros abordaron,
  los boletos con problema (usados dos veces o de reservas canceladas) y los reclamos abiertos. Lo ven
  quienes tienen permiso de reportes (dueño, administrador, despachador, contador, supervisor). Los
  reclamos se siguen respondiendo en el portal. Sin cambios en la API.

- **Operaciones móviles, etapa 2** (app de transportistas): desde «Salidas del día» el despachador
  también cancela una salida (con aviso y reembolso completo), pasa los pasajeros a otra salida de la
  misma ruta y día, y avisa «sin servicio» o vuelve al servicio normal. Cada acción pide confirmación
  y exige señal. Sin cambios en la API.

- El personal de la plataforma (`admin`, `support`) puede leer QR de personal y vehículos de cualquier organización, con auditoría (ADR-092).
- **Operaciones móviles, despacho** (app de transportistas): quien tiene permiso de despacho
  (despachador, dueño, administrador) ve en el teléfono las «Salidas del día» de hoy y mañana y asigna
  vehículo y conductor. Sin señal ve la última copia guardada, pero no asigna. Usa los endpoints de
  despacho que ya existían; sin cambios en la API.

- Portal: pestaña **Terminales** para pedir, aceptar, rechazar y terminar vínculos línea ↔ terminal (ADR-091).

- Vínculo línea ↔ terminal (ADR-091): la línea lo pide, el terminal lo acepta y cualquiera lo termina; un terminal solo lee los QR de las líneas vinculadas (antes leía los de todas).

- **Lectura de QR entre organizaciones** (ADR-090): un terminal activo puede leer las credenciales del personal y las pegatinas de vehículos de cualquier línea (marcadas «De otra organización» y auditadas con ambas organizaciones); las demás organizaciones siguen leyendo solo las suyas.
- **Pantalla para imprimir la pegatina del vehículo** (portal, `Vehículos → Pegatina QR`): QR, placa y nombre de la empresa en una hoja que se imprime sola (el resto de la página se oculta), y «Reemplazar pegatina» para anular la anterior. Solo con `fleet.manage`.
- **Registro de inspecciones de vehículos** (ADR-089, migración `0081`): tras escanear la pegatina, inspectores y supervisores registran el resultado (sin novedad, con observaciones, no apto), los problemas y una nota; la lectura de la pegatina muestra la última y hay historial por vehículo. Es un registro, no bloquea el vehículo. Nuevo permiso `vehicles.inspect`.
- **Cámara única de QR** (VTP Transportistas): «Escanear QR» reconoce boletos, credenciales del personal y pegatinas de vehículos y manda cada código a su propio validador y permiso (reemplaza «Verificar credencial»; «Validar boletos» queda para escribir el código). Incluye la lectura de vehículos: placa, estado, vencimientos y viajes asignados.
- **Incidencias de embarque offline** (`/admin/offline-boarding-incidents`, permiso `tickets.offline-review`): el personal de la plataforma revisa los embarques rechazados tras reasignar un viaje (conductor, viaje, pasajero, hora declarada) y registra una decisión con nota; la primera decisión es la definitiva, queda en auditoría y no marca al pasajero como abordado ni cambia cobros.
- **Credenciales QR del personal** (ADR-087, migración `0078`): cada miembro saca su QR (`POST /me/credentials/staff`, token aleatorio revocable, sin datos personales) y dueños, administradores, supervisores e inspectores lo leen en `POST /organizations/:id/credentials/staff/verify` para ver nombre, rol y estado (válida, vencida, revocada, inactiva). No concede permisos y cada lectura queda auditada. Nuevo permiso `credentials.verify`.
- **QR de vehículos** (ADR-088, migración `0079`): pegatina con token aleatorio por vehículo (`GET/POST .../credentials/vehicles/:vehicleId[/rotate]`, `fleet.manage`) y lectura en `POST .../credentials/vehicles/verify` (nuevo permiso `vehicles.verify`: conductor, inspector, supervisor) con placa, estado, vencimiento de papeles (sin números) y viajes asignados; cada lectura queda auditada.
- **Pantallas de la credencial del personal** (VTP Transportistas): «Mi credencial» (sacar, mostrar el QR, renovar, desactivar; el código se guarda cifrado solo en ese teléfono) y «Verificar credencial» para quien tiene `credentials.verify`; avisa si escanean un boleto o un código ajeno.
- **Telegram, tercera parte** (migración `0077`): reservar y apartar asientos de bus desde el chat (se paga en la app), aceptar pedidos de terminal escribiendo el precio, e invitados sin cuenta con `/start` para pedir taxi o moto.
- **Telegram, segunda parte** (migración `0076`): el bot y sus avisos en español, inglés y portugués; estrellas al terminar el viaje (nuevo aviso `taxi_completed`), «El pasajero no llegó» y «Devolver el viaje» para el conductor, «Mis boletos» y «Reservar puesto» (enlace a la app), y `pnpm telegram:webhook` para poner el webhook sin copiar el token.
- **Diseño VenRuta, ronda 2 (S):** el inicio de sesión y el registro de las dos apps abren con el bloque navy de VenRuta,
  y los montos de los métodos de pago van en verde azulado.
- **Diseño VenRuta, ronda 2 (R):** el inicio de administración muestra las colas de revisión (solicitudes, documentos,
  fotos, organizaciones) como tarjetas de estadísticas, y los títulos del portal y de administración usan el
  estilo de VenRuta.
- **Diseño VenRuta, ronda 2 (Q):** los resultados de búsqueda, la ruta en vivo y las reseñas de una línea abren con
  el encabezado navy de VenRuta; en los resultados el precio va en verde azulado.
- **Diseño VenRuta, ronda 2 (P):** las tablas del portal y de administración tienen la cabecera tintada de
  VenRuta, línea entre filas y resalte al pasar el cursor.
- **Diseño VenRuta, ronda 2 (O):** las pantallas de la app de transportistas (ventas en efectivo, Voy saliendo,
  cobros, ganancia, carro, foto, validar boletos, taxi y el viaje) abren con el bloque navy de VenRuta.
- **Diseño VenRuta, ronda 2 (N):** el boleto de la app de pasajeros es una tarjeta tipo boleto: franja navy con el
  asiento y el pasajero, línea de corte y el código QR (siempre negro sobre blanco) con su PIN.
- **Diseño VenRuta, ronda 2 (M):** en la app de pasajeros, Mis viajes, Mi cuenta, taxi y paquetes de viajes abren
  con el bloque navy de VenRuta.
- **Diseño VenRuta, ronda 2 (L):** en la app de pasajeros, resultados, elegir puestos y la reserva abren con el
  bloque navy de VenRuta; en los resultados el precio va en verde azulado y el botón de compra es el principal.
- **Diseño VenRuta, ronda 2 (K):** las tarjetas de estadísticas de VenRuta en Métricas y Pagos de la
  administración.
- **Diseño VenRuta, ronda 2 (J):** «Viajes y pasajeros» muestra salidas, vendidos, apartados y libres del día en
  tarjetas de estadísticas.
- **Diseño VenRuta, ronda 2 (I):** tarjetas de estadísticas de VenRuta en el inicio de cada organización
  (estado, rol, tipo, equipo) y en los saldos de liquidación.
- **Diseño VenRuta, ronda 2 (H):** la app de transportistas usa las tarjetas de opción de VenRuta para sus
  herramientas (Voy saliendo, Mi foto, cobros, ganancia y carro).
- **Diseño VenRuta, ronda 2 (G):** la pantalla de inicio de la app de pasajeros usa las tarjetas de opción de
  VenRuta (ícono de color, título y ayuda) para paquetes, moto o taxi por tramo y taxi de terminal.
- **Diseño VenRuta, ronda 2 (F):** «Mi cuenta» con la estructura de VenRuta (avatar con iniciales, estado de
  los Términos con insignia y bloques separados).
- **Diseño VenRuta, ronda 2 (E):** la administración usa el mismo panel (barra lateral con las secciones
  que el rol permite, tarjeta de usuario y menú lateral en el teléfono).
- **Diseño VenRuta, ronda 2 (D):** el portal usa el panel de VenRuta (barra lateral con la marca,
  tarjeta de usuario, menú lateral en el teléfono) y cada organización tiene su tira de secciones
  según su rol.

- **Telegram para pasajeros y transportistas** (ADR-086, migración `0075`): botón «Conectar Telegram» en las dos apps (enlace de un solo uso), los avisos también llegan por Telegram, el pasajero pide moto o taxi y ve su viaje desde el chat y el conductor se pone en línea, ve los pedidos y los toma con un botón **Aceptar**. Apagado por defecto (`TELEGRAM_DELIVERY`); ver [la guía](docs/guides/telegram.md).
- **Diseño VenRuta, ronda 2 (C):** inicio de sesión, registro y recuperación con la pantalla dividida
  de VenRuta (panel navy con beneficios y formulario).

- **Diseño VenRuta, ronda 2 (B):** cabecera fija con menú para el teléfono, pie de página de cuatro
  columnas, portada con cómo funciona, beneficios y llamada a las empresas (en es, en y pt-BR).

- **Diseño VenRuta, ronda 2 (A):** kit de componentes de VenRuta en la web (avatar, diálogo, menú,
  pestañas, aviso, selector, etc. y `lucide-react`); las tarjetas usan `CardContent`. Plan en
  `docs/development/diseno-venruta.md`.

- **Diseño VenRuta, parte 5:** revisión de contraste. El azul de acción pasa de 3,6:1 a 5,2:1 con
  texto blanco y el gris de apoyo a 4,5:1.

- **Diseño VenRuta, parte 4:** las pantallas de inicio de las dos apps abren con un bloque navy
  (`Hero` en `@vtp/mobile-core`).

- **Auditoría de validaciones**: el aviso de servicio de una ruta limita su texto en el DTO (200) y el redireccionamiento `next` del inicio de sesión rechaza caracteres de control (`/\t/sitio`). El resto (DTO con `whitelist` + `forbidNonWhitelisted`, UUID en parámetros, errores sin pila) ya estaba cubierto.
- **Diseño VenRuta, parte 3:** el portal y la administración tienen cabecera navy con la marca; en
  la administración la sección actual se marca en teal.

- **Diseño VenRuta, parte 2:** la portada pública tiene un bloque navy con el buscador y el pie de
  página es navy; las páginas interiores pasaron a un grupo de rutas `(inner)` (las direcciones no
  cambian).

- **Diseño VenRuta, parte 1:** paleta navy/teal/azul en la web y en las dos apps, cabeceras navy en
  las apps y marca en la cabecera pública. Plan completo en `docs/development/diseno-venruta.md`.

- **Menú: Next.js incompleto** ("Module not found: Can't resolve '../../client/components/…'"): el menú detecta una instalación de Next cortada, la borra y reinstala con `--force` antes de arrancar.
- **Avisos más robustos:** la llamada a Expo tiene límite de 15 s, los rechazos de Expo distintos de
  «dispositivo no registrado» quedan en el registro, y al apagar la API se esperan (hasta 10 s) los
  avisos en cola antes de cerrar la base de datos.

- **Días sin servicio por ruta o salida** (ADR-085): feriados o salidas canceladas desde el
  portal; esa fecha no se vende, no sale en la búsqueda, el despacho ni el feed GTFS
  (`calendar_dates.txt`). No se puede cerrar un día con reservas.

- **Datos de ejemplo de las funciones recientes** (`pnpm seed:demo`): datos fiscales, tasas BCV y una compra, gastos/odómetro/mantenimiento del conductor, una reseña y un reporte de problema, una cuenta bloqueada y una reserva para pagar al abordar. Es idempotente.
- **Aviso «tu viaje ya salió»** (ADR-084): al marcar el conductor la salida, los pasajeros con
  reserva pagada reciben un aviso con la ruta y la placa.

- **Menú: apps en el teléfono con Expo Go sin túnel.** Las opciones de las apps de pasajeros y
  transportistas abren la API a la red, apuntan la app a ella por la IP de la PC y fijan esa IP en
  el código QR; antes solo arrancaban Metro y el teléfono llamaba a `localhost`.

- **Cancelaciones equilibradas en taxi y moto** (ADR-083, migración `0072`): el conductor que devuelve
  un viaje tarde paga el 25 % de la tarifa en la línea de independientes y, con 3 liberaciones
  tardías en 24 horas, no puede tomar más por un tiempo; nuevo **El pasajero no llegó** (tras 10
  minutos) que cancela y cobra la tasa al pasajero. Avisos al pasajero cuando el conductor libera.
- **Bloquear cuentas** (ADR-078, migración `0070`): `/admin/accounts` busca por correo, teléfono,
  nombre o id y bloquea con un motivo (administradores y soporte); cierra sesiones y avisos, retira
  los pedidos de taxi sin tomar y rechaza nuevos pedidos por cualquier canal, incluido WhatsApp.
- **Pólizas RCV** (`/admin/rcv`): lista de vehículos de taxi y moto sin póliza vigente, que no
  pueden tomar viajes; el portal de la línea los marca y el mensaje al conductor es más claro.
- **Tarifas bajas** (ADR-079, `/admin/low-fares`): viajes de terminal cobrados por debajo de la
  mitad de lo usual en su terminal, para detectar quien declara menos para pagar menos comisión.
  El porcentaje, los viajes mínimos y los días se configuran en la misma pantalla (ADR-080).
- **Aviso de invitados por IP** (ADR-082, `/admin/accounts`): avisa cuando 30 invitados o más se
  crean en un día desde la misma IP. No bloquea a nadie.
- **Feed GTFS** (ADR-081, `GET /api/v1/public/gtfs.zip`): paradas, rutas y horarios de las líneas
  activas en formato estándar, listo para Google Maps y Moovit.

### Corregido

- **Dos pruebas e2e dejan de fallar al azar**: el total de usuarios nuevos del panel de la plataforma ahora sale de las mismas filas que la serie diaria (antes eran dos consultas y un registro entre ambas descuadraba la suma, 212 contra 213), y la prueba de la bandeja de avisos mira solo el dispositivo y el correo propios (el barrido entrega también los avisos de otras pruebas en la misma base).

### Seguridad

- **Auditoría del piloto de taxis y motos** (`docs/analisis/auditoria-piloto-taxis-motos-2026-12.md`):
  un vehículo sin póliza RCV registrada ya no toma viajes de taxi ni moto (antes solo se bloqueaba
  la vencida); «Mi ruta de siempre» se borra al cerrar sesión, borrar la cuenta o entrar otra
  cuenta; borrar la cuenta elimina también el nivel del conductor.

### Seguridad

- **Pagos manuales y deudas**: un mismo número de operación ya no sirve para dos pagos (reportes de
  pago y de deuda de conductores), y quien verifica pagos no puede confirmar uno hecho por sí mismo
  (`OPERATION_NUMBER_USED`, `CANNOT_VERIFY_OWN_PAYMENT`).
- **Taxi**: al cerrar carreras abandonadas, cancelar y devolver el viaje al paquete ocurren en una
  sola transacción (un fallo ya no puede perder un viaje del paquete).

### Agregado

- **Calificación del conductor en tu reserva**: la tarjeta «Tu conductor» muestra el promedio y
  el número de calificaciones (o «Conductor nuevo» con menos de 3). `trip.driver.rating` en
  `GET /me/bookings/:id`. Guía «Viaje seguro» para familias en `docs/guides/pasajeros.md`.
- **Reservar y pagar en efectivo al abordar** (ADR-077, migración `0069`): el pasajero con cuenta
  reserva sin pagar (hasta 2 abiertas, no en las últimas 2 h, bloqueo tras 2 ausencias) y el
  conductor ve «Cobra en efectivo X» al validar el boleto; la ganancia y la factura del cargo de
  servicio se registran al cobrar. `POST /me/bookings/:id/pay-on-boarding`.
- **Mi ruta de siempre** (app de pasajeros): las últimas 4 rutas buscadas quedan en el inicio para
  buscar de nuevo con un toque. Se guardan solo en el teléfono.
- **Mi ganancia y Mi carro** (ADR-076, migración `0068`): en la app de transportistas, los
  conductores anotan gastos y ven cuánto les queda (app + efectivo − gastos) por 7 o 30 días, y
  reciben avisos de mantenimiento por fecha y kilometraje (aceite, cauchos, frenos, batería).
  Privado del conductor; `GET /me/profit`, `/me/expenses`, `/me/maintenance`, `/me/odometer`.

### Agregado

- **Niveles de conductores independientes** (ADR-075): escalera configurable en
  `/admin/driver-levels` (viajes, meses, calificación), baja al primer nivel quien se atrasa en
  pagos a la plataforma (prórroga de 2 días por defecto, configurable), interruptor de
  financiamiento que oculta todo lo relacionado cuando está apagado, y tarjeta «Mi nivel» en la
  app del conductor.

### Corregido

- **Sincronización offline tras reasignar un viaje**: los embarques pendientes del conductor anterior se rechazan como `not_found` y generan un evento de auditoría para revisión de la empresa. No se marcan como abordados ni se aceptan por el mero hecho de haberse registrado sin conexión.

- **Un conductor solo valida los boletos de sus viajes**: antes cualquier conductor de la línea podía validar (y bajar para uso sin señal) los boletos de cualquier salida de la organización. Ahora solo los de los viajes que tiene asignados y los de servicios por frecuencia sin conductor asignado; inspectores, supervisores y administración siguen viendo todos. Un boleto de otro viaje responde «no encontrado», y al enviar embarques sin señal sale `not_found`.

- **Facturación fiscal y métricas del administrador** (auditoría): la nota de crédito usa la tasa
  BCV de la factura que corrige (antes la del día en que se emitía, y los bolívares no se
  cancelaban en el libro de ventas); una compra se rechaza si su IVA no sale de la base y la
  alícuota (tolerancia de 0,05 Bs); «Usuarios nuevos» ya no cuenta a los invitados de la app de
  pasajeros. Emitir un borrador bloquea la fila hasta guardar los números: dos emisiones
  simultáneas ya no gastan un número del emisor.
- **Métricas y balances** (auditoría): las ventas por ruta incluyen una fila por taxi/mototaxi y ya
  suman el total; la ocupación ignora las salidas canceladas; el total de problemas reportados de
  la plataforma cuenta todas las empresas (no solo las diez listadas); el CSV de ventas alinea las
  filas de efectivo; «pagado» a conductores ya no incluye los pagos semanales aún en camino.

### Cambiado

- **Seguridad de dependencias** (ADR-145): `overrides` para `node-forge`, `cross-spawn` y `ws` en las herramientas de Expo; las alertas de `pnpm audit --prod` bajan de 35 (1 crítica, 12 altas) a 8 moderadas.
- **Resultados de búsqueda más fluidos en la app del pasajero**: la lista de salidas se dibuja a medida que se desplaza (`FlatList`, nuevo `ListScreen` en `@vtp/mobile-core`) en vez de armar todas las tarjetas de golpe.
- **Acceso por app y por panel** (ADR-074): las rutas de personal de la plataforma solo aceptan
  sesiones del panel web y las de empresa, de la web y la app de transportistas, no de la app de
  pasajeros. Una prueba recorre todas las rutas y falla si alguna no declara su acceso.
- **GitHub Actions es la única CI** (ADR-070): se elimina `.circleci/config.yml` y la documentación
  deja de mencionar CircleCI. Si la regla de `main` aún exige un check `ci/circleci: …`, hay que
  quitarlo en _Settings → Branches_.

### Agregado

- **Reseñas en los dos sentidos y de las líneas** (ADR-073, migración `0066`): el conductor califica
  al pasajero de un viaje de taxi o moto, el pasajero reseña a la línea (taxi, moto o bus) una vez
  por viaje con estrellas y comentario, el promedio sale en la búsqueda y en el viaje cuando hay 3
  o más, y el personal (`reviews.moderate`) oculta las reseñas abusivas. Versión legal 2026-12-08.
  Pantallas: reseña de la línea y estrellas en la app de pasajeros y el enlace de WhatsApp, página
  pública de reseñas de cada línea, calificar al pasajero al terminar en la app de transportistas y
  `/admin/line-reviews`.
- **Excepciones temporales de documentos y límites de responsabilidad** (ADR-072, migración
  `0065`): un administrador elige qué documentos se pueden dispensar (certificado médico, carnet de
  circulación, póliza RCV; nunca la cédula ni la licencia) y por cuántos días como máximo, en
  `/admin/document-exceptions`; por defecto no hay excepciones. El personal concede una con motivo,
  el conductor la acepta en la app, vence sola y no se prorroga: al terminar sin el documento, el
  conductor sale de línea y, si era la póliza, su vehículo deja de tomar viajes. Términos y
  Condiciones para Conductores y Empresas actualizados (seguros, indemnidad, conductores con un
  documento en trámite); **versión legal 2026-12-07**: todos los usuarios deben aceptar de nuevo.
- **Avisos ligados a la sesión** (ADR-071, migración `0064`): cada dispositivo de avisos queda
  ligado a la sesión que lo registró; cerrar sesión lo borra en el servidor (sin depender de la
  app) y restablecer la clave o reemitir un código de acceso borra todos los de esa persona.
- **Cambios programados de comisión y reembolsos** (ADR-068, migración `0062`): el cargo por
- **Aviso automático de los cambios programados** (ADR-071, migración `0064`): al programar o
  cancelar un cambio de comisión o reembolsos, push y correo a los dueños, administradores y
  contadores de la empresa; si es de la política general, a las empresas sin valor propio para ese
  ajuste.
- **Cambios programados de comisión y reembolsos** (ADR-067, migración `0062`): el cargo por
  servicio y los tramos de reembolso de la política general, y la comisión y los tramos de una
  empresa, pueden dejarse para que rijan solos desde una fecha (de 5 minutos a un año), verse junto
  a lo que rige hoy y cancelarse antes. Al llegar la fecha se aplican, con su línea del historial,
  antes de que se lea la política y por un barrido cada 5 minutos. `GET`/`POST
/admin/scheduled-settings` y `DELETE /admin/scheduled-settings/:id`; en **Liquidaciones** y en la
  página de cada empresa.
- **Archivos sin señal cifrados** (ADR-067): boletos guardados, listas de abordaje, respuestas
  guardadas y cola de envíos de las dos apps se escriben con AES-256-GCM y una llave del almacén
  seguro del teléfono. Los archivos antiguos se leen y se vuelven a guardar cifrados. Requiere un
  APK nuevo (`expo-crypto`).
- **Historial de comisiones y reembolsos** (ADR-066, migración `0061`): cada cambio del cargo por
  servicio, los reembolsos, la cancelación de taxis y motos, la comisión de independientes, quién
  cobra y los paquetes de una empresa queda con valor anterior y nuevo, quién, motivo opcional y
  desde cuándo rige. `GET /admin/settings-history` y la página **Liquidaciones → Historial de
  cambios**; los formularios tienen el campo «Motivo». La migración carga el valor vigente como
  primera línea.
- **Revisión de las apps móviles** ([documento](docs/analisis/auditoria-apps-2026-12.md)): cerrar
  sesión en la app de transportistas borra las listas de abordaje y la cola de envíos (avisa si hay
  trabajo sin enviar); el token de avisos se retira al cerrar sesión aunque la app se haya
  reiniciado; las compilaciones de producción exigen `https://`; y el permiso de ubicación de
  pasajeros dice también que se usa para sugerir la parada más cercana.
- **Más historial en la app y el portal**: `GET /me/trip-packs` (50) y los pagos a empresas
  (`GET /organizations/:id/payouts` y `/admin/organizations/:id/payouts`, 100) ya no son ilimitados:
  aceptan `before` y `limit`. Los pagos tienen el enlace «Ver pagos anteriores» en el portal y en
  el admin. «Taxis anteriores» en la app de pasajeros muestra hasta 20 y «Ver viajes anteriores»
  trae más.
- **Alta asistida de independientes sin correo y freno a solicitudes repetidas** (ADR-065,
  migración `0061`): el personal crea el código de acceso en `/admin/independent-codes`; el
  conductor entra y llena su KYC como siempre. Una cédula o placa no puede tener dos solicitudes
  abiertas, tras un rechazo hay que esperar 7 días y con 3 rechazos solo soporte reabre.
- **Historiales con «ver anteriores»**: `GET /me/bookings` y `GET /me/taxi-rides` aceptan `before`
  (el `createdAt` del último elemento mostrado) y `limit` (1–100); sin ellos devuelven lo mismo que
  antes. «Mis viajes» en la app de pasajeros tiene el botón «Ver viajes anteriores».
- **Auditoría para el arranque con independientes o línea propia** ([documento](docs/analisis/auditoria-independientes-2026-12.md)): bloqueantes, decisiones de negocio, riesgos de taxis y motos y un guion de piloto. Hallazgo: el conductor independiente sin correo no puede entrar.
- **«Usar mi ubicación» en el buscador** (ADR-064): en la web pública y en la app de pasajeros, un
  botón elige como origen la parada más cercana. La distancia se calcula en el teléfono y la
  ubicación no se envía ni se guarda.
- **Disponibilidad de taxis y motos en el mapa público, con límites de privacidad** (ADR-063,
  migración `0059`): la línea la activa en su portal; el pasajero ve cuántos hay libres cerca de
  la terminal en puntos redondeados a ~550 m, solo con 2 o más conductores, solo la cantidad de
  noche y sin nombre, foto ni placa. El mapa público de ruta se muestra con 12 s de retraso.
- **Auditoría previa al piloto** ([documento](docs/analisis/auditoria-piloto-2026-12.md)): las apps
  Android ya no permiten la copia de seguridad de Google (guardan boletos y nombres sin señal) y la
  guía de lanzamiento trae los límites de peticiones recomendados para redes móviles.
- **Mapa en tiempo real de los carros** (ADR-062): la empresa elige por ruta quién ve el mapa
  (nadie, cualquiera o solo quien tiene boleto) y cómo comparte el conductor (automática desde la
  salida o cuando él la activa). La app de transportistas envía la posición durante el viaje, la
  app de pasajeros muestra el carro en la reserva y los carros de la ruta con sus puestos libres, y
  la web los abre en un mapa. Solo se guarda la última posición y se borra al llegar. Migración
  `0058`.
- **Menú: túnel de Expo con cuenta**: antes de abrir una app por túnel el menú comprueba que haya
  sesión de Expo, ofrece iniciar sesión y, si no, indica la opción sin túnel (antes Expo se detenía
  con «not logged in»).
- **Código de acceso para conductores sin correo** (ADR-061): la empresa genera en su portal un
  código de un solo uso (vence a los 7 días, se puede anular); el conductor lo escribe en **VTP
  Transportistas** («Tengo un código de acceso») y la sesión queda en su teléfono. «Nuevo código»
  si pierde el teléfono. Migración `0057`.
- **Tarifa oficial** (ADR-060): el administrador carga la tarifa oficial de cada tramo en dólares
  (**Tarifas oficiales** en `/admin`); la búsqueda de la app y de la web la muestra junto al precio
  y marca a la línea que cobra más, el portal de la empresa se lo avisa en su ruta y el admin ve la
  lista de las que superan la tarifa. No bloquea ventas. Migración `0056`.
- **Empaquetar las apps**: cada app trae su `eas.json` (perfiles `development`, `preview` y
  `production`, con los entornos de EAS) y el nombre de paquete `ve.vtp.pasajeros` /
  `ve.vtp.transportistas`. El menú agrega apps por túnel, compilar el APK de prueba de cada app
  (valida la sesión de Expo y el proyecto) y revisar las versiones de Expo. La guía
  `android-testing.md` explica las variables de EAS y que Expo Go no trae push.
- **Reportar un problema** (ADR-059): desde su reserva pagada, el pasajero reporta que le cobraron
  de más, no completaron la ruta o la salida no ocurrió; la empresa lo ve en **Problemas
  reportados** (portal) y lo responde; la plataforma ve en Métricas cuántos tiene cada empresa.
  Migración `0055`.

- **Aviso de "sin servicio"** (ADR-058): en Despacho, la empresa publica un aviso en una ruta que no
  está funcionando (sin gasolina, vía dañada, lluvia): se ve en la búsqueda de la app y de la web,
  no se puede reservar y los pasajeros con boleto reciben un mensaje. Migración `0054`.

- **Abono semanal** (ADR-057): con un paquete de viajes activo, **Apartar mi semana** reserva de
  lunes a viernes de la semana siguiente la misma salida (y la vuelta, si se quiere), en el mismo
  puesto, pagada con el paquete.

- **Voy saliendo** (ADR-056): en las rutas que la empresa habilita, el conductor publica desde su
  app una salida de hoy en tres toques (ruta, hora y puestos libres) y queda asignado; los pasajeros
  la reservan al momento. Migración `0053`.

- **Carro de respaldo** (ADR-055): en Despacho, **Mover los pasajeros a otra salida** pasa a los
  pasajeros de una salida a otra de la misma ruta y día, con su puesto si está libre, sin cobrar
  de nuevo y con el aviso **Cambio de carro**. Migración `0052`.

- **Recogida en la puerta** (ADR-054): la empresa activa en cada ruta un recargo por pasajero; el
  pasajero elige "en mi puerta", escribe un punto de referencia y puede compartir su ubicación; el
  conductor lo ve en su lista de recogida con un enlace al mapa. La dirección se borra 30 días
  después del viaje. Migración `0051`.

- **Vecino verificado** (ADR-053): el conductor se toma su foto en la app (**Mi foto**); su empresa
  o VTP la revisan; el pasajero con la reserva pagada ve en **Tu conductor** la foto, el nombre y
  la placa, y comparte su viaje por WhatsApp. Migración `0050`.

- **PIN de 4 dígitos, recogida por parada y "Llegué"** (ADR-052): cada boleto pagado trae un PIN
  que el pasajero le dice al conductor (también sin señal); la pantalla del viaje ordena la recogida
  por parada en el orden de la ruta, y el botón **Llegué** avisa a los pasajeros de esa parada y
  cuenta 2 minutos de espera. Migración `0049`.

### Corregido

- **Fechas imposibles** (`2026-02-30`, `2026-13-45`) en viajes, despacho, abordajes, ventas en
  efectivo, reportes, métricas y demás filtros de la API ahora dan 400 y no 500
  (`@IsCalendarDate`). En la web, esas fechas o un rango invertido o de más de 366 días en la URL
  de reportes y métricas vuelven al valor por defecto en vez de mostrar un error.
  Prueba: `apps/api/test/periods.e2e-spec.ts`.

### Cambiado

- **La tasa del BCV se actualiza al menos 3 veces al día**: `BCV_RATE_SYNC_HOURS` va de 1 a 8
  (antes hasta 24, y `0` o vacío apagaba el job sin avisar), una ejecución fallida se reintenta a
  los 15 minutos y la API registra su calendario al arrancar. En Facturación, un aviso en rojo si
  la tasa lleva más de 9 horas sin actualizarse, y **Actualizar ahora** muestra por qué falló cada
  fuente (antes solo decía que ninguna respondió).
- **Documentación al día**: la hoja de ruta (estado, usuarios, áreas, pendientes, decisiones y una
  sección nueva con lo que no se puede deshacer fácil), la visión general (todos los módulos), las
  pantallas de las apps y del portal, los avisos, el glosario, las pruebas, la guía de lanzamiento
  (nombres de paquete y URL de la API con `/api/v1`), la lista de puntos para el abogado y
  `CLAUDE.md`. Se quitaron afirmaciones que ya no eran ciertas (por ejemplo, que no existían los
  vencimientos de documentos ni la ubicación de los conductores).
- **Documentos legales, versión 2026-11-22** (los usuarios aceptan de nuevo): reúne todos los
  cambios de la etapa 3 y los proveedores de mapas (Apple y Google) en la Política de Privacidad, por
  si la 2026-11-21 ya se había publicado sin alguno de ellos.
- **Los bolívares se cobran siempre con la tasa oficial del BCV** (ADR-048): un job la busca cada
  6 horas en bcv.org.ve (o en DolarApi si la página falla) y la guarda con su "fecha valor" y su
  fuente. Las empresas y la plataforma solo escriben la tasa de reales (PIX). Sin tasa de los
  últimos 5 días no se ofrece pagar en bolívares. En Facturación: botón para actualizarla en el
  momento y la fuente de cada tasa. Corrige que la tasa de bolívares de las empresas no vencía.
- **Documentos legales, versión 2026-11-21** (los usuarios aceptan de nuevo): Condiciones para
  Conductores Independientes, secciones 4 (comisión, pagos semanales y límite de deuda) y 5
  (promedio, aviso y suspensión por calificación); Términos 6.10
  (compartir el viaje y Emergencia; VTP no es un servicio de emergencias) y Política de Privacidad
  (quién ve un viaje compartido y qué se guarda de una emergencia), con el registro y la
  conservación al día.
- **Documentos legales, versión 2026-11-16** (los usuarios aceptan de nuevo): la Política de
  Privacidad, los Términos y los registros internos dicen que se usa la última ubicación del
  conductor de taxi o moto mientras está en línea (se borra al desconectarse) y que el pasajero la
  ve mientras su conductor viene y durante el viaje (ADR-041).
- **«Conduce con VTP», como en las apps de viajes** (enmienda del ADR-039):
  - las empresas y líneas ya no aparecen en ningún buscador, y su personal entra solo por
    invitación (se quitaron el directorio de organizaciones y las solicitudes a una empresa);
  - la solicitud (KYC) es solo para conductores independientes: eligen carro o moto y su vehículo,
    y al aprobarse entran solos a la línea de VTP de ese vehículo, que nunca ven («VTP · Conductor
    independiente»). Hay una línea de independientes por tipo de vehículo;
  - la póliza RCV revisada pasa a ser el seguro del vehículo, y ningún vehículo con la póliza
    vencida puede tomar viajes de taxi o moto.
- **Documentos legales, versión 2026-11-15** (los usuarios aceptan de nuevo):
  - nuevas **Condiciones para Conductores Independientes**: VTP intermedia y no los emplea; vehículo
    propio, permisos y póliza a cargo del conductor; tarifas, comisión futura, suspensión y paso a
    un perfil propio;
  - los Términos cubren la línea de independientes, los pedidos por WhatsApp con su enlace de
    seguimiento, las calificaciones y el pago en efectivo a bordo;
  - la Política de Privacidad dice qué ven los pasajeros del conductor y qué ve cada equipo de VTP;
  - las Condiciones para Empresas, que una empresa en revisión o suspendida no opera, los roles
    nuevos y la neutralidad de VTP frente a las líneas;
  - el registro de tratamientos y la conservación de datos, al día (con filas que estaban rotas).
- **Conductores independientes:** los viajes de su línea pagados con un paquete se acreditan al
  conductor (su saldo en Mis cobros), no a la línea; al borrar la cuenta, su vehículo se desactiva y
  deja de estar a su nombre.
- **Pago a la línea o al conductor** (ADR-030): cada ruta es interurbana o urbana/suburbana y
  elige quién cobra (por defecto, la línea en las interurbanas y el conductor en las urbanas y
  suburbanas). Los conductores ven su saldo y registran dónde cobrar en **Mis cobros** (app de
  transportistas); la plataforma les paga desde la liquidación de la empresa.
- **El cargo de la plataforma ahora lo paga el pasajero encima de la tarifa** (ADR-029, 15 %
  por defecto): la empresa recibe su tarifa completa. Se muestra en la búsqueda (web y app) y
  desglosado al elegir puestos, al apartar y en la reserva. Si cancela el pasajero, se reembolsa
  según los tramos sobre la tarifa y el cargo no se devuelve; si cancela la empresa, se devuelve
  todo y la empresa asume el cargo. Términos, política de reembolsos y condiciones para empresas
  actualizados (versión 2026-11-08: los usuarios aceptan de nuevo).

### Agregado

- **El conductor trabaja sin señal** (ADR-051): la app de transportistas abre y muestra lo guardado
  (viajes, pasajeros, rutas y tarifas) sin señal. Las ventas en efectivo, la salida y la llegada
  hechas sin señal se envían solas al volver, con la hora real y sin duplicarse; lo que la API
  rechace se ve en el inicio. La API acepta `clientId` y `soldAt` en las ventas en efectivo y `at`
  al marcar salida y llegada (migración `0048`).
- **Boletos del pasajero sin señal** (ADR-050): la app de pasajeros guarda sola los boletos
  pagados de los próximos viajes y los muestra sin señal en **Mis boletos guardados**, aunque la
  sesión haya vencido. Cerrar sesión los borra; cada uno se borra 2 días después del viaje.
- **Validar boletos sin señal** (ADR-049): la app de transportistas guarda sola los boletos
  pagados del día de su empresa y, sin señal, los valida con esa lista y envía lo validado al
  volver la señal. Un boleto usado en dos unidades, o con la reserva cancelada, aparece en el
  portal en **Viajes y pasajeros** para revisarlo.
- **Datos de ejemplo de la etapa 3**: comisión con una subida anunciada, viajes calificados de los
  independientes, un pago semanal, una licencia por vencer, un mototaxista suspendido
  (`suspendido@vtp.test`) con un pago de deuda por verificar y dos alertas de emergencia. El seed
  acepta `VTP_SEED_DB` para cargar otra base local, y el viaje en moto de ejemplo vuelve a cargarse
  (el conductor se conecta antes de tomarlo).
- **Mapa en vivo del viaje** (ADR-047): la app de pasajeros muestra al conductor acercándose y el
  punto de recogida en un mapa (Apple Maps en iOS, Google Maps en Android con
  `GOOGLE_MAPS_ANDROID_API_KEY`).
- **El conductor reporta el pago de su deuda** (ADR-046): en Mis cobros ve las cuentas de VTP,
  transfiere y reporta el monto y la operación; finanzas lo confirma o rechaza en Liquidaciones y
  el conductor recibe el aviso.
- **Comisión y pagos semanales de independientes** (ADR-045): finanzas fija la comisión de VTP por
  viaje (una subida rige a los 30 días y se avisa a los conductores); en los viajes en efectivo
  queda como deuda y en los pagados con paquete se descuenta. Cada lunes se crean los pagos a la
  cuenta de Mis cobros de cada conductor (desde US$ 5 / Bs. 200), que finanzas marca como enviados
  con su referencia; con más de US$ 20 / Bs. 800 de deuda el conductor no se conecta hasta pagarla.
  Nueva variable `PAYOUT_PROVIDER`. Cuarta parte de la tercera etapa.
- **Calidad de los conductores** (ADR-044): el conductor ve su calificación promedio (últimos 30
  viajes calificados, a partir de 10). Por debajo de 4,3 recibe un aviso; por debajo de 4,0 un
  independiente queda suspendido y desconectado hasta que VTP revisa su caso (**Independientes →
  Suspendidos por calificación**), y en las demás líneas se avisa a sus dueños. Tercera parte de la
  tercera etapa.
- **Compartir el viaje y Emergencia** (ADR-043): en la app de pasajeros, **Compartir mi viaje**
  manda un enlace de solo lectura con la placa, el conductor, el recorrido y dónde va; durante el
  viaje, pasajeros y conductores tienen **Emergencia**, que llama al 911 y avisa al equipo de VTP
  (portal: **Emergencias**, permiso nuevo `safety.manage` para administradores y soporte). El
  enlace de seguimiento de WhatsApp también muestra dónde está el conductor. Segunda parte de la
  tercera etapa.
- **Documentos al día** (ADR-042): 30 días antes de que venzan la licencia, el certificado médico
  o la póliza RCV de un conductor independiente, y al vencer, le llega un aviso; los renueva desde
  **Ver mi solicitud** y VTP revisa la copia nueva en **Revisiones → Documentos renovados**. Con la
  licencia o el certificado vencidos queda desconectado hasta que se apruebe la copia nueva. Las
  empresas y líneas también reciben el aviso de los documentos de sus vehículos. Primera parte de
  la tercera etapa.
- **Primero los conductores cercanos** (ADR-041): en línea, la app de transportistas comparte la
  ubicación del conductor (solo la última, se borra al desconectarse). Cada pedido para ahora llega
  primero a los conductores a menos de 5 km de la recogida y, si nadie lo toma en 45 segundos, a
  todos; el tablero muestra a cuántos km está cada pedido. El pasajero ve a su conductor venir, con
  la distancia, la llegada estimada y un enlace al mapa (también en el enlace de seguimiento de
  WhatsApp). Segunda etapa del plan «al estilo de las apps de viajes».
- **Conductores en línea o desconectados** (ADR-040): los conductores de taxi y moto tocan
  **Conectarme** en la app; solo los conectados ven, toman y reciben avisos de las solicitudes, y se
  desconectan solos tras 10 minutos sin abrir la app. El despachador de la línea ve quién está en
  línea. Primera etapa del plan «al estilo de las apps de viajes».
- **Conductores independientes** (ADR-039): los taxistas y mototaxistas sin línea trabajan en
  una línea operada por la plataforma (Administración → Independientes). Envían su KYC con su
  propio vehículo, entran solos al aprobarse y solo usan su vehículo; la plataforma maneja la
  línea desde el portal (tarifas, despacho, liquidación). Pensado para migrar más adelante a un
  perfil de conductor independiente propio. El demo trae la línea VTP Mototaxis y un mototaxista
  independiente (`independiente@vtp.test`).
- **Roles nuevos.** En la plataforma: **Finanzas** (pagos, liquidaciones, reembolsos,
  facturación y métricas, sin aprobar nada) y **Soporte** (buscar reservas, taxis por WhatsApp y
  ver las colas, sin cédulas, documentos ni dinero). Cada rol de plataforma tiene ahora una lista de
  permisos y la administración web muestra solo sus secciones. En las empresas: **Contador**
  (finanzas y reportes de ventas, sin operar) y **Supervisor** (despacho, validar boletos y
  ocupación, sin dinero), y el permiso `reports.view` para ver la ocupación sin ver dinero. Los
  datos de ejemplo traen una cuenta de cada uno.
- **Demo con todos los niveles de acceso**: los datos de ejemplo traen una cuenta por cada rol de
  plataforma y de empresa (también terminal, conductores de taxi y moto y un aspirante con su KYC
  enviado), y "Ver las cuentas de ejemplo" las agrupa por nivel con lo que puede hacer cada una.
  Una base con los ejemplos anteriores solo recibe lo que falta.
- **Datos de ejemplo completos** (`pnpm seed:demo`, menú "Cargar datos de ejemplo"): además
  del suburbano, dos empresas interurbanas con su personal (despacho, taquilla, conductor,
  inspectora), buses, rutas con paradas intermedias y salidas diarias, boletos pagados, apartados,
  un Pago Móvil y un reembolso, despacho con bus y conductor, ventas en efectivo, viajes en moto y
  taxi, un paquete comprado y una empresa esperando aprobación. El menú suma "Datos de ejemplo
  frescos" (borra y recarga con fechas nuevas) y "Ver las cuentas de ejemplo".
- **WhatsApp automático** (ADR-038, apagado por defecto): con la API en la nube de Meta el número
  responde solo al menú, pide taxis y motos por tramo paso a paso con el precio antes de pedir,
  avisa cuando un conductor toma el viaje (placa y precio), pide la calificación al terminar y
  pasa el chat a una persona para pagos y paquetes. Solo escribe dentro de las 24 horas
  siguientes al último mensaje de la persona y sin plantillas, para no tener costo. Webhook con
  firma de Meta; guía de configuración en `docs/guides/whatsapp-automatico.md`.
- **Taxis y motos por WhatsApp** (ADR-037): el personal pide el viaje por el cliente en
  **Administración → Taxis por WhatsApp** (por tramo con la tarifa fija de la línea, o desde o hacia
  un terminal), le manda con un toque el mensaje de cada paso y un enlace (`/taxi/<token>`, sin
  cuenta, vence a los 7 días) para seguirlo, cancelarlo y calificarlo. Los pasajeros también
  califican sus viajes de taxi y moto en la app, y la línea ve las calificaciones. Menú y
  respuestas rápidas de WhatsApp actualizados; Política de Privacidad 2026-11-14.
- **Menú local más completo**: «Empezar (todo en uno)» prepara, carga ejemplos, arranca la API y
  la web y abre el navegador; «Actualizar» trae los cambios, reinstala solo si cambió el lockfile y
  migra; «Detener la base de datos»; opciones agrupadas por sección. Con **fnm** instalado usa su
  Node 24 en vez de descargar otro (reemplaza la propuesta de #85).
- **El menú local instala lo que falta**: `menu.cmd` (Windows) y `menu.sh` (macOS/Linux) lo
  abren e instalan Node si no hay; con otra versión de Node, el menú descarga Node 24 solo para el
  proyecto en `.tools/` (con suma SHA-256) y activa pnpm sobre él; ofrece instalar Docker y lo
  abre si está apagado.
- **Menú local** (`pnpm menu` o `node infrastructure/scripts/menu.mjs`): revisa Node, pnpm y
  Docker, prepara todo, arranca los servidores, carga **datos de ejemplo del suburbano**
  (`pnpm seed:suburban`), da el rol de administrador, verifica y repara; con reintentos y mensajes
  que dicen cómo arreglar cada problema.
- **Reembolsos suburbanos**: las rutas urbanas o suburbanas de todas las empresas devuelven 100 %
  con 24 h o más, 75 % con 2 h, 50 % con 30 min y nada en los últimos 30 minutos (sobre la tarifa;
  el cargo por servicio no se devuelve). El administrador los edita en Liquidaciones; las rutas
  interurbanas no cambian.
- **Tipo de vehículo** (bus, carro o moto) en cada ruta y cada vehículo: cada tipo tiene sus
  propias tarifas; la búsqueda se filtra por tipo en la web y la app de pasajeros, con pestañas
  solo para los tipos presentes; el despacho solo asigna vehículos del tipo de la ruta
  (`VEHICLE_MODE_MISMATCH`).
- **Líneas de mototaxis** (`moto_line`): organización con los roles de una línea de taxis que solo
  publica rutas urbanas o suburbanas de moto (`SERVICE_NOT_ALLOWED`); cada salida lleva un
  pasajero y no usa mapa de puestos (`MOTORCYCLE_ONE_PASSENGER`).
- **Paquetes de viajes** (ADR-035): la plataforma vende viajes de un tramo de una zona, en un tipo
  de vehículo, que vencen (60 días por defecto) y no se devuelven. Pagan reservas de rutas
  suburbanas (también boletos abiertos) de empresas habilitadas, sin cargo por servicio: hasta 4
  reservas futuras por paquete y una por salida; la empresa (o el conductor) gana su tarifa, hasta
  un tope por viaje opcional. Se cobran con tasas de la plataforma de menos de 24 h; máximo 2
  paquetes esperando pago; aviso 3 días antes de vencer. Catálogo en `/admin/trip-packs`, compra
  en la app, reportes y métricas.
- **Taxi o moto por tramo** (ADR-035): entre dos paradas de una zona activa, ahora o para una
  hora, a la tarifa fija que publica cada línea; se paga al conductor o con un paquete (con
  código de recogida). Las líneas de mototaxis tienen su tablero en el portal y en la app de
  conductores.
- **Tasa por cancelar tarde** un taxi o una moto ya tomados (ADR-036): gratis 3 minutos, hasta 30
  minutos antes de uno programado o si el conductor no llega en 20 minutos; si no, el 50 % de la
  tarifa, pagado en efectivo en el siguiente viaje, completo para la línea que salió. El
  conductor puede terminar «sin cobrar la tasa». Los viajes abandonados se cierran solos.
- Textos legales del suburbano (versión 2026-11-13: los usuarios aceptan de nuevo). Siguen siendo
  borradores para revisión de un abogado.
- **Comprar sin registrarse** (ADR-034): en la app de pasajeros, "Continuar sin crear cuenta"
  guarda una cuenta de invitado en el teléfono con sus viajes y boletos. "Crear mi cuenta" la
  convierte en cuenta normal sin perder nada, e iniciar sesión en una cuenta existente le pasa los
  viajes. Teléfono o WhatsApp de contacto opcional al reservar (lo ve el soporte). Términos y
  Privacidad actualizados (versión 2026-11-12: los usuarios aceptan de nuevo).
- **Atención por WhatsApp**: búsqueda de reservas por código para el personal
  (`/admin/bookings`, auditada, con el contacto del cliente y enlace para escribirle), página
  `/es/app` con un enlace fijo de descarga de la app (`ANDROID_APP_URL`) y la
  [guía de atención](docs/guides/whatsapp-soporte.md) con mensaje de bienvenida, ausencia y
  respuestas rápidas listas para copiar.
- **Botón "Escríbenos por WhatsApp"** en la web (pie de página), la app de pasajeros (Mi cuenta y
  cada reserva, con el código ya escrito) y la app de transportistas. El número sale de
  `SUPPORT_WHATSAPP` en la API (`GET /api/v1/support`): se cambia sin publicar las apps y, vacío,
  oculta el botón. Solo abre un chat; no automatiza nada.
- **Ventas en efectivo** (ADR-033): el conductor anota en la app de transportistas cuántos
  pasajeros le pagaron en efectivo por ruta y tramo; el monto sale de la tarifa publicada. Puede
  anular un registro equivocado el mismo día. El reporte de ventas del portal (y su CSV) lo muestra
  aparte: no lleva comisión ni se liquida.
- **Servicio urbano y suburbano por frecuencia** (ADR-032): un horario puede salir cada N
  minutos hasta una última salida. Se vende un **boleto abierto** para el día, sin elegir puesto,
  válido en cualquier unidad de la ruta. Los conductores ahora pueden validar boletos y, si la ruta
  les paga, cobra quien valida. Portal (campos de frecuencia), búsqueda web y app de pasajeros en
  tres idiomas.
- **Factura a otro nombre y número de factura en la app de pasajeros**: en la reserva el pasajero
  puede pedir la factura del cargo por servicio a otro nombre o RIF hasta que se emita, y ve su
  número, número de control y fecha una vez emitida.
- **Facturación de la tarifa por servicio** (ADR-031): cada pago crea un borrador de factura
  (IVA incluido) que el personal emite en el portal del SENIAT y anota en `/admin/fiscal`; montos
  en bolívares con la tasa BCV del día. Notas de crédito y factura a la empresa cuando cancela una
  salida. Libros de ventas y compras por mes con descarga CSV. Tipo de contribuyente (ordinario o
  formal) configurable y `INVOICE_ISSUER` preparado para una imprenta digital autorizada.
- **Despliegue listo para usar** (rescatado del borrador #54): imágenes publicadas en GHCR tras
  cada CI verde en `main` (se activa con la variable `VTP_API_DOMAIN`), `deploy.sh`, y la API con
  un rol de base de datos de mínimos privilegios (`vtp_app`) separado del dueño que migra. Prueba
  de dos confirmaciones simultáneas del mismo pago.
- **Varias ciudades: zonas operativas** (ADR-028). Cada ciudad o región se crea en
  `/admin/zones` y se activa, se marca como próxima o se pausa con un clic; solo las zonas activas
  venden pasajes y taxis. Cada zona puede tener su comisión y su moneda, y las paradas nuevas
  entran solas en su zona por la ubicación. Nuevo `GET /stops/nearby` para «paradas cerca de mí».
- **Copias de seguridad cifradas** con `infrastructure/backup/backup.sh` (base de datos y
  documentos KYC, 7 diarias, 4 semanales, 6 mensuales, copia opcional a otro proveedor) y
  `restore-check.sh` para probar la restauración ([guía](docs/deployment/backups.md)).
- **Pruebas del flujo de compra en el navegador**: búsqueda con precio y puestos libres, y la
  reserva pagada en la lista de pasajeros de la empresa.
- **Cabeceras de seguridad en la web** (contra _clickjacking_) y
  [revisión de seguridad](docs/deployment/security-review.md).

### Corregido

- **Seguridad: empresas no activas ya no operan.** Una organización en revisión, suspendida o
  rechazada podía despachar, vender, validar boletos, conducir y registrar ventas en efectivo; solo
  publicar rutas estaba bloqueado. Ahora todo eso responde `ORGANIZATION_NOT_ACTIVE` y conserva la
  lectura.
- **Seguridad: solo un dueño gestiona administradores.** Un administrador de empresa podía nombrar
  administradores o quitar a los otros; ahora solo gestiona al personal operativo.
- **Portal por permiso:** abrir por URL una sección que el rol no permite (liquidación, cobros,
  despacho, viajes, nueva ruta o mapa) devolvía una página de error; ahora vuelve al panel de la
  empresa con un aviso. Portal y administración tienen página de error en español, y "Paquetes" de
  administración es solo para administradores de la plataforma.
- **Límites por IP con la web en producción:** la web llama a la API desde su servidor, así que
  todos sus visitantes contaban como una sola IP. Entrar y renovar la sesión compartían un límite
  de 10 por minuto para toda la web, y al pasarlo se cerraban sesiones. Ahora la web pasa la IP y
  el navegador del visitante (`WEB_TRUST_PROXY_HOPS=1` detrás de Caddy).
- **Taxis por WhatsApp:** el mismo teléfono reutiliza su pasajero invitado en vez de crear uno en
  cada pedido. Conserva su historial, tiene un viaje abierto a la vez y paga las tasas por
  cancelar tarde que deba (ADR-036).
- **Seguridad: permisos de organización a nivel de controlador.** El guardia solo leía el permiso
  de cada ruta y no el del controlador: cualquier miembro de una empresa (conductor, despachador,
  taquillero, inspector) podía ver sus **liquidaciones, movimientos y pagos** y usar las **ventas
  en efectivo**. Ahora vale el permiso del controlador cuando la ruta no fija otro.
- **Seguridad: el panel de administración ya no se envía a quien no es personal de la
  plataforma.** La cabecera y el menú de `/admin` se dibujaban para cualquier sesión antes de la
  redirección a `/portal` (los datos nunca salieron: la API los rechaza). Ahora no se envía nada
  hasta comprobar el rol, y el perfil guardado en el navegador se separa por sesión, así que otra
  cuenta en el mismo navegador no hereda el rol de la anterior.
- Despacho: un viaje que el conductor marcó como llegado seguía ocupando el vehículo y al
  conductor hasta la llegada planificada; ahora quedan libres desde la llegada real.
- La API no arrancaba con el `apps/api/.env` recién creado por `pnpm env:init` (`MAIL_DELIVERY=`,
  `PUSH_DELIVERY=` y `PAYMENT_PROVIDER=` vacíos): un valor vacío ahora vale como no definido.
- Los formularios de inicio de sesión y de registro conservan lo escrito tras un error.
- Caddy permitía solo 1 MB por petición a la API: los documentos KYC no se podrían subir.
- `nodemailer` actualizado a 10.3.1 (avisos de seguridad).

- **Pruebas en el navegador en la CI.** Playwright prueba en Chromium (escritorio y teléfono) la
  portada, las páginas legales y el registro e inicio de sesión contra la API y la web reales.
- **Purga diaria de datos vencidos.** La API borra o anonimiza lo que superó su plazo de
  conservación (códigos, avisos, auditoría, sesiones muertas, datos de pasajeros y taxis antiguos,
  expedientes KYC rechazados o de cuentas borradas), según
  [conservación y borrado](docs/legal/conservacion-y-borrado.md).
- **Alertas de errores por correo** (`ALERT_EMAIL`, con límite de envíos) y guía de
  [monitoreo gratuito](docs/deployment/monitoring.md).
- **Mensajes de error claros en todas partes.** Los rechazos de cuentas, organizaciones,
  invitaciones, solicitudes KYC, paradas, rutas y mapas de puestos llevan ahora un `reason`
  estable con su texto en español, inglés y portugués (las apps ya no muestran el mensaje en
  inglés de la API).
- **Póliza RCV vencida bloquea la asignación.** En Despacho no se puede asignar un vehículo cuya
  póliza RCV esté vencida el día de la salida (`409 VEHICLE_INSURANCE_EXPIRED`); los demás
  documentos solo avisan.
- **Documentos legales, aceptación y borrar la cuenta.** Borradores de Términos y Condiciones,
  Política de Privacidad (con sección LGPD), Cancelación y Reembolsos, Condiciones para Empresas y
  Cookies en `docs/legal` (pendientes de revisión de un abogado), publicados en
  `/{idioma}/legal/…` con enlaces en el pie del sitio y en las apps. Aceptación obligatoria al
  registrarse (versión y fecha guardadas, `POST /me/terms` para nuevas versiones) y **Borrar mi
  cuenta** en el portal y en las dos apps (`DELETE /me`). Migraciones `0020` y `0021`.
- **La empresa cancela una salida.** En **Despacho**, con un motivo: se cancelan sus reservas, las
  pagadas se reembolsan completas (la plataforma conserva su comisión), cada pasajero recibe un
  aviso y la salida deja de venderse (`POST /organizations/:id/dispatch/cancel`). Migración `0019`.
- **Recuperar la contraseña.** «¿Olvidaste tu contraseña?» en la web y en las apps: un código al
  correo para elegir una nueva, que cierra las demás sesiones (`POST /auth/password/forgot` y
  `/reset`; no revela si un correo está registrado). Migración `0018`.
- **Cobro por empresa (ADR-027).** Un administrador elige, por empresa, si los pagos los recibe la
  plataforma (por defecto) o la empresa en sus propias cuentas. En ese caso la empresa carga sus
  cuentas, verifica los pagos y hace sus reembolsos en **Cobros** del portal (nuevo permiso
  `finance.manage`), y su saldo muestra la comisión que le debe a la plataforma, que se registra
  como un pago «de la empresa a la plataforma». Migración `0017`.
- **Pagos verificados a mano (ADR-027).** Con `PAYMENT_PROVIDER=manual` (nuevo valor por defecto
  en producción) el pasajero ve las cuentas de cobro de la plataforma, paga y escribe el número de
  operación; un administrador confirma o rechaza en **Pagos** del panel, donde también carga las
  cuentas. Los puestos quedan apartados hasta 6 horas mientras se verifica. Migración `0016`.
- **Avisos de revisiones e invitaciones.** Push y correo cuando la plataforma revisa una empresa o
  una solicitud KYC, cuando la empresa suma (o no) a un solicitante, y cuando alguien recibe una
  invitación (por correo aunque todavía no tenga cuenta). Migración `0015`.
- **Política de cancelación antes de pagar.** La reserva muestra en la app de pasajeros los
  tramos de reembolso de la empresa mientras está apartada y después de pagada (`refundPolicy` en
  la reserva).
- **Salida y llegada de cada viaje.** El conductor marca en su app la salida (desde 2 horas
  antes) y la llegada; la empresa lo ve en el despacho y en la lista de viajes, y desde la salida
  los pasajeros ya no pueden cancelar.
- **Documentos de los vehículos.** Certificado de circulación, póliza RCV y permiso de transporte
  con su número y vencimiento, en **Vehículos**; los vencidos o por vencer (30 días) se marcan en
  el portal y en el tablero de despacho.
- **Reportes y métricas.** Las empresas de autobuses ven en **Reportes** sus ventas (vendido,
  comisión, lo que ganan, cancelaciones y devoluciones) por ruta y por día, y la ocupación de cada
  salida (capacidad, vendidos, abordaron), para un rango de días, y los descargan en CSV. Los
  administradores de la plataforma tienen **Métricas**: ventas y comisión, reembolsos, usuarios
  nuevos, organizaciones activas y taxis. Ver
  [docs/architecture/reports.md](docs/architecture/reports.md).
- **Notificaciones por push y correo** (ADR-026). El pasajero recibe un push y un correo cuando se
  confirma su pago, cuando cancela un viaje pagado y cuando se le devuelve el dinero, y un
  recordatorio 3 horas antes de abordar. El conductor recibe un push cuando le asignan un viaje y
  cuando hay una solicitud de taxi en su terminal; el pasajero, cuando un taxi la acepta. Textos
  en español, inglés y portugués. Los códigos de acceso se pueden enviar por correo
  (`OTP_DELIVERY=email`). Correo por cualquier SMTP (`MAIL_DELIVERY`, `SMTP_*`; Mailpit en
  desarrollo con `pnpm infra:up:mail`) y push por el servicio de Expo (`PUSH_DELIVERY`). Las apps
  registran el teléfono al iniciar sesión; hace falta el proyecto de EAS para el push. Ver
  [docs/architecture/notifications.md](docs/architecture/notifications.md).
- **Cancelar un viaje pagado, con política de reembolso editable** (ADR-025). El pasajero ve en la
  app cuánto se le devuelve antes de cancelar; al cancelar se libera el puesto y el reembolso entra
  en la cola de la administración. La política general empieza en 8 % de comisión y reembolso del
  100 % hasta 48 h antes y del 50 % hasta 2 h antes; los administradores la editan en
  **Liquidaciones**, en general y por empresa. La plataforma conserva su comisión: el reembolso se
  descuenta de lo ganado por la empresa. No se puede cancelar después de abordar o de la salida.
  `PLATFORM_COMMISSION_PERCENT` ya no existe: la comisión se edita en la web.
- **Liquidaciones y reembolsos** (ADR-024). Cada reserva pagada anota lo que gana la empresa
  (tarifa menos comisión), en la moneda de la tarifa y en la misma transacción que la confirma.
  La comisión tiene un valor por defecto (`PLATFORM_COMMISSION_PERCENT`, 0 % hasta que se decida)
  y un administrador puede fijar otra por empresa; las reservas ya pagadas conservan la suya. Las
  empresas ven su saldo, sus reservas pagadas por mes y los pagos recibidos en el portal
  (permiso nuevo `finance.view`, dueño y administrador). Los administradores de la plataforma
  registran los pagos a las empresas (nunca más que el saldo; un error se anula) y atienden la
  cola de pagos por reembolsar, que pasan al estado nuevo `refunded` y el pasajero ve en la app.
  Los revisores de la plataforma no tocan el dinero. Ver
  [docs/architecture/settlements.md](docs/architecture/settlements.md).
- **Inglés y portugués de Brasil para el pasajero.** La web pública (`/es`, `/en`, `/pt-br`) y toda
  la app de pasajeros, incluidos el inicio de sesión, los estados, los métodos de pago y los
  mensajes de error, ahora también están en inglés y en portugués de Brasil. El idioma se toma del
  navegador o del teléfono y se puede cambiar con un selector; la elección se recuerda. `/` y
  `/buscar` redirigen al idioma del visitante. El portal y la app de transportistas siguen en
  español. Ver [docs/architecture/i18n.md](docs/architecture/i18n.md).
- **Taxis desde y hacia los terminales.** Los pasajeros piden un taxi en la app (terminal,
  sentido, dirección); las líneas de taxi que operan en ese terminal ven la solicitud, y la
  primera que la toma (un conductor desde su app o un despachador desde el portal) fija el
  vehículo y la tarifa. El pasajero ve la placa, el conductor y la tarifa; el conductor marca
  pasajero a bordo y viaje terminado. La base de datos garantiza un taxi abierto por pasajero y
  un viaje activo por conductor y por vehículo. Por ahora el pago es directo al conductor. Ver
  [docs/architecture/taxis.md](docs/architecture/taxis.md).
- **Vehículos y despacho.** Las empresas registran sus vehículos (placa, nombre interno, mapa de
  puestos) y asignan un vehículo y un conductor a cada salida desde el tablero de despacho del
  portal, que muestra todas las salidas del día, tengan reservas o no. La API impide que un
  vehículo o un conductor esté en dos viajes a la vez y que un vehículo vaya en una salida vendida
  con otro mapa de puestos. Los conductores ven sus viajes y quién viaja en la app de
  transportistas (sin los documentos de los pasajeros). Ver
  [docs/architecture/dispatch.md](docs/architecture/dispatch.md).
- **CI en un runner propio** (ADR-022): un workflow de GitHub Actions que corre los trabajos de
  CircleCI en un runner instalado en la computadora del mantenedor (Windows + WSL 2), sin costo.
  Instalación en [docs/development/self-hosted-runner.md](docs/development/self-hosted-runner.md).
- `CHANGELOG.md` y la [hoja de ruta](docs/roadmap.md).
- **Correr la plataforma en Docker** ([docker.md](docs/development/docker.md)): `pnpm stack:api`
  (híbrido: base de datos y API en Docker, frontends en tu computadora) y `pnpm stack:app` (base
  de datos, API y web con las imágenes de producción y ajustes de desarrollo). Las migraciones se
  aplican solas.
- [Guía para probar en Android](docs/development/android-testing.md): Expo Go, emulador y APK.
- Toda la documentación, en español.

### Cambiado

- **Documentación al día** con liquidaciones, cancelaciones con reembolso y notificaciones: README,
  arquitectura, autenticación (códigos por correo), apps móviles (push), portal, organizaciones,
  idiomas, Docker y Mailpit (`VTP_MAIL_DELIVERY`), instalación local, Android (proyecto de EAS),
  preparación del VPS (SMTP y push), seguridad y hoja de ruta.
- **Documentos nuevos**: índice de la documentación (`docs/README.md`), guías de uso para
  pasajeros, empresas, conductores e inspectores y administración (`docs/guides/`), modelo de
  datos, guía de pruebas y glosario.
- **El repositorio es público y la CI corre en GitHub Actions** (`.github/workflows/ci.yml`), en
  las máquinas de GitHub y sin costo (ADR-023). El runner propio queda solo para lanzarlo a mano.
- La web pública cambió de dirección: `/es` y `/es/buscar` (las anteriores, `/` y `/buscar`,
  redirigen). Los textos que decían que la compra de boletos "llegará pronto" ya no lo dicen.
- Los viajes y la lista de pasajeros del portal muestran el vehículo y el conductor asignados.
- Los teléfonos se muestran en formato venezolano (`0414-1234567`) en el portal y las apps.
- Las respuestas de error de la API pueden traer un **`reason`** estable (por ejemplo
  `SEAT_TAKEN`, `DRIVER_BUSY`, `TAXI_RIDE_TAKEN`) además del `code`; es un campo nuevo y opcional,
  así que los clientes existentes siguen funcionando. Reservas, pagos, vehículos, despacho y taxis
  ya lo envían, y el portal y las apps lo muestran en español: varios rechazos que las apps
  móviles mostraban en inglés ahora salen en español.
- La hora de Venezuela se calcula en un solo lugar (`toNetworkIso`, `networkClock` en
  `@vtp/shared-types`); los roles que conducen (`rolesWith`) y la normalización de placas se
  comparten. Las placas de las solicitudes KYC ahora también aceptan puntos (`AB.123.CD`).
- La [hoja de ruta](docs/roadmap.md) lista todas las decisiones pendientes con una recomendación,
  los valores por defecto para confirmar y los riesgos y la deuda técnica conocidos.

### Corregido

- **El código por SMS/WhatsApp/correo no se podía enviar en la web** (formularios de inicio de sesión y de recuperar contraseña): la casilla pedía mínimo 8 caracteres para un código de 6, y el navegador bloqueaba el envío.
- **Los invitados ya no abren el portal ni el panel**: el checkout web deja una sesión de invitado en las mismas cookies del inicio de sesión; ahora `/portal` y `/admin` mandan a `/login` a quien no tiene una cuenta.
- La imagen de la API ya no falla al arrancar con `NODE_ENV=development`: el formateador bonito de
  logs solo se usa si está instalado.

## 2026-10-27

### Agregado

- **Escáner de boletos en la app de transportistas** (#29). Inspectores, administradores y dueños
  escanean el QR del pasajero con la cámara, o escriben el código de reserva y el puesto, y ven al
  instante si puede abordar. El primer escaneo válido marca el abordaje; un QR reutilizado muestra
  cuándo se usó. La validación de boletos ahora informa `not_paid` y `other_departure` con los
  datos del pasajero, en lugar de un error.
- **Pagos y boletos QR** (#23, paso 3 del ADR-018). Las empresas fijan sus tasas de cambio
  (bolívares y reales por dólar). Los pasajeros pagan una reserva apartada por pago móvil,
  transferencia bancaria, PIX o USDT, con el monto convertido y congelado, y reciben un boleto QR
  por puesto cuando se confirma el pago. Un proveedor simulado mueve el flujo hasta que se
  contraten proveedores reales; la configuración de producción lo rechaza. Los pagos tardíos o con
  monto incorrecto quedan marcados para reembolso.
- **Reservas de puestos** (#20, paso 2 del ADR-018). Los pasajeros eligen puestos en el mapa del
  bus y los apartan por 15 minutos (`BOOKING_HOLD_MINUTES`); ningún puesto se puede vender dos
  veces, ni siquiera con solicitudes simultáneas. "Mis viajes" en la app de pasajeros. Las empresas
  ven los viajes por fecha y la lista de pasajeros para el abordaje. La búsqueda muestra los
  puestos libres.
- Migraciones `0006_bookings` y `0007_payments_and_tickets`.
- Configuración nueva: `BOOKING_HOLD_MINUTES`, `PAYMENT_PROVIDER`.

### Cambiado

- **La CI pasó de GitHub Actions a CircleCI** (#20, ADR-019): calidad, pruebas e2e de la API con
  PostGIS, bundles móviles e imágenes Docker.
- Dependabot ya no propone versiones mayores de `@types/node`: los tipos siguen al runtime de
  Node 24 (#28).
- Actualizaciones de dependencias: grupo Next.js (#16), parches del SDK 58 de Expo (#15),
  herramientas de desarrollo (#26), parches de runtime (#27).

## 2026-10-19

### Agregado

- **Mapas de puestos** (#14): las empresas dibujan la distribución de cada tipo de vehículo
  (plantillas, uno o dos pisos) en el portal; los horarios toman su capacidad del mapa.
- **Búsqueda de viajes** (#13) en la web (`/buscar`) y en la app de pasajeros: origen, destino y
  fecha, con horas, duración, empresa, clase y tarifa. Funciona sin cuenta.
- **Red de transporte** (#12): catálogo de paradas (terminales y paradas, PostGIS) administrado
  por la plataforma; rutas con paradas ordenadas, tarifas por par de paradas y horarios semanales
  publicados por cada empresa de autobuses o línea de taxis; búsqueda pública de salidas.

## 2026-10-18

### Agregado

- **Inicio de sesión móvil** (#11) en las dos apps, compartido mediante `@vtp/mobile-core`, con
  los tokens en el llavero del dispositivo; solicitud KYC con carga de documentos en la app de
  transportistas.
- **Portal web y panel de administración** (#10): inicio de sesión, portal de la organización
  (equipo, invitaciones, solicitantes), revisión de organizaciones y solicitudes KYC por la
  plataforma.
- **Solicitudes de conductores y personal con documentos KYC** (#9): solicitudes, carga de
  documentos con verificación del tipo por contenido, revisión de la plataforma, aceptación de la
  organización.
- **Organizaciones** (#7): empresas de autobuses, líneas de taxis y terminales; roles (dueño,
  administrador, despachador, taquillero, conductor, inspector) con una matriz de permisos,
  invitaciones ligadas a contactos verificados, revisión de la plataforma.
- **Identidad** (#6): cuentas con correo + contraseña o códigos de un solo uso (SMS, WhatsApp,
  correo), tokens de renovación rotativos, registro de auditoría.

### Cambiado

- Actualización de acciones de CI y de la imagen de Redis (#8).

## 2026-10-17

### Agregado

- **Base del proyecto** (#1): monorepo con pnpm + Turborepo con la web en Next.js, dos apps Expo,
  la API NestJS (OpenAPI), contratos compartidos, PostgreSQL 18 + PostGIS 3.6 en Docker Compose,
  lint, formato, pruebas, imágenes de producción y documentación.
