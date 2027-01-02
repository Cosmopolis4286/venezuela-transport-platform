# Manual de administración de la plataforma

Para el personal de VTP. El panel está en `/admin` de la web y en español. En la cabecera, junto a la campana, el menú de tu cuenta (tu nombre, arriba a la derecha) trae atajos a **Seguridad** (con un aviso si aún no activas los dos pasos), **Mis avisos** y **Ayuda**, y el selector de **tema**: **Claro**, **Oscuro** o **Sistema** (igual que tu dispositivo, y cambia solo si el dispositivo cambia); se guarda en ese navegador y por defecto es claro. El menú se maneja con el teclado: flechas, Inicio, Fin y Esc. El portal de las empresas lo trae igual. Hay dos roles
([organizaciones](../architecture/organizations.md#personal-de-la-plataforma)):

- **Revisión**: aprueba organizaciones y solicitudes KYC (con sus documentos), mantiene el
  catálogo de paradas, busca reservas y pide taxis por WhatsApp.
- **Finanzas**: el dinero (pagos por revisar, cuentas de cobro y tasas, liquidaciones y pagos a
  las empresas, reembolsos, facturación) y las métricas; ve las colas pero no aprueba nada.
- **Soporte**: atiende a los pasajeros (buscar reservas, taxis por WhatsApp) y ve las colas de
  empresas y KYC sin cédulas ni documentos; no aprueba ni toca dinero.
- **Administración**: todo lo anterior, más las zonas y los paquetes de viajes.

El menú tiene **Resumen** y varios grupos; al entrar a un grupo se abre su lista (solo uno a la vez) y la página actual queda marcada:

- **Operación**: Buscar reserva, Incidencias de pasajeros, Emergencias, Taxis por WhatsApp, Escáner, Incidencias offline.
- **Red y tarifas**: Terminales y paradas, Zonas, Carga masiva, Transporte fluvial, Tarifas oficiales, Tarifas bajas, Paquetes de viajes, Invitaciones.
- **Dinero**: Pagos, Reembolsos, Liquidaciones, Adelantos, Facturación, Historial de cambios.
- **Cuentas y accesos**: Usuarios, Entrega de avisos, Roles y permisos.
- **Transportistas**: Independientes, Niveles de conductores, Conductores sin correo, Excepciones de documentos, Pólizas RCV.
- **Comunidad**: Reseñas, Estado de las vías.
- **Sitio web**: Página de inicio y menú, Turismo, Destinos, Centro de ayuda.
- **Métricas**: Métricas, Metas.

Trucos del menú: escribe en **Buscar en el menú** (o pulsa `/`) para llegar a una pantalla sin abrir los grupos; no hace falta poner tildes. Un número naranja junto a **Resumen**, **Reembolsos**, **Emergencias**, **Incidencias de pasajeros**, **Solicitudes de soporte** o **Estado de las vías** o **Localidades propuestas** dice cuántas cosas esperan una decisión. El botón **Contraer el menú** (abajo) lo deja solo con íconos; al tocar un ícono se abre la lista de ese grupo, y el navegador recuerda tu elección.

Cada rol ve en el menú solo sus secciones (un grupo sin pantallas para su rol no aparece); si abre otra por su dirección, vuelve al inicio con un
aviso (la API lo rechaza igual). Los roles se otorgan desde el servidor, nunca desde la web:
`pnpm platform:grant --email persona@ejemplo.com --role admin` (o `reviewer`, `finance`,
`support`, `none`).

## Tu verificación en dos pasos (todo el personal)

Si tu cuenta da acceso a la administración y no tiene verificación en dos pasos, arriba aparece un aviso con el enlace **Actívala ahora** (Mi cuenta → Seguridad).

Los administradores deciden si es obligatoria en **Cuentas y accesos → Roles y permisos → Verificación en dos pasos del personal** (**Exigir a todo el personal** / **Dejar de exigir**). Viene apagada, para el piloto. Para exigirla, tu propia cuenta debe tenerla activa. Una vez exigida, quien del personal no la tenga solo puede activarla (la web lo lleva a una pantalla para eso) antes de seguir usando la administración o las apps. La pantalla muestra cuántas personas del personal ya la tienen.

## Revisiones (`/admin`)

El **Resumen** es la pantalla de inicio y se lee de arriba abajo:

- **Aviso rojo de emergencias**, si hay alguna abierta (rol con permiso de seguridad): atiéndelas primero.
- **Hoy** (roles con métricas): reservas pagadas, ventas por moneda, personas nuevas y taxis pedidos, cada uno comparado con ayer **a la misma hora** (no con el día completo), y las salidas de hoy por estado: por salir, en ruta, llegaron y canceladas.
- **Por decidir**: una tarjeta por cola con cuántos asuntos hay y **cuánto lleva esperando el más antiguo**. Las colas son emergencias, reembolsos, solicitudes KYC, organizaciones, documentos renovados, fotos de conductores, incidencias de pasajeros, soporte y estado de las vías. Una cola que pasa de su límite (24 h en KYC y soporte, 48 h en reembolsos, organizaciones, documentos, fotos e incidencias, 12 h en las vías y al instante en emergencias) sale primero y con la marca **Atrasada**. Cada rol ve solo las colas que puede abrir.
- **Accesos rápidos** a las pantallas que tu rol usa más.
- Debajo, las solicitudes, documentos, fotos y organizaciones para decidir ahí mismo: se muestran las 10 más antiguas de cada cola; al decidir aparecen las siguientes.

Las cifras se actualizan cada pocos segundos (la hora de la última lectura está bajo el título). El número naranja del menú y la campana usan la misma lectura.

- **Organizaciones**: revisa la razón social y el RIF. **Aprobar** las habilita para operar;
  **Rechazar** o **Suspender** exige una nota que el dueño verá.
- **Solicitudes KYC**: abre cada solicitud, descarga y revisa los documentos (cada descarga queda
  registrada), marca cada documento con **Aceptar** o **Rechazar** (al rechazar escribes el motivo ahí mismo; «Aceptar todos» marca todos de una vez) viendo la foto al lado (los PDF se abren en otra pestaña) y decide: aprobar,
  pedir cambios o rechazar. Arriba del formulario, **Señales para la revisión** avisa si el mismo
  archivo se subió como dos documentos o aparece en otra solicitud, si algo vence en menos de 90
  días, si hay rechazos anteriores o el contacto no está verificado: son avisos, la decisión es tuya.
  Para conductores de una **línea de mototaxis**, verifica que la
  licencia sea del grado que permite conducir motos.
- **Documentos renovados** (ADR-042): los conductores aprobados suben una copia nueva de su
  licencia, certificado médico o póliza RCV cuando vence o está por vencer. Ábrela con **Ver
  archivo** (queda registrado), compara la fecha nueva con la actual y **Aprueba** (reemplaza la
  anterior; la póliza pasa también al vehículo) o **Rechaza** con el motivo, que el conductor ve.
  Mientras la licencia o el certificado estén vencidos, el conductor no puede conectarse.
- **Fotos de conductores** (ADR-053): selfies de todos los conductores esperando revisión (las
  empresas también revisan las de los suyos). Aprueba solo una foto real y reconocible de la cara;
  para rechazar indica el motivo, que el conductor ve.

## Conductores sin correo (`/admin/independent-codes`, administradores y revisores)

**Generar código** pide confirmar que comprobaste la cédula en persona.

Para un taxista o mototaxista independiente que no usa correo (ADR-065):

1. Que venga **en persona** con sus documentos originales; comprueba que la cédula es de quien
   está delante.
2. En **Sin correo**, escribe su nombre, cédula y vehículo y toca **Generar código**. Se muestra
   una sola vez: dáselo (8 letras y números; vence a los 7 días; sirve una vez).
3. El conductor lo escribe en **Tengo un código de acceso**, acepta las condiciones y llena su
   solicitud en su teléfono contigo al lado (cédula, licencia, certificado médico, carnet y RCV).
4. La revisas en **Revisiones** como cualquier otra. Si la apruebas, entra a la línea de VTP.

Una cédula o una placa no puede tener dos solicitudes abiertas; si sale «ya tiene una solicitud»,
busca la existente en **Revisiones**. Tras un rechazo el conductor espera 7 días para volver a
enviarla, y con 3 rechazos solo soporte reabre el caso. Si pierde el teléfono, genera un código
nuevo para la misma persona.

## Excepciones de documentos (`/admin/document-exceptions`, solo administradores)

**Guardar reglas** pide confirmar.

Por defecto **todos los documentos son obligatorios**. Aquí decides si el equipo puede dispensar
por un tiempo el certificado médico, el carnet de circulación o la póliza RCV (la cédula y la
licencia nunca) y por cuántos días como máximo (hasta 90). Antes de activar la póliza RCV,
consúltalo con tu abogado y tu aseguradora: un conductor sin póliza deja a un pasajero lesionado
sin cobertura (ADR-072).

Quien revisa una solicitud, en su página, ve **Excepciones de documentos**: elige el documento,
los días y escribe el motivo (después de ver el comprobante del trámite, en persona). La excepción
**no cuenta hasta que el conductor la acepta en su app**. Puedes anularla cuando quieras. Al
vencer el plazo sin el documento, el conductor deja de recibir viajes (y, si era la póliza, su
vehículo también) hasta que suba el documento y lo apruebes. No se prorroga: una por solicitud y
documento.

## Estado de las vías (`/admin/road-reports`, administradores, soporte y revisión)

Arriba ves cuántos reportes están sin verificar, cuántos dicen que ya pasó, cuántos hay activos y cuántos traen foto. Salen primero los que varias personas dicen que ya pasaron, luego los sin verificar, y en cada grupo el más antiguo arriba, con cuánto falta para que venza. Verificar, «Ya se resolvió» y Descartar piden confirmar.

Aquí llegan los reportes de carreteras, puentes, combustible y servicio que envían las personas, y los del río (poca agua, oleaje fuerte, troncos o escombros y embarcadero cerrado). Cada tarjeta muestra qué pasa, dónde, cuántos dicen que sigue y cuántos que ya pasó. **Verificar** lo marca como verificado y reinicia las 48 horas de vida; **Ya se resolvió** lo quita de la lista; **Descartar** pide el motivo. Los que varias personas dicen que ya pasaron salen primero. Un reporte sin verificar se ve en público como «sin verificar» y nunca suspende una ruta: para suspender una salida usa los días sin servicio. Si el reporte indica una ruta, al **verificarlo** se avisa por la app a quienes tienen una reserva confirmada en una salida de esa ruta en las próximas 48 horas; por eso conviene verificar con cuidado. Reportan el personal de VTP, miembros de empresas activas y pasajeros con una reserva confirmada de los últimos 30 días (hasta 3 reportes por 24 horas para pasajeros y 5 para personal y empresas). Cualquier persona con sesión puede confirmar. Los reportes de tarifa irregular, recorrido incompleto o seguridad solo aparecen públicamente después de verificarse. Los operadores reportan desde **Estado de las vías** en su portal y pueden elegir la ruta afectada.

## Reseñas de líneas (`/admin/line-reviews`, administradores y soporte)

Arriba ves cuántas reseñas visibles hay y su promedio, cuántas son de 1 o 2 estrellas y cuántas están ocultas; las vistas **Todas**, **De 1 o 2 estrellas** y **Ocultas** filtran la lista (las 50 más recientes). Ocultar y restaurar piden confirmar.

Lista las reseñas que los pasajeros escriben sobre cada línea (más nuevas primero). Oculta con un
motivo las que tengan insultos, amenazas o datos personales; una reseña oculta no se muestra al
público ni cuenta en el promedio, y se puede **restaurar**. Una crítica dura pero respetuosa se
queda. Cada ocultamiento queda en la auditoría.

## Niveles de conductores (`/admin/driver-levels`, permiso de independientes)

Arriba ves cuántos conductores hay, cuántos tienen pagos atrasados o documentos vencidos y cuántos hay en cada nivel. **Guardar niveles** pide confirmar porque reubica a los conductores de inmediato.

Define la escalera de niveles de los conductores independientes: nombre, viajes, meses, calificación
mínima (y cuántas calificaciones hacen falta) y «para qué sirve». Ordena de menor a mayor; deja el
nombre vacío para quitar un nivel (los conductores se reubican). **Pagos al día**: quien debe a la
plataforma más allá de la prórroga (2 días por defecto) baja al primer nivel hasta pagar; un pago ya
reportado cuenta. **Documentos vigentes** (ADR-308): quien tiene la licencia o el certificado médico
vencido, sin una excepción vigente, también baja al primer nivel hasta renovarlo. **Descuento (puntos)**
por nivel: se resta de la comisión de los independientes en los viajes de ese conductor (por ejemplo,
con comisión de 10 % y descuento de 2, paga 8 %); el primer nivel no da descuento y un nivel más alto
no puede dar menos que el anterior. **Financiamiento**: interruptor apagado por defecto; encendido aparece la marca
«Financiamiento» por nivel y una columna en la lista; apagado, desaparece todo de aquí y de la app
del conductor. Abajo ves a cada independiente con su nivel, cifras, si está atrasado y por qué está retenido (pagos, documentos o pausa por calificaciones). Cada cambio de nivel avisa al conductor.

## Adelantos a conductores (`/admin/advances`, finanzas)

Solo existe si en **Niveles de conductores** encendiste el financiamiento. Cada nivel marcado con
«Financiamiento» tiene un **límite de adelanto** en dólares (0: ninguno) y ahí mismo defines qué
**porcentaje de cada pago semanal** se retiene para devolverlo (50 % por defecto). El conductor de
ese nivel (sin retención por pagos, documentos ni pausa y con su cuenta de cobro registrada) pide un
adelanto hasta ese límite desde su app; solo puede tener uno abierto. Aquí lo ves en cuatro pasos:
**Por revisar** (aprobar o rechazar con motivo), **Por transferir** (transfieres por fuera, anotas la
referencia y marcas «entregado»: desde ahí lo debe), **Por cobrar** (cuánto devolvió y cuánto falta) y
**Últimos cerrados**. Se devuelve solo, con la parte retenida de cada pago semanal (en **Liquidaciones**
el pago pendiente muestra cuánto transferir ya descontado), y si no alcanza, el conductor reporta un
pago y tú lo confirmas o rechazas aquí. Cada paso avisa al conductor y queda en la auditoría. Los
textos legales del financiamiento los debe revisar un abogado antes de encenderlo.

## Cuentas: bloquear y desbloquear (`/admin/accounts`, administradores y soporte)

Para apartar a quien abusa del servicio (pedidos falsos a los conductores, insultos). Busca por
correo, teléfono, nombre o id; un pasajero sin cuenta se encuentra por el teléfono que escribió en
un viaje o por su número de WhatsApp. Verás cuántos pedidos hizo y cuántos nadie respondió. Escribe
el **motivo** y toca **Bloquear cuenta**: se cierran sus sesiones, se retiran sus pedidos que nadie
tomó y no puede volver a pedir ni reservar (en WhatsApp recibe un aviso de que no se le puede
atender). Un viaje ya aceptado sigue su curso. Al **desbloquear**, la persona entra de nuevo. No se
puede bloquear al personal de la plataforma ni a uno mismo. Todo queda en la auditoría.

**Cuentas con señales de abuso (ADR-228).** En Usuarios aparece una lista con las cuentas que apartaron
puestos y los dejaron vencer 6 veces en un día (4 si son invitados), reservaron en efectivo y no
abordaron 2 veces en 90 días, o tuvieron 3 pagos rechazados en una semana. Es un aviso para mirar
la cuenta: la plataforma ya les impide apartar más puestos por unas horas, pero bloquear (con un
motivo) lo decides tú.

**Aviso de muchos invitados.** Si desde una misma red se crean 30 invitados o más en un día, arriba
de la pantalla aparece un aviso con la dirección y los últimos ids. No bloquea nada, porque muchos
teléfonos comparten una dirección (datos móviles, wifi de un terminal). Si hay pedidos falsos,
pega uno de los ids en el buscador y bloquea esa cuenta. Los invitados de WhatsApp no entran.

## Extender un paquete de viajes (`/admin/trip-pack-extensions`, administradores y soporte)

Los paquetes vencen y no se devuelven, pero por una **causa justificada** (enfermedad, un viaje
cancelado por la empresa, una falla de la plataforma) el pasajero puede pedir más días a soporte.
Busca el paquete por su **código** (por ejemplo `PAQ-7K3QXA`): ves quién es, cuántos viajes le
quedan y cuándo vence. Elige de **7 a 60 días** y escribe el **motivo** (queda en el historial de
auditoría con tu nombre). Se puede hacer **una sola vez por paquete**, mientras esté activo con
viajes sin usar o hasta **7 días después de vencer** (si ya venció, los días se cuentan desde hoy).
La persona recibe un aviso con la nueva fecha y, si el paquete estaba por vencer, el recordatorio
de vencimiento vuelve a salir para la fecha nueva.

## La campana y «Mis avisos» (`/admin/notices`, todo el personal)

La campana de arriba muestra los últimos avisos agrupados en **Hoy**, **Ayer** y **Antes**; los urgentes
(emergencias) van en rojo y los malos en ámbar. Tocar un aviso abre lo que dice: una **emergencia** abre
Emergencias, «**las cuentas no cuadran**» abre Liquidaciones y «**cambió dónde o cómo se cobra**» abre Pagos.
Debajo de cada aviso: **Tomar la alerta** (en emergencias, igual que en la pantalla de Emergencias),
**Marcar como leído** y **Ajustar estos avisos** (para los que se pueden apagar). **Ver todos mis avisos** abre la lista
completa, con el filtro **Sin leer** y **Ver más avisos**. Se actualiza sola cada 30 segundos.

## Entrega de avisos (`/admin/notification-delivery`, administradores y soporte)

Las cifras de arriba tocan para filtrar el registro (enviados, fallidos); en rojo cuando hay fallidos, avisos esperando reintento o que se rindieron, y se ve el porcentaje de entrega de las últimas 24 horas. Reintentar un aviso pide confirmar.

Para responder «¿por qué no me llegó el aviso?». Arriba verás cuántos avisos salieron y cuántos fallaron en las últimas 24 horas, y cuántos esperan un reintento o se rindieron. En **Cola de reintentos** los que se rindieron van primero, con el último error: si el problema ya se arregló (por ejemplo, el correo estaba caído), toca **Reintentar**. Abajo, el **Registro** se filtra por estado y canal; toca el correo de una persona para ver solo sus avisos. No se muestra el texto de los avisos.

## Listo para abrir (`/admin/launch`, personal que ve organizaciones)

Antes del piloto de carros y motos, esta página dice qué falta, en cuatro grupos: servidor
(correo, push, pagos manuales, alertas), zona, paradas y tarifas, líneas, conductores y pólizas
RCV, y dinero (cuentas de cobro, datos fiscales, tasa BCV, comisión de independientes). **Falta**
bloquea la apertura; **Revisar** funciona pero deja un riesgo. Cada pendiente trae un enlace a la
página que lo arregla. No sustituye la prueba en teléfonos reales ni la revisión del abogado.

Al final aparece **Tramos de taxi y moto**: cada tramo con tarifa cargada (por ejemplo El Triunfo →
Tucupita) y si un pasajero podría pedirlo ahora. Avisa si la zona no está activa, si una parada está
desactivada, si ninguna línea con conductores tiene tarifa, o si hay línea pero nadie conectado.
Además, **Paradas sin zona** cuenta las paradas activas que no están en ninguna zona: un viaje por
tramo exige que las dos paradas estén en la misma zona activa, así que un tramo como El Triunfo –
Tucupita no se puede pedir hasta que una zona (con su centro y radio) cubra las dos. Si solo son
paradas de autobús, puedes ignorar el aviso.

## Pólizas RCV (`/admin/rcv`, todo el personal)

Arriba ves cuántos vehículos están sin póliza vigente, cuántos sin registrar y cuántos vencidos, y cuántas líneas afectan. Las líneas con más vehículos detenidos salen primero y su teléfono es un enlace para llamar.

Lista los vehículos activos de las líneas de taxi y moto que **no pueden tomar viajes** porque su
póliza RCV no está registrada o venció, con el teléfono de la línea. La línea la carga en
Vehículos → Documentos. **Antes de abrir el piloto esta lista debe estar vacía**; mírala también
cada semana.

## Tarifas bajas (`/admin/low-fares`, administradores y finanzas)

Viajes de terminal cobrados por debajo de lo usual en ese terminal, con cuántas veces aparece el
mismo conductor. Es para detectar a quien declara menos para pagar menos comisión: uno solo puede
ser un descuento; si se repite, llámalo. Arriba ves cuántos viajes hay y cuántos conductores repiten; la lista va de la mayor rebaja a la menor, con la columna **Por debajo** (el porcentaje bajo lo usual). Los viajes por tramo tienen tarifa fija y no aparecen.

Arriba de la lista está **Qué se considera bajo**: el porcentaje de lo usual (por defecto 50 %), los
viajes mínimos de referencia (5) y los días que se miran (30). Si el terminal tiene pocos viajes,
baja el mínimo o amplía los días; cada cambio queda en auditoría.

## Horarios para Google Maps y Moovit (feed GTFS)

La plataforma publica sus rutas y horarios en el archivo estándar **GTFS**, en
`/api/v1/public/gtfs.zip` de la dirección de la API. Es público y se actualiza solo (se guarda una
hora). Solo salen las rutas activas de empresas activas cuyas paradas tengan coordenadas: si una
ruta no aparece, revisa que todas sus paradas tengan ubicación. Las salidas de «Voy saliendo» no
entran. Para que Google o Moovit lo muestren hay que pedírselo a ellos con esa dirección; ese trámite
lo haces tú.

## Taxis por WhatsApp (`/admin/taxi`)

Para pedir un taxi o una moto por alguien que escribió al WhatsApp (opción 2 del menú). Llena el
nombre y el teléfono del cliente y el viaje: **entre dos paradas** de una zona (taxi o moto, con
la tarifa fija de la línea) o **desde o hacia un terminal** (la línea dice la tarifa al tomarlo).
Los conductores lo ven en su app. En la lista, **Escribirle por WhatsApp** abre el chat con el
mensaje que toca según el estado (enlace de seguimiento, placa y tarifa, calificación) y **Ver lo
que ve el cliente** abre su página; el teléfono del cliente es un enlace para llamar. Arriba, cuatro cifras: pedidos **sin conductor** (con cuánto lleva esperando el que más), en camino o en viaje, completados y cancelados o vencidos de las últimas 48 horas. En la lista salen primero los pedidos sin conductor (en rojo si pasan de 10 minutos: llama o avisa a un conductor), luego los que van en camino y después el resto. La lista se actualiza sola. Paso a paso en la
[guía de WhatsApp](whatsapp-soporte.md#5-pedir-un-taxi-o-una-moto-por-whatsapp).

## Emergencias (`/admin/safety`, administradores y soporte)

Además de las alertas que tocan los pasajeros y conductores, aparecen alertas **automáticas** (ADR-230): un viaje pedido desde la app que lleva más de 2 horas a bordo le pregunta al pasajero «¿Todo bien?», y si no responde en 15 minutos se crea la alerta. Llama al pasajero antes de actuar: puede ser un teléfono apagado o un conductor que olvidó cerrar el viaje.

Cuando un pasajero o un conductor toca **Emergencia** en un viaje de taxi o moto, al equipo con el
permiso `safety.manage` le llega un aviso (push y correo) y la alerta aparece arriba, en rojo, con
la placa, el recorrido, los nombres y teléfonos de ambos y **Ver en el mapa** (la última ubicación
del conductor). Llama primero a quien la envió; si hay riesgo, al 911 con la placa y la ubicación.
Pulsa **Tomar la alerta** apenas empieces: el resto del equipo ve «La atiende …» y los avisos se
detienen. Si **nadie la toma en 3 minutos**, se vuelve a avisar (push y correo) a **todo el personal
de la plataforma**, y otra vez cada 3 minutos hasta que alguien la tome; la alerta muestra «avisamos
de nuevo N veces». Al terminar, escribe qué hiciste y **Marcar como atendida** (si la cierras sin
tomarla, cuenta como tomada). Cada alerta queda registrada.
Los teléfonos son enlaces para llamar. Arriba ves cuántas hay abiertas y cuánto lleva la más antigua, cuántas atendiste hoy y cuántas son automáticas; las abiertas salen primero, la que más espera arriba y con «hace X min»; marcar como atendida pide confirmar, y debajo quedan las 10 últimas atendidas.

## Problemas reportados (en Métricas)

En **Métricas** (`/admin/metrics`), la tarjeta **Problemas reportados por los pasajeros** muestra
cuántos se abrieron en el rango, cuántos siguen sin respuesta y las empresas con más reportes. Las
empresas los responden en su portal (ADR-059); si una acumula muchos sin responder, escríbele.

## Buscar reserva (`/admin/bookings`)

Para atender por WhatsApp o correo: con el código que envía el pasajero (`VTP-7K3QXA` o solo
`7K3QXA`) ves el estado, el pago (con enlace a Pagos o Reembolsos si hace falta), la factura, los
pasajeros y sus boletos, y cómo contactar al cliente. Cada búsqueda queda en la auditoría. Ver
[atención por WhatsApp](whatsapp-soporte.md).

## Terminales y paradas (`/admin/stops`)

Agrega los terminales, paradas y **embarcaderos** (el punto donde cargan y descargan las lanchas) que usan las rutas (nombre, ciudad, estado y, si la tienes, la
ubicación). La zona se asigna sola por la ubicación; se puede elegir o cambiar a mano. Desactivar una parada la saca de las búsquedas nuevas, sin romper las rutas que ya la
usan.

Arriba ves cuántas paradas hay, cuántas son terminales, cuántas **no tienen ubicación** (no salen en el mapa ni en cercanas) y cuántas están inactivas; tocar una cifra filtra la lista. El catálogo se filtra por nombre o ciudad, tipo, zona (o «Sin zona») y estado, se pagina de 25 en 25 y cada filtro activo se quita con un toque. **Editar datos**, en cada parada, cambia su nombre, tipo, ciudad, estado, dirección y coordenadas.

## Tarifas oficiales (`/admin/official-fares`, solo administradores)

La tarifa que fija la alcaldía para cada tramo (ADR-060): elige las dos paradas (sirve en los dos
sentidos), el tipo de vehículo y la tarifa **en dólares**, y una nota de dónde sale (ordenanza,
fecha). Volver a guardar el mismo tramo y vehículo la cambia. Los pasajeros la ven junto al precio de
cada línea y se marca a la que cobra más; abajo ves **Líneas que cobran más** (los precios en
bolívares se comparan con la tasa del BCV de hoy). No bloquea ninguna venta: si una línea la supera,
escríbele a la empresa; las que más se pasan salen primero, con el porcentaje sobre la oficial. Las tarifas cargadas se filtran por tipo de vehículo. Cuando la alcaldía ajuste la tarifa (cada mes), actualízala aquí.

## Zonas operativas (`/admin/zones`, solo administradores)

Cada ciudad o región donde opera la plataforma. Arriba ves cuántas zonas hay en cada estado y cuántas paradas activas **no tienen zona** (enlace a esas paradas). Pausar una zona o pasarla a «Próximamente» pide confirmar. Para abrir una ciudad nueva:

1. Crea la zona en **Próximamente**, con su moneda, su comisión (vacía usa la de la plataforma) y
   el centro y radio del área (por ejemplo, 40 km).
2. Carga sus terminales y paradas en **Terminales y paradas**: las que tienen ubicación dentro del
   radio entran solas en la zona.
3. Cuando las empresas tengan sus rutas publicadas, pulsa **Activar**. Desde ese momento se venden
   pasajes y taxis allí.

**Pausar** oculta la zona y detiene las ventas nuevas (por ejemplo, ante un paro); las reservas
pagadas siguen valiendo. Las paradas sin zona venden como siempre.

**Motos por zona.** Cada zona tiene **Permitir mototaxis por tramo** y **Tramo máximo para moto
(km)**. Si apagas las motos, la zona no ofrece mototaxis por tramo; si pones un límite (por ejemplo
30), una moto no puede ofrecer ni tomar un tramo cuyas dos paradas estén a más de esa distancia en
línea recta, y el pasajero no ve la opción de moto en ese tramo. Los carros no tienen límite. Una
zona nueva permite motos sin límite; para un corredor largo como El Triunfo – Tucupita, ponle el
límite o apaga las motos. Las tarifas de moto ya cargadas que pasen el límite siguen guardadas, pero
no se ofrecen (la lista «Listo para abrir» lo marca).

## Pagos (`/admin/payments`, solo administradores)

Si aparece un aviso rojo arriba, hay un hueco de cobro: la plataforma no tiene ninguna cuenta activa, o una empresa que cobra con sus propias cuentas no tiene ninguna activa. Mientras dure, sus pasajeros no pueden reservar en la web (ven «esta línea todavía no recibe pagos en línea»). Activa una cuenta o pídele a la empresa que lo haga (ADR-229).

**Métodos de pago permitidos** (solo el rol administrador): bloquea o permite cada método para todos. Para una sola
empresa, entra a **Liquidaciones**, abre la empresa y usa «Métodos de pago de esta empresa». Un método bloqueado no se
ofrece aunque tenga cuenta activa, y no afecta pagos ya iniciados. El efectivo (pagar al abordar) no se puede apagar.

**Cuentas de cobro**: los datos que ven los pasajeros al pagar (pago móvil, transferencia, PIX,
USDT). Solo se ofrecen los métodos con una cuenta **activa**; desmarca **Activa** para dejar de
ofrecer uno sin borrar sus datos.

**Por verificar**: los pagos que los pasajeros informaron con su número de operación, los más
antiguos primero. Para cada uno:

1. Búscalo en el banco o la billetera por el **número de operación** y el **concepto**
   (`VTP-…`).
2. Si llegó, **Confirmar**. Si llegó otro monto, escríbelo antes: si no alcanza, el pago pasa a
   **Reembolsos**.
3. Si no llegó, **Rechazar** con un motivo claro: el pasajero lo recibe y puede pagar de nuevo.

**Conciliar con el banco** (atajo, opcional): abre «Conciliar con el banco», copia los movimientos de
tu banco (una línea por movimiento, con número de operación y monto) y pégalos. Cada pago queda
marcado: _Coincide en el banco_ (mismo número y monto), _Monto distinto_ (te muestra lo que dice el
banco) o _No aparece_. El botón confirma de una vez solo los que coinciden (hasta 50). Lo pegado no
se guarda ni sale de tu navegador; los demás los revisas uno por uno como siempre.

Los puestos esperan hasta 6 horas; revisa la cola varias veces al día. Los pagos de las empresas
que cobran con sus propias cuentas no aparecen aquí: los verifican ellas en su portal.

**Empresas que cobran ellas mismas**: las empresas lo piden desde su portal (Cobros → Cobrar con tus
propias cuentas) y las solicitudes aparecen arriba en **Liquidaciones**: **Aprobar** (exige que tengan
una cuenta activa) o **Rechazar** con un motivo que ellas leen. También puedes fijarlo tú en
**Liquidaciones → la empresa → Política**, eligiendo «La
empresa, en sus propias cuentas». Su saldo baja en la comisión de cada reserva; cuando te pague,
regístralo en **Registrar un pago** con el tipo «Pago de la empresa a la plataforma».

## Liquidaciones (`/admin/settlements`, solo administradores)

Arriba, cuatro cifras de lo que pide acción: pagos a conductores por hacer, pagos de deuda por revisar, empresas que piden cobrar con sus cuentas y cuántas empresas hay.

### Política general

Cada cambio de comisión o de reembolsos queda en **Liquidaciones → Historial de cambios** (también
desde la política general y desde cada empresa): de qué valor a cuál, quién lo hizo, desde cuándo
rige y el **motivo** que escribas en el campo opcional «Motivo». Úsalo: dentro de seis meses es lo
que responde «¿por qué se cambió?».

**Cambios programados.** Para no sorprender a las empresas, en **Liquidaciones → Cambios
programados** (y en la página de cada empresa) puedes dejar una comisión o unos tramos de reembolso
para que rijan solos desde una fecha y hora (de Venezuela, entre 5 minutos y un año). Mientras
llega, ves lo que rige hoy al lado de lo que va a regir, y puedes **cancelarlo**. Al llegar la fecha
rige solo y queda en el historial. Las reservas ya pagadas conservan su comisión. Al programarlo (y al
cancelarlo) la plataforma **avisa por push y correo** a los dueños, administradores y contadores de
la empresa; si es de la política general, a las empresas que no tienen un valor propio. Cambiar
«desde ahora» no avisa a nadie: para eso, programa.

Comisión de la plataforma (hoy **8 %**) y **tramos de reembolso** (hoy 100 % con 24 h o más de
anticipación, 75 % con 6 h, 50 % con 2 h o más, 25 % hasta la salida y nada después de que sale; el cargo por servicio se devuelve en la
misma proporción y lo asume la plataforma) para las empresas sin política propia, y los
**tramos suburbanos** (hoy 100 % con 24 h, 75 % con 2 h, 50 % con 30 min, nada después), que valen
para las rutas suburbanas de todas las empresas. También la **cancelación de taxis y motos por
tramo**: minutos sin costo después de que una línea toma el viaje (hoy 5) y la tasa después (hoy
el 50 % de la tarifa, y la mitad durante los primeros 10 minutos), que el pasajero paga en su próximo viaje para la línea que salió a buscarlo.
Las horas aceptan cuartos: 0,5 son 30 minutos. Un cambio
se aplica desde ese momento: las reservas ya pagadas conservan su comisión, y los tramos se leen
al cancelar.

**Tasas de cambio** (Dinero → Tasas de cambio, `/admin/exchange-rates`): los bolívares usan la tasa oficial del
BCV y los reales (PIX) la oficial del Banco Central do Brasil, ambas automáticas. La de reales
escrita a mano solo se usa si no hay una oficial reciente; en ese caso, con más de 24 horas, PIX
deja de ofrecerse. Esa tasa de respaldo es **única para toda la plataforma**: las empresas no escriben tasas, solo ven las vigentes. La página muestra también el **histórico** de 30 días con la variación contra el día anterior, 7 y 30 días.

### Una empresa

Abre la empresa en la lista para:

- fijar su **comisión** y/o sus **tramos** propios (vacío = la política general);
- ver su **saldo** por moneda y sus **reservas pagadas** del mes;
- **registrar un pago**.

### Procedimiento para pagarle a una empresa

1. Mira el **saldo por pagar** de la moneda.
2. Haz la transferencia (o pago móvil, o USDT) fuera de la plataforma.
3. **Registrar un pago** con la moneda, el monto, el medio y la **referencia** de la
   transferencia. No se puede registrar más que el saldo.
4. Si el monto llega al mínimo de **Segunda aprobación de pagos** (en Liquidaciones, editable:
   US$ 100 por defecto), otra persona de finanzas debe tocar **Aprobar pago**. Quien lo registró
   no puede aprobarlo. El pago ya descuenta del saldo mientras tanto.
5. Si te equivocaste, toca **Pedir anulación** con el motivo; otra persona de finanzas debe tocar
   **Aprobar la anulación** (o tú **Retirar la solicitud**). Hasta entonces el pago sigue contando.
   No se borra ni se edita: queda en el historial, tachado. Luego registra el correcto.

## Precio de los puestos vacíos

En **Liquidaciones**, tarjeta **Puestos vacíos pagados**: el porcentaje de la tarifa que cuesta cada puesto vacío que un pasajero paga para salir ya o viajar solo (50 a 100; 100 por defecto). Cada horario puede fijar el suyo. El cambio vale para las compras nuevas y queda en la auditoría.

Si hoy hay una sola persona de finanzas activa, esa misma persona puede aprobar (la pantalla lo
avisa y queda anotado en la auditoría). Agrega a otra persona con el rol **finance** para que el
control funcione. Puedes pedir de 1 a 3 aprobadores además de quien registra.

La empresa ve cada pago en su portal.

### Avisos al cambiar cuentas de cobro y tasas (ADR-215)

Cuando alguien guarda o quita una cuenta donde se cobra, o cambia las tasas de cambio, las demás
personas de finanzas (y los dueños de la empresa, si es de una empresa) reciben un aviso por
correo. Si no esperabas el cambio, revisa el historial de cambios y avisa a soporte. Una tasa
escrita a mano no puede moverse más de 50 % de una vez: si el cambio es real, hazlo en dos pasos.

### Conciliación (ADR-213)

En **Liquidaciones → Conciliación** ves si los registros de dinero cuadran (los pagos se miran de los últimos 30 días): pagos confirmados sin la
ganancia de la empresa, ganancias sin un pago confirmado y pagos que llevan más de 2 días
esperando su segunda aprobación. Si algo no cuadra, finanzas recibe un correo (una vez por cada
diferencia nueva; si sigue sin arreglarse, se repite a la semana). Con los códigos de ejemplo
busca la reserva o el pago en el soporte.

### Conductores independientes: comisión y pagos semanales (ADR-045)

Arriba en **Liquidaciones**:

- **Comisión (%)** de la línea de independientes. Si la subes, rige a los 30 días y los conductores
  reciben el aviso (Condiciones para Conductores, 4.2); si la bajas, desde ahora.
- **Pagos semanales por transferir**: cada lunes (desde las 9:00) se crea un pago por cada
  conductor al que se le debe al menos US$ 5 o Bs. 200 y registró su cuenta. Transfiere a la cuenta
  que se muestra, escribe la referencia y **Marcar como enviado**: el conductor recibe el aviso. Ya
  cuentan en su saldo mientras están pendientes. **Generar los pagos de esta semana** los crea antes
  (no duplica los ya creados).
- **Deudas**: en la liquidación de la línea, un conductor con saldo negativo debe comisiones; con
  más de US$ 20 o Bs. 800 no puede conectarse. Los conductores reportan sus pagos desde la app
  (**Pagos de comisiones reportados**, ADR-046): verifica en el banco el monto y la operación y
  **Llegó: confirmar** (queda registrado en su saldo) o **Rechazar** con el motivo. Si pagó por
  otro medio, regístralo en su fila de la liquidación (**Registrar lo que pagó el conductor**).

## Propuestas para empresas (`/admin/proposals`, solo administradores)

Para la reunión con una empresa de transporte (por ejemplo, TransDelta): guarda sus datos y, desde
ahí, imprime tres documentos.

1. **Nueva propuesta.** Escribe la razón social, el RIF, el domicilio, el representante y su
   cédula, las rutas del piloto (una por línea), la fecha de inicio, la duración, la comisión
   (durante el piloto y, si ya la sabes, después), cada cuánto se liquida, la política de reembolsos,
   los días de aviso para terminar y la ciudad y los tribunales de la firma. También los datos de VTP
   (razón social, RIF, domicilio, soporte). **Lo que dejes vacío se imprime como una línea para
   llenar a mano.** La propuesta nueva arranca con los datos de VTP y las condiciones de la última.
2. **Imprimir.** Desde la propuesta elige **Acuerdo de piloto**, **Propuesta comercial** u **Hoja
   «qué traer»** y pulsa **Imprimir o guardar como PDF** (el menú y los botones no salen en el
   papel). Si cambias un dato, guárdalo antes de imprimir.
3. **Duplicar para otra empresa** copia todos los datos; **Borrar propuesta** la elimina (lo ya
   impreso no cambia).

Los documentos son **borradores**: el acuerdo debe revisarlo un abogado antes de firmarse. La
comisión y las fechas que escribes aquí solo se imprimen; **no cambian la comisión real** de la
empresa, que se fija en el administrador de la empresa y en Liquidaciones.

## Paquetes de viajes (`/admin/trip-packs`, solo administradores)

- **Catálogo**: cada paquete es un tramo de una zona activa (dos paradas; sirve en los dos sentidos), un
  tipo de vehículo, una cantidad de viajes, un precio en US$ o Bs. y una vigencia (60 días por
  defecto). **Dejar de vender** lo saca de la venta; los paquetes ya comprados siguen valiendo.
  Cambiar un producto no cambia los paquetes ya comprados.
- **Tope por viaje** (opcional): lo máximo que la plataforma le paga a una empresa por cada viaje
  usado. Sin tope, se paga la tarifa de la empresa aunque la suba después de vendido el paquete;
  ponlo igual o algo mayor que las tarifas actuales del tramo para no perder dinero.
- **Tasas de cambio**: tienen su propia página, **Dinero → Tasas de cambio** (ahí se ven las oficiales y se
  escribe el respaldo de reales). Antes estaban al pie de esta página.
- **Resumen y filtros**: arriba se ve cuántos paquetes hay en venta, cuántos no y en cuántas zonas; el
  catálogo se agrupa por zona y se filtra por **En venta / Sin vender** y por vehículo.
- **Editar**: en cada paquete, **Editar** cambia viajes, precio, vigencia y tope por viaje. Los paquetes ya
  comprados conservan las condiciones con que se vendieron.
- **Empresas adheridas**: en **Liquidaciones → la empresa**, marca **Acepta paquetes de viajes**
  después de acordarlo con ella. Solo sus rutas suburbanas aceptan paquetes; por cada viaje usado
  gana su tarifa normal del tramo (sin cargo ni comisión), hasta el tope por viaje.
- Los pagos de paquetes llegan a las cuentas de la plataforma y aparecen en **Pagos** como "paquete
  …"; se confirman o rechazan como los de las reservas. El dinero que llega para un paquete ya
  anulado aparece en **Reembolsos**.

## Reembolsos (`/admin/refunds`, solo administradores)

Arriba ves cuántos hay por reembolsar y desde cuándo el más antiguo, cuántos son por cancelación y cuántos por excedente, y el monto a devolver en cada moneda.

La cola muestra, de lo más antiguo a lo más nuevo, el dinero que debe volver a los pasajeros:

- **cancelaciones**: el pasajero canceló un viaje pagado; se devuelve el porcentaje que marca la
  política;
- **pagos que no confirmaron la reserva**: llegaron tarde, de menos, en otra moneda o para un pago
  anulado; se devuelve lo que llegó.

Procedimiento: devuelve el monto indicado **por el mismo medio** con el que pagó el pasajero
(usa su contacto si hace falta), y luego **Marcar como reembolsado** con la referencia de la
devolución. El pasajero recibe un aviso por push y correo.

## Métricas (`/admin/metrics`, solo administradores)

Arriba, cuatro cifras del periodo —vendido y comisión (equivalentes en US$), usuarios nuevos y taxis o motos pedidos— con la variación frente al periodo anterior de la misma duración (se indica cuál es). El atajo del periodo que estás viendo sale resaltado, y las cifras de reembolsos, problemas, usuarios y taxis llevan a su pantalla. En «Problemas reportados» las empresas con más sin responder salen primero. Las series (comisión, usuarios nuevos, taxis pedidos) son líneas con el valor más alto escrito y el detalle de cada día al pasar el cursor; cómo pagaron, cómo terminaron los taxis y las organizaciones por tipo son barras segmentadas con su leyenda. En el **Resumen**, cada cola trae un medidor de cuánto lleva esperando la más antigua frente al límite.

Para un rango de días: ventas y comisión de la plataforma por moneda, reembolsos enviados y los
que esperan en la cola, usuarios nuevos, organizaciones activas por tipo y taxis pedidos,
terminados y cancelados o vencidos. Si se venden paquetes de viajes, también: paquetes vendidos,
viajes usados (y las tarifas que se les deben a las empresas por ellos), viajes vendidos que
todavía no se usan (servicio que la plataforma debe) y viajes que vencieron sin usarse.

## Metas (`/admin/goals`)

Lo que queremos lograr con la plataforma, en un solo lugar. Hay dos clases: **metas con cifra**
(comisión cobrada, ventas brutas, reservas pagadas, usuarios nuevos, empresas activas, carreras de
taxi y moto completadas), que se miden solas con las métricas del mes o del trimestre en curso, y
**hitos** estratégicos sin cifra (abrir una zona, cerrar la revisión legal), que alguien marca como
pendiente, en curso o cumplido y que pueden tener fecha límite. Las metas en dinero llevan su
moneda: no se suman dólares con bolívares. Cada meta muestra una barra con lo logrado, cuánto del
período ya pasó y, si sigue el ritmo, dónde terminará; las atrasadas y los hitos vencidos salen
primero. Solo los administradores crean, cambian o borran (`goals.manage`); finanzas puede verlas
(`goals.view`). Cada lunes, quien puede ver las metas recibe un aviso con lo que va atrasado, si hay
algo. En los primeros tres días del período una meta no se marca atrasada: todavía no hay ritmo.

## Incidencias offline y de pasajeros

- **Incidencias offline** (`/admin/offline-boarding-incidents`): arriba, cuántas hay por revisar y cuánto lleva la más antigua; las pendientes salen primero (la que más espera arriba) y debajo las 20 últimas revisadas. Aceptar o no aceptar un reporte pide confirmar y no se puede deshacer.
- **Incidencias de pasajeros** (`/admin/problem-reports`): las pendientes salen de la que más espera a la más reciente, con «Espera 5 h» y la marca **Atrasada** pasadas las 48 horas; arriba, cuántas hay, cuánto lleva la más antigua y cuántas están atrasadas. La responde la empresa; esta vista solo supervisa, salvo por **Recordar a la empresa** (roles con permiso de soporte): avisa por notificación y correo a quienes responden las incidencias de esa empresa, pide confirmar y se puede repetir una vez cada 24 horas por incidencia.

## Escáner del personal (`/admin/scanner`, administradores y soporte)

Verifica la credencial de un trabajador (código que empieza por `VTPS1.`) o la calcomanía de un vehículo (`VTPV1.`) de cualquier empresa. Enciende la **cámara** del teléfono o de la computadora y apunta al código (hace falta una conexión segura, https; el navegador pide permiso la primera vez), o pega el contenido del código, o usa un lector que escriba en el campo, y pulsa «Verificar»: ves si es válido, a quién corresponde, si tiene foto aprobada para compararla, y en un vehículo sus documentos, los viajes asignados y la última inspección. Cada lectura queda registrada (ADR-092).

## Historial de cambios (`/admin/change-history`)

Se filtra con los botones de arriba (tasas, cuentas, tarifas, zonas…).

Muestra los últimos 100 cambios de tasas por operador y de la plataforma, cuentas de cobro, tarifas oficiales, tasa del BCV y zonas, con el valor anterior, el nuevo, quién y cuándo. Filtra por tipo con los enlaces de arriba. Solo hay cambios desde que existe el historial (ADR-098).

## Facturación (`/admin/fiscal`, solo administradores)

La plataforma factura su tarifa por servicio (IVA incluido); el pasaje lo factura cada empresa.
Ver [fiscal.md](../architecture/fiscal.md).

1. **Datos fiscales**: razón social, RIF, domicilio, tipo de contribuyente (ordinario o formal) e
   IVA. Sin ellos no se puede emitir.
2. **Tasa BCV**: se actualiza sola al menos 3 veces al día (cada 6 horas por defecto) desde
   bcv.org.ve (o DolarApi si la página del BCV falla); con ella se cobra en bolívares y se
   factura. Si pasan más de 9 horas sin actualizarse, la página lo avisa en rojo. **Actualizar ahora
   desde el BCV** la busca en el momento y, si falla, dice por qué falló cada fuente. Si ninguna fuente responde, escríbela a mano: sirve solo mientras el
   BCV no publique: cuando llega la oficial de ese día, la reemplaza sola, sea cual sea la diferencia. Sin una tasa de los últimos 5 días no se ofrece pagar en bolívares.
   **Tasa del real (PIX)**: también se actualiza sola, con el mismo ritmo, desde el PTAX del Banco
   Central do Brasil (cotización de venta) o, si falla, desde Frankfurter. Se muestra debajo de la
   del BCV y el botón **Actualizar la tasa del real (PIX)** la busca ya. Si pasan más de 5 días sin
   una, PIX usa la tasa escrita a mano (la del operador o la de la plataforma), si la hay.
3. **Facturas** (`/admin/fiscal/invoices`): cada pago deja un borrador. Créalo en el portal del
   SENIAT con esos datos y anota el número de factura, el número de control y la fecha: el sistema
   calcula base, IVA y total en bolívares. Si el comprador pide la factura a otro nombre, cámbialo
   antes de emitir. Las notas de crédito (salida cancelada por la empresa) se emiten después de su
   factura. Si el SENIAT anula un documento, anúlalo también aquí.
4. **Libros** (`/admin/fiscal/books`): libro de ventas y de compras del mes, con descarga en CSV
   para el contador. Las facturas de compra (hosting, servicios, etc.) se registran a mano.

## Conductores independientes (`/admin/independents`, solo administradores)

Arriba, los totales de conductores y vehículos activos, las solicitudes KYC en revisión y los suspendidos por calificación. Los suspendidos salen primero y debajo las 10 últimas suspensiones ya levantadas. Levantar una suspensión y crear una línea piden confirmar.

Los taxistas y mototaxistas que trabajan por su cuenta «conducen con VTP» (ADR-039). Hay **una
línea de la plataforma por tipo de vehículo** (taxis y motos): créala aquí con su razón social, un
RIF propio y el nombre comercial que verán pasajeros y conductores (por ejemplo, «VTP»). Queda
activa y tú como dueña o dueño. Desde **Administrar en el portal** la manejas como cualquier línea:
tarifas por tramo, terminales, equipo (despachadores, supervisores, contador), viajes,
calificaciones y liquidación.

Los conductores nunca eligen ni ven la línea: en la app eligen carro o moto y envían su solicitud.
Cuando la apruebas en **Revisiones**, entran solos a la línea de ese vehículo y su vehículo queda en
la flota marcado como suyo, con su póliza RCV como seguro (si vence, no toma viajes).

**Suspendidos por calificación** (ADR-044): si el promedio de las últimas 30 calificaciones de un
independiente (con al menos 10) baja de 4,0, queda suspendido y desconectado, y aparece aquí con
sus comentarios bajos y su teléfono. Habla con la persona y, si corresponde, **Levantar la
suspensión** escribiendo qué revisaste o acordaste (lo ve en su aviso). Su promedio vuelve a contar
desde cero. En las demás líneas no se suspende a nadie: sus dueños reciben un aviso y deciden.

## Tareas periódicas sugeridas

| Cada…  | Tarea                                                                         |
| ------ | ----------------------------------------------------------------------------- |
| Día    | Verificar los pagos informados (varias veces al día)                          |
| Día    | Atender la cola de reembolsos y las revisiones pendientes                     |
| Día    | Revisar que la tasa BCV esté al día y emitir las facturas en borrador         |
| Semana | Pagar los saldos de las empresas (la frecuencia es una decisión de operación) |
| Mes    | Revisar las reservas pagadas de cada empresa y la política general            |
| Mes    | Descargar los libros de ventas y compras para la declaración de IVA           |

## Si algo falla

- Un aviso que no llegó no deshace nada: la acción (pago, cancelación, reembolso) ya quedó hecha.
  El registro de avisos está en la tabla `notifications`.
- Toda acción de dinero queda en `audit_events` (quién, cuándo, qué montos).

## Carga masiva de la red

**Cargar** pide confirmar. También piden confirmar: guardar **Transporte fluvial** con el servicio activo, **Dejar de vender** un paquete de viajes, guardar las tasas de respaldo, los datos fiscales y «Reemplazar la escrita a mano».

En **Carga masiva de red** (`/admin/network-import`, permiso de red) pegas un archivo con una fila por parada, ruta,
tramo, tarifa u horario (el formato está en la propia página). Pulsa **Revisar** para ver qué fila falla sin guardar
nada, y **Cargar** cuando todo esté bien. Las rutas quedan en borrador hasta que la línea las publique, y lo que ya
existe no se modifica, así que puedes volver a enviar el archivo corregido.

## Programa de invitaciones

En **Dinero → Invitaciones** (`/admin/referrals`, permiso de finanzas) activas o desactivas el programa de referidos. Viene **desactivado**. Mientras esté apagado, la app de pasajeros no muestra el botón, no se aceptan códigos y todas las reservas pagan el cargo por servicio; los créditos ya ganados se conservan (siguen venciendo a los 60 días) y vuelven a servir si lo activas de nuevo. Cada cambio queda en el historial de cambios y en la auditoría. La página muestra códigos creados, invitaciones aceptadas y premiadas, y créditos entregados y usados.

### Transporte fluvial (lanchas)

En **Red y tarifas → Transporte fluvial** (`/admin/river-transport`, permiso de red) activas o desactivas
las lanchas. Viene **desactivado**. Mientras esté apagado, las empresas no pueden crear ni publicar
rutas de lancha ni registrar lanchas, y estas no salen en búsquedas, catálogo ni GTFS. Lo ya creado se
conserva y reaparece al activarlo.

## Página de inicio y menú de la web

Al principio de esa misma pantalla está la **Marca: nombre y logo**. Escribes el **nombre** de la plataforma (hasta 40 letras) y, si quieres, un **lema**, y pulsas «Guardar nombre». Con «Subir logo» eliges una imagen **JPG o PNG** de menos de 1 MB (mejor con fondo transparente); «Quitar logo» vuelve a la marca de siempre. El nombre y el logo salen en el menú, el pie, la pantalla de acceso, los paneles y el título de la pestaña, y se actualizan en unos minutos. Los textos largos de las páginas públicas, las apps, los correos y los documentos legales todavía dicen «VTP» (ver ADR-120).

En **Sitio web → Página de inicio y menú** (`/admin/site`, solo administradores) decides cómo se ve la web pública. Arriba está el **menú**: Buscar pasajes, Rutas, Destinos, Empresas, Terminales, Taxi y La app. De cada entrada puedes apagarla, cambiar su **orden** (número menor, primero) y escribir otro nombre en español, inglés y portugués; si lo dejas vacío usa el de siempre. Debe quedar al menos una entrada visible.

Abajo están las **secciones de la portada**: portada con título y texto, garantías bajo el buscador, cómo funciona, beneficios y el llamado a transportistas. Cada una se puede apagar, reordenar y reescribir por idioma. En las listas escribe un elemento por línea, y donde hay dos partes usa `Título | texto`. Si apagas la portada, el buscador queda arriba de todos modos. Los cambios aparecen en la web en unos minutos y quedan en el **Historial de cambios**.

Las páginas Rutas, Destinos, Empresas y Terminales se arman solas con los datos de la plataforma: solo salen empresas aprobadas y rutas activas.

### Centro de ayuda

En **Sitio web → Centro de ayuda** (`/admin/help`) escribes las preguntas frecuentes, guías y novedades que ven las empresas (portal), los conductores y los pasajeros (apps). Cada entrada tiene tipo, quién la ve, si está publicada y su texto en español (obligatorio), inglés y portugués; si falta un idioma se muestra el español. En una guía, cada línea es un paso. Si aún no hay entradas se muestra un contenido base: pulsa **Cargar contenido base** para copiarlo y editarlo. Al crear la primera entrada, solo se muestra lo que hay en el panel.

## Turismo, destinos y textos de taxi

**Turismo** abre con cuántas ofertas hay, cuántas publicadas y en borrador, y cuántas publicadas **no tienen título en inglés o portugués** (en esos idiomas se ven en español); se filtra por tipo y estado y cada oferta muestra su precio y qué traducción le falta. **Destinos** muestra cuántas ciudades tienen texto y cuántas no, con las que no tienen primero y el filtro «Sin texto». **Centro de ayuda** cuenta entradas publicadas, borradores y programadas, y **Cargar contenido base** pide confirmar. Guardar la **Página de inicio y menú** y el nombre de la marca también piden confirmar, porque cambian la web pública para todos.

En **Sitio web → Turismo** (`/admin/tourism`) creas las ofertas de la página de turismo: paquetes, experiencias y establecimientos. Cada una lleva una _dirección_ (por ejemplo `delta-del-orinoco`, que queda en `/turismo/delta-del-orinoco`), ciudad y estado, un precio «desde» en dólares (vacío: «consultar»), la duración y los textos en español (obligatorio), inglés y portugués. Solo se ven las **publicadas**; las **destacadas** salen primero. Quien la abre escribe por WhatsApp con un mensaje ya listo (hace falta el número de soporte configurado). Borrar quita la oferta; para esconderla sin perderla, desmarca «Publicada».

En **Sitio web → Destinos** (`/admin/destinations`) escribes el resumen y la descripción de cada ciudad con terminal; aparecen en la página del destino junto a sus terminales y rutas. El **pie de página** de toda la web (descripción, correo, teléfono y ubicación, por idioma) se edita en «Textos de otras páginas» de la misma pantalla. Cada ciudad y cada oferta de turismo admite una **foto** (dirección `https`, por idioma; si falta, se usa la de otro idioma o la de VenRuta). La portada tiene ahora destinos populares, rutas destacadas, turismo, taxi y preguntas frecuentes: cada sección se enciende, se ordena y se edita en **Página de inicio y menú**. Los textos y pasos de las páginas de **Taxi** y **Turismo** se cambian en **Página de inicio y menú**, en «Textos de otras páginas».

## Usuarios (`/admin/accounts`)

Tabla de todas las cuentas con registro, de 25 en 25, con columnas de contacto, rol en la plataforma, **empresas y líneas** a las que pertenece (con su rol en cada una), estado y fecha. Se filtra por texto (correo, teléfono o nombre), rol en la plataforma, **rol en una empresa** (dueño, despachador, conductor…), **empresa o línea** y estado; hay vistas rápidas («Personal de la plataforma», «Equipos de empresas y líneas», «Usuarios normales», «Bloqueadas»), los filtros activos salen como chips que se quitan con un clic, y la dirección guarda los filtros para compartir la vista. Los administradores pueden **crear** un usuario («Nuevo usuario»: nombre, apellido, correo y/o teléfono, contraseña opcional), y en la ficha de cada uno **editar** sus datos, **cerrar todas sus sesiones**, **borrar** la cuenta (hay que escribir BORRAR; se rechaza si tiene viajes próximos, pagos por revisar o devolver, o es la única dueña de una empresa) y dar o quitar su rol de plataforma. Nadie puede editar ni borrar su propia cuenta ni la de alguien del personal (primero se le quita el rol). Todo queda en el historial de cambios.

## Roles y permisos (`/admin/roles`)

Arriba ves cuántos permisos tiene cada rol y cuántos cambios lleva sobre el rol de fábrica. Guardar los permisos de un rol pide confirmar; también piden confirmar, en la ficha de un usuario, guardar sus datos, cambiar su rol de la plataforma y desbloquear la cuenta.

Solo administradores. Una tarjeta por rol con la lista de permisos: marca o desmarca y guarda; rige desde ya. Los permisos que difieren de fábrica salen como «(cambiado)». Administración siempre tiene todo y «Gestionar usuarios y roles» es solo suyo. Para dar un rol a una persona, usa su ficha en Usuarios. Todo cambio queda en el historial.

### Pasajero que pagó de más

Si llega más dinero del pedido, la reserva se confirma igual y el sobrante aparece en **Reembolsos** como "El pasajero pagó de más". Devuélvelo por fuera y escribe la referencia de la devolución: la entrada desaparece y no se puede devolver dos veces. Si el pasajero cancela antes, el sobrante se suma al reembolso de la cancelación.

## Solicitudes de soporte

En **Operación → Solicitudes de soporte** (permiso `support.manage`: roles `admin` y `support`) llegan las
solicitudes que las personas escriben desde **Ayuda**. Se filtran por estado (_Esperando a soporte_,
_Respondidas_, _Cerradas_; cada pestaña dice cuántas hay) y las que llevan más tiempo esperando salen primero, con «Espera 5 h» y en rojo desde las 24 h. Las cerradas salen de la más reciente a la más antigua. Al abrir una ves quién
escribe (nombre, correo, teléfono, app, la empresa en las solicitudes de «Mi empresa» y la reserva si la indicó, con enlace a su búsqueda) y la
conversación. **Enviar respuesta** le llega a la persona como aviso (campana, app y correo) y la persona
solo ve «Soporte VTP», nunca tu nombre. **Cerrar sin responder** cierra la solicitud; si la persona
escribe de nuevo, se reabre. Cuando alguien abre una solicitud, o vuelve a escribir a una que ya habías respondido o cerrado, te llega un aviso en la campana y por correo (se apaga en tus preferencias de avisos). Arriba de la bandeja ves **cómo va el soporte**: cuántas esperan ahora y desde cuándo, el tiempo mediano de la primera respuesta (y qué parte se respondió en menos de 24 h), las solicitudes de los últimos 30 días con el tema más frecuente y la valoración promedio. Verás la valoración de cada una cuando la deje. Las cerradas hace más de 2 años se borran solas, con sus mensajes.

### Novedades

En `/admin/help?kind=news` (pestaña **Novedad** del centro de ayuda) ves solo las novedades, de la más nueva a la más vieja. **Nueva novedad** ya trae el tipo y la fecha de hoy: escribe el título y el texto, elige quién la ve y deja marcada **Publicada**. En el portal salen primero las más nuevas, con la fecha escrita y la etiqueta **Nuevo** durante dos semanas (solo si tienen día completo, `AAAA-MM-DD`).

## Turismo

En **Turismo** (panel de administración) se publican paquetes, experiencias y establecimientos que se ven en `/es/turismo`. Cada oferta lleva ciudad, estado, precio «desde» en US$ (vacío: consultar), duración y, por idioma, título, resumen, descripción, **Qué incluye** y **No incluye** (un ítem por línea) y **Cancelación y cambios**. La **Foto** de cada idioma es la portada; en **Más fotos** pega hasta 8 direcciones `https` (una por línea) para la galería del detalle. En la web, la gente filtra por ciudad, precio máximo y texto, y el botón de WhatsApp incluye el **código** de la oferta (`TUR-…`, también visible al editarla) para que quien atiende sepa cuál es. Lo que no se llene en inglés o portugués se muestra en español.
Al crear o editar una entrada puedes **programarla** (hora de Venezuela): aunque esté publicada, nadie la ve hasta esa hora. En una novedad, **Avisar en la campana cuando se publique** manda un aviso, una sola vez, a todos los públicos que elegiste (los pasajeros registrados reciben el aviso en la app de pasajeros; conductores y empresas, en la de transportistas). Úsalo solo para novedades que importen: llega a todos. Cada persona puede apagar estos avisos en **Mi cuenta → Avisos → Premios y novedades**. Si programas una novedad con aviso, se envía sola cuando llega la hora. Editarla después no repite el aviso. Antes de publicar, **Vista previa como** (arriba del centro de ayuda) muestra la ayuda de cada público e idioma tal como se verá, con los borradores y las programadas marcados.

### Salidas

Al editar una oferta de turismo, la sección **Salidas** permite agregar fechas con **cupos** y, si quieres, un precio propio por persona (si lo dejas vacío se usa el «desde» de la oferta). Una salida **cancelada** o pasada deja de verse. En la web, cada oferta muestra sus próximas salidas con los cupos que quedan. Hora de Venezuela.

### Reservas de turismo

Quien reserva aparta cupos por 2 horas y paga con los métodos de la plataforma (el pago manual aparece en la cola de pagos por verificar, con el código `TB-…`). Al confirmarse recibe un aviso y su comprobante en **Mi cuenta → Reservas de turismo**. En cada salida del panel ves la lista de viajeros (código, contacto, cupos y estado). Una reserva pagada no se cancela sola: si hay que cancelarla o reembolsarla, se hace desde soporte con el código.

### Fotos y opiniones

En la oferta, **Subir una foto** acepta JPG o PNG de hasta 3 MB y la agrega al final de la galería (la agencia también puede hacerlo en su portal). Quien pagó y ya hizo el viaje puede opinar desde su reserva (1 a 5 y un comentario); las opiniones se ven en la página pública de la oferta y en **Opiniones** de la oferta puedes **ocultar** una o **responderla** en público (la empresa operadora responde las de sus ofertas desde su portal). Las fotos subidas que quites de la galería se borran.

### Operadores de turismo

Una agencia, guía o posada se registra desde **Mi cuenta → Crear organización → Operador de turismo** (RIF y cédula del representante). Tú la apruebas como cualquier organización. Desde su portal, **Mis ofertas** le permite crear ofertas y salidas, pero todo lo que guarda queda «en revisión»: la publicas tú desde **Administración → Turismo** (marcando «Publicada»; las ofertas de operadores muestran su nombre). Cuando alguien reserva y paga, la plataforma cobra y el operador ve su parte, menos la comisión, en **Saldo**; finanzas le paga como a las demás organizaciones.

Para cancelar una reserva pagada: **Administración → Turismo →** la oferta, en la lista de viajeros de la salida, elige el porcentaje y, si solo se cancelan algunos cupos, cuántos (vacío: todos) y «Cancelar y reembolsar». Cada reserva admite un solo reembolso. El viajero también puede cancelar su reserva pagada desde **Mi reserva**: se le devuelve el 100 % hasta 72 h antes de la salida, el 50 % hasta 24 h antes y nada después; el pago entra en la misma cola de reembolsos. El viajero recibe un aviso con lo cancelado y el monto a devolver. Una cancelación parcial deja la reserva confirmada con los cupos restantes y el dinero aparece en la cola de reembolsos como exceso. El pago pasa a la cola de reembolsos y, si la oferta es de un operador, su saldo baja por la parte que ganó.
