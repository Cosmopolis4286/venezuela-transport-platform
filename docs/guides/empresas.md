# Guía para empresas de autobuses y líneas de taxis

Cómo usar el **portal** (`/portal` en la web) para registrar tu empresa, publicar rutas, vender,
despachar y cobrar. El portal está en español. Lo que cada persona puede hacer depende de su rol
(dueño, administrador, despachador, taquillero, conductor, inspector, contador, supervisor);
ver
[organizaciones y roles](../architecture/organizations.md).

## 1. Registrar la empresa

1. Crea una cuenta en `/register` (o entra en `/login`).
2. **Registrar organización**, en tres pasos (Tipo · Datos legales · Contacto y ubicación; puedes volver atrás sin perder lo escrito; el estado se elige de una lista y la ciudad sugiere las principales de ese estado; si cierras la pestaña a la mitad, al volver te devolvemos lo escrito en ese mismo navegador, con la opción de empezar de nuevo). Al lado del formulario hay una caja de ayuda con el enlace a WhatsApp de soporte, si está configurado): elige el tipo en las tarjetas (empresa de autobuses, línea de
   taxis, línea de mototaxis o terminal): debajo ves qué podrás hacer y qué documentos te
   pediremos. Luego razón social, nombre comercial y RIF (`J-12345678-9`): el campo lo da formato mientras escribes y te avisa si el último dígito no coincide con el que calculamos (es un aviso: la revisión mira el certificado). Si el RIF ya está registrado, te lo decimos en el mismo campo.
3. Al terminar llegas a **Primeros pasos**: una lista con subir los documentos (cuántos llevas), invitar a tu equipo, registrar vehículos y la primera ruta (o las tarifas y terminales si es taxi o mototaxi, o los vínculos si es terminal) y poner tu nombre y logo. Siempre puedes volver desde el aviso «Ver los primeros pasos» del panel mientras se revisa.
4. La administración de VTP la revisa. Mientras tanto puedes invitar a tu equipo y preparar
   flota y rutas en borrador, pero no vender, despachar ni validar boletos. Si VTP suspende la
   empresa, el portal sigue mostrando los datos pero no deja operar.

### Documentos de tu empresa o línea

En **Organización → Documentos** sube una foto o un PDF del RIF, del acta constitutiva (empresas de autobuses y terminales), del permiso de transporte (con su fecha de vencimiento) y de la cédula del representante legal. Quienes administran la organización reciben un aviso 30 días antes de que venza el permiso y otro el día que vence: sube la copia renovada en el mismo lugar. El equipo de VTP los revisa uno por uno; si rechaza alguno verás el motivo y puedes **Reemplazar** el archivo. Sin todos los documentos aceptados la plataforma puede no aprobar tu organización.

Arriba de la lista ves el avance («2 de 4 listos · 1 falta · 1 por corregir»). Los papeles que te piden algo van primero (los que faltan, los rechazados y los vencidos) y los que ya están listos al final; un permiso por vencer muestra «Vence en N días».

### Tu panel de inicio

Al entrar al portal ves **Mis organizaciones**: arriba, los totales de hoy en todas tus organizaciones (salidas por hacer, puestos vendidos, salidas sin vehículo o conductor); si hay algo pendiente, el bloque **Requiere tu atención** (invitaciones que puedes aceptar o rechazar ahí mismo, organizaciones en revisión o suspendidas, y salidas de hoy sin asignar con un botón a **Despacho**). Cada organización tiene su tarjeta con las salidas de hoy, la ocupación, la próxima salida y accesos directos a **Viajes**, **Despacho** y **Ventas** según tu rol. Con 4 o más organizaciones puedes buscar por nombre o RIF.

### El resumen de tu organización

Al abrir una organización, el **Resumen** va de lo urgente a lo habitual: el avance de los **primeros pasos** (documentos, una unidad, una ruta con horario, ruta publicada, equipo) mientras falte algo, los **pendientes** (documentos por subir o renovar, invitaciones sin respuesta), los accesos rápidos, las cifras de hoy con las próximas salidas, las unidades paradas y, al final, una fila con tus recursos: **Rutas**, **Flota**, **Mapas de puestos**, **Equipo** y **Tasas de cambio**, cada una con su conteo y un enlace a su página. En el menú lateral, **Flota**, **Equipo** y **Documentos** muestran un número cuando hay unidades paradas, invitaciones pendientes o documentos por subir.

Quien administra la organización (el dueño y los administradores) puede **cambiar el logo** tocando la imagen de arriba a la izquierda, la que lleva una cámara: abre **Identidad comercial**, donde se sube una imagen JPG o PNG de hasta 2 MB o se vuelve al diseño predeterminado. El logo aparece en las búsquedas, los viajes y las reservas, y en la misma página ves una vista previa de cómo se ve en grande y en pequeño. Si la imagen no es válida o pesa más de 2 MB, la página te lo dice en un aviso en lugar de fallar. El resto del equipo ve la imagen sin ese atajo.

### El menú de la organización

El menú agrupa lo que se usa cada día y deja lo que se toca de vez en cuando detrás de **Configuración** (bajo **Organización**, junto a **Equipo**): **Documentos** (con el número de los que faltan), **Identidad comercial**, **Terminales**, **Teléfonos de conductores** y **Tasas de cambio**. Todo el dinero está en **Finanzas**: **Cobros** (pagos por verificar, devoluciones, cuentas y métodos), **Liquidaciones** (lo que se debe entre la empresa y VTP), **Reportes**, **Caja por viaje** (el efectivo que declara el conductor al cerrar cada viaje), **Caja por carro y día** (el estado de cuenta de cada vehículo) y **Rentabilidad por salida**. Cada persona ve solo lo que su rol puede abrir.

### «Para hoy» y el buscador

Cuando la organización está activa, el Resumen abre con **Para hoy**: cuatro contadores con lo que espera a alguien (**pagos por verificar**, **devoluciones por hacer**, **incidencias abiertas** y **salidas sin asignar** de hoy). Cada uno abre la pantalla donde se resuelve; solo ves los que tu rol puede abrir, y si no hay nada dice «Todo al día».

En la barra de arriba de todo el portal hay un buscador: toca **Buscar…** o pulsa **Ctrl+K** (⌘+K en Mac), escribe parte del nombre de una pantalla (no importan las tildes: «cambio» encuentra «Tasas de cambio»), usa las flechas y Enter para abrirla. Solo aparecen las pantallas de tu menú.

## 2. Tu equipo

En la página **Equipo** (menú «Organización»):

- **Ver y filtrar**: arriba de la lista hay un botón por rol con cuántas personas lo tienen
  (**Conductor (4)**, **Despachador (1)**…); tócalo para ver solo esas. Con más de seis personas
  aparece un buscador por nombre, correo o teléfono. Si estás solo, un aviso te lleva a invitar.
- **Invitar** a tus conductores y personal, por correo (recomendado) o teléfono, con un rol. Es la
  única forma de sumarlos: tu empresa no aparece en ningún buscador y nadie se postula a ella. A la
  persona le llega un correo (o un push, si ya tiene cuenta); instala la app **VTP Transportistas**
  (conductores) o entra al portal con ese correo y acepta la invitación.
- Cambiar roles o quitar miembros: el dueño a cualquiera; el administrador solo al personal
  operativo (no puede nombrar, cambiar ni quitar administradores ni dueños).
- Roles para la oficina: **Contador** (saldo, liquidaciones, cobros, reembolsos y reportes de
  ventas, sin operar) y **Supervisor** (despacho, validar boletos y ocupación, sin dinero).
- **Quién ve el portal de operadores**: quien es miembro de una organización con un rol de oficina (todos menos «Conductor») o tiene una invitación pendiente. Un pasajero, un conductor (que trabaja desde la app VTP Transportistas) o personal de la plataforma sin organización ve su propio panel (próximo viaje, mis viajes, lista de espera, cuenta y ayuda) y ninguna opción de registrar empresas. Para **registrar una empresa o línea** se usa el enlace «Registrar empresa» del pie del sitio público (o el botón «Registrar organización» de quien ya opera una); al registrarla la persona queda como dueña y ve el portal completo. Abrir la página de una organización sin ese acceso lleva a «Mi cuenta». La API sigue comprobando el acceso en cada llamada.
- Si alguien abre una sección que su rol no permite, el portal lo devuelve a la página de la
  empresa con un aviso.
- **Conductor sin correo** (ADR-061): en **Conductor sin correo** escribe su nombre y apellido y toca
  **Generar código**. Dáselo en persona o por WhatsApp (nunca datos bancarios): lo escribe una sola
  vez en la app VTP Transportistas. El código se ve **una sola vez**, vence a los 7 días y puedes
  **anularlo**. Si el conductor pierde su teléfono, toca **Nuevo código** en su fila del equipo.
- **Fotos de conductores** (ADR-053): cuando un conductor se toma su foto en la app, aparece aquí.
  Apruébala solo si es su cara, de frente y reconocible; para rechazarla escribe el motivo. Sus
  pasajeros la ven con la placa en su reserva pagada.

## 3. Publicar rutas (empresas de autobuses)

La lista de **Rutas** tiene pestañas con su cantidad (**Todas**, **Activas**, **Borradores**,
**Inactivas** y **Necesitan atención**) y, con más de cinco rutas, un buscador por nombre o ciudad.
Bajo cada ruta, en naranja, ves qué le falta: «Falta al menos un horario para publicarla»,
«Borrador: publícala…», «Activa pero sin horarios» o «Marcada sin servicio».

1. **Mapas de puestos**: crea el de cada tipo de unidad (hay plantillas de carro de 4 pasajeros, camioneta, van y autobús). Elige la **forma del vehículo** y toca **Marcar al conductor** para poner el volante donde va; los pasajeros ven el dibujo con esa forma. Si una unidad aún no tiene mapa, en su ficha puedes usar una plantilla con un toque, y verás el mapa antes de guardar.
   En la lista, cada mapa muestra un dibujo de su distribución (el piso de abajo si tiene dos),
   cuántos puestos tiene y si está en uso: uno sin usar se puede eliminar.
2. **Rutas → Nueva ruta**: nombre y paradas en orden, con los minutos desde el origen. Las paradas
   salen del catálogo de VTP; si falta un terminal, pídeselo a la administración.
   Si tu empresa corre **lanchas** además de buses, elige el **tipo de vehículo** (Bus o Lancha) al
   crear la ruta y al agregar cada vehículo. Una lancha se vende por número de puestos (con o sin
   mapa). Si la marea mueve la hora de salida, usa **Sale con retraso** en el despacho. Las paradas de una
   lancha son **embarcaderos**; si falta uno, pídeselo a la administración. La matrícula de una lancha
   puede tener de 3 a 12 letras o cifras (la placa de un vehículo de carretera, de 5 a 8).
3. **Tarifas** por tramo (US$ o Bs.). Si VTP tiene cargada la **tarifa oficial** de un tramo, la ves
   al lado de tu precio y se te avisa si lo superas; los pasajeros también ven la oficial y se marca
   a la línea que cobra más (no se bloquea la venta).
4. **Horarios**: hora de salida, días de la semana, vigencia, clase de servicio y mapa de puestos.
   La clase puede ser **Convencional**, **Confort**, **Ejecutivo**, **Premium** o **Buscama** (cama).
   La clase es la categoría que ve el pasajero al buscar. Al crear el horario (o después, en
   **Comodidades que promete este servicio**) marca lo que la línea promete en ese servicio: aire,
   Wi-Fi, agua…; el pasajero lo ve al buscar y al comprar. Lo que de verdad trae cada unidad se marca
   aparte en la ficha del vehículo, y es lo que ve en su boleto. En motos no aplica.
   En rutas **urbanas o suburbanas** puedes poner una **frecuencia** (por ejemplo, cada 15
   minutos) y la **última salida**: se vende un **boleto abierto** para el día, válido en
   cualquier unidad, sin puesto ni mapa. "Puestos" es entonces la capacidad de una unidad.
5. **Tipo de servicio y cobro**: interurbana o urbana/suburbana, y quién cobra. Por defecto, las
   interurbanas le pagan a la empresa y las urbanas o suburbanas al conductor de cada viaje; puedes
   cambiarlo en cada ruta (vale para las ventas desde ese momento).
6. **Recogida en la puerta** (opcional, suburbano): pon un recargo por pasajero (por ejemplo 0.70)
   y los pasajeros podrán pedir que los busquen en su casa, con un punto de referencia. Déjalo vacío
   para desactivarla.
7. **Salidas del conductor** (opcional, suburbano): con **Permitir que mis conductores publiquen
   salidas**, tus conductores publican desde su app una salida de hoy («Voy saliendo») con la hora y
   los puestos libres. Aparece en los horarios como «Publicada por el conductor».
8. **Días sin servicio** (al final de la página de la ruta): marca un feriado o una salida
   cancelada con su fecha y motivo, para todas las salidas o solo una. Ese día no se vende ni
   aparece en la búsqueda. Si ya hay reservas ese día, no se deja cerrar: avisa primero con «Sin
   servicio» en Despacho. Quitar el día lo reabre.
9. **Publicar** la ruta: desde ese momento aparece en las búsquedas.
10. **Tasas de cambio**: los bolívares usan siempre la tasa oficial del BCV, que la plataforma
    actualiza sola, y los reales (PIX) la oficial del Banco Central do Brasil. **Tu empresa no escribe
    tasas**: las administra VTP. La página muestra las tasas vigentes, el **histórico** de los últimos 30
    días y cuánto subieron o bajaron (contra el día anterior, 7 y 30 días).
    La página muestra un **ejemplo**: cuánto se cobra hoy por un pasaje de US$ 10,00 en bolívares, en
    reales (PIX) y en USDT, con las tasas que de verdad se usan. Si la tasa en reales que escribiste
    tiene 30 días o más, aparece un aviso para que la revises o la borres.

## 4. El día de la salida

- **Socio dueño de la unidad** (opcional): si tu línea tiene unidades de varios dueños, escribe el nombre del socio en la ficha de cada vehículo. En **Liquidaciones**, **Reparto por socio** muestra por mes lo que ganó cada uno según la unidad que hizo el viaje. Es un reporte para repartir; los pagos de la plataforma siguen llegando a la empresa.
- **Pegatina QR del vehículo**: en **Vehículos**, junto a cada placa (si manejas la flota), toca **Pegatina QR**
  y luego **Imprimir pegatina**; pégala en el parabrisas o la puerta. Conductores e inspectores la escanean con
  VTP Transportistas y ven si el vehículo está en regla. No lleva la placa ni los papeles y no da permisos.
  Si se pierde o la copian, toca **Reemplazar pegatina**: la anterior deja de valer (se lee como «Pegatina
  anulada»).
- **Qué ofrece la unidad**: en la ficha del vehículo (botón **Gestionar**) marca las casillas de lo que
  tiene: aire acondicionado, Wi-Fi, agua, baño, cargador USB, pantallas, mantas, asientos reclinables y
  equipaje en bodega (todas opcionales). Marca solo lo que de verdad hay: el pasajero lo ve en su boleto
  (web y app) **cuando ya se le asignó esa unidad**, no antes, porque hasta entonces no se sabe cuál
  saldrá. Quien despacha también lo ve junto a cada unidad al elegirla, y **Despacho avisa** («⚠ le falta:
  Wi-Fi») si la unidad no tiene algo que el horario promete; es solo un aviso, no impide asignarla. En taxis, el pasajero ve las
  comodidades del **carro** cuando un conductor toma su carrera; en motos no se muestran.
- **Vehículos**: arriba ves cuántas unidades tienes, cuántas están disponibles, averiadas o con
  documentos por atender; toca un contador (o un filtro) para ver solo esas, o busca por placa, nombre
  o dueño. Cada fila muestra el estado y tres puntos de color: certificado, seguro y permiso, y, en
  naranja, qué le impide salir («Averiado desde hace 3 días: caja dañada», «1 papel vencido»,
  «1 papel vence en 5 días»). Toca
  **Gestionar** para abrir la unidad: sus datos, su **historial de estados** y sus documentos. Registra
  placas y el mapa de puestos de cada unidad, y en **Documentos** el
  certificado de circulación, la póliza RCV y el permiso de transporte con su vencimiento. Se
  marcan **por vencer** (30 días o menos) y **vencidos**, y el despacho los avisa al elegir el
  vehículo. En cada documento registrado puedes **subir la foto o el PDF** (en el mismo paso que el número y el vencimiento) y verlo con «Ver archivo». Quienes manejan la flota reciben además un aviso (push y correo) 30 días antes de que
  venza cada documento y otra vez el día que vence.
  Una **lancha** no lleva póliza RCV: en su lugar pide la **matrícula de la embarcación** y el
  **certificado de navegabilidad** (con vencimiento), y en sus datos hay que escribir **cuántos
  pasajeros puede llevar** y **cuántos chalecos lleva**. Sin eso la lancha no toma salidas (ver
  Despacho).
  En una línea de **taxis o motos**, un vehículo sin póliza RCV vigente muestra «Sin póliza RCV: no
  toma viajes» y sus conductores no pueden aceptar viajes con él hasta que se registre.
- **Despacho**: para cada salida del día, elige vehículo y conductor. El sistema no deja poner un
  vehículo o un conductor en dos viajes a la vez, ni un vehículo con la **póliza RCV vencida** ese
  día. Una **lancha** no sale si no tiene escrita su capacidad, si la salida tiene más puestos de los
  que la lancha puede llevar, si le faltan chalecos para todos los puestos o si la matrícula o el
  certificado de navegabilidad faltan o vencen antes de ese día: el sistema dice cuál es el motivo.
  El conductor recibe un aviso en su app.
  Cambia de día con las flechas o con **Hoy**. Una salida de hoy a la que le falta vehículo,
  conductor o confirmación y que sale en menos de 2 horas (o ya debió salir) se marca **urgente**
  con cuánto falta («Sale en 45 min», «Debía salir hace 20 min»), y arriba aparece un aviso que te
  lleva a esas salidas; la tarjeta **Necesitan acción** también es un enlace. Desde el encabezado
  del día pasas a **Salidas y pasajeros**.
  En la pantalla, los botones de arriba cuentan las salidas por estado (**Necesitan acción**, por
  asignar, por confirmar, confirmadas…) y filtran la lista, que va agrupada por ruta. En las listas
  de vehículo y conductor salen primero los libres; los que ya están en otro viaje a esa hora aparecen
  al final, marcados y sin poder elegirse. **Asignar y confirmar** guarda y confirma en un solo paso.
  La pantalla se actualiza sola cada 15 segundos (no mientras escribes) y tiene un botón para pausarla.
  Cada salida con viaje creado tiene **Historial de cambios**: quién asignó, confirmó, avisó un
  retraso o canceló, y cuándo.
- **Cancelar una salida** (en Despacho, antes de que salga): escribe el motivo. Se cancelan todas
  sus reservas, las pagadas se reembolsan **completas** (la comisión de VTP la asume tu empresa),
  y cada pasajero recibe un aviso con el motivo. La salida deja de venderse.
- **Mapa en tiempo real** (ADR-062): en la página de cada ruta elige quién ve los carros (nadie,
  cualquiera, o solo el pasajero con boleto) y cómo comparten tus conductores (automática desde que
  marcan la salida, o solo cuando ellos lo activan). Solo se comparte durante el viaje, no se guarda
  historial y no se muestra el nombre ni la foto del conductor. En la página **Taxi** de líneas de taxi y
  mototaxi, **Disponibilidad en el mapa público** (ADR-063) muestra cuántos conductores libres hay
  cerca de la terminal, con puntos aproximados, solo con 2 o más y sin datos personales.
- **Incidencias** (Operación → Viajes; el dueño y quienes coordinan despachos reciben una notificación y un correo cuando llega una nueva, y un recordatorio si soporte de VTP lo pide): lo que los pasajeros cuentan de sus viajes (cobros de más,
  rutas incompletas, salidas que no ocurrieron, manejo peligroso). Arriba ves cuántas hay por
  responder, la espera más larga y el tiempo medio de respuesta; las que llevan 2 días o más sin
  respuesta se marcan **Atrasada**. Si el pasajero te contesta (hasta 3 veces, dentro de los 7 días de tu respuesta), la incidencia vuelve a quedar pendiente y ves la conversación completa. Las más antiguas salen primero. Filtra por tipo, llama o escribe
  por WhatsApp al pasajero desde la misma tarjeta, y revisa las salidas de ese día. Un despachador
  toca una **respuesta sugerida** (la puede editar) o escribe la suya y toca **Responder y cerrar**;
  el pasajero la ve en su reserva. En **Respondidos** queda tu respuesta y cuánto tardaste. VTP
  cuenta cuántos tiene cada empresa.
- **Avisos de servicio** (arriba en Despacho): si una ruta no está funcionando, escribe el motivo y
  toca **Publicar aviso**. Los pasajeros lo ven en la búsqueda y no pueden reservar esa ruta, y a
  quienes ya tienen boleto les llega un mensaje. Cuando vuelva a salir, toca **La ruta vuelve a
  salir**. El aviso no reembolsa: si dura, cancela las salidas.
- **Carro de respaldo** (en Despacho): si un carro no puede salir, abre **Mover los pasajeros a
  otra salida**, elige otra salida de la misma ruta ese día y toca **Mover pasajeros**. Conservan su
  puesto si está libre, no pagan nada más y a cada uno le llega el aviso **Cambio de carro**. Los
  que ya abordaron se quedan.
- **Salidas y pasajeros**: las salidas del día con su estado (por salir, en ruta, llegó, cancelada), cuántos puestos van vendidos, apartados y libres, y un aviso si a una salida le falta vehículo o conductor. Cambia de día con las flechas o con **Hoy**, y filtra por estado o ruta. Dentro de cada salida: la lista de pasajeros con quién abordó, buscador por nombre, documento, reserva o puesto, filtro «Faltan por abordar», recogida en la puerta con enlace al mapa, aviso de menores y botón **Imprimir lista** para dársela al conductor. En la taquilla, toca el **código de una reserva pagada** para imprimir sus boletos en una impresora térmica de 80 mm (o 58 mm con «Cambiar a 58 mm»): un papelito por pasajero con QR y PIN. En el diálogo de impresión elige la impresora, el papel del mismo ancho, márgenes ninguno y sin encabezados. Cada impresión queda registrada. Con permiso de despacho, la tarjeta **Sin reserva** de cada salida sirve para anotar a quien sube sin haber reservado (nombre, apellido y, si lo tiene, documento): queda en la lista impresa, sin puesto ni boleto ni cobro, y una anotación equivocada se anula con un motivo.
  Cuando el conductor marca la salida y la llegada, la salida muestra "En ruta desde las…" y
  "Llegó…".
- Desde el portal también se puede validar: **Viajes → Validar boletos** (o el botón **Validar boletos** de una salida) lee el QR con la cámara del celular o de la computadora, o acepta el código de reserva y el puesto, o el PIN. Necesita señal y una conexión segura (https); la cámara pide permiso la primera vez. Pueden los roles con el permiso «Validar boletos» (dueño, administrador, supervisor, inspector y conductor).
- Los inspectores escanean los boletos con la app de transportistas ([guía](conductores.md)),
  también **sin señal**: el teléfono guarda los boletos del día y envía lo validado al volver la
  señal. Si al llegar resulta que un boleto se usó en dos unidades, o su reserva estaba cancelada,
  aparece en **Salidas y pasajeros → Abordajes sin señal para revisar** de ese día.

## Líneas de mototaxis

Publican **rutas urbanas o suburbanas** de moto, igual que en el paso 3, con dos
diferencias: cada salida es **una moto con un pasajero** (no hay mapas de puestos ni cantidad de
puestos que elegir) y no hay taxis de terminal. En **Vehículos** registras las placas de las motos
y sus documentos; en el despacho asignas moto y conductor a cada salida.

### El resumen de una línea de taxis o mototaxis

Como estas líneas trabajan con pedidos y no con salidas, su **Resumen** muestra lo que pasa ahora: **solicitudes abiertas** (con los minutos que espera la más antigua), **en curso**, viajes de las últimas 24 horas y **conductores en línea**. Si algo impide recibir solicitudes lo dice arriba (no cobras ningún tramo, no tienes conductores, ninguno está en línea) con un acceso a **Taxis**. Los **primeros pasos** son: documentos, una unidad, **tarifas por tramo** y un conductor; las rutas y horarios fijos siguen disponibles en el menú si los usas, pero ya no se piden para empezar. El resumen se actualiza solo cada 15 segundos. Al guardar las **tarifas por tramo**, si alguna (en dólares) se aparta más de 50 % de la tarifa oficial de su tramo, la página no las guarda y te pide revisar los montos (¿falta o sobra un cero?); si son correctos, marca **Confirmo estas tarifas** y guarda otra vez. Si la zona no permite motos o el tramo es más largo que el límite de moto de la zona, la tarifa de moto se rechaza. Mientras la línea no tenga una ruta propia, el menú no muestra Salidas y pasajeros, Despacho, Encomiendas ni lo demás del bus: aparecen al crear la primera en **Rutas y horarios**.

### Ficha, archivo e importación de vehículos

- **Ficha**: además de la placa y el nombre interno, en **Gestionar** puedes anotar marca, modelo, color
  y año (todo opcional).
- **Archivar**: para una unidad que ya no está en la flota, toca **Archivar vehículo** (al final de
  «Datos del vehículo»). Sale de la lista y de los contadores, pero se conserva su historial; la ves con
  el filtro **Archivados** y la puedes **Restaurar a la flota** (queda inactiva hasta que la marques
  «Activo»).
- **Agregar varios a la vez**: en **Vehículos**, «Agregar varios desde una hoja de cálculo (CSV)».
  Arma la tabla en Excel o Google Sheets con la primera fila `placa, nombre, marca, modelo, color, año`
  (solo `placa` es obligatoria), guárdala como CSV y súbela, o pega las filas. Hasta 200 por vez; las
  placas repetidas o mal escritas se saltan y se te dice cuáles.
- **Días sin servicio**: en **Vehículos**, «Ver días sin servicio por vehículo» muestra, mes a mes,
  cuántos días estuvo cada unidad averiada o en mantenimiento y cuántas veces se detuvo (lo ve quien
  puede despachar).

### Cuando una unidad se daña

En **Vehículos** (botón **Gestionar** de la unidad), el dueño, el administrador, el despachador y el supervisor cambian el **estado** de
cada unidad: _Disponible_, _Averiado_ o _En mantenimiento_. Si no está disponible hay que escribir
qué pasó. Mientras tanto no se puede asignar a una salida (aparece en gris en el despacho). Las
salidas que ya la tenían no cambian solas: reasigna otra unidad. Cuando vuelva, márcala
_Disponible_. Cada cambio queda guardado con su motivo, quién lo hizo y los días que estuvo parada. El dueño y los administradores reciben un aviso en la app cuando una unidad
queda parada, y en la página de la empresa aparece la tarjeta «Unidades paradas».

## 5. Taxis (líneas de taxis)

1. **Taxis → Terminales**: elige en qué terminales opera tu línea.
2. El tablero muestra las solicitudes de esos terminales. Un despachador puede asignar una a un
   conductor y vehículo con su tarifa, o tus conductores la toman desde su app.
3. Por ahora el pasajero le paga al conductor; la plataforma no cobra los taxis.
4. **Viajes por tramo (suburbano)**: en **Taxis** (o **Mototaxis**), carga tus **tarifas por
   tramo**: dos paradas de una zona y el monto, en los dos sentidos. Tus conductores ven las
   solicitudes de esos tramos (ahora o programadas) y al tomarlas se cobra tu tarifa, sin
   escribirla. Un viaje programado que tomas no te impide tomar otros hasta la hora de recoger.
   Si tu línea **acepta paquetes de viajes** (lo activa VTP), también ves los viajes pagados con
   paquete ("Pagado con paquete": no cobres); VTP te paga tu tarifa del tramo al terminarlos.
   Al guardar tarifas, una fila a medio llenar se marca en rojo (no se pierde en silencio) y, si vas a
   quitar la mayoría de las tarifas, hay que marcar «Confirmo quitar las tarifas».
   Si otra persona de tu equipo guardó tarifas mientras tú editabas, tu guardado se rechaza con el aviso
   «Otra persona cambió las tarifas…»: recarga la página y vuelve a hacer tus cambios.
5. **Tablero del despachador**: lo que se hace todo el día (solicitudes y viajes de la línea) va
   arriba, y la configuración (tarifas, mapa y terminales) abajo, en **Configuración de la línea**.
   Arriba ves cuántas solicitudes hay abiertas y cuánto espera la más antigua, cuántos viajes están en
   curso y cuántos conductores están en línea; una solicitud que lleva 5 minutos o más sin tomarse
   se marca «Espera hace N min». Se actualiza solo cada 10 segundos (cada minuto si la pestaña está
   oculta, y el título muestra cuántas solicitudes esperan). Si pierde la conexión o la sesión vence,
   avisa en rojo; con la sesión vencida te lleva a iniciar sesión. «Liberar» pide confirmación, y una
   tarifa mucho mayor que lo habitual en la línea pide confirmar antes de asignar. El teléfono del
   pasajero se ve solo mientras el viaje está en curso.
6. En los viajes terminados ves la calificación del pasajero (1 a 5 estrellas y su comentario).
   Algunos pedidos los carga el soporte por un cliente que escribió por WhatsApp: se atienden
   igual.

## 6. Cobros y liquidaciones

**¿Quién recibe el dinero?** Por defecto, VTP: los pasajeros pagan a las cuentas de la plataforma y
VTP le paga a tu empresa lo que gana. En **Cobros → Lo que se debe entre tu empresa y la plataforma** ves
cuánto te debe VTP (o cuánto le debes tú, si cobras con tus cuentas), por moneda, con el enlace al detalle en
Liquidaciones.

**Pedir cobrar con tus propias cuentas.** En **Cobros → Cobrar con tus propias cuentas** (dueño y administrador):
registra primero al menos una cuenta de cobro activa (más abajo en la misma pantalla; el teléfono, la cédula/RIF y
la cuenta bancaria se revisan al guardar), escribe por qué lo quieres y toca **Pedirle a VTP cobrar con mis cuentas**.
Puedes cancelar la solicitud mientras nadie la responda. VTP la aprueba o la rechaza con un motivo, y la respuesta
queda en **Solicitudes anteriores**. Cuando la aprueba, tu empresa pasa a **cobrar con sus propias cuentas**. Entonces,
en **Cobros**:

1. Carga tus **cuentas de cobro** (pago móvil, transferencia, PIX, USDT): es lo que ven tus
   pasajeros al pagar.
2. Revisa **Por verificar** varias veces al día: busca cada pago en tu banco por el número de
   operación y el concepto (`VTP-…`) y **Confirma** o **Rechaza** con un motivo (los puestos
   esperan hasta 6 horas).
   Para muchos pagos a la vez, usa **Conciliar con el banco**: pega los movimientos de tu banco y
   confirma de una vez los que coinciden en número de operación y monto.
3. Atiende tus **Reembolsos**: devuelve el dinero por el mismo medio y registra la referencia.
4. Págale a VTP su **comisión**; tu saldo en Liquidaciones muestra cuánto debes.

Arriba, las cifras dicen **cuánto espera** lo más antiguo: si un apartado está por vencer
(«un apartado vence en 12 min») verifícalo primero, porque al vencer los puestos se liberan; y en los
reembolsos, cuánto lleva esperando el más antiguo. Lo que se ajusta pocas veces (quién cobra, métodos
permitidos y cuentas) está abajo, en **Configuración de cobros**.

**Métodos de pago.** En **Cobros → Métodos de pago y cuentas de cobro** ves, en una sola lista, cada método con su
estado (se ofrece, falta la cuenta, apagado, bloqueado por VTP) y su cuenta, que se registra o edita en la misma fila.
Ves qué métodos liberó la plataforma para tu empresa. Entre esos, el dueño, administrador o contador puede tocar **Dejar de usar** para no ofrecer uno (y **Volver
a usar** para ofrecerlo otra vez). Lo que bloqueó la plataforma no se puede activar desde aquí. Pagar en efectivo al
abordar siempre está disponible. Si tu empresa cobra con sus cuentas, no puedes desactivar ni eliminar su última
cuenta activa ni dejar de usar su único método disponible: primero pídele a VTP volver a cobrar por la plataforma. Las
cuentas se validan por formato: el banco empieza por su código de 4 dígitos (y la cuenta de 20 dígitos por el mismo
código), el titular lleva nombre, la chave PIX es válida y la dirección USDT corresponde a su red.

Por cada reserva pagada, tu empresa gana la tarifa menos la comisión de la plataforma, en la moneda
de la tarifa. En **Liquidaciones** (dueño y administrador) ves:

- el **saldo** por moneda: vendido, comisión, ganado, lo cobrado por tu empresa, los pagos en cada
  sentido y lo que falta por pagar (o «Debe», si tu empresa le debe la comisión a VTP);
- la **comisión** y la **política de reembolsos** que se aplican a tu empresa;
- las **reservas pagadas** de cada mes, incluidas las canceladas (con monto negativo). Cambia de mes
  con las flechas ‹ › (o «Este mes») y arriba de la lista ves el resumen del mes por moneda: lo
  ganado por tu empresa, cuántas reservas se pagaron, lo pagado por los pasajeros y el cargo por
  servicio. La lista muestra 50 reservas por página: abajo, «Más antiguas →» y «← Más recientes»
  pasan de una página a otra, y el resumen siempre suma **todo el mes**, no solo la página que ves;
- los **pagos recibidos** de VTP, con su referencia.

## 7. Reportes

En **Reportes** (menú Finanzas) los botones **‹ N días antes** y **N días después ›** mueven el periodo
sin escribir fechas (mismo largo que el que estás viendo, sin pasar de hoy). En **Ventas**, lo ganado
por la empresa muestra si subió (▲) o bajó (▼) frente al periodo anterior del mismo largo; si no hay
ventas antes para comparar, no aparece.

**Caja por carro y día** (menú Finanzas, con permiso de finanzas): elige un día y ves, por vehículo, sus viajes con el estado de la caja de cada uno y un estado de cuenta: boletos de la app (sin la comisión), efectivo (lo declarado por el conductor en los viajes cerrados; lo que espera el sistema en los demás), encomiendas cobradas, gastos de la empresa y gastos compartidos por el conductor, y el neto del día. Las monedas no se convierten y las encomiendas por cobrar se muestran aparte. Avisa de las ventas en efectivo que no están en ningún viaje y de los cierres con diferencias. Tiene botón **Imprimir**. Si el vehículo tiene una **regla de reparto** (se define en la ficha del vehículo, en «Reparto entre dueño y conductor», con permiso de finanzas), debajo del neto muestra **lo que toca al dueño** y **lo que toca al conductor**: o bien un porcentaje del neto para el dueño, o bien una cuota diaria que el conductor paga al dueño los días en que el vehículo tuvo viajes. Una pérdida la lleva el dueño; con cuota, si el neto no la alcanza el conductor queda debiendo la diferencia; lo que esté en otra moneda que la cuota es del conductor. Sin regla, solo muestra el neto. Los **vales al conductor** (dinero que le diste por adelantado, a un conductor con cuenta, que lo ve en su app, o a un nombre suelto; se anotan en la ficha del vehículo, en «Vales al conductor») aparecen aparte y no restan del neto: con regla de reparto, el cierre muestra lo que le queda al conductor después de descontarlos (en negativo si ya recibió más de lo que le toca). El saldo del conductor se **arrastra** de un día a otro (hasta 31 días atrás): cada tarjeta muestra el saldo que trae y el saldo al cierre, y un vehículo con regla aparece aunque ese día no haya trabajado si trae saldo. Cuando dueño y conductor se ponen al día, **«Saldar cuentas hasta este día»** (permiso de finanzas) deja de arrastrar lo anterior; «Deshacer el saldo» lo reabre. La tarjeta «Reparto entre dueño y conductor» de la ficha del vehículo muestra el **saldo del conductor hoy**, con un enlace al cierre del día para saldar. Una vez por semana (el primer chequeo del lunes después de las 8:00) el dueño y quienes manejan el dinero reciben un aviso con los vehículos cuyo conductor **debe** saldo, con el monto; si nadie debe, no se envía nada.

**Rentabilidad por salida** (menú Finanzas, dueño y contador): por salida, lo que ganó la empresa
contra los costos que el conductor decidió compartir, con las pérdidas primero. Un conductor que no
comparte sus gastos deja esa salida sin costos: no significa que no los tuviera. No incluye el
efectivo que el conductor vendió por su cuenta. Arriba ves el resumen del periodo (ganado, costos
compartidos, resultado y cuántas salidas dieron pérdida) y puedes filtrar la lista: **Todas**, **Con
costos compartidos** o **Con pérdida**.

**Por unidad** (en la misma pantalla): lo que ganó cada vehículo contra los gastos que tu empresa
anotó en su ficha y los que sus conductores compartieron, con las unidades con pérdida primero. Para
anotar un gasto abre el vehículo en **Vehículos** y usa **Gastos de esta unidad** (gasolina,
repuestos, mantenimiento, peaje, comida u otro; solo el dueño y quien lleva las finanzas pueden
anotar o borrar, y el resto del equipo con acceso a finanzas puede verlos). **Para que un gasto no se
cuente dos veces**: si los conductores compartieron gastos de esa unidad que ninguno de la empresa
cubre, al guardar el formulario te pregunta si el gasto que escribes es el mismo dinero (elige
«Sí, es…» y solo se resta el de la empresa) o «No, es otro gasto». Si ya lo habías anotado, el gasto
sale con la marca **Posible duplicado de un gasto del conductor** y el botón **Es el mismo gasto**;
**Quitar enlace** los vuelve a contar a los dos. Un gasto de la empresa cubre uno solo del conductor.
Si el gasto que anotas es **idéntico** (mismo tipo, moneda, día y monto) a uno que compartió un
conductor y no dices nada, el sistema los enlaza solo y te avisa; si el conductor lo comparte
después, también te avisa (a ti y a quien lleva las finanzas). Cuando los montos o el tipo no
coinciden, al enlazar escribes **por qué** (propina, pago parcial, error) y la lista muestra la
diferencia; se sigue restando el de la empresa. **No es duplicado** deja de sugerirlo. Cada semana
te llega un recordatorio con las unidades que todavía tienen gastos por revisar.
En «Por unidad» ves cuántos posibles duplicados quedan y cuántos gastos están enlazados. Solo cuentan las salidas que corrieron con esa unidad asignada, y el resultado sale solo
donde hay gastos en la misma moneda que ganó (no se convierte entre dólares y bolívares).

Debajo sale **Tarifa para cubrir los costos**: por ruta, cuánto cobrar por pasajero para cubrir los
costos compartidos (sin ganancia), junto a lo que cobras hoy de punta a punta; si tu tarifa de hoy es menor, aparece «Tu tarifa de hoy no cubre los costos». Para que una ruta
aparezca, escribe sus **Kilómetros** en la página de la ruta y espera a tener 3 salidas con costos
compartidos. Es solo una ayuda: la tarifa la fijas tú. Cada lunes, si una ruta perdió dinero la
semana anterior, el dueño recibe un aviso.

En **Reportes** (empresas de autobuses) eliges un rango de días y ves:

- **Ventas** (dueño y administrador): lo vendido, la comisión y lo que gana la empresa, por ruta y
  por día, con las cancelaciones y lo devuelto. Cuadra con las liquidaciones.
- **Efectivo cobrado por los conductores**: los pasajeros que tus conductores anotaron como pagados
  en efectivo, por ruta. No lleva comisión ni entra en la liquidación.
- **Ocupación** (quien puede ver los viajes): por cada salida con reservas, la capacidad, los
  puestos vendidos, cuántos abordaron y el porcentaje de ocupación, y los totales por ruta.
- **Puntualidad**: por ruta, cuántas salidas fueron puntuales (hasta 10 minutos de retraso), el
  retraso promedio y el peor; al abrir «Paradas de la ruta» ves lo mismo en cada parada. Sale de lo
  que marcan tus conductores («Salí» y «Llegué»): una parada sin marcas no cuenta como retraso.
  Debajo, **Reportes de los pasajeros**: por ruta, cuántos reportaron un problema (la salida no
  ocurrió, manejo peligroso…). Son lo que declara el pasajero, sin verificar: sirven para ver
  patrones. Y **Posibles desvíos de ruta**: si tu conductor comparte su ubicación y el carro se
  aleja más de 3 km de la línea entre las paradas durante al menos 3 minutos, se cuenta como
  desvío. Es solo una pista (el camino real no es recto) y solo funciona en rutas con mapa en
  vivo y todas sus paradas ubicadas; no se guarda por dónde pasó el carro.

**Descargar CSV** baja cada reporte para abrirlo en Excel, Google Sheets o LibreOffice.

## Liquidaciones: cancelaciones

Si un pasajero cancela, el reembolso se descuenta de lo que ganaste por esa reserva; la plataforma
conserva su comisión. Si ya cobraste y luego hay una cancelación, el saldo puede quedar negativo y
se descuenta del próximo pago. Para negociar otra comisión u otros tramos de reembolso, habla con
la administración de VTP.

## Caja por viaje (cierres de caja)

En el menú **Finanzas → Caja por viaje** (permiso de reportes) ves, por viaje, cuántos pasajeros
abordaron, el efectivo que el sistema esperaba y el que declaró el conductor. Las diferencias
(falta o sobra efectivo, reservas de pago a bordo que nunca abordaron) quedan **Por revisar**:
quien tiene permiso de finanzas escribe una nota y las marca como revisadas. El cierre no mueve
dinero; solo deja constancia.

Arriba ves cuántos cierres esperan revisión, cuánto efectivo falta y cuánto sobra en ellos, y qué
porcentaje de los últimos 30 días cuadró. Las pestañas **Por revisar**, **Revisados** y **Cuadran**
llevan su conteo; en las dos últimas eliges los últimos 7, 30 o 90 días, y con varios conductores
puedes filtrar por uno. Lo que está por revisar nunca se oculta por su fecha, y sale primero lo más
antiguo. Cada cierre tiene un enlace **Ver pasajeros** a la lista de esa salida.

## Vincular tu línea con un terminal

Para que un terminal pueda leer los QR de tu personal y tus vehículos, tu línea debe estar vinculada a él: el dueño
de la línea pide el vínculo al terminal y el terminal lo acepta (sección **Terminales** de la barra lateral del portal). Cualquiera de las dos partes puede terminarlo y la lectura se cierra de inmediato. La otra organización recibe un aviso (app y correo) con cada cambio.

En la página, arriba de la lista, un aviso dice qué espera respuesta («1 línea espera tu respuesta» en el terminal; «1 solicitud espera que el terminal la acepte» en la línea). Las solicitudes pendientes van primero, cada vínculo muestra su estado y cuándo se pidió y se aceptó, y los terminados quedan plegados al final.

## Encomiendas

Si tu línea también lleva paquetes, entra a **Encomiendas** en el menú (lo ven el dueño, el administrador, el despachador, el taquillero y el conductor). Elige el tramo, escribe remitente y destinatario con sus teléfonos, qué lleva, el tamaño y el monto que cobras en efectivo, y di si paga el remitente o el destinatario. Al registrarla sale un **código de seguimiento**: dáselo al remitente, que lo escribe en `/es/encomiendas` para ver dónde va su paquete (sin cuenta y sin ver datos personales). Marca **Cargada** cuando sale, **Llegó al destino** cuando llega y **Entregar** cuando el destinatario te dice su **PIN de 4 dígitos**. Si no se puede llevar, **Cancelar** con el motivo. Por ahora VTP no cobra comisión por las encomiendas.

La página de **Encomiendas** abre en las **Abiertas** (las que aún tienes en tus manos), con pestañas por estado y su cantidad, y un buscador por código, nombre, teléfono o contenido. Arriba ves cuánto te falta **por cobrar** (por moneda), cuántas están **por cargar**, **en camino** y cuántas llevan **2 días o más en el destino sin recoger**; en ese caso aparece un aviso. En las que llegaron, **Avisar por WhatsApp** abre un mensaje al destinatario con el código (sin el PIN). Para registrar una nueva, abre **+ Registrar una encomienda** (si no tienes ninguna abierta ya aparece desplegado).

## Salidas que salen cuando se llenan

Al agregar un horario puedes poner **Sale cuando se llena** con el mínimo de pasajeros (2 hasta los puestos). La hora es la más temprana; el pasajero ve «faltan N de M» y, cuando se completan los pagos, recibe el aviso de que sale. Si no se llena, cancela la salida con motivo desde el despacho. No se combina con frecuencia.

## Puestos vacíos pagables (línea de la plataforma)

Solo en la línea operada por la plataforma: al agregar un horario de una sola salida y hasta 8 puestos puedes marcar **Puestos vacíos pagables**. El pasajero podrá pagar los puestos libres para salir ya o viajar solo. El precio por puesto vacío es un % de la tarifa (50 a 100); si lo dejas vacío usa el de la plataforma. En cada horario puedes cambiarlo o apagarlo con **Puestos vacíos**. En tu lista de pasajeros esos puestos no aparecen: no son personas ni llevan boleto.

## Teléfonos de los conductores

En **Viajes → Teléfonos** (permiso de miembros) ves los teléfonos con los que tu equipo aborda pasajeros. El primer teléfono de cada persona queda aprobado solo. Si abordan desde otro (cambio o préstamo de teléfono), esos abordajes **se aceptan** pero aparecen en **Incidencias** como "Teléfono sin aprobar" hasta que lo apruebes. Si se pierde o roban un teléfono, **revócalo**: los abordajes que lleguen de él no se aceptan y el pasajero puede abordar de nuevo en otro teléfono. Cada persona puede tener hasta 5 teléfonos registrados.

La página junta los teléfonos **por persona** (con cuántos lleva de los 5 permitidos) y pone primero a quien tiene uno esperando. Arriba ves cuántos hay por aprobar, aprobados, revocados y cuántas personas. Las pestañas filtran por estado y, con más de tres personas, puedes buscar por nombre. Un teléfono aprobado que nadie usa desde hace 30 días o más lleva la marca **Sin uso hace tiempo**: suele ser un teléfono cambiado o de alguien que ya no trabaja contigo, y conviene revocarlo.

### Totales en una sola moneda y medio de pago

En **Ventas** ves, además de una tarjeta por moneda, una línea con **todo junto** en dólares y en bolívares: cada venta se valora con la tasa BCV del día en que se registró, así que el total no cambia si la tasa se mueve después. También hay una tabla **Medio de pago** (pago móvil, transferencia, PIX, USDT, efectivo a bordo, paquete de viajes). Las ventas anteriores a esta función aparecen como "Sin dato". Si algún movimiento no tenía tasa BCV cargada, no entra en el total y el reporte lo avisa. El CSV incluye las filas por medio de pago y los dos totales.

En **Liquidación → Reservas pagadas del mes** cada movimiento muestra ahora el **medio de pago** y, debajo del monto, la **tasa BCV** con la que se valoró. Las cifras fiscales (libro de ventas) siguen usando la tasa BCV del día de emisión de cada factura, que puede ser distinta a la del día de la venta.
