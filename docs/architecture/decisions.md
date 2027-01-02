# Decisiones de arquitectura

ADR livianos (registros de decisiones de arquitectura). Agrega una entrada nueva en lugar de
reescribir una vieja; marca las que quedan reemplazadas. Cada ADR describe lo que se decidió en su
momento, así que puede mencionar como futuro algo que ya existe.

**Numeración.** Cada ADR tiene un número único: antes de crear uno, mira el último en `main`
(`grep "^## ADR-" docs/architecture/decisions.md | tail`). Seis números salieron repetidos por
PR que se escribieron a la vez y se renumeraron después; si lees un commit viejo, la equivalencia
es: «Confirmación antes de las acciones difíciles de deshacer» 282 → 333; «Las apps se refrescan
al llegar un aviso push» 287 → 334; «La app de pasajero guarda la última respuesta» 291 → 335;
«Doble conteo de gastos» 298 → 336; «Mapa en la web del seguimiento del taxi» 307 → 337;
«Seguimiento en vivo de las encomiendas» 311 → 338. Los demás conservan su número.

## ADR-001: Un monorepo con apps separadas

**Decisión.** Un solo repositorio Git (`venezuela-transport-platform`) con un pnpm workspace y
Turborepo, con cada aplicación aislada en `apps/*`.

**Por qué.** Una persona (o un equipo pequeño) mantiene todo; los cambios de contrato de la API y
sus consumidores pueden entrar en un mismo PR; un solo pipeline de CI y un solo conjunto de
herramientas; no hay que sincronizar versiones entre repositorios. Turborepo solo corre las tareas
de los paquetes afectados y guarda en caché el resto.

**Compromisos.** La CI y las instalaciones abarcan más código; los permisos del repositorio son
todo o nada. Si una app necesita más adelante un equipo o un control de acceso aparte,
`git subtree split` puede extraerla.

**Descartado.** Cuatro repositorios (costo de sincronización sin beneficio actual).

## ADR-002: Repositorio separado de PlayRKE

La máquina en la que se preparó esto ya tenía el proyecto PlayRKE, que no tiene relación (Laravel

- Nuxt). Esta plataforma vive en su **propio** repositorio, para que ni el historial, ni la CI, ni
  las herramientas de un proyecto afecten al otro. No se copió nada de PlayRKE.

## ADR-003: Versiones del runtime y del gestor de paquetes

| Elección             | Por qué                                                                                                                                        |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js **24 LTS**   | La LTS activa actual. Se descartó Node 22 porque `@nestjs/schematics` 12 exige `>=22.22.3` y la 24 tiene una ventana de soporte más larga.     |
| pnpm **10.34.x**     | Línea madura, soportada por completo por Expo, Turborepo y `pnpm/action-setup`. Existen pnpm 11 y 12; se actualizará a propósito más adelante. |
| TypeScript **6.0.x** | TypeScript 7 ya salió, pero `typescript-eslint` 8 soporta `<6.1`. Se revisará cuando agregue soporte para TS 7.                                |
| ESLint **9.39.x**    | ESLint 10 ya salió, pero `eslint-config-expo` depende de `eslint-plugin-react`/`-import`, que solo declaran soporte hasta ESLint 9.            |
| `catalog:` de pnpm   | Las versiones compartidas (TypeScript, React, ESLint, zod, vitest…) se declaran una sola vez en `pnpm-workspace.yaml`.                         |

## ADR-004: Versiones de los frameworks y generadores

Todas las apps se crearon con sus generadores oficiales (`create-next-app@16.4.2`,
`create-expo-app` con la plantilla `blank-typescript` del SDK 58, `@nestjs/cli@12`) y luego se
recortaron. Consecuencias importantes:

- **NestJS 12 es ESM** (`"type": "module"`, sufijos `.js` en los imports) y su CLI ahora genera
  **Vitest** en lugar de Jest; nos quedamos con Vitest. Su `oxlint` por defecto se reemplazó por
  ESLint para que todos los paquetes usen el mismo linter.
- **Next.js 16.4** usa Turbopack y `@tailwindcss/turbopack`; `cacheComponents` y
  `partialPrefetching` se dejan activados como vienen. Se quitaron las Google Fonts para que la
  compilación funcione sin conexión y no dependa de descargar fuentes de terceros.
- **Expo SDK 58** con Expo Router; las rutas viven en `src/app/`. Las carpetas nativas `ios/` y
  `android/` se generan (CNG) y están ignoradas por git.

## ADR-005: `node_modules` aislados de pnpm (sin hoisting)

La configuración de Metro del SDK 58 de Expo maneja la estructura aislada de pnpm; las dos apps se
verificaron con `expo export` para Android e iOS. Por eso **no** definimos `node-linker=hoisted`.
Si una biblioteca nativa futura falla con el aislamiento, cambiar a `node-linker=hoisted` en
`.npmrc` es la alternativa documentada.

## ADR-006: shadcn/ui instalado a mano

El entorno usado para la preparación inicial no llegaba a `ui.shadcn.com`, así que shadcn/ui se
configuró siguiendo su guía de instalación manual: `components.json`, `src/lib/utils.ts` (`cn`),
los tokens del tema en `globals.css` y el componente `Button`. La CLI funciona normalmente en una
red sin restricciones: `pnpm --filter @vtp/web exec shadcn add <componente>`.

## ADR-007: Drizzle ORM con migraciones SQL versionadas

_Reemplaza la decisión inicial de "posponer el ORM" del PR de la base del proyecto._

**Decisión.** Drizzle ORM (`drizzle-orm` 0.45) para las consultas y `drizzle-kit` 0.31 para
generar las migraciones SQL. Las migraciones las aplica nuestro propio ejecutor
(`apps/api/src/database/migrate.ts`, `pnpm db:migrate`), que usa el migrador de Drizzle y su tabla
`drizzle.__drizzle_migrations`.

**Por qué.** Las migraciones generadas son archivos SQL simples y revisables; las migraciones SQL
escritas a mano (`--custom`) cubren las funciones de PostGIS que el DSL del esquema no cubre; las
consultas quedan cerca de SQL y con tipos completos; no hay paso de generación de código ni un
binario de motor (a diferencia de Prisma, cuyo soporte de PostGIS es más débil). Kysely quedó en
segundo lugar; necesita una herramienta de migraciones aparte.

**Cómo funciona.**

| Pieza                             | Ubicación                                                                                    |
| --------------------------------- | -------------------------------------------------------------------------------------------- |
| Tablas de los módulos             | `src/modules/<nombre>/<nombre>.schema.ts`, reexportadas desde `src/database/schema.ts`       |
| Migraciones                       | `apps/api/drizzle/NNNN_<nombre>.sql` + el diario y las instantáneas de `meta/` (súbelo todo) |
| Generar tras un cambio de esquema | `pnpm db:generate --name=<cambio>`                                                           |
| Migración SQL escrita a mano      | `pnpm --filter @vtp/api exec drizzle-kit generate --custom --name=<cambio>`                  |
| Aplicar                           | `pnpm db:migrate` (desarrollo) · `node dist/database/migrate.js` (imagen de producción)      |
| Consultar desde un módulo         | inyecta `DatabaseService` y usa `database.db` (Drizzle) o `database.pool` (SQL directo)      |

`0000_baseline_extensions.sql` crea `postgis`, `pgcrypto`, `citext` y `pg_trgm` con
`IF NOT EXISTS`, así las bases de datos de producción que nunca corrieron el SQL de inicialización
de Docker también las tienen. PostGIS no es una extensión de confianza: en bases de datos
administradas, puede que un administrador tenga que crearla primero.

La CI aplica las migraciones dos veces (idempotencia) y falla si `db:generate` produciría una
migración que no está en el repositorio (desfase del esquema).

**Reglas de las migraciones.**

- Las migraciones se suben al repositorio, se revisan como código, solo avanzan en producción y
  corren como un paso aparte del despliegue _antes_ de que arranque la nueva versión de la API
  (nunca automáticamente al arrancar la app).
- Nunca edites una migración que ya se aplicó en algún entorno compartido; agrega una nueva.
- `infrastructure/docker/postgres/init/` solo activa extensiones. Corre una vez sobre un volumen
  vacío y nunca debe contener tablas.
- Los cambios destructivos usan expandir → migrar los datos → contraer a lo largo de varias
  versiones.

## ADR-008: Redis opcional con un perfil de Compose

Redis está definido bajo el perfil `redis` y `pnpm infra:up` no lo arranca. BullMQ **no** está
instalado. Se agregará con el primer trabajo en segundo plano real (notificaciones,
liquidaciones). `REDIS_URL` se valida si está definida y se ignora si no.

## ADR-009: Configuración y secretos

- Cada app valida su propio entorno al arrancar (API: zod en `config/env.schema.ts`; web:
  `src/lib/env.ts`; móvil: `src/config/env.ts`).
- Los secretos solo existen del lado del servidor (API). Los valores `NEXT_PUBLIC_*` y
  `EXPO_PUBLIC_*` son **públicos por definición** — viajan dentro de los bundles del navegador y de
  los binarios de las apps.
- Producción lee variables de entorno reales; la API ignora los archivos `.env` cuando
  `NODE_ENV=production`.

## ADR-010: Herramientas de pruebas

Vitest para la API, los paquetes compartidos y las utilidades de la web; `jest-expo` para las apps
móviles (el camino soportado por Expo). Las pruebas e2e de la API usan Supertest contra la
configuración real de la app (`configureApp`) y, en la CI, un contenedor de servicio con PostGIS.

## ADR-011: Lo que deliberadamente no agregamos

Kubernetes, Terraform, microservicios, observabilidad de pago, una biblioteca de componentes
compartida entre la web y el móvil, GraphQL y un proveedor de autenticación. Cada uno necesita
antes un requisito concreto.

## ADR-012: Imágenes y Compose de referencia para producción

Dockerfiles multietapa sobre `node:24.22.0-trixie-slim` (glibc, así los módulos nativos no
necesitan recompilarse para musl) y un stack de Compose para un solo VPS con **Caddy** para HTTPS
automático. Se eligió sobre Nginx + certbot porque tiene menos piezas. Las imágenes se construyen
en la CI pero no se publican; publicar y desplegar necesita credenciales del registro y una
decisión explícita. Tamaño de las imágenes al crearlas: API ≈ 490 MB, web ≈ 390 MB (casi todo es la
imagen base de Node).

## ADR-013: Tokens de sesión opacos, contraseñas con scrypt y códigos de un solo uso

**Decisión.** Tokens de acceso y de renovación aleatorios y opacos, guardados como hashes HMAC en
una tabla `sessions`, en lugar de JWT. Contraseñas con el scrypt integrado de Node. Los pasajeros
pueden iniciar sesión con correo + contraseña o con códigos de un solo uso (SMS, WhatsApp,
correo); las cuentas del personal son los mismos usuarios, con membresías en organizaciones
agregadas por invitación o tras la aprobación KYC.

**Por qué.** Cada sesión se puede revocar de inmediato (cierre de sesión, suspensión, reutilización
del token) sin una lista de bloqueo; no hay que administrar claves de firma; la búsqueda por
solicitud es una consulta indexada, que está bien a esta escala y se puede cachear más adelante.
scrypt no necesita módulos nativos. Los códigos cubren a los usuarios sin correo, algo común entre
los pasajeros en Venezuela.

**Compromisos.** Cada solicitud autenticada consulta la base de datos; si eso se vuelve un cuello
de botella, se cachean las sesiones en Redis. Enviar códigos cuesta dinero por mensaje, por eso
tiene límites por destino y por IP, y queda `disabled` en producción hasta elegir un proveedor.

## ADR-014: Roles de organización en el código, invitaciones ligadas a contactos verificados

**Decisión.** Un solo enum de roles de organización, una lista de roles permitidos por tipo (las
líneas de taxis no tienen taquilleros ni inspectores) y una matriz rol → permiso definida en
`@vtp/shared-types`, aplicada por la API con una guardia de ruta. Las invitaciones apuntan a un
correo o teléfono, y las acepta un usuario con sesión que haya verificado ese contacto; no hay
enlaces ni tokens de invitación.

**Por qué.** Una matriz fija es fácil de revisar y probar, y alcanza para los roles conocidos; los
roles personalizados por empresa pueden llegar después si las empresas los piden. Las invitaciones
ligadas a un contacto no necesitan un secreto extra, funcionan antes de que exista un proveedor de
SMS o correo, y no le sirven a quien intercepte un mensaje.

**Compromisos.** Cambiar los permisos de un rol es un cambio de código y una nueva versión. Un rol
por membresía: una persona que despacha y también conduce necesita el rol más amplio (por ejemplo,
dueño o administrador) o ampliar la matriz.

## ADR-015: Solicitudes KYC con revisión de la plataforma y consentimiento de la organización

**Decisión.** Los conductores y el personal que no fueron invitados envían una solicitud con
documentos. Los revisores de la plataforma verifican la identidad y los documentos; si el
solicitante indicó una organización, esa organización luego lo acepta o lo rechaza. Los archivos
pasan por una interfaz `FileStorage`, por ahora en el disco local.

**Por qué.** El KYC es responsabilidad de la plataforma (verificaciones consistentes, un solo lugar
para los datos personales), mientras que contratar sigue siendo decisión de la organización. Una
interfaz de almacenamiento permite que el MVP corra en un VPS y pase a un almacenamiento compatible
con S3 sin tocar el código de negocio.

**Compromisos.** El almacenamiento local ata la API a un servidor, y su volumen debe respaldarse
junto con la base de datos. Todavía no hay verificación automática de identidad: los revisores
revisan los documentos a mano.

## ADR-016: Paquete de sesión móvil compartido, tokens en el llavero del dispositivo

**Decisión.** `packages/mobile-core` (`@vtp/mobile-core`) contiene el cliente de la API, el manejo
de la sesión, un pequeño kit de interfaz y las pantallas de inicio de sesión y registro que usan
las dos apps Expo. Metro lo consume como código fuente TypeScript (sin paso de compilación). Los
tokens se guardan con `expo-secure-store` (Keychain de iOS / Android Keystore,
`WHEN_UNLOCKED_THIS_DEVICE_ONLY`). Las pantallas de cada funcionalidad se quedan dentro de cada
app.

**Por qué.** El inicio de sesión, la renovación de tokens y el almacenamiento seguro son sensibles
para la seguridad e idénticos en las dos apps; dos copias terminarían diferenciándose. Los tokens
de renovación rotan y una reutilización revoca la sesión, así que la lógica de renovación
serializada debe existir una sola vez y tener pruebas unitarias.

**Compromisos.** Un cambio en las pantallas compartidas llega en la siguiente versión de ambas
apps. `react` y `react-native` deben tener la misma versión en el paquete y en las apps, o Metro
empaqueta dos copias de React; el trabajo de bundles móviles de la CI no detectaría la duplicación,
así que mantenlos en el catálogo o fijados igual. La vista previa en el navegador
(`expo start --web`) no tiene almacenamiento seguro y guarda la sesión solo en memoria.

## ADR-017: Un módulo de red, salidas calculadas a partir de los horarios

**Decisión.** Paradas, rutas, tarifas y horarios viven en un módulo `network`. Las paradas son un
catálogo compartido administrado por el personal de la plataforma; las rutas guardan los minutos
de viaje desde el origen para cada parada; los horarios son recurrentes (hora, días de la semana,
vigencia). Las salidas se calculan al buscar en lugar de guardarse como viajes. Las tarifas son
por par de paradas, en `USD` o `VES`.

**Por qué.** Estos conceptos cambian juntos y son pequeños; módulos separados agregarían conexiones
sin límites reales. Un catálogo de paradas compartido es lo que hace posible buscar entre empresas.
Calcular las salidas mantiene al mínimo los datos que mantiene una empresa (un bus nocturno es una
fila, no 365), y los desfases de viaje hacen exactas las horas nocturnas y de paradas intermedias.

**Compromisos.** Todavía no hay estado por viaje: cancelar una salida concreta o apartar puestos
necesita un registro de viaje, que agregarán las reservas (generado con el mismo cálculo). Las
empresas dependen del personal para agregar las paradas que falten. Los precios no se convierten
entre monedas.

## ADR-018: La plataforma cobra los pagos, verificados automáticamente mediante adaptadores de proveedores

**Decisión.** Los pasajeros le pagan a la plataforma, no a la empresa, por pago móvil,
transferencia bancaria, PIX o USDT. Los pagos se confirman automáticamente: cada método es un
adaptador `PaymentProvider` detrás de una sola interfaz (crear la instrucción de pago, recibir o
consultar su confirmación). Hasta que se contraten proveedores reales, un **proveedor simulado**
mueve todo el flujo en desarrollo y en las pruebas. Los montos se convierten con una tasa de
cambio que fija cada empresa y se congelan al hacer la reserva. La plataforma lleva un registro de
lo que le debe a cada empresa (tarifas menos comisión). Los puestos se eligen en el mapa de
puestos de la empresa (`fleet`).

**Por qué.** Lo decidió el dueño del producto. Un solo pago para todas las empresas, un solo lugar
para verificar los pagos y emitir los boletos, y un modelo de comisión. Los adaptadores mantienen
reemplazable cada banco, institución PIX o vigilante de blockchain, y sus credenciales solo en la
configuración del servidor.

**Compromisos y requisitos previos.** La verificación real necesita contratos y acceso a las APIs
de los proveedores (un banco o pasarela venezolana para pago móvil y transferencias, una
institución PIX y una billetera en una red elegida para USDT); sus claves van en variables de
entorno, nunca en el código ni en un chat. Cobrar dinero por cuenta de terceros y aceptar
criptomonedas puede requerir registros o licencias en Venezuela y Brasil: hace falta una revisión
legal antes de producción. La plataforma también asume la conciliación, los reembolsos y los pagos
a las empresas.

## ADR-019: CircleCI para los pipelines

> Reemplazado por ADR-023 y ADR-070: la CI es solo GitHub Actions; `.circleci/` ya no existe.

**Decisión.** La integración continua corre en CircleCI (`.circleci/config.yml`) en lugar de
GitHub Actions, por decisión del dueño del producto. Los trabajos son los mismos de antes:
calidad, pruebas e2e de la API con PostGIS, bundles móviles e imágenes de producción. La
configuración no usa orbs, solo pasos de shell sobre la imagen oficial `node:24.22.0-trixie` (el
mismo Node que `.nvmrc` y producción) y una máquina virtual `machine` para construir con Docker.

**Por qué.** Los pipelines del equipo viven en CircleCI. Usar shell simple mantiene la
configuración legible, hace que cada paso se pueda reproducir en local
(`docker run node:24.22.0-trixie …`) y evita código de orbs de terceros con acceso a la
compilación.

**Compromisos.** El dueño del repositorio debe conectar el proyecto de CircleCI y configurar los
checks obligatorios en GitHub. La imagen de Node se fija a mano (Dependabot no actualiza la
configuración de CircleCI). Los executors `machine` cuestan más créditos que los de Docker.

## ADR-020: Viajes creados bajo demanda; puestos ocupados durante todo el viaje

**Decisión.** La fila de un viaje (horario + fecha de servicio) se crea con la primera reserva y
guarda una copia del mapa de puestos. Los puestos se apartan por `BOOKING_HOLD_MINUTES` y quedan
ocupados durante todo el viaje. Un índice único parcial sobre las filas activas `(viaje, puesto)`
es la garantía contra la doble venta; los apartados vencidos se liberan al vuelo en lugar de con
un trabajo en segundo plano.

**Por qué.** Las salidas siguen calculándose (ADR-017) y solo las reservadas tienen estado. El
índice de la base de datos resiste la concurrencia sin bloqueos en la aplicación. La expiración al
vuelo no necesita un programador de tareas en un solo VPS.

**Compromisos.** Un puesto liberado en una parada intermedia no se revende. Los conteos de las
lecturas públicas filtran por `expiresAt`, así que las filas vencidas quedan hasta que la siguiente
reserva de ese viaje las toque; se puede agregar una limpieza periódica cuando exista un ejecutor
de trabajos.

## ADR-021: Montos congelados por pago; los boletos son ids aleatorios en un QR

**Decisión.** El monto convertido y la tasa se congelan cuando el pasajero elige un método de pago
(no al apartar los puestos), así un cambio de tasa durante el apartado solo se aplica a una nueva
elección. El dinero solo confirma una reserva mientras siga `held`, incluido un apartado vencido
cuyos puestos todavía no se liberaron; cualquier otro dinero queda como `refund_due`. Sin
proveedores reales, la API usa un **proveedor simulado** que la configuración de producción
rechaza. El QR de un boleto lleva `VTP1.<id aleatorio>`, que los inspectores de la empresa validan
en línea; el primer escaneo marca el abordaje.

**Por qué.** La tasa que ve el pasajero es la tasa que se cobra. Confirmar solo reservas apartadas
mantiene la garantía de puestos del ADR-020 sin reservar puestos después de su apartado. Un id
aleatorio en el QR no lleva datos personales ni necesita una clave de firma; la validación en línea
es lo que detecta los QR copiados.

**Compromisos.** Los reembolsos son manuales hasta que existan las liquidaciones. La validación
necesita conexión; escanear sin conexión necesitaría QR firmados y sincronizar los abordajes. Los
pagos simulados nunca deben activarse donde reservan pasajeros reales.

## ADR-022: Un runner propio de GitHub Actions junto a CircleCI

> Reemplazado en parte por ADR-023: el runner propio queda solo para ejecuciones manuales. CircleCI desapareció (ADR-070).

**Decisión.** `.github/workflows/self-hosted-ci.yml` corre los trabajos de CircleCI en un runner de
GitHub Actions instalado en la computadora Windows del mantenedor, dentro de Ubuntu en WSL 2 con
Docker Desktop. Los trabajos usan los mismos contenedores que CircleCI (`node:24.22.0-trixie`,
`postgis/postgis:18-3.6`) y solo corren en runners con la etiqueta `vtp`; los pull requests de
forks nunca corren en él. CircleCI sigue como pipeline en la nube (ADR-019); el dueño elige qué
checks son obligatorios.

**Por qué.** Se acabaron los créditos de la CI en la nube. GitHub no cobra minutos por los runners
propios, los trabajos quedan idénticos y no hay que alojar nada más. Hace falta WSL porque GitHub
solo corre contenedores de trabajo y de servicio en runners Linux.

**Compromisos.** Los checks solo corren mientras la computadora está encendida; los trabajos corren
uno tras otro. El runner ejecuta el código de los pull requests en una computadora personal, así
que el repositorio debe seguir siendo privado y se saltan los pull requests de forks. Dependabot
vuelve a vigilar las versiones de las acciones.

## ADR-023: CI en las máquinas de GitHub; el repositorio es público

**Decisión.** El repositorio se hizo público y la CI principal pasó a
`.github/workflows/ci.yml`, que corre los mismos cuatro trabajos en las máquinas de GitHub
(`ubuntu-latest`) con los mismos contenedores. El runner propio (ADR-022) queda solo para
ejecuciones manuales (`workflow_dispatch`). CircleCI sigue configurado pero ya no es necesario.

**Por qué.** GitHub no cobra minutos de Actions en repositorios públicos, así que la CI corre en
cada pull request sin depender de una computadora encendida ni de créditos. Además se activan
gratis el escaneo de secretos con bloqueo al hacer push y el análisis de código.

**Compromisos.** El código y la documentación son públicos y quedan archivados por terceros aunque
el repositorio vuelva a ser privado. Nunca debe subirse un secreto (el historial se revisó antes de
publicarlo y estaba limpio). Los pull requests de forks corren en máquinas desechables de GitHub,
con un token de solo lectura y sin secretos; GitHub desaconseja construirlos en runners propios
de repositorios públicos, por eso el runner propio ya no se activa con pull requests.

## ADR-024: Un libro de ganancias por reserva, en la moneda de la tarifa, con comisión por empresa

**Decisión.** Cada reserva pagada escribe una fila inmutable con lo que gana la empresa (tarifa
menos comisión), en la misma transacción que la confirma y en la moneda de la tarifa. La comisión
es un porcentaje por defecto de la plataforma (al principio una variable de entorno; desde el
ADR-025, editable en la base de datos) que un administrador puede reemplazar para una empresa. Los pagos a las empresas
se registran a mano, nunca por encima del saldo, y un error se anula en vez de editarse. Ver
[settlements.md](settlements.md).

**Por qué.** Es la recomendación de la hoja de ruta: un valor por defecto permite empezar y la
comisión por empresa permite negociar con las grandes sin cambiar código. Guardar la comisión y los
montos en cada fila hace que el saldo de una empresa no cambie cuando cambia la comisión, y que se
pueda explicar fila por fila. Contar en la moneda de la tarifa deja el riesgo de cambio con quien
fija la tasa (la empresa) y evita convertir dos veces.

**Compromisos.** Hasta que se fije la comisión real, la plataforma no gana nada por los boletos.
Los pagos a las empresas y los reembolsos son transferencias manuales que hay que registrar; un
proveedor de pagos podría automatizarlos más adelante. El saldo se calcula sumando filas cada vez:
alcanza para miles de reservas por empresa; con mucho más volumen convendrá guardar saldos
mensuales.

## ADR-025: Política de comisión y reembolsos editable; la plataforma conserva su comisión

**Decisión.** La comisión y los tramos de reembolso viven en la base de datos: una política general
(`platform_settings`: 8 %; 100 % de reembolso hasta 48 h antes, 50 % hasta 2 h antes, nada después)
y una política opcional por empresa (`organization_policies`), ambas editables por los
administradores de la plataforma. Reemplaza a `PLATFORM_COMMISSION_PERCENT`. El pasajero cancela
una reserva pagada hasta que sale el autobús o alguien de la reserva aborda; el reembolso es el
porcentaje del tramo sobre lo que pagó, en su moneda. En el libro de la empresa la cancelación es
una fila negativa: el reembolso sale de lo ganado por la empresa y la plataforma conserva su
comisión, salvo la parte de un reembolso que supere lo ganado. Ver [settlements.md](settlements.md).

**Por qué.** Lo decidió el dueño del producto: la comisión y los tramos deben poder cambiarse sin
desplegar, en general y por empresa, y la comisión no se devuelve. Que la diferencia de un
reembolso casi total salga de la comisión evita que una empresa termine debiendo dinero por un
puesto que no vendió. Los tramos se leen al cancelar y la comisión se fija al pagar, así una
reserva se explica con la política vigente en cada momento.

**Compromisos.** El pasajero no ve todavía la política antes de pagar (solo al cancelar). Si la
empresa ya cobró, una cancelación posterior puede dejar su saldo negativo, que se descuenta de los
pagos siguientes. Los reembolsos siguen siendo transferencias manuales registradas en la cola.

## ADR-026: Notificaciones por push (Expo) y correo (SMTP); los códigos de acceso, por correo

**Decisión.** Las notificaciones salen por dos canales: push en las apps mediante el servicio de
push de Expo, y correo por cualquier servidor SMTP. Los códigos de acceso se envían por correo
(`OTP_DELIVERY=email`); los de SMS y WhatsApp quedan sin proveedor. Cada aviso se envía después de
la acción que lo causa, en segundo plano, y queda registrado; un fallo nunca deshace la acción. En
desarrollo, los correos van a Mailpit o al log. Ver [notifications.md](notifications.md).

**Por qué.** Lo decidió el dueño del producto. Push es gratis y es lo que más se ve en el teléfono;
el correo es barato, no depende de las operadoras venezolanas y sirve para los códigos y para los
comprobantes (pago, reembolso). SMTP genérico evita atarse a un proveedor: se cambia con variables
de entorno. El servicio de Expo no necesita SDK ni claves para empezar.

**Compromisos.** El push necesita un proyecto de EAS (pendiente, junto con los nombres de los
paquetes de Android); sin él, solo llega el correo. Quien entra solo con un teléfono no puede
recibir códigos hasta que haya un proveedor de SMS o WhatsApp. Los envíos en segundo plano se
pierden si la API se reinicia justo en ese momento (queda la acción hecha, pero no el aviso); con
más volumen convendrá una cola persistente.

## ADR-027: Pagos verificados a mano a las cuentas de la plataforma; después, cobro por empresa

**Decisión.** Mientras no haya adaptadores de bancos o pasarelas, el proveedor `manual` (por
defecto en producción) muestra las **cuentas de cobro de la plataforma** que el administrador
carga por método. El pasajero paga con el concepto que le da la app y escribe el **número de
operación** ("Ya pagué"); un administrador lo busca en el banco y **confirma** (con el monto que
llegó) o **rechaza** con un motivo que ve el pasajero. Mientras espera, la reserva sigue apartada
hasta 6 horas (nunca después de la salida); un rechazo da un apartado nuevo de 15 minutos para
intentarlo otra vez. Confirmar pasa por el mismo `PaymentsService.receive` de los adaptadores, así
que el libro de liquidaciones, los reembolsos y los avisos no cambian. Ver
[payments.md](payments.md#pagos-verificados-a-mano).

El segundo paso, decidido por el dueño del producto, es **híbrido y configurable por empresa**:
por defecto cobra la plataforma (y le paga a cada empresa lo que gana); un administrador puede
hacer que una empresa cobre con sus propias cuentas (`organization_policies.payment_collection`).
Entonces la empresa verifica sus pagos y hace sus reembolsos en el portal, y le debe la comisión a
la plataforma: el libro anota quién cobró cada reserva (`settlement_entries.collected_by`) y el
saldo queda negativo hasta que la empresa paga (`payouts.direction = from_operator`). Ver
[payments.md](payments.md#cobro-por-empresa) y [settlements.md](settlements.md).

**Por qué.** Sin esto no se puede vender ningún boleto: los contratos con bancos y la revisión
legal tardan, y en Venezuela pagar por pago móvil y enviar la referencia es lo habitual. No
necesita credenciales ni costos.

**Compromisos.** Alguien tiene que mirar la cola de **Pagos** con frecuencia; un pago que nadie
verifica en 6 horas deja vencer el apartado y, si el dinero llegó, se reembolsa. Las cuentas que
ve el pasajero son de la plataforma: la revisión legal de cobrar por cuenta de terceros (ADR-018)
sigue pendiente antes de operar con dinero real.

## ADR-028: Varias ciudades con zonas operativas en una sola base de datos

**Decisión.** Una **zona operativa** (`operating_zones`) es una ciudad o región (por ejemplo, «Eje
Casacoima – San Félix», «Maturín»). Cada parada pertenece a una zona o a ninguna; las rutas,
tarifas, horarios, reservas y taxis siguen colgando de las paradas, así que no cambian. La zona
tiene un **estado** que se cambia con un clic en `/admin/zones`: `active` (vende), `coming_soon`
(se muestra pero no vende) o `paused` (oculta). Además guarda la **moneda propuesta** para las
tarifas, una **comisión** opcional para los viajes que suben en ella y un centro con radio: las
paradas nuevas dentro de ese radio entran solas en la zona. Las paradas sin zona venden como
antes. La comisión se resuelve así: la de la empresa, si tiene; si no, la de la zona donde sube
el pasajero; si no, la de la plataforma. Ver [network.md](network.md#zonas-operativas).

**Por qué.** Abrir Maturín, Ciudad Bolívar o Puerto Ordaz es cargar sus paradas y activar la
zona, sin tocar código ni separar bases de datos. La geografía ya está en PostGIS (ubicación de
las paradas), así que «paradas cerca de mí» (`GET /stops/nearby`) es una consulta con índice. Una
sola base con una columna de zona es lo más simple de mantener para una persona y permite buscar
viajes entre zonas (Caracas – San Félix).

**Compromisos.** Una zona es un círculo, no un polígono; basta para ciudades y se puede cambiar
después sin migrar datos de las paradas. No hay microservicios ni réplicas automáticas: una sola
API con PostgreSQL atiende con holgura el volumen de varias ciudades en un VPS; cuando las
mediciones lo pidan, la API ya puede correr varias copias detrás de Caddy (el límite de
peticiones pasaría a Redis) y la búsqueda de salidas se puede cachear. Las zonas no reemplazan a
las tasas de cambio de cada empresa ni a sus cuentas de cobro.

## ADR-029: El cargo de la plataforma es un recargo que paga el pasajero

**Decisión** (del dueño del producto). La plataforma cobra un **cargo por servicio encima de la
tarifa**: el pasajero paga la tarifa más el cargo, y la empresa gana su tarifa completa. Es un
porcentaje (15 % por defecto) que se resuelve igual que la antigua comisión: el de la empresa, si
tiene; si no, el de la zona donde sube el pasajero; si no, el general. Se fija al apartar los
puestos (`bookings.service_fee`, `service_fee_rate`) y se muestra antes de apartar y de pagar
(búsqueda, puestos, pasajeros y reserva). Si cancela el pasajero, los tramos de reembolso se
aplican a la tarifa y el cargo no se devuelve; si cancela la empresa, el pasajero recibe todo y
la empresa asume el cargo. El libro de liquidaciones conserva su forma: `gross` es lo pagado,
`commission` el cargo y `earned` la tarifa. Ver [settlements.md](settlements.md).

**Por qué.** Así la empresa cobra lo mismo que en taquilla, lo que facilita sumar empresas, y la
plataforma se financia con un cargo visible para el pasajero.

**Compromisos.** El precio que paga el pasajero sube respecto de la taquilla, así que el cargo debe
verse siempre antes de pagar (ley de precios justos) y figurar en los Términos (versión
2026-11-08). La plataforma debe facturar su cargo por separado; la revisión legal debe confirmarlo
junto con el cobro por cuenta de terceros (ADR-018). Las reservas anteriores conservan la comisión
dentro de la tarifa.

## ADR-030: Las tarifas se le pagan a la línea o al conductor, según la ruta

**Decisión** (del dueño del producto). Cada ruta es interurbana o urbana/suburbana y elige quién
cobra sus tarifas: por defecto, la línea en las interurbanas y el conductor de cada viaje en las
urbanas y suburbanas; la empresa puede cambiarlo en cada ruta. El libro anota a quién corresponde
cada venta (`settlement_entries.payee`) y el conductor se resuelve por el viaje, de modo que una
venta hecha antes de asignar conductor le llega al que se asigne. La plataforma les paga a los
conductores (`payouts.driver_user_id`) a la cuenta que cada uno registra en la app. Si cobra la
empresa (ADR-027), todo se le acredita a ella y ella paga a sus conductores. Ver
[settlements.md](settlements.md#pago-a-la-línea-o-al-conductor-adr-030).

**Por qué.** En el transporte urbano y suburbano venezolano el conductor suele ser dueño de su
unidad y cobra su pasaje; en el interurbano cobra la línea. Un solo modelo configurable por ruta
cubre ambos sin duplicar el libro.

**Compromisos.** Pagarle a un conductor es pagar por cuenta de la empresa: la revisión legal debe
confirmarlo junto con el cobro por cuenta de terceros (ADR-018), y las obligaciones laborales y
fiscales entre la empresa y sus conductores siguen siendo de la empresa. Los pagos a conductores
son manuales, como los de las empresas, hasta que haya proveedores de pago con dispersión.

## ADR-031: La plataforma factura su tarifa por servicio; en modo borrador hasta tener imprenta digital

**Decisión** (del dueño del producto). La plataforma emite facturas solo por su tarifa por
servicio (el recargo de ADR-029), con el IVA incluido en ese monto; el pasaje lo factura cada
empresa. Cada pago crea un **borrador** de factura al primer pasajero (`invoices`), en la misma
transacción que el libro de liquidaciones. Mientras no haya una imprenta digital autorizada
contratada (`INVOICE_ISSUER=draft`), el personal emite cada documento en el portal gratuito del
SENIAT y anota su número y número de control; el día de emisión fija la tasa BCV (`bcv_rates`) y
los montos en bolívares, que no cambian después. Si la empresa cancela la salida, el borrador se
anula o, si ya se emitió, se crea una nota de crédito, y la empresa recibe una factura por el cargo
que asume. El tipo de contribuyente (ordinario o formal) y la alícuota se configuran; un
contribuyente formal registra sus ventas como no gravadas. Los libros de ventas y compras se
generan por mes y se descargan en CSV. Ver [fiscal.md](fiscal.md).

**Por qué.** El dueño opera como firma personal con cuenta jurídica emprendedor. La Providencia
SNAT/2026/00093 permite emitir por el portal del SENIAT, por imprenta digital o por máquina fiscal;
el portal no cuesta nada y alcanza para el volumen inicial. Una interfaz (`InvoiceIssuer`) deja
lista la imprenta digital sin cambiar el resto.

**Compromisos.** El contador debe validar la alícuota, que el pasaje esté exento o fuera del
alcance de la plataforma, el formato de los libros y si aplica el IGTF. Las retenciones de IVA
que hagan compradores que sean contribuyentes especiales todavía no se registran (columna en
cero). En modo borrador emitir es trabajo manual: con más volumen conviene contratar la imprenta.

## ADR-032: Servicio urbano y suburbano por frecuencia, con boleto abierto

**Decisión** (del dueño del producto). Un horario puede ser **por frecuencia**: sale una unidad
cada `headway_minutes` desde `departure_time` hasta `last_departure_time`, el mismo día. Para esos
horarios se vende un **boleto abierto** para el día y el tramo, válido en cualquier unidad de la
ruta desde una hora antes de la primera hasta que llega la última, sin elegir puesto. El viaje
(`trips`) representa el día de servicio; su capacidad es `puestos por unidad × unidades del día`, y
la API numera los boletos (1, 2, 3…) con los mismos números de puesto internos, así que el índice
que impide la doble venta, los conteos y la lista de pasajeros no cambian. Si la ruta le paga al
conductor (ADR-030), cobra el conductor que valida el boleto (`bookings.boarding_driver_user_id`),
y por eso los conductores pueden validar boletos. Ver [bookings.md](bookings.md#boleto-abierto-servicio-por-frecuencia-adr-032).

**Por qué.** En el transporte urbano y suburbano las unidades salen cada pocos minutos, la gente
viaja de pie y no reserva puesto; apartar un puesto en una salida fija no tenía sentido.
Reutilizar el viaje y los números de puesto evita un segundo modelo de ventas.

**Compromisos.** El reembolso por cancelación se calcula contra la primera unidad del día: una vez
empezado el servicio, el boleto ya no se cancela. No hay recordatorio de salida. Varias unidades
comparten el viaje, así que la asignación de vehículo y conductor del despacho no describe cada
unidad; el cobro sigue al conductor que valida.

## ADR-033: Ventas en efectivo registradas por el conductor, solo para reportes

**Decisión** (del dueño del producto). En el urbano y suburbano muchos pasajeros siguen pagando en
efectivo. El conductor anota en la app de transportistas la ruta, el tramo y cuántos pasajeros le
pagaron (`cash_sales`). El monto lo calcula la API con la tarifa publicada del tramo, así que no se
escribe a mano. Esas ventas no llevan cargo de la plataforma, no entran en la liquidación ni en la
facturación, y solo cuentan en el reporte de ventas de la empresa, separadas de las ventas por la
app. Un registro equivocado lo anula quien lo hizo, el mismo día; nada se borra.

**Por qué.** Sin ellas los reportes de las rutas suburbanas solo ven una parte de los pasajeros, y
la empresa no puede planificar frecuencias ni comparar unidades.

**Compromisos.** Es lo que el conductor declara: no se puede verificar contra el dinero. El
efectivo es un asunto entre la empresa y sus conductores; la plataforma no lo custodia.

## ADR-034: Comprar sin registrarse (cuenta de invitado en el teléfono)

**Decisión** (del dueño del producto). En la app de pasajeros se puede reservar y pagar sin crear
una cuenta. Al tocar "Continuar sin crear cuenta" la app pide `POST /auth/guest` y guarda la
sesión de un usuario **invitado** (`users.guest`, sin correo, teléfono ni contraseña) en el
almacenamiento seguro del teléfono; desde ahí todo funciona igual (reservas, pagos, boletos,
avisos push, taxis). Al reservar se puede dejar un teléfono o WhatsApp de contacto
(`bookings.contact_phone`), que el soporte ve. El invitado se vuelve cuenta normal con
`POST /me/account` (correo, contraseña y nombre) sin perder nada; si inicia sesión en una cuenta
que ya existía, la app llama `POST /me/claim-guest` con el token del invitado y sus reservas,
pagos, taxis y avisos pasan a esa cuenta (el invitado se cierra). Los invitados no crean empresas
ni solicitudes KYC (`ACCOUNT_REQUIRED`). Los invitados sin compras se borran al mes.

**Por qué.** Buena parte de los pasajeros del urbano y suburbano tiene poca experiencia digital:
pedir correo y contraseña antes de comprar los hace desistir. El historial no se ata a un número de
teléfono porque no hay verificación por SMS: unir viajes solo con el número permitiría quedarse
con los de otra persona; el token del teléfono prueba que ese teléfono los compró.

**Compromisos.** Si se borra la app o se pierde el teléfono sin haber creado la cuenta, los
boletos no se recuperan desde la app; el soporte los encuentra por código de reserva y
documento. Un invitado puede crear varias cuentas para apartar más puestos: lo frenan el límite
por IP de los endpoints de acceso y la caducidad de los apartados. Términos (2.1.1) y Privacidad
actualizados (versión 2026-11-12).

## ADR-035: Mototaxis, paquetes de viajes y taxis y motos por tramo en las zonas

**Decisión** (del dueño del producto, 2026-11-08 a 2026-11-12). Sobre las zonas operativas
(ADR-028), las rutas urbanas o suburbanas y el servicio por frecuencia (ADR-032):

- Cada ruta y cada vehículo tienen un **tipo** (`bus`, `car`, `motorcycle`): cada tipo tiene sus
  propias tarifas y la búsqueda se filtra por tipo. Las motos las operan **líneas de mototaxis**
  (`moto_line`), que solo publican rutas suburbanas, con un pasajero por moto.
- Las rutas **suburbanas** de todas las empresas usan una escala de reembolso propia: 100 % desde
  24 h, 75 % desde 2 h, 50 % desde 30 min y nada en los últimos 30 minutos.
- La **plataforma vende paquetes de viajes**: un tramo fijo de una zona (los dos sentidos), un tipo
  de vehículo, **vencen** (60 días por defecto) y **no se devuelven**. Pagan reservas de rutas
  suburbanas de empresas que un administrador **habilita para aceptar paquetes**: hasta 4 reservas
  futuras por paquete y una por salida, sin cargo por servicio. La empresa (o el conductor, según
  la ruta, ADR-030) gana su tarifa, hasta un **tope por viaje** opcional del paquete.
- Taxis y motos son **híbridos**: además de los taxis de terminal, un pasajero pide un taxi o una
  moto **entre dos paradas de una zona**, ahora o para una hora, a la **tarifa fija por tramo**
  que publica cada línea. Se paga al conductor o con un paquete; con paquete, el conductor
  escribe el **código de recogida** que ve el pasajero.
- Las tasas de cambio de la plataforma (para cobrar paquetes) no se usan si tienen más de 24 h.

Diseño completo en [suburban.md](suburban.md).

**Por qué.** En el suburbano la gente viaja todos los días el mismo tramo: el paquete le asegura
el precio y a la plataforma le da ingresos por adelantado; venderlo desde la plataforma permite
usarlo con cualquier empresa adherida del tramo. Las zonas ya deciden dónde se vende, así que los
paquetes y los viajes por tramo cuelgan de ellas en vez de tener un concepto propio.

**Compromisos.** La plataforma recibe dinero por viajes que prestan otros (más peso para la
revisión legal del ADR-018) y responde por la diferencia entre el precio por viaje del paquete y
la tarifa que paga, por eso el tope. Un viaje no se devuelve a medias: con paquete, la cancelación
tiene dos tramos (con 30 minutos o más el viaje vuelve; con menos, se pierde). Los pagos ya no
pertenecen siempre a una reserva (`payments.trip_pack_id`).

## ADR-036: Tasa por cancelar tarde un taxi o una moto que una línea ya tomó

**Decisión** (del dueño del producto, 2026-11-12). Cancelar un viaje por tramo es **gratis** antes
de que una línea lo tome, durante los primeros **3 minutos** después, hasta 30 minutos antes de un
viaje programado, y si el conductor no recoge al pasajero **20 minutos** después de tomarlo (o de
la hora pedida). Fuera de eso, el pasajero debe una **tasa del 50 % de la tarifa** de la línea,
pague en efectivo o con paquete (el viaje del paquete vuelve siempre). Los minutos y el porcentaje
los configura un administrador. La tasa se paga **en efectivo al conductor del siguiente viaje**
de taxi o moto y es de **la línea que salió**: si el siguiente viaje es con otra línea, la
liquidación se la descuenta a esa y se la acredita a la primera. Como desde el ADR-029 las
empresas no pagan comisión, la tasa va completa a la línea. Si el pasajero no la paga, el
conductor termina el viaje «sin cobrar la tasa»: sigue pendiente y a su línea no se le descuenta.
Los viajes tomados que nadie recoge en 2 horas se cancelan solos, sin tasa. Ver [taxis.md](taxis.md).

**Por qué.** Justo para las partes: la línea que salió cobra algo por el viaje perdido, el
pasajero con paquete no pierde el viaje por un cambio de planes y no paga si el conductor no llega.
Cobrarla en el siguiente viaje funciona igual con pasajeros que pagan en efectivo.

**Compromisos.** Si el pasajero no vuelve a pedir un taxi o una moto, o borra su cuenta, la tasa
no se cobra. El conductor del siguiente viaje cobra dinero que no es de su línea; las
liquidaciones lo compensan.

## ADR-037: Taxis y motos pedidos por WhatsApp, con enlace de seguimiento y calificación

**Decisión** (del dueño del producto). Quien escribe al WhatsApp de soporte (opción 2 del menú)
puede pedir un taxi o una moto sin instalar la app ni crear cuenta. El personal carga el pedido en
**Administración → Taxis por WhatsApp** con el nombre y el teléfono del cliente; la API crea un
usuario invitado (ADR-034) y pide el viaje por él con las reglas de siempre (por tramo con la
tarifa fija de la línea, ADR-035, o desde o hacia un terminal). El viaje queda marcado
`channel = 'whatsapp'` con un token aleatorio. El personal le manda al cliente, con un toque, el
mensaje de cada paso y un enlace público `/taxi/<token>` donde sigue el viaje, lo cancela antes
de subir (con la tasa por cancelar tarde del ADR-036) y lo califica de 1 a 5. Las calificaciones
también se dan desde la app, y la línea las ve.

**Por qué.** Muchos pasajeros del piloto se comunican solo por WhatsApp y no instalarán una app
para pedir una moto. La app gratuita de WhatsApp Business no se conecta al sistema; un enlace que
se abre en el navegador da el seguimiento sin ninguna integración. La calificación le da a la
línea y a la plataforma una medida del servicio.

**Compromisos.** Mientras no se conecte la API de WhatsApp de Meta, los avisos al cliente
dependen de que alguien del personal toque el botón. El enlace es secreto (quien lo tenga ve el
viaje y puede cancelarlo), no muestra teléfonos y vence a los 7 días. El teléfono que da el
cliente no se verifica. Política de Privacidad actualizada (versión 2026-11-14).

## ADR-038: WhatsApp automático con la API en la nube de Meta, solo dentro de la ventana gratis

**Decisión** (del dueño del producto). La API puede conectarse a la WhatsApp Cloud API de Meta
(`WHATSAPP_DELIVERY=cloud`, apagada por defecto). Un webhook firmado (`POST /whatsapp/webhook`,
HMAC-SHA256 con el app secret) recibe los mensajes; un bot responde el menú y pide taxis y motos
por tramo paso a paso, con la tarifa antes de pedir, a nombre de un pasajero invitado por número
(ADR-034, ADR-037). Cada 30 segundos se avisan los cambios de los viajes de WhatsApp (tomado,
terminado con pedido de estrellas, vencido), una vez por estado. **Solo se escribe dentro de las
24 horas siguientes al último mensaje de la persona** y nunca con plantillas: fuera de esa
ventana el mensaje se registra como `outside_window` y no sale. Las opciones de pagos y paquetes
pasan el chat a una persona por 12 horas. El bot nunca escribe datos bancarios.

**Por qué.** Las respuestas dentro de la ventana de atención son gratis; escribir solo ahí
mantiene el canal sin costo y evita mensajes no pedidos. Usar la API oficial (y no bibliotecas que
imitan WhatsApp Web) evita que Meta bloquee el número.

**Compromisos.** Requiere verificar la empresa en Meta, un dominio con HTTPS y, salvo que Meta
ofrezca la coexistencia en Venezuela, un número dedicado. Si Meta empieza a cobrar las respuestas
dentro de la ventana, se apaga con una variable. Los chats y mensajes son datos personales que
también trata Meta: los mensajes se borran a los 90 días y los chats al año sin actividad.

## ADR-039: Conductores independientes en una línea operada por la plataforma (híbrida, migrable)

**Decisión** (del dueño del producto). Los taxistas y mototaxistas que no pertenecen a ninguna
línea trabajan en una **línea operada por la plataforma**: una organización `taxi_line` o
`moto_line` normal, marcada con `organizations.operated_by_platform`, que solo la administración
de la plataforma puede crear (`POST /admin/independent-lines`, permiso `independents.manage`).

- **Quién la administra.** El personal de la plataforma es miembro de esa línea con los roles de
  siempre (dueño, administrador, despachador, supervisor, contador) y la maneja desde el mismo
  portal: tarifas por tramo, terminales, despacho, calificaciones y liquidación.
- **Cómo entra un independiente.** Envía su KYC eligiendo esa línea, como conductor y **con
  vehículo propio** (licencia, certificado médico, carnet de circulación y RCV). Cuando un revisor
  lo aprueba, entra solo a la línea como conductor y su vehículo pasa a la flota de la línea
  marcado como suyo (`vehicles.owner_user_id`). No hay un segundo paso de aceptación: la
  plataforma ya lo revisó.
- **Cada uno con su vehículo.** En una línea de la plataforma, un conductor solo puede tomar
  viajes con un vehículo suyo (`VEHICLE_NOT_YOURS`) y su app solo le muestra los suyos.
- **Cobro.** Como en el resto de las líneas: el pasajero le paga al conductor (o con un paquete).

**Por qué.** Reutiliza KYC, despacho, tarifas, calificaciones, tasas de cancelación y
liquidaciones sin cambiar el modelo de viajes, con precios uniformes y un solo lugar para
administrar a los independientes. Es reversible.

**Camino a un perfil de conductor independiente propio (opción B).** La marca de la línea, el
dueño de cada vehículo y el conductor de cada viaje (`taxi_rides.driver_user_id`) bastan para
separar a los independientes más adelante: sus viajes, vehículos, calificaciones y tasas ya
tienen persona. Migrar será permitir viajes sin organización, mover las tarifas de la línea a
tarifas de la plataforma y sacar a los conductores de la línea, sin perder historial.

**Compromisos.** Ante pasajeros y autoridades la plataforma aparece como operadora de esa línea:
los Términos (6.9), la Política de Privacidad y las [Condiciones para Conductores
Independientes](../legal/condiciones-para-conductores-independientes.md) dicen que VTP **intermedia**
con conductores verificados y no los emplea (pendiente de revisión legal: relación de trabajo y
permisos del INTT, ver la lista para el abogado). Las líneas privadas compiten con la de la plataforma
en los mismos tramos; el pedido sigue siendo de la primera que lo toma.

**Enmienda (2026-11-15, del dueño del producto): «Conduce con VTP», como en las apps de viajes.**
Las empresas y líneas privadas **no aparecen en ningún buscador** (se quitó
`GET /organizations/directory`) y su personal entra **solo por invitación**: se quitó la solicitud a
una empresa y su aceptación (`/organizations/:id/applicants`). La solicitud (KYC) queda **solo para
conductores independientes**: eligen carro o moto (`mode`) y su vehículo, sin rol ni organización;
la API los asigna a la línea de la plataforma de ese vehículo, de la que hay **una por tipo**
(`organizations_platform_line_key`). El conductor ve «VTP · Conductor independiente» y el pasajero
el nombre comercial de la línea («VTP»), nunca una «línea de la plataforma». La póliza RCV revisada
en el KYC pasa a ser el seguro del vehículo, y ningún vehículo con la póliza vencida toma viajes.

## ADR-040: Conductores «en línea» o «desconectados»

**Decisión** (del dueño del producto, primera etapa del plan «al estilo de las apps de viajes»).
Cada conductor de taxi o moto elige en la app si está **en línea** (`PUT /me/taxi/availability`).
Solo los conductores en línea ven las solicitudes, las aceptan (`DRIVER_OFFLINE` si no) y reciben
sus avisos push. Cada vez que la app consulta el tablero (lo hace sola cada pocos segundos) el
conductor sigue en línea; si pasan `DRIVER_ONLINE_TIMEOUT_MINUTES` (10) sin que la abra, queda
desconectado solo. Para conectarse hay que ser conductor de una línea de taxis o de mototaxis
activa (`DRIVER_NO_LINE`). El despachador de la línea ve quién está en línea y puede seguir
asignando a cualquier conductor libre.

**Por qué.** Mandar pedidos y avisos a quien no está trabajando hace que los pasajeros esperen en
vano y molesta a los conductores. Es además la base de la siguiente etapa: ofrecer cada pedido
primero a los conductores en línea más cercanos.

**Compromisos.** Se guarda solo si está en línea y cuándo abrió la app, un registro por conductor
(la ubicación llegó con el ADR-041). Un conductor que se queda sin señal más de 10 minutos debe
volver a conectarse.

## ADR-041: Ubicación del conductor y pedidos primero a los cercanos

**Decisión** (del dueño del producto, segunda etapa del plan «al estilo de las apps de viajes»).
Mientras está **en línea**, la app de transportistas manda la ubicación del teléfono cada 15
segundos como mucho (`PUT /me/taxi/location`, solo con la app abierta y permiso de ubicación
«mientras se usa»). Se guarda **solo la última** en `driver_presence` y se borra al desconectarse;
vale `DRIVER_LOCATION_MAX_AGE_MINUTES` (3). Con ella:

- un pedido para ahora con punto de recogida (el terminal o la parada de salida) se ofrece primero,
  y se avisa, solo a los conductores en línea a menos de `TAXI_NEARBY_KM` (5 km) de ese punto;
- si nadie cercano lo toma en `TAXI_NEARBY_SECONDS` (45 s), un ciclo de la API cada 10 segundos lo
  abre a todos los conductores en línea de las líneas que lo atienden y avisa a los demás
  (`taxi_rides.widened_at`). Si no hay nadie cerca, o el pedido es programado o sin punto, se abre
  a todos de una vez;
- el tablero del conductor ordena los pedidos por distancia y muestra a cuántos km están;
- el pasajero (app y enlace de seguimiento) ve dónde está su conductor y cuánto tarda en llegar
  mientras viene; la estimación es la distancia en línea recta × 1,3 a 25 km/h.

**Por qué.** Que llegue primero quien está más cerca acorta la espera del pasajero y el viaje en
vacío del conductor, y ver al conductor venir da confianza. Sin GPS (permiso negado), el conductor
sigue trabajando: solo ve los pedidos cuando se abren a todos.

**Compromisos.** No hay mapa en vivo dentro de la app ni rutas por calles: el pasajero abre la
ubicación en su app de mapas y la llegada es una estimación. No se guarda el historial de
posiciones. La ubicación no se usa en segundo plano ni con el conductor desconectado.

## ADR-042: Vencimiento y renovación de documentos

**Decisión** (del dueño del producto, primera parte de la tercera etapa del plan «al estilo de las
apps de viajes»). Cada hora, `DocumentExpiryService`:

- avisa a cada conductor aprobado (push y correo) `DOCUMENT_EXPIRY_NOTICE_DAYS` (30) días antes de
  que venzan su licencia, su certificado médico o su póliza RCV, y otra vez al vencer;
- avisa a los miembros con `fleet.manage` de cada empresa o línea cuando vence un documento de sus
  vehículos (los de independientes no: su póliza ya se avisa al conductor);
- desconecta a los conductores con la licencia o el certificado médico vencidos, que tampoco
  pueden conectarse ni aceptar viajes (`DRIVER_DOCUMENTS_EXPIRED`).

Cada aviso se registra antes de enviarse en `document_expiry_notices` (documento, fecha y etapa),
así sale una sola vez aunque haya varias instancias, y vuelve a salir con la fecha nueva tras
renovar. El conductor sube la copia nueva con su vencimiento (`PUT /me/application/renewals/:kind`);
queda **pendiente** hasta que alguien con `applications.review` la aprueba o la rechaza con motivo
(`/admin/document-renewals`). Al aprobarla reemplaza el documento: la licencia y el certificado en
todas sus solicitudes aprobadas, y la póliza también como seguro de su vehículo.

**Por qué.** Que un conductor siga trabajando con la licencia o el seguro vencidos es un riesgo
para los pasajeros y un incumplimiento de las Condiciones; avisar con tiempo evita que deje de
recibir viajes por olvido. Que una persona revise la copia nueva mantiene la verificación del KYC.

**Compromisos.** Solo se exige a quienes tienen una solicitud aprobada (los independientes); los
conductores invitados por una línea dependen de ella. Mientras la copia nueva espera revisión, un
documento vencido sigue bloqueando: conviene renovar antes del vencimiento.

## ADR-043: Compartir el viaje y botón de Emergencia

**Decisión** (del dueño del producto, segunda parte de la tercera etapa). En un viaje de taxi o moto:

- el pasajero **comparte** un enlace de solo lectura (`/taxi/shared/<token>`, 144 bits al azar) con
  el vehículo, el nombre de pila del conductor, el recorrido y la ubicación del conductor mientras
  el viaje está abierto; caduca 2 horas después de terminar;
- el pasajero y el conductor tienen **Emergencia** mientras el viaje está aceptado o en curso: la
  app llama al 911 y la API guarda la alerta con la última ubicación del conductor y avisa al
  equipo con el permiso nuevo de plataforma `safety.manage` (administradores y soporte), que la
  cierra escribiendo qué hizo.

**Por qué.** Que alguien de confianza pueda seguir el viaje y que haya una forma rápida de pedir
ayuda son las medidas de seguridad que más esperan los pasajeros (y los conductores) de una app de
viajes, y bajan el riesgo de los viajes en moto y de noche.

**Compromisos.** VTP no es un servicio de emergencias: el botón llama primero al 911, y el aviso al
equipo no garantiza un tiempo de respuesta (Términos 6.10). La ubicación es la del teléfono del
conductor (ADR-041); la del pasajero no se usa. El enlace compartido lo ve cualquiera que lo tenga,
por eso no permite cancelar ni calificar y caduca. Documentos legales en la versión 2026-11-21.

## ADR-044: Calidad de los conductores por calificación

**Decisión** (del dueño del producto, tercera parte de la tercera etapa). Cada vez que un pasajero
califica un viaje, `DriverQualityService` calcula el promedio de las últimas `DRIVER_RATING_WINDOW`
(30) calificaciones del conductor, que cuenta a partir de `DRIVER_RATING_MIN_COUNT` (10):

- por debajo de `DRIVER_RATING_WARN_BELOW` (4,3), un aviso al conductor (como mucho uno al mes);
- por debajo de `DRIVER_RATING_SUSPEND_BELOW` (4,0), en una línea que opera la plataforma, el
  conductor queda **suspendido** de ella (`driver_quality_actions`), desconectado y sin poder
  conectarse (`DRIVER_SUSPENDED`), hasta que alguien con `independents.manage` la levanta con una
  nota (`/admin/driver-suspensions`). Desde entonces solo cuentan las calificaciones nuevas;
- en las demás líneas no se suspende: sus dueños y administradores reciben un aviso (como mucho uno
  al mes) y deciden.

El tablero del conductor (`GET /me/taxi`) muestra su promedio y la suspensión.

**Por qué.** Las calificaciones solo cuidan la calidad si tienen consecuencias; un mínimo de
viajes y una ventana de los últimos 30 evitan que una mala noche o un pasajero injusto decidan. En
las líneas de terceros quien responde por sus conductores es la línea (ADR-039), por eso solo se le
avisa.

**Compromisos.** Los umbrales son iguales en todo el país y se ajustarán con datos reales. La
suspensión no es definitiva: la revisa una persona (Condiciones para Conductores Independientes,
sección 5). Un conductor nuevo no tiene promedio hasta sus primeras 10 calificaciones.

## ADR-045: Comisión y pagos semanales de los conductores independientes

**Decisión** (del dueño del producto, cuarta parte de la tercera etapa). En la línea que opera la
plataforma:

- **comisión** por viaje terminado, un porcentaje de la tarifa (0 % al empezar) que fija finanzas.
  Un aumento rige 30 días después de anunciarlo, con aviso a los conductores; una baja, al momento
  (Condiciones para Conductores Independientes, 4.2). En los viajes en efectivo queda como deuda
  del conductor; en los pagados con paquete, se descuenta de lo acreditado;
- **pagos semanales automáticos** los lunes a la cuenta que registró cada conductor, desde un
  mínimo; esperan como pendientes hasta que finanzas los transfiere (`PAYOUT_PROVIDER=manual`),
  porque todavía no hay un proveedor con dispersión de pagos;
- un **límite de deuda**: por encima, el conductor no se conecta ni acepta viajes hasta pagarla, y
  finanzas registra lo que paga.

**Por qué.** Es como trabajan las apps de viajes y lo que prometían las Condiciones: la plataforma
necesita ingresos por los viajes que intermedia, y los conductores, cobrar con regularidad sin
pedirlo. El límite evita que la deuda en efectivo crezca sin control.

**Compromisos.** Las transferencias siguen siendo manuales (pendientes que se marcan enviadas); un
proveedor de dispersión podrá enviarlas solo cambiando `PAYOUT_PROVIDER`. Los montos mínimos y el
límite son iguales para todos y están en `shared-types`. El pago de la deuda lo registra finanzas:
el conductor todavía no lo reporta desde la app.

## ADR-046: El conductor reporta el pago de su deuda de comisiones

**Decisión.** El conductor independiente que debe comisiones (ADR-045) ve en **Mis cobros** las
cuentas activas de la plataforma para la moneda de su deuda (`DEBT_PAYMENT_METHODS`: pago móvil o
transferencia en bolívares, USDT en dólares), transfiere y reporta el monto y el número de
operación (`POST /me/debt-payments`, tabla `driver_debt_reports`; nunca más de lo que debe, uno a la
vez por línea y moneda: `DEBT_REPORT_PENDING`). Finanzas recibe un aviso, lo ve en Liquidaciones y
lo **confirma** (se registra como el cobro de ADR-045, con la misma regla de no superar la deuda) o
lo **rechaza** con un motivo; el conductor recibe el aviso en ambos casos.

**Por qué.** Es el mismo flujo que ya usan los pasajeros con los pagos manuales (ADR-027) y evita
que el conductor dependa de escribirle a soporte para salir del bloqueo por deuda.

**Compromisos.** La verificación sigue siendo manual, contra el banco. No se adjunta comprobante:
basta el número de operación.

## ADR-047: Mapa en vivo del viaje en la app de pasajeros

**Decisión.** La pantalla del viaje de taxi o moto muestra un mapa nativo con `react-native-maps`
(la versión que trae Expo 58): Apple Maps en iOS, sin clave, y Google Maps en Android, con la clave
`GOOGLE_MAPS_ANDROID_API_KEY` que `app.config.ts` toma al compilar. Marca al conductor (ADR-041)
y, mientras viene, el punto de recogida (`DriverApproach.pickup`). No sigue la ruta por calles.

**Por qué.** Ver al conductor acercarse sin salir de la app es lo que esperan los pasajeros de una
app de viajes; la API ya mandaba la ubicación (ADR-041). Usar el mapa del sistema evita servir
teselas propias y respeta los términos de los proveedores.

**Compromisos.** Hace falta una clave de Google Maps para las compilaciones de Android (Expo Go
funciona sin ella). En la versión web de la app no hay mapa, solo el enlace. La ubicación es la
última que mandó el teléfono del conductor (cada 15 s como mucho).

## ADR-048: Los bolívares se cobran siempre con la tasa oficial del BCV, actualizada sola

**Decisión** (del dueño del producto). Toda conversión a bolívares (boletos de las empresas y
paquetes de la plataforma) usa la **tasa oficial del BCV**. Un job de la API la busca cada
`BCV_RATE_SYNC_HOURS` (6 por defecto) en la página del BCV y, si falla, en DolarApi, que la
republica; la guarda por su "fecha valor" con su fuente. Se usa la más reciente cuya fecha ya
llegó; con más de 5 días sin una nueva (más que un fin de semana largo) no se ofrece pagar en
bolívares. Las empresas y la plataforma ya no escriben la tasa de bolívares; solo la de reales
(PIX). El personal puede buscarla en el momento o escribirla a mano si ninguna fuente responde, y
una tasa escrita a mano no se reemplaza. La misma tabla sirve para facturar (ADR-031).

**Por qué.** El pasaje se ancla al dólar y el bolívar se mueve a diario: una tasa escrita a mano
quedaba vieja (la de las empresas no vencía nunca) y hacía perder dinero o cobrar de más. Una sola
tasa oficial es más simple para las empresas y más justa para el pasajero.

**Compromisos.** El BCV no tiene API: se lee su página, que puede cambiar o fallar (para eso está
DolarApi y la carga a mano). Una empresa que quiera cobrar con otra tasa no puede. El servidor
necesita salir a `www.bcv.org.ve` y `ve.dolarapi.com`.

**Enmienda (2026-12-06, del dueño del producto): al menos 3 veces al día.** El intervalo del job
(`BCV_RATE_SYNC_HOURS`) va de 1 a 8 horas, así que corre como mínimo 3 veces al día, y ya no se
puede apagar (un valor vacío es el predeterminado, 6; antes `0` o vacío lo apagaban sin avisar).
Una ejecución en la que ninguna fuente respondió se reintenta a los 15 minutos, de a una por vez,
hasta que funcione. La API registra su calendario al arrancar, y la página de Facturación avisa en
rojo si pasan más de 9 horas sin actualizar una tasa traída de una fuente (no cuenta la escrita a
mano) y muestra por qué falló cada fuente al pulsar **Actualizar ahora**. El temporizador vive en
el proceso de la API: si la API está apagada, no corre.

## ADR-049: Validar boletos sin señal con la lista guardada en el teléfono del conductor

**Decisión** (del dueño del producto). La app de transportistas guarda sola, mientras tiene
señal, los boletos pagados de cada empresa en la que el usuario valida (próximas 24 horas, con el
documento enmascarado) y los renueva cada 5 minutos. Sin señal, el escáner los valida contra esa
lista con las mismas reglas que la API y guarda el abordaje; al volver la señal los envía. Si dos
unidades sin señal aceptaron el mismo boleto (sobre todo los boletos abiertos del suburbano), se
acepta en las dos y el segundo uso queda como `double_use` para que la empresa lo revise; un
boleto cuya reserva se canceló entretanto queda como `not_paid`.

**Por qué.** En El Triunfo, Sierra Imataca y otras zonas del piloto casi no hay señal (análisis
de Casacoima): sin esto, el pasajero que pagó no puede subir. Es preferible dejarlo subir y revisar
después que dejarlo en la parada.

**Compromisos.** Un boleto comprado después de la última descarga no está en la lista: el
conductor lo cobra en efectivo o espera señal. Dos unidades sin señal pueden aceptar el mismo
boleto; se ve después, no se impide. El teléfono guarda nombres de pasajeros hasta 3 días.

## ADR-050: El pasajero ve sus boletos pagados sin señal, guardados en su teléfono

**Decisión** (del dueño del producto). La app de pasajeros guarda sola, mientras tiene señal, los
boletos pagados de las salidas que aún no terminan (al abrir la app, al volver a ella y al abrir
**Mis viajes** o una reserva). Sin señal se ven en **Mis boletos guardados**: en el inicio, en la
pantalla de "no hay conexión" y en **Mis viajes** cuando no carga. Se ven aunque la sesión haya
vencido; cerrar sesión o borrar la cuenta los borra, y otra cuenta en el mismo teléfono no ve los
de la anterior. Cada boleto se borra 2 días después de que termina el viaje.

**Por qué.** En la parada de El Triunfo o Sierra Imataca no hay señal (análisis de Casacoima): si
el QR se carga de la API, el pasajero que pagó no tiene qué mostrar. Junto con ADR-049 (el
conductor valida sin señal) el abordaje funciona sin señal de punta a punta.

**Compromisos.** Un boleto pagado sin haber abierto la app con señal después del pago no está en
el teléfono (el conductor puede buscarlo por el código de reserva). Una cancelación hecha desde
otro teléfono se ve recién al recuperar la señal; el conductor la rechaza con su propia lista.
Guarda en un archivo de la app el nombre y el documento de los pasajeros de la reserva, como ya los
muestra la pantalla de la reserva.

## ADR-051: El conductor trabaja sin señal y la app envía todo al volver

**Decisión** (del dueño del producto). La app de transportistas guarda en el teléfono el perfil y
la última respuesta de cada pantalla (viajes, pasajeros, rutas con paradas y tarifas), así que abre
y se usa sin señal: muestra "Sin señal: ves lo guardado a las…". Las ventas en efectivo, la salida
y la llegada hechas sin señal (o sin respuesta en 8 segundos) se guardan en una cola, en orden, y
se envían solas cada minuto y al volver a la app. Cada una lleva la hora en que el conductor la
hizo; la API la acepta si no es futura ni de hace más de 48 horas (`offlineTime`, la misma regla que
los abordajes de ADR-049), y una llegada nunca queda antes de la salida. Una venta lleva un
`clientId` elegido por el teléfono: enviada dos veces se guarda una vez. Si la API rechaza algo
(p. ej. la ruta se despublicó), sale de la cola y el conductor lo ve en el inicio con el motivo.

**Por qué.** En El Triunfo y Sierra Imataca no hay señal (análisis de Casacoima): sin esto, el
conductor no podía ni abrir su viaje, y las ventas en efectivo y las horas reales se perdían.

**Compromisos.** La venta en efectivo no aparta puestos (ADR-033), así que sin señal no hay
sobreventa que revisar. Una ruta que el teléfono nunca descargó con señal no se puede usar sin
señal. Solo la cuenta que hizo el trabajo pendiente lo envía; cerrar sesión borra las pantallas
guardadas (no la cola). El teléfono guarda las pantallas hasta 3 días, con nombres de pasajeros.
Una venta enviada tarde cuenta en el día en que se vendió, y ya no se puede anular si ese día pasó.

## ADR-052: PIN de 4 dígitos, recogida por parada y "Llegué" con 2 minutos de espera

**Decisión** (del dueño del producto, para el suburbano de Casacoima). Tres funciones del
conductor y del pasajero:

- **PIN de 4 dígitos.** Cada boleto pagado tiene un PIN aleatorio, único entre los boletos activos
  de esa salida (`booking_passengers_active_pin_key`). El pasajero lo ve debajo del QR (también en
  los boletos guardados sin señal) y lo dice en voz alta; el conductor lo escribe en la pantalla
  del viaje. Se valida con `{ tripId, pin }`, solo dentro de esa salida: 4 dígitos son pocos para
  toda la red. Sin señal se busca en la lista guardada (ADR-049), que ahora trae `tripId` y `pin`.
- **Recogida "de adentro hacia afuera".** La pantalla del viaje ordena a los pasajeros por parada
  de subida, en el orden de la ruta (`DriverManifest.stops`): la empresa define el orden al crear
  la ruta, de adentro del pueblo hacia la salida. Sin GPS: barato y funciona sin señal.
- **"Llegué" en una parada.** El conductor lo toca y les llega un aviso (`driver_at_stop`) a los
  pasajeros que suben ahí, pagados y sin abordar; en su pantalla corre una espera de
  `WAIT_AT_STOP_MINUTES` (2). Se guarda una vez por parada y viaje (`trip_stop_arrivals`): tocarlo
  de nuevo no avisa otra vez. Sin señal, la espera corre igual pero el aviso no sale (no se pone en
  cola: llegaría tarde).

**Por qué.** En la parada muchos pasajeros no pueden mostrar el QR (teléfono básico, pantalla
rota, sin batería); el conductor pierde tiempo y gasolina buscando a cada pasajero y esperando sin
límite.

**Compromisos.** Un PIN se puede adivinar con 1 en 10.000 de probabilidad por intento y solo sirve
en su salida; quien lo use dejaría sin puesto al dueño, que reclamaría con su QR (queda registrado
quién validó). Los boletos emitidos antes de esta versión no tienen PIN.

## ADR-053: "Vecino verificado": foto del conductor revisada y el conductor en el boleto

**Decisión** (del dueño del producto, para el suburbano de Casacoima). El conductor se toma una
selfie en la app de transportistas (`PUT /me/driver-photo`, JPG o PNG validado por contenido, en
`FileStorage`). La revisan su empresa (`members.manage`, en el portal) o el personal de la
plataforma (`applications.review`, en `/admin`) antes de que la vean los pasajeros. Rechazada, el
archivo se borra y el conductor ve el motivo; aprobada, reemplaza a la anterior (cuyo archivo se
borra). La reserva pagada muestra al pasajero el nombre del conductor asignado y la placa y
descripción del vehículo (`Booking.trip.driver`, `Booking.trip.vehicle`), y la foto aprobada
(`GET /me/bookings/:id/driver-photo`) desde que la empresa asigna al conductor hasta 12 horas
después del viaje. El pasajero comparte su viaje (WhatsApp o cualquier app) desde la reserva.

**Por qué.** Antes de subirse a un carro particular en El Triunfo, el pasajero (o su familia)
quiere saber quién lo maneja. Sin revisión, alguien podría subir una foto que no es suya.

**Compromisos.** Solo quien pagó ve al conductor; la reserva apartada no. La foto no se guarda en el
teléfono del pasajero ni en caché (se pide con su sesión). Al borrar la cuenta del conductor se
borran sus fotos; no es un registro que la ley obligue a conservar. La descripción del vehículo es
la etiqueta que la empresa le puso (p. ej. "Corolla blanco"): no hay campos de marca y color.

## ADR-054: Recogida en la puerta con un recargo por ruta

**Decisión** (del dueño del producto, para el suburbano de Casacoima). Cada ruta puede ofrecer
**recogida en la puerta**: la empresa fija un recargo por pasajero (`routes.door_pickup_surcharge`,
en la moneda de la tarifa; en bolívares, a la tasa del BCV como todo). Al reservar, el pasajero
elige "en la parada" o "en mi puerta", escribe un punto de referencia (la app le sugiere el último
que usó) y, si quiere, comparte su ubicación. El recargo va dentro de la tarifa de cada pasajero
(`fareAmount`): la empresa o el conductor lo cobran como la tarifa y el cargo de la plataforma se
calcula sobre el total. No se paga con paquetes de viajes. El conductor ve la referencia (y un
enlace al mapa) en su lista de recogida, en la parada donde sube el pasajero; lo mismo la empresa en
la lista de pasajeros.

**Por qué.** En El Triunfo muchos pasajeros (mayores, con carga, de noche) no pueden caminar hasta
la vía principal; los conductores ya cobran más por buscarlos en su casa, sin que quede registrado.

**Compromisos.** La dirección de una casa es un dato personal sensible para la seguridad: el punto
de referencia y la ubicación se borran **30 días después del viaje** (job de conservación) y al
borrar la cuenta. No se calcula la ruta ni el orden de las casas: el conductor las recoge en la
parada que corresponde, de adentro hacia afuera (ADR-052).

## ADR-055: Carro de respaldo: mover los pasajeros a otra salida

**Decisión** (del dueño del producto, para el suburbano de Casacoima). Si un carro se accidenta o
no consigue gasolina, el despachador (`operations.dispatch`) mueve en un paso a los pasajeros de esa
salida a otra salida de **la misma ruta y el mismo día** (`POST /organizations/:id/dispatch/move`).
Se mueven las reservas apartadas y pagadas (todas, o las que se indiquen): cada pasajero conserva
su puesto si está libre en la otra salida (si no, toma el siguiente libre) y su PIN si nadie lo usa
allí; no paga nada más y el precio queda como lo pagó. Quien ya abordó se queda, y también quien
viaja entre paradas por las que la otra salida no pasa; la respuesta dice cuántos se movieron y
cuáles no. Cada pasajero recibe el aviso **Cambio de carro** (`booking_moved`) con la nueva hora y
la placa. Si la otra salida no tiene puestos para todos, no se mueve nadie
(`409 SEAT_TAKEN`). Cambiar el carro o el conductor de la misma salida ya existía (los pasajeros lo
siguen solos).

**Por qué.** Hoy el fiscal llama a cada pasajero para reubicarlo a mano; con 4 pasajeros por carro y
varias salidas por hora, un carro varado deja gente en la parada.

**Compromisos.** Solo dentro de la misma ruta y día: cambiar de ruta o de fecha es otra compra. Las
ganancias siguen siendo de cada reserva; en una ruta que le paga al conductor (ADR-030), cobra el
conductor asignado a la salida nueva.

## ADR-056: "Voy saliendo": el conductor publica su salida

**Decisión** (del dueño del producto, para el suburbano de Casacoima). La empresa (o la plataforma,
en la línea de independientes) habilita una ruta para **salidas del conductor**
(`routes.driver_departures`). En esas rutas, un conductor de la empresa publica desde su app una
salida **de hoy**, entre ahora y 6 horas más (`POST /me/driving/departures`): elige la ruta (una
por sector), la hora y los puestos libres (1 a 6). Se guarda como un horario de un solo día
(`route_schedules.published_by_user_id`) con su viaje ya creado y asignado al conductor (y a su
vehículo propio en esa empresa, si tiene uno). Los pasajeros la encuentran y reservan como cualquier
salida, con las tarifas de la ruta; la empresa la ve en su despacho y puede moverla o cancelarla.

**Por qué.** En El Triunfo los carros salen cuando el conductor está listo, no con un horario fijo:
si la empresa tuviera que crear cada salida, nadie podría reservar.

**Compromisos.** El "sector" es la ruta: la empresa crea una ruta por sector (por ejemplo "El
Triunfo (Los Bloques) → San Félix"). El conductor no puede cambiar ni borrar su salida desde la app
(lo hace el despacho), para que un pasajero que ya reservó no se quede sin carro.

## ADR-057: Abono semanal: un paquete de viajes que aparta la semana

**Decisión** (del dueño del producto, para trabajadores y estudiantes de Casacoima). El abono no es
un pago nuevo: es un **paquete de viajes** (ADR-035, un solo pago) con el que el pasajero toca
**Apartar mi semana** (`POST /me/trip-packs/:packId/week`). Elige una salida de ida y, si quiere,
una de vuelta, y la API reserva de lunes a viernes de la semana siguiente (o de la otra) con el
paquete, cada día una reserva normal pagada con él, en el mismo puesto si está libre (si no, el
primero libre). Un día que no se puede (sin salida, sin puestos, paquete sin viajes) se informa y no
detiene a los demás. Con el abono un paquete puede tener hasta **10 reservas futuras** (una semana
ida y vuelta); reservando suelto sigue el tope de 4.

**Por qué.** Un abono con pago agrupado y reembolso por día obligaba a rehacer pagos, reembolsos y
liquidaciones. Los paquetes ya resuelven el pago único y el uso por viaje.

**Compromisos.** Cancelar un día sigue la regla de los paquetes (el viaje vuelve al paquete hasta 30
minutos antes; después se pierde), no la política de reembolso en dinero de la empresa. El abono
necesita que la empresa acepte paquetes y que la plataforma venda el paquete de ese tramo. Las
reservas se hacen cuando el pasajero lo pide (por ejemplo, el domingo en la noche), no solas.

## ADR-058: Aviso de "sin servicio" por ruta

**Decisión** (para el suburbano de Casacoima, donde el servicio se interrumpe por días por falta de
combustible o por la vía). El despachador (`operations.dispatch`) publica en una ruta un aviso con
el motivo (`POST /organizations/:id/dispatch/service-notice`, 5 a 200 caracteres) y lo quita cuando
la ruta vuelve a salir (`reason: null`). El aviso vive en la ruta (`service_notice_reason`,
`service_notice_at`) y mientras dura:

- la búsqueda lo muestra en cada salida (`Departure.serviceNotice`), en la app, en la web pública y
  en la disponibilidad (`bookable: false`);
- las reservas nuevas se rechazan con `409 SERVICE_SUSPENDED` (también el abono y "Voy saliendo");
- al publicarlo, cada pasajero con una reserva apartada o pagada todavía vigente en esa ruta recibe
  un aviso push, una vez, que abre su reserva.

**Por qué.** Antes la empresa solo podía cancelar salida por salida, con reembolso, o esperar a que
la plataforma pausara la zona; el pasajero se enteraba en la parada.

**Compromisos.** El aviso no cancela ni reembolsa las reservas ya hechas: si la interrupción se
alarga, la empresa cancela la salida o mueve a los pasajeros (ADR-055).
No hay aviso al reanudar ni por WhatsApp automático: el flujo de WhatsApp es de taxis y motos. Cada
ruta tiene un solo aviso a la vez; el historial queda en la auditoría
(`route.service_suspended`, `route.service_resumed`).

## ADR-059: Reportar un problema en un viaje de bus o por puesto

**Decisión** (para el suburbano de Casacoima, donde hay denuncias de cobros de más y de choferes
que cobran el pasaje completo sin cubrir la ruta). Desde su reserva **pagada**, el pasajero puede
reportar un problema entre la hora de salida y 7 días después de que termine el viaje
(`POST /me/bookings/:id/problem-report`): cobraron de más, no completaron la ruta, la salida no
ocurrió, manejo peligroso u otro (con un comentario de hasta 500 letras; en «otro» es obligatorio).
Hay **un reporte por reserva** (índice único). La empresa los ve en su portal, **Problemas
reportados** (`bookings.view`), con la ruta, la fecha, el conductor y el teléfono que dejó el
pasajero, y los **responde y cierra** (`operations.dispatch`); el pasajero ve la respuesta en su
reserva. La plataforma ve en Métricas cuántos reportó cada empresa en el rango y cuántos siguen sin
respuesta (`PlatformMetrics.problemReports`).

**Por qué.** Hoy lo único es el WhatsApp de soporte: no queda registrado por empresa, la empresa no
se entera y la plataforma no sabe qué líneas fallan. Los taxis y motos ya se califican (ADR-044).

**Compromisos.** Es un canal de aviso, no un arbitraje: la empresa decide qué hacer (devolver la
diferencia, hablar con el conductor) y la plataforma no reembolsa por este medio. No hay push a la
empresa al llegar un reporte (lo ve en el portal), ni suspensión automática de conductores. El
comentario del pasajero es un dato personal: se borra a los 2 años y al borrar la cuenta; el
reporte (tipo, estado, respuesta) se conserva para las cuentas.

## ADR-060: Tarifa oficial por tramo: se muestra y avisa, no bloquea

**Decisión** (del dueño del producto). El personal de la plataforma (administradores,
`zones.manage`) carga la **tarifa oficial** de cada tramo (dos paradas, en los dos sentidos) y tipo
de vehículo, en **dólares** (`official_fares`, `PUT /admin/official-fares`, con una nota de dónde
sale, p. ej. la ordenanza de la alcaldía). Con ella:

- la búsqueda muestra la tarifa oficial junto al precio de cada línea (`Departure.officialFare`)
  y marca a la que cobra más (`aboveOfficialFare`), en la app, en la web pública y en los tres
  idiomas;
- el portal de la empresa muestra al lado de cada precio de la ruta la tarifa oficial y avisa si
  el precio la supera (`Route.officialFares`);
- el admin ve la lista de rutas activas que cobran más (`GET /admin/official-fares/above`).

El precio de una línea se compara en dólares: los precios en bolívares se dividen entre la tasa
del BCV de hoy (ADR-048); sin tasa reciente no se compara. Una diferencia de un centavo por
redondeo no cuenta como «por encima». El recargo de la recogida en la puerta (ADR-054) **no** cuenta:
solo se compara la tarifa del tramo.

**Por qué.** En Casacoima el pasaje sube cada mes y abundan los cobros por encima de lo legal; el
pasajero necesita saber cuál es la tarifa y la plataforma, qué líneas la superan.

**Compromisos.** Solo informa: la venta no se bloquea (la empresa puede tener costos que la
alcaldía no reconoció; bloquear sería una decisión de política). La plataforma carga las tarifas a
mano: no hay fuente oficial que consultar. Un tramo sin tarifa oficial no se marca nunca.

## ADR-061: Código de acceso para conductores sin correo

**Decisión** (del dueño del producto). La empresa (quien tiene `members.manage`) genera en el
portal un **código de acceso de un solo uso** para un conductor que no usa correo
(`access_codes`, `POST /organizations/:id/access-codes`): nombre, apellido y un código de 8
caracteres sin letras confusas (`K7QM-4XP2`). El conductor lo escribe una vez en **VTP
Transportistas** («Tengo un código de acceso», `POST /auth/access-code`, pública y con límite de
intentos): se crea su cuenta (`users.code_only`, sin correo ni teléfono, acepta los términos al
usarlo) con el rol **conductor** de esa empresa y la sesión queda en su teléfono.

- El código se muestra **una sola vez** (al crearlo); en la base solo queda su hash (HMAC).
  Vence a los 7 días, se puede **anular** y se reclama de forma atómica (no sirve dos veces).
- Solo da el rol de conductor, y solo en la empresa que lo emitió (`ACCESS_CODE_NOT_FOR_DRIVER`
  si la empresa no puede tener conductores, p. ej. una terminal). Una empresa suspendida o
  rechazada no lo puede usar.
- **Teléfono perdido:** «Nuevo código» en la fila del conductor emite otro para la misma cuenta;
  al usarlo se cierran las sesiones anteriores (`access_code_reissued`).
- Los códigos ya vencidos, usados o anulados se borran a los 90 días; al borrar la cuenta se
  borran los códigos del conductor.

**Por qué.** Los códigos de entrada llegan por correo; SMS y WhatsApp cuestan por mensaje. Muchos
conductores de Casacoima no tienen correo y su teléfono es compartido o cambia seguido.

**Compromisos.** Quien tenga el código antes que el conductor entra como él (por eso es de un
solo uso, vence y se puede anular); la cuenta sin correo no puede recuperarse sola: depende de la
empresa. La empresa conoce el nombre que ella misma escribió, nada más.

## ADR-062: Mapa en tiempo real de los carros de una ruta

**Decisión** (del dueño del producto). Cada ruta, de cualquier modo (autobús, carrito, mototaxi),
tiene dos ajustes que fija la empresa en su portal (`routes.live_map`, `routes.live_sharing`):

- **Quién ve el mapa:** `off` (por defecto), `public` (cualquiera, sin cuenta: carros en camino y
  puestos libres, en `GET /routes/:id/live`) o `ticket_holders` (solo el pasajero con reserva
  pagada ve su carro, en `GET /me/bookings/:id/live`). Con `public` el pasajero con boleto también
  ve su carro.
- **Cómo comparte el conductor** (híbrido): `auto` (desde «Marcar salida» hasta «Marcar llegada»; el
  conductor puede pausar y reanudar) o `driver` (solo cuando el conductor toca «Compartir mi
  ubicación»).

El teléfono del conductor envía su posición cada 10 s con la app abierta
(`PUT /me/driving/:tripId/position`; se ignora si la ruta no tiene mapa o si está en pausa) y la
decisión del conductor para ese viaje se guarda en `trip_positions.sharing`. La API solo guarda la
**última posición** de cada viaje en curso y la anterior, para el retraso del mapa público de 12 s
(`trip_positions`, sin historial): se borra al marcar la
llegada, al pausar y, por si el conductor nunca llega, a las 6 horas (retención). Una posición de
más de 2 minutos no se muestra (el carro probablemente no tiene señal). El mapa público muestra el
carro, la hora de salida y los puestos libres: **nunca** el nombre, la foto ni la placa del
conductor. La app de pasajeros usa `react-native-maps` (la web abre cada carro en una app de mapas).

**Por qué.** En Casacoima el pasajero espera sin saber si el carro ya salió ni si queda cupo; ver
dónde viene y cuántos puestos lleva ahorra esperas y ventas perdidas.

**Compromisos.** Solo funciona con la app del conductor abierta y con señal: no hay ubicación en
segundo plano (se evita el permiso permanente y el consumo de batería); en zonas sin señal el carro
desaparece del mapa hasta que vuelva. Es un dato personal del conductor (su ubicación): se informa
en la política de privacidad y la empresa decide si lo usa. La disponibilidad de taxis
y mototaxis en línea tiene sus propios límites (ADR-063).

## ADR-063: Disponibilidad de taxis y mototaxis en un mapa público, con límites de privacidad

**Decisión** (del dueño del producto: configurable por línea; límites propuestos y aceptados).
Un pasajero sin cuenta puede ver si hay taxis o mototaxis libres cerca de una terminal, pero nunca
quién es cada conductor. La línea lo activa en su portal (`organizations.availability_map`, apagado
por defecto, página «Taxi» de la empresa); las líneas de la plataforma no tienen aún pantalla para
activarlo. Límites:

- **Quién cuenta:** conductores en línea, libres (sin carrera aceptada o en curso), con ubicación
  de menos de 2 minutos y a menos de 5 km de la terminal. Fuera de línea o en carrera no cuentan.
- **Qué se muestra** (`GET /taxi/terminals/:stopId/availability`, público, caché de 15 s): la
  cantidad y puntos redondeados a una cuadrícula de ~550 m, sin duplicados. **Nunca** nombre, foto,
  teléfono, placa, modelo ni identificador; no hay ruta, historial ni lista de todos los vehículos.
- **Mínimo de 2 conductores:** con uno solo no se muestra punto (se podría reconocer) y el
  resultado dice `hidden: few`.
- **De 21:00 a 05:00** (hora de Venezuela) solo se muestra la cantidad, sin puntos
  (`hidden: night`).
- **Retraso en el mapa público de ruta** (ADR-062): el carro se muestra con la posición anterior
  si la última tiene menos de 12 s; se guardan las dos últimas posiciones y todo se borra al
  pausar o al llegar. Los carros de bus y carrito siguen con su posición exacta (ruta pública y
  fija); taxis y motos nunca.
- El pasajero que pidió una carrera o tiene boleto pagado sigue viendo el nombre, la foto, la placa
  y la posición de **su** conductor (ADR-041/062).

**Por qué.** Un taxi o una moto va a donde quiere el conductor: su posición exacta revela casa,
rutinas y horarios, y un punto solitario puede identificarse. En una ruta fija de bus o carrito no
hay ese riesgo. Con cuadrícula, mínimo, caché y solo de noche la cantidad, el pasajero decide si
espera sin exponer a nadie.

**Compromisos.** La cuadrícula y el mínimo reducen, no eliminan, el riesgo (dos conductores muy
juntos aparecen como puntos próximos). Los números son constantes en
`packages/shared-types/src/api/live-map.ts`; cambiarlos es un cambio de código. La política de
privacidad y el registro de tratamientos lo describen.

## ADR-064: «Usar mi ubicación» para elegir el origen, en la web y en la app

**Decisión.** El buscador de salidas tiene un botón **Usar mi ubicación** que elige como origen la
parada más cercana (a menos de 30 km). Está en la web pública (sin instalar nada ni crear cuenta) y
en la app de pasajeros. La distancia se calcula **en el teléfono** con la lista pública de paradas
(`GET /stops`, ya con coordenadas): la posición no se envía a la API ni se guarda. El endpoint
`GET /stops/nearby` sigue existiendo, pero estos clientes no lo usan para no enviar la ubicación.

**Por qué.** En Casacoima mucha gente no sabe cómo se llama la parada de donde sale. Ver «Parada más
cercana: X (a 0,4 km)» evita equivocarse sin escribir nada, y la web hace que la app no sea
obligatoria: sirve desde cualquier navegador, incluso de un teléfono prestado. La idea viene de ver
apps de transporte urbano como BluMob (Blumenau); no se usó código ni datos de ellos.

**Compromisos.** Si la persona niega el permiso o no hay señal, se muestra un aviso y elige de la
lista como antes. Las paradas sin coordenadas no se consideran. Con el permiso concedido el
navegador pregunta cada vez; no se guarda nada. La política de privacidad no cambia (no se recibe la
ubicación del pasajero). Queda pendiente, si hay datos reales de la línea piloto, publicar rutas y
horarios en formato GTFS para que Google Maps y Moovit los muestren.

## ADR-065: Alta asistida de conductores independientes sin correo y freno a las solicitudes repetidas

**Decisión.** El independiente («Conduce con VTP») necesitaba un correo para crear su cuenta; el
código de acceso (ADR-061) solo existía para los conductores de una empresa. Ahora el personal que
revisa solicitudes (`applications.review`: administradores y revisores) crea la cuenta desde
`/admin/independent-codes`: nombre, cédula y tipo de vehículo, y el sistema entrega un código de un
solo uso (8 caracteres, vence a los 7 días). El conductor, que viene **en persona** con sus
documentos originales, lo escribe en la app, acepta él mismo las condiciones y llena su solicitud
con el agente al lado. La solicitud, los documentos y la revisión son **los mismos de siempre**: el
código no da acceso a la línea (no crea la membresía); eso ocurre solo al aprobarse el KYC.

Freno a duplicados y spam:

- Una cédula y una placa solo pueden estar en **una solicitud abierta** (borrador, enviada o con
  cambios pedidos), sea cual sea la cuenta: índices únicos parciales en `provider_applications` y
  una comprobación previa que responde `APPLICATION_DUPLICATE`. Una cédula con un conductor ya
  aprobado en esa línea también cuenta.
- Tras un rechazo, la misma cuenta espera **7 días** para enviar otra (`APPLICATION_COOLDOWN`) y,
  con **3 rechazos**, solo soporte reabre el caso (`APPLICATION_LIMIT`).
- No se puede dar un segundo código a una cédula que ya tiene uno sin usar (`ACCESS_CODE_PENDING`).
- La solicitud guardada en el servidor sigue siendo una por cuenta: no se vuelve a llenar.

**Por qué.** Muchos taxistas y mototaxistas de Casacoima no tienen correo o no saben usarlo. Un
agente presente comprueba que la cédula es de quien está delante: un KYC más fuerte que subir fotos
desde casa, sin otra pantalla de captura que mantener. Un código solo da una cuenta vacía, así que el
riesgo de que lo use otra persona es el de ya existir (ADR-061), pero sin acceso a nada.

**Compromisos.** El sistema no puede comprobar que el alta fue presencial: es una regla de
operación. No exige que quien captura y quien aprueba sean personas distintas (con un solo
administrador no se podría operar); queda en la auditoría quién creó cada código
(`access_code.created_independent`) y quién aprobó. La cédula se guarda en el código solo hasta que
se usa o se anula, para evitar un segundo código. No hay límite por IP para solicitudes nuevas: crear
una cuenta ya tiene el límite de inicio de sesión, y la cédula y la placa únicas frenan el resto. Un
conductor sin correo que pierde el teléfono necesita que el personal le dé un código nuevo.

## ADR-066: Historial de cambios de comisión y reembolsos

**Decisión.** Cada cambio de un ajuste de dinero queda en `settings_changes`, una tabla **solo de
inserción**: qué ajuste (`key`), de qué valor a cuál (`from_value`, `to_value`, texto JSON), de
quién (la política general o una empresa), quién lo cambió, el **motivo** (opcional, 300
caracteres) y desde cuándo rige (`effective_from`; una subida anunciada de los independientes rige
30 días después, y queda con esa fecha). Se escribe **en la misma transacción** que el cambio y
solo si el valor cambió de verdad (guardar lo mismo no deja línea). Cubre: cargo por servicio,
reembolsos entre ciudades y suburbanos, cancelación de taxis y motos, comisión de independientes,
quién cobra al pasajero y si la empresa acepta paquetes. La migración `0061` carga el valor vigente
como primera línea («Valor inicial al activar el historial») para que todo cambio posterior tenga
un «de». `GET /admin/settings-history` (`finance.manage`; filtros `organizationId`, `scope=platform`,
`key`; `before`/`limit`) y la página **Liquidaciones → Historial de cambios**.

**Por qué.** `platform_settings` y `organization_policies` guardan solo el valor actual: ante una
disputa («¿cuánto era la comisión el 3 de octubre?») o una revisión fiscal solo quedaba el registro
de auditoría, que dice que hubo un cambio pero no es una línea de tiempo que se pueda consultar. Las
reservas ya liquidadas no dependen de esto (guardan su `commission_rate`); el historial explica por
qué.

**Compromisos.** Los valores se guardan como **texto JSON**, no `jsonb`: con el controlador de
Postgres un texto como `"7.50"` en `jsonb` vuelve como el número `7.5`. El historial no cambia cómo

## ADR-067: Cifrado de los archivos sin señal de las apps

**Decisión.** Los archivos que las apps guardan para trabajar sin señal (boletos guardados del
pasajero, respuestas guardadas, listas de abordaje y cola de envíos del transportista) se escriben
**cifrados** con AES-256-GCM (`@noble/ciphers`, JavaScript puro). El formato es `v1:` más el hex de
`nonce (12 bytes) + texto cifrado + etiqueta`. La llave de 32 bytes se crea al primer uso con
`expo-crypto` y vive en el almacén seguro del teléfono (`vtp.file-key`, `expo-secure-store`,
`WHEN_UNLOCKED_THIS_DEVICE_ONLY`: no pasa a respaldos ni a otro teléfono). El código está en
`packages/mobile-core/src/storage` (`sealText` / `openText`) y lo usan los cuatro almacenes.

**Por qué.** Sin acceso de administrador, la carpeta privada de la app no se lee; un teléfono con
root o un respaldo manual sí, y esos archivos llevan nombres, cédulas y códigos de boleto. La llave
queda en un lugar distinto al de los archivos, así que copiar la carpeta no basta.

**Compromisos.** Un archivo antiguo sin cifrar (JSON que empieza con `{` o `[`) se lee una vez y se
vuelve a escribir cifrado en el siguiente guardado: la actualización no pierde nada. Un archivo
dañado o con otra llave se lee como **vacío**, no como error: para el usuario es lo mismo que no
tener datos guardados y se vuelve a bajar con señal. Si el teléfono pierde la llave (reinstalar,
borrar datos), los archivos guardados dejan de abrirse, y es lo esperado. La llave **no** protege
contra quien desbloquea el teléfono ni contra un teléfono con root que corre la app. `expo-crypto`
es una dependencia nativa: hace falta compilar un APK nuevo. No se probó en teléfonos reales.

se calcula nada: es un registro, no una fuente de verdad. Los cambios programados llegaron
con el ADR-068. Queda pendiente: tasas por tipo de servicio y un simulador del efecto de una tasa
antes de guardarla.

## ADR-068: Cambios programados de comisión y reembolsos

**Decisión.** Un administrador de finanzas puede dejar una comisión o unos tramos de reembolso
**programados** para que rijan solos desde una fecha (`scheduled_settings`, migración `0062`): el
cargo por servicio, los tramos entre ciudades y los suburbanos de la política general, y la
comisión y los tramos propios de una empresa (también «volver al valor de la plataforma»). La fecha
debe estar al menos 5 minutos en el futuro y dentro de 366 días. Un cambio pendiente se puede
cancelar; uno aplicado o cancelado responde 409 `SCHEDULED_SETTING_CLOSED`. Las demás cosas
(cancelación de taxis y motos, quién cobra, paquetes) siguen siendo inmediatas, y la comisión de los
independientes conserva su aviso de 30 días (ADR-045).

**Cómo se aplica.** No hay una segunda fuente de verdad: al llegar la fecha, el cambio se **escribe
en `platform_settings` u `organization_policies`** como cualquier otro, con su línea del historial
(ADR-066, con `effective_from` = la fecha programada, el autor y el motivo de quien lo programó).
Lo hace `applyDueSettings`: lo llaman **antes de leer la política** `policyFor` (la usa todo cálculo
de comisión, reembolso y cancelación) y `platformPolicy`, de modo que nada se cobra con un valor
vencido aunque nadie haya abierto el panel; y un barrido cada 5 minutos (`ScheduledSettingsService`,
no corre en `NODE_ENV=test`) para que el historial y las pantallas se pongan al día sin tráfico.
Cada cambio se **reclama con un `UPDATE … WHERE applied_at IS NULL`** dentro de la misma transacción
que lo aplica: con varias instancias, o si la transacción de quien lo dispara se revierte, se aplica
una sola vez. Si hay varios para el mismo ajuste, se aplican en orden de fecha y gana el último.
Cuando no hay nada vencido cuesta una consulta indexada (índice parcial sobre los pendientes).

**Por qué.** Cambiar una comisión «desde ahora» sorprende a las empresas, y la única salida era
hacerlo a mano a una hora exacta. Programarlo permite avisarles con tiempo y que el cambio ocurra
sin que nadie esté pendiente. Las reservas ya pagadas no cambian: guardan su `commission_rate`.

**Compromisos.** No se impone un plazo mínimo de aviso para las empresas (sí lo hay para los
independientes): es una decisión de negocio que conviene tomar con las empresas reales y
contratos; el plazo mínimo de 5 minutos solo evita errores. El aviso a la empresa llegó
con el ADR-069. Queda pendiente: un plazo mínimo de aviso para subidas a empresas si el contrato lo exige, tasas por
tipo de servicio y un simulador del efecto de una tasa antes de guardarla.

## ADR-069: Aviso automático a las empresas de los cambios programados

**Decisión.** Al programar o cancelar un cambio (ADR-067), la plataforma avisa por **push y correo**
(`setting_scheduled`, migración `0063`) a los **dueños, administradores y contadores** de la
empresa. Si el cambio es de la **política general**, avisa a los de cada empresa activa que **no
tiene un valor propio** para ese ajuste (la que tiene su comisión o sus tramos propios no cambia, así
que no recibe nada); los tramos suburbanos, que son de todos, llegan a todas las empresas activas.
El texto dice qué cambia, el valor nuevo (o que vuelve al general) y desde qué fecha, en español,
inglés y portugués, y remite a Liquidaciones y a su historial. Se envía **después** de guardar y
fuera de la transacción (`NotificationsService.later`), un aviso por empresa, y un fallo al enviar
no deshace el cambio.

**Por qué.** El valor de programar es poder avisar con tiempo; si el aviso dependía de que alguien
se acordara, el cambio seguía pudiendo sorprender. Avisar solo a quien lo siente evita ruido: una
empresa con comisión pactada no debe enterarse de un cambio que no le toca.

**Compromisos.** No se avisa al aplicarse (ya se avisó al programarlo y queda en el historial) ni se
exige un plazo mínimo de aviso a las empresas: sigue siendo una decisión de negocio y de contrato
(ADR-067). Cambiar sin programar («desde ahora») tampoco avisa; el aviso es parte de programar.
Queda pendiente: tasas por tipo de servicio y un simulador del efecto de una tasa antes de guardarla.

## ADR-070: GitHub Actions es la única CI; se elimina CircleCI

**Decisión.** La integración continua corre **solo en GitHub Actions** (`.github/workflows/ci.yml`
en las máquinas de GitHub; `self-hosted-ci.yml`, a mano, en un runner propio y `publish-images.yml`
para las imágenes). Se borra `.circleci/config.yml` y la documentación deja de mencionar CircleCI
como pipeline, como requisito de fusión o como lugar de secretos.

**Por qué.** Desde el ADR-023 CircleCI ya no era necesario: los mismos cuatro trabajos corren gratis
en GitHub, junto al código, con el mismo resultado. Mantener dos pipelines idénticos duplicaba el
trabajo (una imagen de Node más que fijar a mano, dos archivos que cambiar con cada trabajo nuevo) y
dejaba checks `ci/circleci: …` que podían bloquear una fusión sin créditos.

**Compromisos.** Si en _Settings → Branches_ la regla de `main` todavía exige algún check
`ci/circleci: …`, hay que quitarlo (es un ajuste del repositorio, no del código) y dejar los de
GitHub Actions: `Lint, typecheck, test, build`, `API e2e (PostgreSQL + PostGIS)`, `Mobile bundles
(Android + iOS JS)` y `Production images`. Los secretos de despliegue irán en los secretos de
entorno de GitHub, restringidos al trabajo de despliegue. El historial conserva el archivo por si
algún día se quisiera volver. Las entradas antiguas del CHANGELOG y de los ADR-019, 022 y 023 se
dejan como estaban: son la historia de la decisión.

## ADR-071: Los dispositivos de avisos dependen de la sesión

**Decisión.** `push_devices.session_id` (nulo, con `ON DELETE CASCADE` hacia `sessions`) guarda la
sesión que registró el dispositivo. `SessionsService.revoke` borra los dispositivos de esa sesión
y `revokeAll` (restablecer la clave, reemitir un código de acceso, reclamar un invitado) borra los
de la persona, **en la misma transacción** que la revocación. Registrar otra vez el mismo token
(otro inicio de sesión en el teléfono) lo ata a la sesión nueva.

**Por qué.** Hasta ahora el servidor solo quitaba el token si la app lo pedía al cerrar sesión; si
la app se cerraba mal, o la sesión se revocaba desde otro lugar, el teléfono seguía recibiendo los
avisos (reservas, carreras) de esa persona. Ahora no depende de la app.

**Compromisos.** Los dispositivos ya registrados quedan con `session_id` nulo: se vuelven a ligar
la próxima vez que la app los registra (cada inicio de sesión) y, mientras tanto, solo los quitan
`revokeAll` o la propia app. Una sesión vencida por inactividad (sin revocar) no borra el
dispositivo: el aviso sigue llegando hasta que haya un cierre de sesión.

## ADR-072: Excepciones temporales de documentos y límites de la responsabilidad de la plataforma

**Decisión.** Un administrador decide, en `/admin/document-exceptions`, qué documentos obligatorios
se pueden dispensar y por cuántos días como máximo (`document_exception_rules`; tope de 90). Pueden
ser el certificado médico, el carnet de circulación y la póliza RCV; **nunca la cédula ni la
licencia**, y sin reglas (lo predeterminado) no hay excepciones. El personal que revisa solicitudes
concede una excepción a una solicitud (`document_exceptions`) con un motivo de al menos 10
caracteres y un plazo dentro de la regla. **Solo cuenta cuando el conductor la acepta** en la
app («He leído y acepto»), tras leer las condiciones; hasta entonces el documento sigue faltando.
Una excepción activa cuenta como documento cubierto al enviar y al aprobar. No se prorroga (una por
solicitud y documento), el personal puede anularla, y vence sola.

**Qué pasa al terminar.** El conductor se trata como con la licencia vencida: no puede conectarse
(`DRIVER_DOCUMENTS_EXPIRED`) y el barrido horario lo saca de línea, **si el documento sigue sin
subirse y aprobarse**. Para la póliza RCV, además, un vehículo de independiente recibe un seguro
«de reemplazo» (`vehicle_documents`, nota «Excepción temporal: sin póliza RCV verificada») con la
fecha de la excepción: la regla que ya impedía tomar viajes con la póliza vencida detiene el
vehículo sola, sin código nuevo. Anular la excepción lo vence el mismo día. Una póliza real nunca se
sobrescribe. No hay aviso push de fin de plazo (la app lo muestra); queda como mejora.

**Por qué.** En Casacoima muchos conductores tendrán un papel en trámite; exigirlo todo los dejaría
fuera o trabajando sin que nadie lo vea. La excepción lo hace visible, con plazo, motivo y
confirmación del conductor, y con la plataforma lista para detenerlo.

**Responsabilidad frente a los pasajeros.** Ningún texto legal elimina por sí solo la
responsabilidad de la plataforma ante un pasajero lesionado; lo que la reduce es: (1) que sea
intermediaria y no transportista, (2) que el conductor asuma por escrito su responsabilidad y la
falta de póliza, y lo acepte antes de que la excepción cuente, (3) la indemnidad del conductor y de
la empresa hacia la plataforma, (4) que el pasajero sepa que existe la posibilidad y pueda no
viajar, y (5) que las excepciones sean pocas, cortas, auditadas y apagadas por defecto. Se
actualizaron los Términos (sección 10: seguros y cobertura, conductores con un documento en
trámite, reclamos), las Condiciones para Conductores Independientes (2.4 excepción temporal y 7
responsabilidad e indemnidad) y las Condiciones para Empresas (8.2 seguros), y se subió la versión
legal a 2026-12-07: todos los usuarios deben aceptar de nuevo.

**Compromisos y límites.** Son borradores para un abogado: los límites de responsabilidad pueden no
valer frente a un pasajero lesionado o a normas de protección al consumidor, y la plataforma podría
seguir respondiendo ante un tercero (con derecho a repetir contra el conductor). Una póliza propia
de la plataforma para riesgos que el conductor no cubre sigue siendo la protección real, y se
recomienda **no activar la excepción de la póliza RCV** sin consultarlo con el abogado y una
aseguradora. No se avisa todavía al pasajero dentro de la app cuando su conductor tiene una
excepción (los Términos lo advierten y le permiten cancelar), y la anulación de una excepción de
RCV solo detiene al vehículo en líneas de independientes.

## ADR-073 — Reseñas en los dos sentidos y de las líneas

**Estado:** aceptada.

**Decisión.** Estrellas (1 a 5) y comentario de hasta 300 caracteres, como en las apps de transporte:

- el **pasajero califica al conductor** de un taxi o mototaxi (ya existía, ADR-044);
- el **conductor califica al pasajero** de ese viaje (`taxi_rides.passenger_rating*`), una vez, hasta
  14 días después de terminado;
- el **pasajero reseña a la línea** (taxi, mototaxi o bus) una vez por viaje de taxi o por reserva ya
  tomada, hasta 14 días después (`line_reviews`, una fila por viaje o reserva: índices únicos
  parciales y un `check` que exige exactamente una de las dos referencias). También se puede desde el
  enlace de seguimiento de WhatsApp, sin cuenta.

**Qué se ve.** Los promedios (línea, conductor, pasajero) se muestran a otras personas **solo con 3 o
más calificaciones** (`RATING_PUBLIC_MIN_COUNT`), para que un voto enojado no sea un veredicto; el de
una persona usa sus últimas 30. El promedio de la línea aparece en cada salida de la búsqueda
(`Departure.operator.rating`) y en el viaje de taxi (`TaxiRide.organization.rating`); el del
conductor, en el viaje (`TaxiRide.driver.rating`); el del pasajero, en la solicitud que ve el
conductor (`TaxiRequest.passengerRating`). Las reseñas de una línea son públicas y **anónimas**
(`GET /lines/:id/reviews`); el conductor ve las suyas (`GET /me/taxi/reviews`). La calificación del
pasajero **no sanciona sola**: es una señal para el conductor.

**Moderación.** El personal con `reviews.moderate` (administrador y soporte) oculta una reseña con
motivo y puede restaurarla (`/admin/line-reviews`); la fila se conserva y queda en auditoría. Las
ocultas no cuentan en el promedio.

**Privacidad.** Al borrar la cuenta se borran los comentarios escritos (las estrellas quedan sin
nombre); la retención borra los comentarios a los 2 años. Política de privacidad, Términos y registro
de tratamientos actualizados; versión legal 2026-12-08.

**Compromisos.** No hay «ciego doble» (que el comentario de cada parte se revele solo cuando la otra
también calificó): se descartó por sencillez y se puede agregar después. Un pasajero no ve los
comentarios que le dejan los conductores, solo su promedio. No hay respuesta de la línea a una
reseña. Migración `0066`.

## ADR-074: La sesión pertenece a una app; rutas de staff y de empresa solo desde las apps que las usan

**Decisión.** Cada sesión ya guardaba el cliente que la creó (`web`, `passenger`, `transport`) pero
la API no lo miraba: un token de cualquier app servía en cualquier ruta. Ahora el cliente decide:
las rutas de **personal de la plataforma** (`@RequirePlatformPermission`) solo aceptan sesiones
`web` (el panel de administración); las rutas de **empresa** (`@RequireOrganizationAccess`) aceptan
`web` y `transport`, nunca `passenger`. Responden 403 `FORBIDDEN`. La regla vive en
`identity/session-client.ts` y la aplican los dos guards, así ninguna ruta nueva puede olvidarla.
Una prueba (`test/access.e2e-spec.ts`) recorre todas las rutas y exige que cada una sea pública, de
staff, de empresa o esté en la lista revisada `test/support/signed-in-routes.ts` (solo datos propios:
`/me/*` y compras); una ruta nueva que no declare acceso hace fallar el CI.

**Por qué.** Defensa en profundidad: un token robado de la app de pasajeros (guardado en un
teléfono) ya no abre las rutas de administración aunque su dueño sea staff, y un pasajero que
descubre una ruta de empresa no la usa desde su app. El panel web ya impedía entrar a `/admin` sin
rol (`requirePlatformStaff`) y a `/portal/organizations/:id` sin ser miembro (la API responde 404);
esto cierra el mismo camino por el lado de la API.

**Compromisos.** La misma persona que es staff necesita iniciar sesión en el panel web para
administrar (no desde las apps). Las rutas de datos propios (`/me/*`, reservas, taxis del pasajero,
viajes del conductor) siguen abiertas a cualquier app: allí manda quién es el usuario, no la app.
Las acciones de servidor del panel no repiten el permiso; lo exige la API en cada llamada.

## ADR-075: Niveles de los conductores independientes, configurables, con pagos al día y financiamiento apagable

**Decisión.** Los conductores independientes (rol `driver` en una línea operada por la plataforma)
tienen un **nivel** que sube solo. El administrador define la escalera en `/admin/driver-levels`:
hasta 8 niveles, de menor a mayor, cada uno con viajes terminados, meses en la plataforma,
calificación promedio mínima (sobre al menos N calificaciones) y un texto libre de «para qué
sirve». Cada hora (`DriverLevelsService.sweep`, también al guardar) cada conductor queda en el
nivel más alto cuyos requisitos cumple; los cambios se guardan en `driver_level_changes`. Un
conductor suspendido por calificaciones (ADR-044) o **atrasado en pagos** baja al primer nivel hasta
corregirlo. Atrasado: debe a la plataforma desde hace más de `paymentGraceDays` (2 por defecto,
máximo 30) y no tiene un pago reportado o confirmado después; el administrador puede apagar la
regla. El **financiamiento** es un interruptor (`financingEnabled`, apagado por defecto) y una marca
por nivel: encendido, el conductor ve qué niveles dan acceso y el administrador ve la columna;
apagado, la API no devuelve esos campos, el panel y la app no muestran nada, y las marcas guardadas
se conservan sin poder editarse.

**Por qué.** Se quiere premiar y financiar después a quien cumpla viajes, tiempo y reputación; hoy
solo hace falta que el camino exista y sea visible. Los requisitos se calculan con datos que ya
existen (viajes, membresía, calificaciones, deudas), sin pedir nada nuevo al conductor.

**Compromisos.** El atraso se mide desde que la revisión horaria ve la deuda por primera vez: el
libro de deudas no tiene fecha de vencimiento. No hay lógica de financiamiento (monto, plazos,
cobro): solo la marca de elegibilidad. Los beneficios son texto, no premios automáticos. No hay
aviso push al cambiar de nivel (requeriría ampliar los tipos de notificación). Los textos legales
no cambian porque el nivel se deriva de datos ya tratados; un abogado debe confirmarlo antes de
ofrecer financiamiento.

## ADR-076: Herramientas privadas para conductores: gastos, ganancia neta y mantenimiento

**Decisión.** La app de transportistas suma dos pantallas, **Mi ganancia** y **Mi carro**, hechas
para que el conductor la use todos los días sin que la plataforma ponga dinero:

- _Mi ganancia_: el conductor anota gastos (gasolina, repuestos, mantenimiento, comida, otro) y ve,
  por moneda y para 7 o 30 días, lo que le queda: lo que le pagó la plataforma (las mismas filas del
  libro que sus cobros, ya con los reembolsos restados) más el efectivo que anotó (ADR-033) menos
  sus gastos. Tablas `driver_expenses`; nada se toca en el libro de liquidaciones.
- _Mi carro_: avisos de mantenimiento por fecha y/o kilometraje (aceite, cauchos, frenos, batería,
  revisión, otro) con intervalos sugeridos que el conductor puede cambiar. Lo vencido se calcula
  con la fecha de hoy y el último kilometraje que escribió (`driver_odometers`); sin kilometraje,
  cuenta solo la fecha. Un barrido cada hora avisa por push (`maintenance_due`, en los tres
  idiomas) una sola vez por etapa («ya casi», «vencido») y fecha de vencimiento: la etapa se
  reserva con un UPDATE, así que varias instancias de la API envían un aviso (`notice_key`).

Todo es **privado del conductor**: las rutas son `/me/*` (datos propios) y borrar la cuenta borra
estas tablas (`account-deletion.service.ts`).

**Por qué.** Antes de pensar en premios hace falta que el conductor abra la app aunque no tenga
viajes: saber cuánto gana de verdad y no quedarse parado por un aceite vencido son valor propio, sin
costo para la plataforma, y reutilizan los avisos que ya existían (ADR-026, ADR-042).

**Compromisos.** Sin GPS ni sensores: el kilometraje es el que escribe el conductor. Los gastos no
se comparten con la empresa ni con la plataforma, ni entran en reportes. Los premios por racha y
los convenios con talleres quedan para una segunda versión, cuando haya aliados que los financien.

## ADR-077: Reservar sin pagar y pagar en efectivo al abordar

**Contexto.** Muchos pasajeros de Casacoima pagan en efectivo y no tienen cuenta bancaria a la mano.
Hoy solo pueden reservar un puesto pagando antes (pago manual o simulado) o comprando en efectivo
al conductor sin reserva (ventas en efectivo, ADR-033).

**Decisión.**

- Un pasajero con cuenta (no invitado) puede **reservar sin pagar** una reserva retenida:
  `POST /me/bookings/:id/pay-on-boarding`. La reserva pasa a `confirmed` con `pay_on_boarding = true`
  y `cash_collected_at` nulo; el puesto y el boleto (QR/PIN) quedan como en una reserva pagada.
- **Nada se gana hasta cobrar.** Cuando el conductor valida el primer boleto (en línea o sin señal) se
  marca `cash_collected_at` una sola vez y se registra la ganancia con `collectedBy = operator`
  (la empresa cobró; la comisión es lo que debe a la plataforma, igual que los pagos que cobra la
  empresa) y se prepara la factura del cargo de servicio. El conductor ve **«Cobra en efectivo X»**.
- **Límites** (constantes en `bookings.service.ts`): como máximo **2** reservas en efectivo abiertas a
  la vez, ninguna nueva tras **2 reservas en efectivo sin abordar** en los últimos 90 días, y no en las
  últimas **2 horas** antes de la salida. El conteo se hace bajo bloqueo de la cuenta del pasajero.
- **Cancelar** una reserva sin cobrar es gratis, no mueve dinero ni reembolsos: el cotizador y la
  cancelación de salida por la empresa omiten el asiento contable cuando no hubo ganancia.
- **La comisión del 15 %** la debe el conductor/empresa a la plataforma (decisión del fundador); no se
  cobra por adelantado al pasajero.

**Consecuencias.** `confirmed` ya no implica «pagado»: el dinero está en `settlement_entries`, y
`payOnBoarding` en la reserva dice si falta cobrar. Si una empresa nunca valida boletos, no se
registra ganancia ni comisión: esto se vigila con las ausencias y el cruce de manifiestos.
**Pendiente:** liberar el puesto automáticamente si el pasajero no confirma (no incluido).

## ADR-078: Bloquear cuentas, y ver qué vehículos no pueden tomar viajes por falta de póliza

**Decisión.** Hasta ahora no había forma de apartar a un pasajero (o invitado) que pide viajes
falsos o insulta a los conductores. El personal con el permiso `accounts.block` (administradores y
soporte) busca la cuenta en `/admin/accounts` por correo, teléfono, nombre o id y la **bloquea con
un motivo**. Para un pasajero sin cuenta (invitado de la app o de WhatsApp) se encuentra por el
teléfono que escribió en un viaje o por su número de WhatsApp. Bloquear usa lo que ya existía: el
usuario pasa a `status = suspended` (con `blocked_at` y `blocked_reason`, migración `0070`), y la
autenticación, el inicio de sesión y la renovación ya rechazan ese estado. Además se cierran sus
sesiones y avisos, el conductor queda fuera de línea y se retiran los pedidos de taxi que nadie
tomó. Un viaje ya aceptado sigue su curso. `TaxiService.request` rechaza cuentas no activas con
`ACCOUNT_BLOCKED`, porque WhatsApp y el personal reutilizan al mismo invitado por teléfono y esa
vía no pasa por la autenticación. No se puede bloquear a personal de la plataforma, a uno mismo ni
una cuenta borrada. Al iniciar sesión, una cuenta bloqueada recibe `ACCOUNT_BLOCKED` con un texto
claro. Cada bloqueo y desbloqueo queda en la auditoría con quién, a quién y el motivo.

En la misma línea, `GET /admin/vehicles/rcv-gaps` (permiso `organizations.view`, página
`/admin/rcv`) lista los vehículos activos de líneas de taxi y moto sin póliza RCV registrada o
vencida, que desde la auditoría del piloto no pueden tomar viajes (ADR-072). El portal de la línea
marca esos vehículos y el mensaje al conductor explica qué hacer.

**Por qué.** Sin bloqueo, la única defensa contra pedidos falsos era esperar a que vencieran. La
suspensión ya estaba cableada en la autenticación: lo que faltaba era la acción, el motivo, el
corte de sesiones y la pantalla. La lista de pólizas evita que el piloto abra con carros que nadie
sabe que están bloqueados.

**Compromisos.** Un bloqueo no impide que la persona cree otro invitado en otro teléfono; sube el
costo de abusar, no lo elimina. Los datos de contacto que se muestran al buscar solo los ve quien
tiene el permiso. El motivo es texto libre y puede nombrar a una persona: se conserva mientras la
cuenta esté bloqueada y se borra al desbloquear (queda en la auditoría).

## ADR-079: Tarifas bajas sospechosas en viajes de terminal

**Decisión.** En los viajes de terminal el conductor cotiza el precio y lo cobra en efectivo, de
modo que podría declarar menos para pagar menos comisión. No se limita el precio (el mercado y las
calificaciones lo regulan y una tarifa mínima fija no sirve entre bolívares y dólares); se
**detecta**. `GET /admin/taxi/low-fares` (permiso `finance.manage`, página `/admin/low-fares`)
lista los viajes de terminal terminados en los últimos 30 días cuyo precio es menor a la mitad de
la mediana de su terminal y moneda, si ese terminal tiene al menos 5 viajes, con cuántas veces
aparece el mismo conductor. Los viajes por tramo tienen tarifa fija y no entran. El cálculo es una
función pura (`low-fares.ts`) con pruebas.

**Por qué.** Es lo más simple que sirve a una sola persona: ve a quién llamar sin bloquear precios
legítimos (un descuento a un conocido) ni depender de que el conductor sea honesto.

**Compromisos.** Solo avisa; no sanciona ni bloquea. Un terminal nuevo, con pocos viajes, no tiene
mediana. Los umbrales (50 %, 5 viajes, 30 días) son constantes en shared-types, no configurables
todavía. Para el piloto se recomienda usar tarifas fijas por tramo.

## ADR-080: Umbral de tarifas bajas configurable

**Decisión.** El porcentaje de la mediana (50 %), los viajes mínimos para tener mediana (5) y la
ventana (30 días) del detector de ADR-079 pasan de constantes a columnas de `platform_settings`
(`low_fare_ratio_percent`, `low_fare_min_rides`, `low_fare_window_days`, migración `0071`). Finanzas
(`finance.manage`) los edita en `/admin/low-fares` (`GET|PUT /admin/taxi/low-fares/settings`) dentro
de límites (10–90 %, 3–50 viajes, 7–90 días); cada cambio queda en auditoría con el antes y el
después.

**Por qué.** El piloto de Casacoima tendrá pocos viajes por terminal: poder bajar el mínimo o
ampliar la ventana sin publicar una versión evita que el detector calle o se pase de ruidoso.
Siguen siendo solo un aviso: no bloquean ni descuentan nada.

## ADR-081: Feed GTFS público de rutas y horarios

**Decisión.** `GET /api/v1/public/gtfs.zip` (público, sin sesión, caché de 1 hora) entrega en
formato GTFS las paradas, rutas y horarios de las líneas activas, para que Google Maps, Moovit y
apps parecidas puedan mostrarlos. Sale solo de lo que ya es público (rutas `active` de empresas
`active`, paradas activas con coordenadas). Cada empresa es una agencia; la zona horaria es
`America/Caracas`. Los horarios por frecuencia salen en `frequencies.txt`. Taxis y motos usan el
tipo extendido 1501 (taxi colectivo), porque GTFS no tiene uno propio.

**Sin dependencias nuevas.** El ZIP se escribe a mano (`zip.ts`, sin compresión, con
`zlib.crc32` de Node): el feed es texto pequeño y no vale la pena una librería más que mantener.

**Compromisos.** Quedan fuera las rutas con una parada sin coordenadas (un viaje GTFS necesita
todas), las salidas de un solo día publicadas por el conductor con «Voy saliendo» (no son un horario)
y las tarifas (`fare_attributes` es opcional). El feed no incluye ubicación en vivo ni datos de
personas. Publicarlo en Google (Transit Partner) o Moovit es un trámite del dueño del producto: este
cambio solo deja el archivo listo.

## ADR-082: Aviso de muchos invitados desde una misma IP (sin bloquear)

**Decisión.** El administrador y soporte ven en `/admin/accounts` un aviso cuando **30 invitados o
más** se crearon en las últimas 24 horas desde la misma dirección IP
(`GET /admin/accounts/bursts`, permiso `accounts.block`). Sale del registro de auditoría
(`auth.guest` guarda la IP): no hay tabla nueva. El aviso muestra la IP, cuántos, desde cuándo y los
5 ids más recientes para buscarlos y bloquearlos con ADR-078.

**Por qué no es un tope.** Con datos móviles (CGNAT) y wifi compartida, muchas personas reales
salen por la misma IP; un tope las dejaría sin servicio y a quien abusa le basta cambiar de red.
Avisar no perjudica a nadie y dice si el abuso existe. Los invitados de WhatsApp no tienen IP (se
identifican por el teléfono) y no entran.

**Compromisos.** La IP es un dato personal: solo la ve quien tiene `accounts.block` y se borra con la
retención de la auditoría. El umbral (30) y la ventana (24 h) son constantes en `shared-types`.

## ADR-083: Cancelaciones equilibradas: el conductor también paga

**Contexto.** El pasajero que cancela tarde un viaje de taxi o moto por tramo paga una tasa (50 %,
ADR-030), pero el conductor que devolvía un viaje ya aceptado no tenía ninguna consecuencia, y el
conductor que esperaba a un pasajero que no llegaba solo podía «liberar» el viaje, que volvía a
quedar abierto como si nada.

**Decisión.**

- **Liberar un viaje**: gratis durante los mismos minutos gratis que tiene el pasajero (3 por
  defecto) y, en un viaje programado, hasta 30 minutos antes de la hora pedida. Después es una
  **liberación tardía**: se registra en `taxi_driver_releases` (siempre) y, en un tramo de la línea de
  independientes que opera la plataforma, el conductor debe además el **25 %** de la tarifa
  (`DRIVER_RELEASE_FEE_PERCENT`) como deuda con la plataforma: asiento `ride_driver_penalty` con
  `earned` negativo, que entra en el mismo saldo, el límite de deuda y el pago de deudas que las
  comisiones. En la línea de una empresa no se mueve dinero (la empresa decide con su conductor); la
  liberación igual cuenta.
- **Enfriamiento**: 3 liberaciones tardías en 24 horas (`DRIVER_RELEASE_STRIKES`) impiden tomar
  viajes (`DRIVER_RELEASE_COOLDOWN`) hasta que la más antigua de esas tres cumpla 24 horas. Sin
  estado extra: se calcula con `taxi_driver_releases`.
- **El pasajero no llegó**: tras esperar 10 minutos (`TAXI_NO_SHOW_WAIT_MINUTES`) desde que aceptó (o
  desde la hora pedida), el conductor lo reporta (`POST /me/taxi/rides/:id/no-show`): el viaje se
  cancela, el viaje vuelve al paquete si lo había, y el pasajero debe la tasa de cancelación del
  tramo, que paga en efectivo al conductor de su próximo viaje (igual que ADR-030). Solo en tramos.
- Al pasajero se le avisa cuando su conductor libera el viaje (queda abierto para otro, sin costo) y
  cuando se cancela por no presentarse.
- Los viajes de terminal (tarifa que cotiza el conductor) no tienen tasa para ninguna de las partes:
  la tarifa no es fija. La liberación tardía sí cuenta para el enfriamiento.

**Sin cambios.** Buses con horario: el pasajero sigue el reembolso por tramos de horas y, si la empresa
cancela la salida, devuelve el 100 % y la plataforma conserva su comisión (ADR-029).

## ADR-084: Aviso «tu viaje ya salió» a los pasajeros

**Decisión.** Cuando el conductor marca la salida (`POST /me/driving/:tripId/depart`), cada pasajero con
una **reserva pagada** (`confirmed`) en ese viaje recibe el aviso `trip_departed` («Tu viaje ya salió:
ruta, placa; si subes en una parada, ve yendo»), por push y, si falta el push, por correo como los
demás avisos (ADR-026). Nueva clase de aviso en `notification_kind` (migración `0073`); textos en
español, inglés y portugués.

**Por qué.** Quien sube en una parada intermedia no sabe cuándo salió el carro; el aviso de
«Llegué a la parada» (ADR-052) llega tarde. Era un pendiente del roadmap («avisar a los pasajeros cuando
el autobús sale»).

**Compromisos.** Un aviso por cuenta aunque tenga varias reservas. Las reservas apartadas sin pagar no
reciben nada. Si el conductor marcó la salida sin señal y se envió más de 15 minutos después
(ADR-051), no se avisa: la noticia ya sería vieja. Avisar que el autobús **se atrasa** sigue pendiente
(hace falta que el conductor o el despacho declare el atraso).

## ADR-085: Días sin servicio (feriados y salidas canceladas)

**Contexto.** Los horarios son semanales; no había forma de decir «el 24 de diciembre no sale» sin
pausar el horario completo.

**Decisión.** Tabla `route_closures` (ruta, salida opcional, fecha, motivo). Sin salida, el cierre vale
para toda la ruta. La búsqueda, la reserva, el tablero de despacho y el feed GTFS (`calendar_dates.txt`,
tipo 2) la respetan; una reserva a un día cerrado responde 404 como cualquier salida inexistente.
Crear y quitar exige `routes.manage`; ver, cualquier miembro. Fechas desde hoy hasta 366 días.

**Compromisos.** No se puede cerrar un día con reservas apartadas o pagadas (409 `CLOSURE_HAS_BOOKINGS`):
la empresa usa antes el aviso «Sin servicio» y el reembolso, que ya cuidan al pasajero (ADR-029). Un
cierre duplicado da 409 `CLOSURE_EXISTS`. Cada alta y baja queda en auditoría.

## ADR-086: Telegram para pasajeros y transportistas (cuenta conectada, sin ventana de 24 h)

**Decisión** (del dueño del producto). Un bot de Telegram (`TELEGRAM_DELIVERY=cloud`, apagado por
defecto) para los pasajeros y los transportistas, **antes** de WhatsApp. La persona conecta su chat
con su cuenta desde la app (perfil → «Conectar Telegram»): la API crea un enlace de un solo uso
(`t.me/<bot>?start=<código>`, 15 minutos, solo se guarda el hash) y al tocarlo el chat queda unido a
esa cuenta y a esa app (`telegram_chats`, un chat por cuenta y app). Desde entonces: (1) **los mismos
avisos** que el push y el correo llegan también a Telegram (`notifications.channel = telegram`); (2) el
**pasajero** pide moto o taxi por tramo paso a paso con el precio antes de pedir, ve su viaje y lo
cancela; (3) el **conductor** se pone en línea o fuera de línea, ve los pedidos abiertos, y el aviso
de un pedido nuevo trae un botón **Aceptar** (el primero gana, como en la app); marca «recogí al
pasajero» y «llegamos». El webhook (`POST /telegram/webhook`) se protege con el secreto que Telegram
devuelve en `X-Telegram-Bot-Api-Secret-Token`, y cada `update_id` se procesa una sola vez.

**Por qué.** Telegram es gratis, no tiene ventana de atención ni plantillas, y el bot puede escribir en
cualquier momento a quien lo inició; encaja con el dueño sin capital. Conectar con un código de un solo
uso (y no por teléfono) evita que alguien se haga pasar por otra persona, y el bot actúa **como la
cuenta conectada** con los mismos servicios que las apps (mismos permisos, bloqueos y reglas).

**Compromisos.** El bot y los avisos hablan el idioma del chat (es, en, pt-BR, tomado de Telegram al conectar); los
pagos, documentos y datos bancarios quedan solo en las apps. Los pedidos de terminal exigen precio y se
aceptan en la app. Si la persona bloquea el bot, el chat se olvida en el siguiente aviso. Los chats
conectados se borran al borrar la cuenta. Al terminar un viaje llega el aviso `taxi_completed` con
estrellas; el conductor puede avisar que el pasajero no llegó o devolver el viaje, con las reglas de
ADR-083. «Mis boletos» lista; en la tercera parte (migración `0077`) el bot busca salidas y aparta
asientos (los primeros libres, sin elegir; se paga en la app, nunca datos bancarios en Telegram), el conductor acepta
pedidos de terminal escribiendo el precio, y quien escribe `/start` sin cuenta recibe un perfil de invitado para pedir taxi o
moto (su historial no se une a una cuenta que conecte después; reservar buses exige cuenta).

## ADR-087: Credenciales QR del personal (identidad y estado, nunca permisos)

**Contexto.** Los boletos ya tienen su QR (`VTP1.`). Conductores, inspectores y personal de terminal se
identifican por cuenta, membresía y KYC, pero quien los revisa en el terreno no tiene cómo comprobarlo
rápido. Un QR de pasajero nunca debe servir para identificar a un conductor ni para autorizar nada.

**Decisión.** Tres familias de QR, cada una con su prefijo, sus rutas y su validador: boletos (`VTP1.`,
`/tickets/validate`), personal (`VTPS1.`, `/credentials/staff/verify`) y, más adelante, vehículos. No se
reutilizan los endpoints de boletos.

- El QR del personal lleva solo un **token aleatorio** (24 bytes); el servidor guarda su hash SHA-256
  (`staff_credentials`, migración `0078`). No contiene nombre, cédula, licencia, teléfono ni identificadores internos.
- Lo saca la propia persona para cada organización a la que pertenece (`POST /me/credentials/staff`), solo si
  la organización está activa y, para conductores, tiene una solicitud (KYC) aprobada. Vence a los 180 días;
  renovar revoca la anterior (una activa por persona y organización).
- Lo lee quien tenga `credentials.verify` (dueño, administrador, supervisor, inspector) en **la misma
  organización**; un código de otra organización o que no es nuestro responde 404. La respuesta es
  `valid`, `expired`, `revoked` o `inactive` (la membresía terminó, la organización o la cuenta ya no están
  activas, o el KYC dejó de valer), con nombre, rol y si hay foto aprobada para comparar; sin documentos.
- **Escanear no concede nada**: los permisos siguen saliendo del rol de la membresía. Cada lectura queda en
  la auditoría (quién leyó, qué credencial, resultado). La persona (teléfono perdido) o quien gestiona
  miembros puede revocar.

**Compromisos.** Verificar entre organizaciones distintas (p. ej. un terminal que revisa a un conductor de
una línea) queda para después; hoy cada organización lee solo a su gente. La pantalla de cámara única
(boleto, personal, vehículo) en la app de transportistas y el QR de vehículos son pasos siguientes.

## ADR-088: QR de vehículos (pegatina pública, solo estado)

**Decisión.** Tercera familia de QR (`VTPV1.`, rutas `/credentials/vehicles/...`), separada de boletos y personal.

- Es una **pegatina**: un token aleatorio (24 bytes) que identifica una unidad registrada (`vehicle_codes`,
  migración `0079`). No lleva placa, dueño ni documentos. A diferencia del QR del personal **se guarda tal cual,
  sin hash**: hay que poder reimprimirla y, pegada en el vehículo, es pública; no concede nada.
- Quien gestiona la flota (`fleet.manage`) la obtiene (`GET`, se crea la primera vez) o la reemplaza
  (`POST .../rotate`; la anterior queda `revoked`).
- La leen quienes tienen `vehicles.verify` (conductor, inspector, supervisor, dueño, administrador) **de la misma
  organización** (otra organización o un código ajeno, 404). Respuesta: `valid`, `documents_expired`, `inactive`
  (vehículo desactivado u organización no activa) o `revoked`, con placa, etiqueta, organización, último día de
  cada papel (sin su número) y los viajes asignados desde 12 h antes hasta 24 h después, con el conductor.
  Cada lectura queda en la auditoría.

**Compromisos.** Sin registro de inspecciones todavía ni lectura entre organizaciones (p. ej. un terminal que
revisa buses de varias líneas). Pantallas móviles y la cámara única, pendientes.

## ADR-089: Registro de inspecciones de vehículos

**Decisión.** Un inspector (o supervisor, dueño o administrador: permiso `vehicles.inspect`) registra una
inspección **después de escanear la pegatina** del vehículo (ADR-088): `POST .../credentials/vehicles/inspections`
recibe el texto del QR, así que el registro demuestra que estuvo frente al vehículo. Resultado: `passed`,
`observations` o `failed`; los problemas se marcan en una lista fija (cauchos, luces, frenos, cinturones,
extintor y triángulo, limpieza, papeles, otro) y/o una nota de hasta 500 caracteres (obligatoria alguna de las dos
si no es `passed`). Se guarda en `vehicle_inspections` (migración `0081`), que **solo se agrega**: no se edita ni se
borra.

- Es un **registro, no un bloqueo**: no cambia el estado del vehículo ni de sus papeles. La lectura de la pegatina
  muestra la última inspección. La pegatina anulada no sirve para inspeccionar (409).
- Leen el historial (`GET .../vehicles/:id/inspections`) quienes leen pegatinas (`vehicles.verify`); cada registro
  queda también en la auditoría.

**Compromisos.** Solo dentro de la misma organización; sin fotos ni listas por tipo de vehículo; ninguna
consecuencia automática (avisos o suspensión) por un «No apto».

## ADR-090: Lectura de QR entre organizaciones (terminales)

**Decisión.** Hasta ahora cada organización leía solo los códigos de su gente y sus vehículos (ADR-087, 088). Un
**terminal** acredita al personal y a los vehículos de todas las líneas que operan en él, así que una organización
de tipo `terminal` y **activa** puede leer credenciales del personal y pegatinas de vehículos **de cualquier
organización**, con los permisos de siempre (`credentials.verify`, `vehicles.verify`). Cualquier otra organización
sigue recibiendo 404, como si el código no existiera.

- La respuesta lleva `crossOrganization: true` y la app muestra «De otra organización».
- La auditoría guarda quién leyó, su organización, la organización dueña del código, si fue entre
  organizaciones y el resultado.
- **No** se amplía a otras acciones: registrar inspecciones, sacar pegatinas o credenciales y los boletos
  siguen siendo solo de la propia organización. Leer no concede nada.

**Compromisos.** Esta decisión se acota en la ADR-091: el terminal solo lee las líneas vinculadas a él.

## ADR-091: Vínculo línea ↔ terminal

**Decisión.** La lectura entre organizaciones (ADR-090) deja de ser abierta: un terminal activo solo lee las
credenciales y pegatinas de las líneas con las que tiene un **vínculo activo**. Se guarda en `terminal_links`
(migración `0082`): la **línea pide** el vínculo a un terminal, el **terminal acepta** y cualquiera de las dos
partes puede **terminarlo**. Estados: `pending`, `active`, `ended`.

- Solo puede haber un vínculo abierto (`pending` o `active`) por pareja; un duplicado da 409 `TERMINAL_LINK_EXISTS`.
  Aceptar algo que no está pendiente da 409 `TERMINAL_LINK_NOT_PENDING`; pedir a una organización que no es un
  terminal activo da `NOT_A_TERMINAL`.
- Las rutas están en `organizations/:id/terminal-links` y exigen `organization.manage`. Se audita cada paso.
- Terminar el vínculo cierra la lectura de inmediato (404).

- **Avisos** (`terminal_link_changed`, migración `0084`): quien administra la otra organización recibe push y correo cuando
  se pide, se acepta, se rechaza, se retira o se termina el vínculo.

**Compromisos.** Sin vencimiento automático del vínculo.

## ADR-092: Lectura de QR por el personal de la plataforma

**Decisión.** El personal de la plataforma con el permiso `credentials.read` (roles `admin` y `support`) puede
leer credenciales del personal y pegatinas de vehículos de **cualquier** organización, sin vínculo ni pertenecer a
ninguna, para atender reclamos y verificar en campo. Rutas: `POST /admin/credentials/staff/verify` y
`POST /admin/credentials/vehicles/verify`; usan el mismo código de lectura que las organizaciones.

- La respuesta marca `crossOrganization: true`; la auditoría guarda `platformStaff: true` y `organizationId: null`.
- Es solo lectura: no emite, anula ni inspecciona. Leer no concede nada (ADR-087, 088).
- Un código desconocido da 404, igual que para las organizaciones.

**Compromisos.** Solo API: la app móvil no tiene aún un modo de lectura sin organización. Los roles `reviewer` y
`finance` no leen.

## ADR-093: Carga masiva de la red (CSV)

**Decisión.** El personal con `network.manage` carga paradas, rutas, tarifas y horarios con un solo archivo CSV
(`POST /admin/network/import`, página `/admin/network-import`). Cada fila empieza por su tipo: `parada`, `ruta`,
`tramo`, `tarifa`, `horario`. Acepta `;`, coma o tabulador, líneas en blanco y comentarios con `#`.

- **Revisar y luego cargar** (`apply: false` / `true`): ambas validan todo; solo se escribe si ninguna fila tiene
  error. La respuesta trae el estado de cada fila (`ok`, `exists`, `skipped`, `error`) con su número de línea.
- **Se puede reenviar**: las paradas (por nombre y ciudad) y las rutas (por nombre dentro de la empresa) que ya
  existen no se tocan; sus filas hijas se omiten.
- Reutiliza `StopsService` y `RoutesService`, así que valen las mismas reglas que en el portal. Las rutas quedan en
  **borrador**: la línea las publica cuando quiera. La empresa se identifica por su RIF y debe estar registrada.
- Si una ruta falla a medias al escribir, se borra para poder reenviar. Se audita `network.imported`.

**Compromisos.** Solo crea: no edita ni borra nada existente. Sin mapas de asientos ni cierres. Las paradas ambiguas
(mismo nombre en varias ciudades) se escriben «nombre @ ciudad».

## ADR-094: Tiempo de apartado por zona

**Decisión.** Cuánto espera un puesto apartado el pago deja de ser solo la variable `BOOKING_HOLD_MINUTES`: cada
zona de operación puede fijar `holdMinutes` (5–60, columna de `operating_zones`, migración `0083`) desde
`/admin/zones`. La zona es la de la parada de abordaje. Vacío: se usa `BOOKING_HOLD_MINUTES` (15 por defecto).

- Se aplica al crear la reserva y al rechazar un comprobante (el pasajero recibe un apartado nuevo del mismo largo).
- El aviso de Telegram usa el vencimiento real de la reserva.
- Un cambio vale para los apartados nuevos; los ya hechos conservan su vencimiento.

**Compromisos.** Solo por zona (no por línea ni por ruta). Con señal débil conviene 30 minutos en la zona del piloto; un
apartado largo bloquea puestos que otro pasajero no puede comprar, así que el máximo es 60.

## ADR-095: Emergencia sin señal

**Decisión.** El botón de emergencia (ADR-043) ya llamaba al 911 antes de avisar a VTP, pero si no había señal el
aviso fallaba y se perdía. Ahora, en ambas apps, `sendSosWithRetry` (`@vtp/mobile-core`) reintenta cada 15
segundos hasta 20 minutos mientras la app siga abierta, y la pantalla dice qué hacer entre tanto: llamar al 911 y no
cerrar la app. Solo se reintentan los fallos de red; una respuesta de la API (viaje terminado, por ejemplo) detiene el
reintento. Al agotarse el tiempo, el conductor ve que VTP no recibió el aviso.

**Compromisos.** El reintento vive en memoria: si la persona cierra la app o se apaga el teléfono, no continúa. No hay
SMS de respaldo (el 911 no recibe texto y VTP no tiene aún un número de recepción). La llamada al 911 depende de la
cobertura del teléfono, no de VTP.

## ADR-096: Freno y aviso al cancelar o mover salidas

**Decisión.** Cancelar una salida y pasar pasajeros a otra cambian los planes de muchas personas y devuelven dinero, así
que quedan frenados y avisados:

- **Freno.** Una misma cuenta puede cancelar o mover salidas hasta 5 veces en 10 minutos
  (`MAX_DISPATCH_ACTIONS_PER_WINDOW`, `DISPATCH_ACTIONS_WINDOW_MS`); la sexta recibe `RATE_LIMITED` (429). Se cuenta con
  la tabla de auditoría (`trip.cancelled`, `trip.passengers_moved`), no con memoria, así que vale con varias
  instancias de la API.
- **Aviso.** Al cancelar una salida con reservas, los dueños y administradores de la organización, menos quien la
  canceló, reciben push en la app de transportistas y correo (`departureCancelledStaff`, en es, en y pt-BR): ruta,
  hora, reservas afectadas, devoluciones por hacer y motivo.

**Compromisos.** «Sin servicio» no se frena: se puede repetir sin dañar a nadie y no mueve dinero. Cinco en diez
minutos cubre un día normal, incluso con varios carros dañados; si hiciera falta más, un administrador de la
plataforma puede cancelar desde el admin. El freno es por cuenta, no por IP: una cuenta robada no puede vaciar un día
entero, pero varias cuentas robadas sí; para eso sirve el aviso al dueño.

## ADR-097: Tasa del BCV que no se queda vieja

**Decisión.** Tres arreglos sobre ADR-048 tras ver una tasa local muy por debajo de la oficial:

- **La causa más probable:** una tasa _escrita a mano_ para el día de hoy nunca la reemplaza el trabajo, y la
  siembra de demostración (`seed-demo`) escribía a mano 40 y 245,5 Bs. El trabajo traía la tasa real y la descartaba en
  silencio. Ahora la siembra pide primero la del BCV y solo escribe una si falla, y la respuesta de la sincronización
  trae `keptManual` (la escrita, la oficial y la diferencia en %); si difieren 5 % o más se registra una advertencia. En
  Administración → Facturación, **Reemplazar la escrita a mano** (`POST /admin/fiscal/bcv-rates/sync` con
  `{ replaceManual: true }`, auditado como `fiscal.bcv_rate_manual_replaced`) la cambia por la oficial.
- **Validación que dispara la actualización:** `isStale()` es verdadero si ninguna fuente escribió una tasa en las
  últimas `BCV_RATE_SYNC_HOURS + 1` horas. Quien pide la tasa vigente (`current()`) y un vigilante cada 30 minutos
  llaman a `refreshIfStale()`, que lanza la búsqueda en segundo plano, de a una y como máximo cada 10 minutos. Así la
  tasa no depende de que el temporizador de N horas haya corrido (portátil dormido, reinicios, instancias nuevas).
- **Diagnóstico:** el error de red ya no es solo «fetch failed»: incluye la causa (`UNABLE_TO_VERIFY_LEAF_SIGNATURE`,
  `ENOTFOUND`, `ETIMEDOUT`…), que es lo que distingue un problema de certificado o de DNS de un cambio en la página.

**Compromisos.** Una tasa escrita a mano sigue protegida (solo se reemplaza a pedido). No hay validación de saltos
absurdos entre tasas consecutivas. Las tasas por operador (USDT, BRL) siguen sin historial.

## ADR-098 — Historial de cambios de tasas, cuentas, tarifas oficiales y zonas

**Contexto.** Varias tablas guardan solo el valor vigente: las tasas por operador y de la plataforma, las cuentas de
cobro, las tarifas oficiales, la tasa del BCV (una fila por fecha) y los ajustes de las zonas. Al editar se pierde el
valor anterior y no se sabe quién cambió qué, algo que importa con dinero.

**Decisión.** Una tabla genérica de solo inserción, `change_history` (entidad, clave, etiqueta, empresa, valor anterior
y nuevo en JSON, quién, cuándo). `recordChanges(db|tx, …)` se llama dentro de la misma transacción del cambio y omite
lo que no cambió; `listChanges` lo lee con nombres de empresa y usuario. Entidades: `exchange_rate`,
`platform_exchange_rate`, `payment_account`, `official_fare`, `bcv_rate` (tarea y manual), `zone`.

- `GET /admin/change-history?entity&organizationId&before&limit` (`finance.manage`).
- `GET /organizations/:id/change-history` (`routes.manage`): solo tasas y cuentas de esa empresa.
- Si se borra el usuario, `changed_by_user_id` queda en nulo; si se borra la empresa, se borran sus filas.

**Compromisos.** No hay pantalla web todavía (solo API). Los valores de cuentas de cobro se guardan tal cual (datos de
cobro de la empresa, no de personas). Los cambios anteriores a esta versión no tienen historial.

## ADR-099 — Tope al salto de la tasa del BCV

**Contexto.** La tasa se lee de la página del BCV o de DolarApi. Un cambio en la página o un error de lectura puede
dar un número absurdo, y todos los precios en bolívares se calculan con él.

**Decisión.** Una tasa traída por una fuente que se aleja más de 15 % de la última tasa oficial (no escrita a mano) con
fecha igual o anterior se rechaza como error de esa fuente («rate X is N % away from the previous Y; confirm it by
hand»): se prueba la otra fuente y, si ninguna da una tasa razonable, no se guarda nada y se reintenta. Quien
administra, tras comprobarla, pulsa **Reemplazar la escrita a mano** (`replaceManual: true`), que también acepta el
salto, o la escribe a mano.

**Compromisos.** Una devaluación real mayor a 15 % entre dos publicaciones exige esa confirmación. Sin tasa previa no
hay comparación.

## ADR-100 — Aviso por correo cuando falla una tarea periódica

**Contexto.** Las tareas periódicas (tasa del BCV, pagos semanales a conductores) fallan en silencio: solo queda una
línea en el registro y nadie la lee hasta que un usuario se queja.

**Decisión.** `reportJobFailure(job, error)` usa el mismo canal que los errores 500 (`ALERT_EMAIL`, mismos límites de
15 minutos por error y 10 por hora), con `JOB <nombre>` donde iría la ruta. La tasa del BCV avisa al segundo intento
fallido seguido (el primero suele ser una fuente caída un minuto); los pagos semanales avisan al fallar la corrida.

**Compromisos.** Solo cubre esas dos tareas; las demás se pueden sumar con una línea. Sin `ALERT_EMAIL` no hay aviso.

## ADR-101 — Menú de administración por grupos

**Contexto.** El menú lateral del panel tenía 24 opciones en una sola lista plana, algunas de la misma familia (tres
de tarifas, cuatro de dinero, varias de conductores) y con nombres ambiguos («Sin correo», «Niveles», «Paquetes»).

**Decisión.** Cinco grupos en la barra lateral, con ícono: Operación, Red y tarifas, Dinero, Personas y empresas y
Métricas. Cada grupo enlaza a su primera pantalla permitida y marca como activas todas las de su grupo; encima de la
página, `SectionTabs` muestra las pantallas del grupo como pestañas. Las rutas no cambian, y el permiso de cada
pantalla sigue siendo el mismo (un grupo sin pantallas permitidas no se muestra). Nombres más claros: «Conductores sin
correo», «Niveles de conductores», «Paquetes de viajes», «Carga masiva», «Escáner».

**Compromisos.** Una pantalla de otro grupo queda a un clic más (grupo y pestaña); las pantallas de detalle (solicitudes,
renovaciones, fotos) siguen colgando del Resumen y no muestran pestañas. No se fusionaron pantallas: la reorganización
es de navegación.

## ADR-102 — Inicio del pasajero por necesidad: viaje largo, bus de la zona, moto o taxi

**Contexto.** El inicio de la app mezclaba la búsqueda de salidas con dos tarjetas de taxi (por tramo y en el
terminal) y no distinguía el viaje largo (interurbano) del bus corto de una zona (suburbano); con sesión iniciada no
se notaba que lo estaba. El botón de pedir moto o taxi aparecía desactivado sin decir por qué (faltaba la dirección de
recogida).

**Decisión.** Un selector «¿Qué necesitas?» (Viaje largo · Bus de mi zona, donde hay zona activa · Moto o taxi). Las
dos primeras opciones usan la misma búsqueda con un filtro `scope` (`interurban` o `suburban`) que `GET
/search/departures` ahora devuelve en cada salida; si el tipo elegido no tiene salidas y el otro sí, los resultados
lo dicen y ofrecen cambiar. «Moto o taxi» es una sola entrada que lleva a la pantalla de pedido (donde ya se elige
tramo de la zona o terminal). Con sesión, el inicio saluda, muestra el viaje de moto o taxi en curso y enlaza a Mis
reservas. Los formularios de pedido dicen qué falta cuando el botón está desactivado, y el destino ya no ofrece la
parada de origen.

**Compromisos.** El filtro es del lado del cliente (una sola petición trae ambos tipos). La separación depende de que
la línea marque bien el `scope` de su ruta.

## ADR-103 — Métodos de pago permitidos por jerarquía (plataforma → empresa)

**Contexto.** Un método de pago (pago móvil, transferencia, PIX, USDT) se ofrecía con solo tener una cuenta de cobro
activa. El administrador no podía apagar un método para todos ni para una sola empresa sin borrar cuentas.

**Decisión.** Tabla `payment_method_rules` (`organization_id` nulo = regla de la plataforma, `method`, `enabled`).
Sin fila, el método está permitido. Un método se ofrece solo si **no** lo bloquea la plataforma, **no** lo bloquea la
empresa de la reserva y hay una cuenta activa (`PaymentMethodRulesService.blocked`, usado por `optionsFor` y
`packOptionsFor`, así que también se rechaza al iniciar el pago). Los paquetes de viajes, que vende la plataforma,
solo miran la regla de la plataforma. Solo el permiso `payment-methods.manage` (rol `admin`) cambia las reglas
(`/admin/payment-methods`, `/admin/organizations/:id/payment-methods`); la empresa solo las ve
(`GET /organizations/:id/payment-methods`, `finance.view`). Cada cambio queda en la auditoría
(`payment_method.allowed|blocked`) y en el historial de cambios (`payment_method_rule`).

**El efectivo no entra.** Pagar en efectivo al abordar (ADR-077) y la venta en efectivo del conductor (ADR-033) no son
un método de esta lista: no tienen interruptor para la plataforma, la empresa ni el conductor.

**Compromisos.** Bloquear un método no toca pagos ya iniciados ni cuentas guardadas: solo deja de ofrecerlo. No hay
nivel «conductor» porque ningún método de esta lista depende del conductor. La elección de la empresa dentro de lo
liberado llegó con el ADR-110.

## ADR-104 — Fotos en las inspecciones de vehículos

**Contexto.** Una inspección (ADR-089) guarda resultado, problemas y nota, pero sin evidencia de lo encontrado.

**Decisión.** Hasta 4 fotos (JPG/PNG validadas por contenido) por inspección, en la tabla `vehicle_inspection_photos` y
`FileStorage`. Solo el inspector que la registró puede agregarlas, dentro de 30 minutos (`INSPECTION_PHOTO_CLOSED`);
el límite responde `INSPECTION_PHOTO_LIMIT`. Se suben después de guardar la inspección, de una en una, para poder
reintentar. Quien verifica (`vehicles.verify`) las descarga con autenticación y `no-store`; `lastInspection.photoIds`
va vacío fuera de la organización dueña. La app del personal toma las fotos con la cámara (calidad 0,5). Se borran a
los 365 días (retención).

**Compromisos.** Sin fotos sin señal (la inspección sí se guarda). Las fotos podrían mostrar personas; por eso la
retención corta y el acceso restringido.

## ADR-105 — Validación de pares de campos y avisos emergentes

**Contexto.** El buscador dejaba elegir la misma parada de origen y destino y solo avisaba al enviar; los
mensajes de éxito ocupaban espacio dentro de cada formulario.

**Decisión.** La API ya valida cada campo con class-validator (largos, rangos, UUID); se agrega `@DiffersFrom(otro)`
para los pares (origen/destino en reservas, ventas en efectivo, tarifas oficiales y taxi por tramos). En la web, el
buscador (que sigue siendo un formulario GET sin JavaScript) añade `StopPairGuard`, que deshabilita en cada lista la
parada elegida en la otra y bloquea el envío con el mensaje; en la app de pasajeros el selector no ofrece la otra
parada. Los éxitos de `ActionForm` pasan a toast (los errores siguen junto a los campos); la app tiene su propio
`ToastProvider`. No se agregó una librería de formularios: zod y class-validator ya cubren el servidor y los
formularios son simples.

**Compromisos.** Los pares son una regla por DTO (hay que declararla); queda pendiente revisar pantalla por pantalla
las validaciones del lado cliente de los formularios del portal.

## ADR-106 — Pedir taxi o moto por tramo con menos pasos

**Contexto.** Los conductores independientes de las rutas suburbanas trabajan como en una app de viajes bajo demanda, y
el formulario del pasajero pedía una dirección de recogida escrita (5 o más letras) y un vehículo cada vez, aunque el
pasajero ya estuviera en la parada. El conductor tocaba **Tomar** y luego **Tomar el viaje**.

**Decisión.** (1) La dirección de recogida de un viaje por tramo es **opcional**: vacía, el viaje se pide con el nombre
de la parada de origen; una escrita de menos de 5 caracteres se sigue rechazando. El taxi en el terminal la sigue
exigiendo. (2) La app del pasajero recuerda el último tramo, vehículo y pasajeros (archivo local, borrado al cerrar
sesión) y la próxima vez sale llenos. (3) En la app del conductor, **Tomar** acepta con un solo toque cuando es un viaje
de tarifa fija y su línea tiene un solo vehículo; en los demás casos se elige como antes.

**Se descartó.** Aceptación automática (el conductor decide siempre, a mano) y pedir sin cuenta (el pasajero se
registra).

## ADR-107 — La tasa oficial del BCV siempre reemplaza una tasa escrita a mano

**Contexto.** Una tasa escrita a mano para el 11 de diciembre (244,70) quedó vigente aunque el BCV ya había publicado
939,3233: el trabajo automático conservaba siempre lo escrito a mano y solo avisaba en el registro (ADR-048, ADR-097).
Todos los precios en bolívares de ese día salían con la tasa equivocada hasta que alguien pulsara «Reemplazar».

**Decisión.** La tasa del BCV es automática y se respeta: cuando el trabajo trae la tasa oficial de una fecha, la guarda
**aunque haya una tasa escrita a mano para esa fecha y sin importar cuánto difieran**. La respuesta de la sincronización
trae `replacedManual` (fecha, escrita, oficial y diferencia) cuando reemplazó una escrita; el cambio queda en el
historial (`bcv_rate`) y en el registro. Escribir una tasa a mano solo sirve mientras ninguna fuente responde.

**Se mantiene** el control de salto de ADR-099: una tasa traída que se aleja más de 15 % de la última oficial se rechaza
como error de lectura y no se guarda hasta que quien administra la confirma con «Reemplazar la escrita a mano»
(`replaceManual`, que ahora solo acepta ese salto). Quitarlo es cambiar `BCV_MAX_JUMP_PERCENT`.

**Compromisos.** Una tasa escrita a mano ya no se conserva frente a una oficial distinta. Si el BCV publicara un valor
erróneo que pase el control de salto, el trabajo lo guardará.

## ADR-108 — Límites por defecto en los campos de los formularios web

**Contexto.** Una revisión de los formularios del portal encontró 80 campos sin largo máximo, fechas sin rango y
periodos que se podían invertir; la API los rechazaba, pero tarde y con mensajes genéricos.

**Decisión.** `Input` y `Textarea` aplican por defecto los límites de `src/lib/input-limits.ts` (texto 300, correo 254,
contraseña 128, teléfono con patrón, texto largo 2000, importes con `inputMode="decimal"` solo dígitos y punto, fechas
entre 2020 y 2100) cuando el campo no fija los suyos; los campos con un límite propio de la API lo declaran
(`reason` 3–500, `rif` 20, etc.). `DateRangeGuard` (cliente, sobre el DOM, formularios GET incluidos) impide que la
fecha final sea anterior a la inicial y limita los reportes a `MAX_REPORT_DAYS`. La API sigue siendo la autoridad.

**Compromisos.** Los límites por defecto son un tope de seguridad, no una regla de negocio: si la API acepta más en un
campo nuevo, ese campo debe declararlo. Pendiente: las mismas revisiones en las apps móviles.

## ADR-109 — Reglas de escritura y límites por defecto en los campos de las apps

**Contexto.** En las apps, cada pantalla ponía (o no) su propio `maxLength` y filtraba a mano lo que se escribía; fechas y
horas se tecleaban sin formato y solo se avisaba al enviar.

**Decisión.** `Field` de `@vtp/mobile-core` decide por el teclado: `decimal-pad` solo deja dígitos y un punto
(la coma se vuelve punto), `number-pad` solo dígitos, `phone-pad` dígitos y `+ - ( )`, y la propiedad `mask`
(`date`, `time`) da formato `AAAA-MM-DD` / `HH:MM` mientras se escribe. Cada tipo trae un largo máximo por defecto
(correo 254, contraseña 128, teléfono 30, texto 300, texto largo 2000) que la pantalla puede cambiar. En la app de
personal, la fecha de nacimiento (1900 a hoy), el vencimiento de un documento (2000-2100) y el año del vehículo
(1950 al año próximo) se validan en un rango creíble con mensaje en el campo. La API sigue siendo la autoridad.

**Compromisos.** Un campo `number-pad` queda limitado a 12 dígitos si no fija su propio largo.

## ADR-110 — La empresa elige entre los métodos de pago que la plataforma liberó

**Contexto.** Con el ADR-103 solo el administrador apagaba métodos. Una empresa que no quiere recibir, por ejemplo, PIX
no podía dejar de ofrecerlo sin borrar su cuenta de cobro.

**Decisión.** Columna `payment_method_rules.disabled_by_organization` (por defecto falso), separada de `enabled`, que
sigue siendo la retención del administrador. Un método se bloquea si lo apaga la plataforma, lo retiene el administrador
o lo apagó la propia empresa (`blockedMethods`). `PUT /organizations/:id/payment-methods/:method` con `{ use }`
(`finance.manage`: dueño, administrador y contador) solo cambia esa columna, así que la empresa no puede deshacer lo
que el administrador bloqueó; el portal (Cobros) solo muestra el interruptor en los métodos liberados. Cada cambio
queda en la auditoría (`payment_method.organization_enabled|organization_disabled`) y en el historial de cambios.
El efectivo sigue sin interruptor.

**Compromisos.** Dos columnas en vez de una jerarquía de estados: más simple de leer y de auditar. Apagar un método
no toca pagos iniciados ni cuentas guardadas.

nivel «conductor» porque ningún método de esta lista depende del conductor. No hay, todavía, que la empresa elija
dentro de lo liberado: lo que no está bloqueado se ofrece si tiene cuenta.

## ADR-111 — Conductores disponibles cerca de la parada de origen

**Contexto.** El pasajero veía cuántos conductores había cerca solo en los terminales (ADR-063); al pedir un taxi o una
moto por tramo pedía a ciegas.

**Decisión.** El formulario por tramo muestra, al elegir la parada de origen, el mismo aviso y mapa del terminal
(`GET /taxi/terminals/:stopId/availability`, que ya sirve para cualquier parada), con las mismas reglas de privacidad
(puntos redondeados, ninguno de noche o con pocos conductores) y solo de las líneas que activaron el mapa. No hay
cambios en el API. Con cero conductores no se dice nada: no es garantía de que no haya.

## ADR-112 — Copias de PostgreSQL: restauración guiada y vigilancia de la copia

**Contexto.** Ya había copia nocturna cifrada (`backup.sh`) y prueba de restauración en un contenedor
(`restore-check.sh`), pero la restauración real era una lista de comandos a mano y nada avisaba si la copia
dejaba de correr o salía rota.

**Decisión.** `restore.sh` restaura con salvaguardas (suma y llave verificadas antes de detener nada, confirmación
escrita, copia de lo actual, reinicio garantizado) y funciona por SSH con `VTP_COMPOSE`, de modo que la llave
privada nunca está en el servidor. `backup.sh` escribe una suma SHA-256 por archivo, borra los `.partial` si falla y
avisa a un servicio de latidos (éxito y `/fail`); `backup-status.sh` valida edad, suma y tamaño relativo. Se
documentan RPO (24 h) y RTO (horas) y se lleva un registro mensual de pruebas. Sigue sin haber PITR: el paso
siguiente, si hace falta, es `pg_dump` cada 6 horas antes que archivar WAL.

**Compromisos.** El latido depende de un servicio externo gratuito (se puede omitir; `backup-status.sh` cubre el
servidor). La verificación es de integridad del archivo, no de contenido: la prueba mensual con `restore-check.sh`
sigue siendo la que demuestra que la copia sirve.

## ADR-113 — Programa de referidos: exención del cargo por servicio

**Contexto.** La plataforma no tiene capital para pagar premios en dinero, y el crecimiento depende de que los
pasajeros recomienden el servicio en cada pueblo.

**Decisión.** El premio es **no cobrar el cargo por servicio** (ADR-029) de una reserva, para las dos partes: el
amigo que escribe un código antes de su primera reserva pagada (`referral_codes`, `referrals`) recibe una
exención ya, y quien lo invitó recibe otra cuando esa primera reserva se paga (en la transacción del pago:
`BookingsService.confirmHeld` → `ReferralsService.onBookingPaid`). Las exenciones (`fee_credits`) vencen a los 60 días,
las toma la reserva siguiente (`serviceFeeRate` queda en `0.00`, igual que con un paquete) y se devuelven si esa
reserva vence o se cancela sin haberse pagado; las bloquea con `FOR UPDATE SKIP LOCKED` para que dos reservas
simultáneas no compartan una. Controles de abuso: un invitador por persona (índice único), no el propio código, solo
antes de la primera reserva pagada, un premio por referido y un tope de 10 por mes (hora de Venezuela) que deja el
referido pendiente hasta que haya cupo. Un abusador debe pagar la tarifa a la empresa para ganar una exención del
cargo, así que no hay nada que extraer. Se avisa a quien gana (`referral_reward`, es/en/pt-BR).

**Compromisos.** La plataforma deja de ganar el cargo de esas reservas (su costo es el margen de un cliente que no
tendría); las empresas cobran su tarifa completa, sin cambios. El código solo se escribe en la app (todavía no en la
web ni en el registro). Una cuenta nueva puede crearse para cada exención del lado del amigo: el costo es una
reserva pagada. Los términos de uso deben mencionar el programa antes de abrirlo al público.

**Interruptor.** El programa viene apagado (`platform_settings.referrals_enabled = false`). Un administrador con `finance.manage` lo enciende en `/admin/referrals` (`PUT /admin/referrals`, con auditoría `referrals.enabled/disabled` e historial `referral_program`). Apagado: `GET /me/referrals` devuelve `enabled:false` sin crear códigos, `apply` responde 409 `REFERRALS_DISABLED`, las reservas no reservan ni descuentan créditos y los pagos no premian. Los créditos existentes se conservan y vencen por su fecha.

## ADR-114 — La app de transportistas toma el diseño de VenRuta (etapa 3)

**Estado:** aceptada.

**Contexto.** Las etapas 1 (web) y 2 (app de pasajeros) llevaron el diseño de VenRuta: tarjetas con
línea de tiempo, inicial de la empresa y precio destacado. La app de transportistas seguía con
tarjetas de texto plano.

**Decisión.** Un componente propio de la app (`TripTimeline` e `InitialTile`) se usa en «Mis viajes»
del conductor y en «Salidas del día» del despachador, y las organizaciones del inicio muestran su
inicial. No cambia ninguna ruta, permiso ni dato: solo la presentación. El tablero de solicitudes de
taxi no se toca (ya es una lista de acciones de un toque, ADR-106). La pantalla del viaje conserva su
texto por ahora.

**Consecuencias.** Nada que migrar. Las tarjetas de «Salidas del día» parten el nombre de la ruta en
sus dos extremos (`routeEnds`), porque el tablero de despacho no trae las paradas.

## ADR-115 — Portal de operadores: panel por organización al estilo VenRuta Pro

**Estado:** aceptada.

**Contexto.** El portal tenía una sola barra lateral («Mis organizaciones», «Mi cuenta») y, dentro de una organización, pestañas y una pila de tarjetas con enlaces. VenRuta Pro tiene la barra lateral de cada empresa y un panel con cifras, salidas, acciones y alertas.

**Decisión.** El portal se divide en dos marcos: `(general)` (lista de organizaciones, cuenta, nueva organización) y el de cada organización (`organizations/[organizationId]/layout.tsx`), cuya barra lateral muestra solo las secciones que el rol permite, con su tarjeta de organización y el botón de cerrar sesión. El Resumen de las líneas con rutas es el «Panel de transporte» (`OrgDashboard`): usa los datos que ya existen (viajes de hoy y reporte de ventas de 7 días) y cada bloque se oculta si al rol le falta el permiso. Las tarjetas de enlaces del Resumen y las pestañas se eliminan: la barra lateral las reemplaza. El rediseño cubre a todos los roles: las páginas del portal y de administración (personal de la plataforma: admin, finanzas, revisores) usan el mismo título azul marino (`PageTitle`) y el resumen de administración muestra sus cifras con icono; el inicio de sesión y el registro ya tenían la pantalla dividida de VenRuta.

**Consecuencias.** Ninguna ruta de URL ni API cambia. Las páginas de la lista y de la cuenta se movieron al grupo `(general)`. El gráfico de la semana es CSS puro, sin librerías.

## ADR-116 — Menú y portada de la web editables desde la administración

**Contexto.** La web pública se rediseñó al estilo VenRuta (ADR-114 y etapas anteriores), con un menú de siete entradas, pero el menú y los textos de la portada estaban en el código: cambiar una palabra o apagar una sección exigía un despliegue.

**Decisión.** Dos tablas pequeñas: `site_menu_items` (clave, orden, visible, etiqueta por idioma) y `site_modules` (clave, orden, visible, textos por idioma). Las claves son fijas (`SITE_MENU_KEYS`, `SITE_MODULES`): el administrador no inventa direcciones ni secciones, solo elige qué se ve, en qué orden y con qué palabras. Una fila que no existe equivale al valor por defecto (todo visible, textos del código), así que no hace falta sembrar datos y la web sigue funcionando si la API cae. Los textos vacíos usan los de siempre; los campos de lista usan una línea por elemento y `Título | texto`. Se exige al menos una entrada de menú activa. El permiso nuevo `site.manage` es solo del rol `admin`; cada guardado queda en la auditoría (`site.updated`) y en el historial (`site_content`). Las páginas Rutas, Destinos, Empresas y Terminales leen listas públicas (`/catalog/*`) hechas con los datos que ya existen (rutas activas de empresas activas, ciudades con terminal, terminales) y se guardan en caché unos minutos.

**Consecuencias.** Una migración (`0091`). Turismo, que aparece en el sitio de referencia, no se construyó: es otro dominio. Las páginas de detalle de ruta, destino y empresa quedan para después (hoy enlazan a la búsqueda y a la página de la línea).

## ADR-117 — Turismo, páginas de detalle y taxi en la web pública

**Contexto.** El menú de VenRuta trae Turismo, y las listas de rutas, destinos y empresas (ADR-115) no tenían página propia. Todo debía poder gestionarse desde la plataforma.

**Decisión.** Turismo es un catálogo editorial: `tourism_items` (tipo paquete, experiencia o establecimiento; dirección única; publicada y destacada; orden; ciudad y estado; precio desde en US$ opcional; duración; título, resumen y descripción por idioma, con el español obligatorio y los demás con respaldo en español). No se vende en la plataforma: cada oferta lleva a WhatsApp con un mensaje ya escrito, sin pagos ni reservas. Sin fotos por ahora (tarjeta con degradado), para no abrir otra superficie de archivos. Los detalles de ruta, empresa y destino se arman con datos que ya existen (paradas, horarios, tarifa de punta a punta, rutas activas de empresas activas); lo único editorial nuevo es `destination_profiles` (texto por ciudad). La página de taxi muestra terminales con líneas y cuántos conductores hay visibles con los mismos límites de privacidad de ADR-063, y sus textos y pasos se editan como las secciones de la portada (módulos `taxi` y `tourism` de `site_modules`). Todo se edita con el permiso `site.manage` (solo `admin`), con auditoría (`tourism.*`, `destination.updated`) e historial (`tourism_item`, `destination_profile`).

**Consecuencias.** Una migración (`0092`). Pedir un taxi sigue siendo solo en la app. Una dirección desconocida muestra la página de «no encontrado» con estado 200 por el renderizado en streaming (igual que el mapa en vivo). Fotos, reservas de paquetes y reseñas quedan para después.

## ADR-118 — Colores de la marca en web y apps

**Estado:** aceptada.

**Contexto.** La web usaba el azul de VenRuta (`#2563EB`) y las apps el verde azulado (`#0F766E`): dos colores principales. La marca (pegatinas y termos de Orivana) usa azul marino, azul cielo y naranja.

**Decisión.** Una sola paleta en la web (`globals.css`) y en las apps (`mobile-core/src/ui/theme.ts`): primary azul de marca `#0E308E`, navy `#0A2260`, azul cielo `#0271AD` en el token `teal` (se conserva el nombre), y naranja `#F36E04` como acento (token `orange`, `accent` en las apps) sin texto encima. El modo oscuro usa el azul cielo claro `#4DA3E6` con texto navy. El fondo del icono de las apps pasa a `#0A2260`.

**Consecuencias.** Solo cambian valores y un adorno de la marca; ninguna pantalla se mueve. Los contrastes se midieron (ver `docs/development/diseno-venruta.md`). El nombre «VTP» en los textos no cambia: la marca de la imagen es otro tema y no se pidió renombrar.

## ADR-119 — Barra lateral con grupos y submenús por rol

**Contexto.** La barra lateral era una lista plana de enlaces y la administración usaba pestañas
(`SectionTabs`, ADR-101) para sus secciones.

**Decisión.** `DashboardShell` recibe `groups` (títulos opcionales) con elementos que pueden tener
`children` (submenús desplegables; se abren solos si una hija está activa). Cada layout decide qué
muestra según tipo de organización, rol y permisos; un submenú con una sola hija se aplana. Se puede
contraer a iconos (preferencia en `localStorage`, leída con `useSyncExternalStore`). Sustituye a las
pestañas de la administración (ADR-101); `SectionTabs` se elimina.

**Consecuencias.** La navegación es la misma en escritorio y móvil. Verificado con `pnpm check`, no en
un navegador real.

## ADR-120 — Nombre y logo de la marca editables desde la administración

**Contexto.** La imagen de marca (Orivana, colores en ADR-118) no coincide con el nombre «VTP» que estaba escrito en el código, y cambiarlo exigía un despliegue en cada pantalla. El administrador pidió que el nombre y el logo salgan de una variable y se gestionen desde el portal.

**Decisión.** Una tabla de una sola fila, `site_brand` (nombre, lema, clave del logo en `FileStorage`). Sin fila rige `DEFAULT_BRAND` (`VTP`), así que la web sigue funcionando sin datos ni API. `GET /site` (público) trae `brand` junto al menú; `PUT /admin/site/brand` guarda nombre y lema y `PUT|DELETE /admin/site/brand/logo` sube o quita el logo, todo con `site.manage` (solo `admin`), auditoría (`site.brand_*`) e historial (`site_content`). El logo es JPG o PNG detectado por contenido (no SVG, que puede llevar scripts); su dirección lleva una marca de versión (`?v=`) para que ningún navegador guarde uno viejo. El navegador no habla con la API: la web sirve el archivo en `/marca/logo`. `BrandLogo`, el pie, el acceso, los tres paneles (administración, portal general y de organización) y los títulos de pestaña toman el nombre de ahí.

**Consecuencias.** Una migración (`0093`). Quedan con «VTP» fijo, para una etapa siguiente: los textos largos de las páginas públicas y del diccionario de la web (cambiarlos obliga a mover los textos a una función que lea la marca sin volver dinámicas las páginas estáticas), los diccionarios de las apps y su ícono (requieren nueva compilación), los correos, el WhatsApp, los documentos legales (los revisa un abogado) y los códigos de reserva `VTP-XXXXXX`, que son identificadores y no se renombran.

## ADR-121 — VTP vuelve a la paleta y el diseño exactos de VenRuta

**Estado:** aceptada. Reemplaza la paleta de ADR-118.

**Contexto.** Se pidió que VTP use la misma paleta, fuente, botones e imágenes que VenRuta (repositorio `rutaven`), con páginas idénticas.

**Decisión.** Web y apps recuperan los colores de VenRuta (azul `hsl(217 91% 60%)`, navy `#14213D`, teal `#0F766E`; en las apps botones teal), la fuente Inter (`@fontsource-variable/inter`, sin pedir nada a Google) y el botón `accent` es teal. La portada y el acceso llevan las fotos de VenRuta (Pexels) y la portada suma «Ayuda y contacto» (módulo `help`). Las imágenes de portada y de ayuda se cambian desde `/admin/site` (campo `image`, solo `https`); sin valor se usan las de VenRuta.

**Consecuencias.** Sin migración: los módulos nuevos vienen activos por defecto. El azul exacto de VenRuta da 3,6:1 con texto blanco (no pasa AA para texto pequeño); se aceptó a pedido para que sea idéntico. Las fotos se cargan desde Pexels: si se quiere independencia, subirlas a un almacenamiento propio y pegar la URL en el admin.

## ADR-122 — Barra superior y menú de cuenta de los paneles

**Contexto.** En los paneles (administración, portal general y portal de organización) el usuario aparecía dos veces (tarjeta abajo a la izquierda y chip arriba a la derecha), la barra superior solo tenía un enlace, la tarjeta de contexto de la administración repetía «Administración / Rol: Administración» y el punto naranja del logo parecía un aviso sin leer.

**Decisión.** Una sola identidad: `UserMenu` (arriba a la derecha) abre un panel con nombre, rol, «Mi cuenta», el otro área que la persona puede abrir (administración o portal), «Ver el sitio público» y «Salir». La tarjeta del pie de la barra lateral queda solo en el cajón del teléfono. La barra superior muestra el camino de navegación («Operación › Buscar reserva») sacado del mismo menú que dibuja la barra lateral. En la administración se suman un buscador de reserva por código (lleva a `/admin/bookings?code=`, con el permiso `bookings.search`) y una campana con lo pendiente de su rol: las mismas listas que ya lee el resumen (empresas, solicitudes, renovaciones y fotos por revisar), sin endpoints nuevos. El grupo «Sitio web» usa un ícono propio y el contexto de la administración dice «Plataforma · Rol: …». El punto del logo va dentro del cuadro.

**Consecuencias.** Sin cambios en la API ni en la base de datos. La campana cuenta lo mismo que el resumen, sin reembolsos ni incidencias (otra etapa). Verificado con capturas de la administración (escritorio y teléfono) contra una API simulada; el portal de organización y el portal general comparten el componente pero no se vieron en pantalla.

## ADR-123 — Revisión de documentos con vista previa y botones

**Contexto.** En la revisión de solicitudes cada documento tenía un desplegable «Sin revisar» y un campo de motivo; para ver el archivo había que abrirlo aparte, y el motivo se pedía aunque no se rechazara nada.

**Decisión.** `ReviewForm` pone a la izquierda la lista de documentos con botones **Aceptar** y **Rechazar** (el segundo pide su motivo allí mismo, obligatorio) y un contador «2 de 3 revisados», más «Aceptar todos»; a la derecha, el documento elegido. Las fotos (JPG y PNG) se ven en el lugar con `?inline=1`, que la ruta de la web solo concede a esos dos tipos; los PDF se abren en otra pestaña, porque la web nunca se deja enmarcar (`frame-ancestors 'none'`, `object-src 'none'`) y no se aflojó. «Aprobar» queda apagado si hay un documento rechazado. Los campos enviados al servidor son los mismos de antes (`status:<id>`, `reason:<id>`, `notes`, `decision`), así que la API y la acción no cambian.

**Consecuencias.** Solo cambia la pantalla de solicitudes de conductores. Las listas de renovaciones, fotos y empresas del resumen conservan su formato; llevarles la misma vista previa queda para después. Verificado con capturas contra una API simulada, no con archivos reales ni en teléfono.

## ADR-124 — Portada con las secciones de VenRuta, editable desde la administración

**Estado:** aceptada.

**Contexto.** La portada de VTP tenía portada, «cómo funciona», beneficios y llamado a transportistas; VenRuta suma destinos populares, rutas destacadas, turismo, taxi y preguntas frecuentes, con fotos.

**Decisión.** Cinco módulos nuevos en `SITE_MODULES` (`popular`, `featured`, `tourismPreview`, `taxiBand`, `faq`), con sus textos en es/en/pt-BR y editables en `/admin/site`; el orden es el de VenRuta. Destinos, rutas y turismo salen de los datos reales (`/catalog/*`, `/tourism`); la sección que no tiene datos no se dibuja. Las fotos van como direcciones `https` (`httpsImageUrl`): la de cada ciudad y la de cada oferta viven dentro del JSON `content` (campo `image`), sin migración, y se editan en `/admin/destinations` y `/admin/tourism`; sin foto se usan las de VenRuta (ciudades principales) o un degradado.

**Consecuencias.** Las rutas destacadas no muestran precio ni duración (el catálogo público no los trae). Las fotos se cargan de un servidor externo; subirlas a almacenamiento propio queda para después.

## ADR-125 — Pie de página igual al de VenRuta y editable

**Estado:** aceptada.

**Contexto.** El pie de VTP tenía cinco columnas con pocos enlaces y sin datos de contacto; el de VenRuta tiene marca con contacto y cuatro columnas de enlaces.

**Decisión.** `PublicFooter` pasa a seis columnas (marca y contacto, Plataforma, Cuenta, Transportistas, Legal y soporte) con enlaces a las páginas reales de VTP (las de acceso y portal siguen en español). El módulo `footer` de `SITE_MODULES` (página `shared`) guarda la descripción, el correo, el teléfono y la ubicación por idioma, editables en `/admin/site`; vacíos usan el texto de siempre. Sin migración.

**Consecuencias.** Los enlaces de las columnas son fijos (traducidos); solo cambian los textos de contacto. El correo y el teléfono de ejemplo son los de VenRuta hasta que el administrador ponga los reales.

## ADR-126b — El resumen de administración es una bandeja de trabajo; el portal del transportista abre con accesos rápidos

**Contexto.** El resumen (`/admin`) era una lista larga de colas, cada una con su tarjeta aunque estuviera vacía, y sin forma de saltar a una. El portal de un transportista abría con cifras y las acciones de cada día quedaban escondidas en el menú.

**Decisión.** `/admin` pasa a llamarse «Por decidir»: arriba, cuántos asuntos esperan y una tarjeta por cola (solicitudes KYC, renovaciones, fotos, organizaciones y, con `finance.manage`, reembolsos), ordenadas de más a menos pendientes; cada tarjeta lleva a su cola (ancla en la misma página, o a `/admin/refunds`). Las colas vacías ya no dibujan tarjeta y, si todo está al día, se muestra un solo aviso. Cada persona ve solo las colas que su rol puede abrir. En el portal de una empresa de transporte se suma una franja de acciones frecuentes (despachar, viajes y reservas, crear ruta, problemas, pagos, reportes) que muestra solo lo que el permiso del rol permite; la primera es el botón principal.

**Consecuencias.** Sin cambios en la API ni en la base de datos: se leen las mismas listas. Los reembolsos se suman al conteo de quien tiene finanzas. Quedan para otra etapa: incidencias (SOS) en la bandeja, filtros de fecha guardados para finanzas y el panel lateral de reserva para soporte. Verificado con `pnpm check` y `pnpm build`; no se vio en un navegador.

## ADR-126 — Encomiendas en las rutas de las empresas

**Estado:** aceptada.

**Contexto.** En rutas rurales con pocos pasajeros (Casacoima, Tucupita, el Delta) la gente manda medicinas, repuestos y mercancía en el mismo carro o lancha. Es un ingreso extra sobre viajes que ya salen y no existía en la plataforma (auditoría del Delta, `docs/analisis/auditoria-delta-amacuro-2026-12.md`).

**Decisión.** Tabla `parcels`: tramo de una ruta publicada de la empresa, remitente y destinatario (nombre y teléfono), descripción, tamaño, monto en efectivo y quién paga (remitente al entregar el bulto o destinatario al recibirlo). Cada una recibe un código de seguimiento de 8 caracteres (sin 0/O/1/I/L) y un PIN de 4 dígitos. El personal con el permiso nuevo `parcels.handle` la registra, la marca en camino y llegada, la cancela con motivo, y la entrega solo con el PIN. `GET /parcels/track/:code` es público y devuelve estado, tramo, empresa y fechas, sin nombres, teléfonos ni contenido. Cada cambio queda en la auditoría.

**Consecuencias.** Sin comisión ni liquidación: el dinero es de la empresa y cuenta aparte en sus reportes futuros. El monto lo escribe quien recibe (aún no hay tarifario de encomiendas). No hay avisos al destinatario ni en las apps móviles todavía: siguientes pasos. El PIN se guarda en claro porque solo lo ve el personal de la empresa y protege contra una entrega equivocada, no contra un ataque.

## ADR-127 — Pie de una línea en los paneles y encabezado público sin desborde

**Contexto.** La raíz de `(site)` dibujaba el pie grande de la web pública debajo de la administración, del portal y de la pantalla de acceso, donde estorba (en el teléfono quedaba un bloque largo bajo cada tabla). Además el encabezado público se salía del ancho a 1280 px.

**Decisión.** El pie grande queda solo en `[lang]` (web pública), con el diseño y los textos editables de ADR-125; esta etapa no lo toca. La administración, el portal y el acceso usan `PanelFooter`, una línea con la marca, términos, privacidad y el sitio público. El encabezado público oculta el enlace «Portal de operadores» y los íconos del menú por debajo de 1536 px (queda «Soy transportista», que lleva al mismo lugar) y no parte las etiquetas en dos líneas.

**Consecuencias.** Solo cambia la presentación; sin cambios de API ni de datos. Un primer rediseño del pie público de esta etapa se descartó a favor del de ADR-125. Verificado con `pnpm check` y `pnpm build`; el pie de una línea se vio en el acceso con una API simulada, no en la administración ni en el portal.

## ADR-128 — Estado de las vías: reportes con confirmación y moderación

**Contexto.** El corredor de Casacoima–Tucupita sufre carreteras dañadas, puentes cerrados, falta de combustible y salidas suspendidas, y hoy esa información circula solo por WhatsApp. Ya existían el reporte de un problema dentro de un viaje (ADR-059) y los días sin servicio (ADR-085), pero ninguno cubre la vía en sí.

**Decisión.** Dos tablas: `road_reports` (categoría, lugar en texto, nota, ruta y coordenadas opcionales, estado, vencimiento, quién y cuándo moderó) y `road_report_confirmations` (un voto por persona: «sigue ahí» o «ya pasó»; el voto de quien reporta es «sigue ahí»). Cualquier persona con sesión reporta (`POST /me/road-reports`, hasta 5 por día; el exceso da `ROAD_REPORT_DAILY_LIMIT`) y otros confirman (`POST /me/road-reports/:id/confirm`; cambiar de opinión reemplaza el voto). La lectura es pública (`GET /road-reports`): un reporte `pending` se muestra como «Sin verificar» y **no cambia ninguna ruta, salida ni reserva**. El personal con `roads.moderate` (administrador, soporte y revisión) verifica, da por resuelto o descarta (el descarte pide motivo) en `/admin/road-reports`, con las que tres o más personas dicen que ya pasaron en primer lugar; cada decisión queda en la auditoría (`road_report.*`). Un reporte vence solo a las 48 horas (el estado «vencido» se calcula con `expires_at`, sin tarea periódica) y verificarlo reinicia el plazo. Los operadores reportan y confirman desde el portal general (`/portal/road-reports`).

**Consecuencias.** Una migración (`0095`). Queda para la etapa siguiente: reportar y confirmar desde las apps de pasajeros y de conductores (con ubicación del teléfono y foto como evidencia, que aquí no se guarda), página pública de lectura en tres idiomas, y avisos a los pasajeros con viaje en la ruta afectada (se apoyará en `NotificationsService`, fuera de la transacción). El texto libre del reporte no se borra con la cuenta; quien reportó queda anonimizado como en el resto de la plataforma. Verificado con `pnpm check`; la prueba e2e (`road-reports.e2e-spec.ts`) y la migración corren solo en el CI porque aquí no hay Docker, y la pantalla no se vio en un navegador.

## ADR-129 — Página pública del estado de las vías

**Contexto.** ADR-128 dejó los reportes de la vía visibles solo para operadores y personal; quien viaja no los veía.

**Decisión.** `/[lang]/estado-vias` (es, en, pt-BR) lista los avisos activos de `GET /road-reports`, los verificados primero y cada uno marcado «Verificado» o «Sin verificar», con lugar, nota, hora (zona de Caracas) y cuántas personas dicen que sigue o que ya pasó. La página es de solo lectura, sin cuenta y sin datos de quien reportó. Se enlaza desde el pie de página («Estado de las vías», en `nav.roads`); no entra al menú del encabezado, que se edita desde la administración.

**Consecuencias.** Sin cambios en la API ni en la base de datos. El texto libre de cada aviso lo escribe un usuario y no se traduce. Quedan las apps (reportar y confirmar con ubicación y foto) y los avisos a pasajeros con viaje en la ruta afectada. Verificado con `pnpm check` y `pnpm build`; la página se vio en escritorio (español) y teléfono (inglés) contra una API simulada.

## ADR-130 — Aviso a los pasajeros cuando se verifica un reporte de su ruta

**Contexto.** ADR-128 muestra los reportes de la vía, pero quien ya tiene un viaje reservado no se entera si no abre la página.

**Decisión.** Un reporte puede llevar la ruta afectada (`routeId`; el portal ofrece la lista de rutas del catálogo). Cuando el personal **verifica** uno que tiene ruta, `RoadReportsService` envía un aviso (`road_report_verified`, push a la app de pasajeros, en su idioma) a cada persona con una reserva **confirmada** en una salida de esa ruta que aún no salió, está programada y sale en las próximas 48 horas: una sola vez por persona. El aviso nombra el problema, el lugar y la ruta, y abre su reserva. Un reporte sin verificar, o sin ruta, no avisa a nadie, y ningún aviso cambia ni cancela reservas o salidas. Se manda después de la decisión y fuera de cualquier transacción (ADR-026): si falla, la verificación ya quedó hecha.

**Consecuencias.** Una migración (`0096`, valor nuevo del enum `notification_kind`). La prueba automática cubre los textos en los tres idiomas; el envío en sí (quién recibe el aviso) no tiene prueba e2e porque exige armar reserva, pago y salida, y no se verificó aquí sin Docker. Quedan las apps (reportar y confirmar con ubicación y foto) y que quien reporta pueda elegir la ruta desde ellas.

## ADR-131 — Lista de espera e indicador de cumplimiento por línea

**Estado:** aceptada.

**Contexto.** En el Delta las salidas se caen por falta de gasolina, de pasajeros o por el río, y el pasajero se entera en el terminal. Dos huecos de la auditoría del Delta: no hay forma de pedir "avísame cuando vuelva" y no hay forma de saber qué línea cumple.

**Decisión.** (1) Tabla `route_waitlist` (pasajero, ruta, `notified_at`): se entra solo a una ruta activa con aviso de "sin servicio" (ADR-058), máximo 20 pendientes, `POST/GET /me/waitlist` y `DELETE /me/waitlist/:routeId`. Al levantar el aviso (`setServiceNotice` con motivo nulo) se marca `notified_at` y se envía a cada pasajero la notificación nueva `service_resumed`, una sola vez. (2) Cumplimiento público de cada empresa y de cada ruta: sobre los últimos 30 días ya pasados (hora de Venezuela), cuenta las salidas con reservas confirmadas (o canceladas por la empresa). Cumplida = `departed_at` registrado o algún pasajero abordó; canceladas y no cumplidas se cuentan aparte. Tasa = cumplidas / salidas, visible desde 5 salidas: ≥ 90 % "Muy cumplidor", ≥ 70 % "Cumple casi siempre", menos "Falla seguido". Va en `GET /catalog/companies`, el detalle de empresa y de ruta (`reliability`), y el aviso de servicio también en el catálogo de rutas. Web: etiqueta en empresas y ruta, aviso con botón "Avísame cuando vuelva" que lleva a `/portal/waitlist`.

**Consecuencias.** Depende de que los choferes marquen salida y aborden (ADR-033/049): sin datos la etiqueta no sale en vez de salir en rojo. La tasa se calcula al vuelo con una consulta agrupada; si pesa, se guarda. La búsqueda, la app del pasajero y el portal de la empresa (Reportes) también lo muestran; falta la app del chofer.

## ADR-132 — «Sale cuando se llena»

**Estado:** aceptada.

**Contexto.** En las rutas rurales y suburbanas los carritos salen al llenarse, no a una hora fija (auditoría del Delta). Hoy el pasajero compra un puesto sin saber si el carro saldrá y la empresa no tiene cómo decirle que ya se llenó.

**Decisión.** Un horario puede llevar `min_passengers` (2 hasta los puestos, no con frecuencia). La hora del horario es la más temprana; la salida solo sale con ese mínimo de pasajeros con pago confirmado. La búsqueda devuelve `fillToDepart` (`minPassengers`, `booked`, `missing`) y la web y la app muestran «faltan N de M». Un barrido cada 5 minutos (`TripRemindersService.sweepFilled`) marca `trips.filled_notified_at` con un solo UPDATE … RETURNING y envía a cada pasajero confirmado la notificación `trip_filled`, una sola vez aunque haya varias instancias de la API. El portal de la empresa fija el mínimo al crear el horario y lo puede cambiar o quitar después.

**Consecuencias.** No cancela ni mueve salidas que no se llenan: la empresa decide con su despacho (cancelar con motivo, ADR-055). La cuenta para mostrar usa puestos retenidos y pagados; la del aviso, solo pagados. El mínimo se cambia desde el horario en el portal; falta que el chofer vea cuántos faltan.

## ADR-133 — Elegibilidad y visibilidad de reportes viales

**Contexto.** La publicación de reportes sin verificar puede facilitar spam y exponer acusaciones sobre empresas o personas.

**Decisión.** Cualquier cuenta autenticada puede confirmar reportes. Para crear uno se requiere ser personal de VTP, miembro de una organización de transporte activa o pasajero con una reserva confirmada durante los últimos 30 días. Membresías en organizaciones pendientes, suspendidas o rechazadas no habilitan esta acción. El límite móvil de 24 horas es de 3 reportes para pasajeros y 5 para personal y miembros de empresas activas. Los reportes de tarifa irregular, recorrido incompleto y seguridad solo se muestran a su autor y a moderación hasta que sean verificados.

**Consecuencias.** No requiere migración. La API responde `ROAD_REPORT_NOT_ELIGIBLE` cuando no se cumplen los requisitos. Los textos del error se traducen a español, inglés y portugués.

## ADR-134 — Estado de las vías en la app del pasajero

**Estado:** aceptada.

**Contexto.** ADR-128..133 dejaron el estado de las vías en la API, el admin, el portal y una página pública, pero el pasajero no podía usarlo desde la app, donde está cuando viaja.

**Decisión.** Una pantalla `roads` en la app del pasajero, abierta también sin cuenta: lista los reportes activos (los «Sin verificar» marcados como aviso, nunca como hecho), con los botones «Sigue así» y «Ya pasó» para quien tiene sesión. Quien tiene sesión puede reportar con categoría, lugar, nota y su ubicación GPS (opcional: si no hay permiso, el reporte se envía sin ella). Quién puede reportar lo decide la API (ADR-133), no la app; si no cumple, ve el mensaje del servidor. Los textos están en es, en y pt-BR. No se elige la ruta ni se adjunta foto todavía.

**Consecuencias.** Sin migración ni cambios en la API. La app del conductor queda como siguiente paso de la Prioridad 1. Verificado con `pnpm check`; no se probó en un teléfono real.

## ADR-135 — Estado de las vías en la app del conductor

**Estado:** aceptada.

**Contexto.** El conductor es quien más ve el camino, y ADR-133 ya lo deja reportar por ser miembro de una empresa activa (también en la línea de la plataforma para independientes). ADR-134 cubrió la app del pasajero.

**Decisión.** Una pantalla `roads` en la app de transportistas, con la misma lista, «Sigue así» / «Ya pasó» y formulario (categoría, lugar, nota, GPS opcional) que la del pasajero, más la **ruta afectada** elegida entre las rutas que el conductor puede operar (`/me/driving/routes`): así, cuando se verifica el reporte, los pasajeros con reserva en esa ruta reciben el aviso (ADR-130). La app del conductor está solo en español, igual que el resto de sus pantallas.

**Consecuencias.** Sin migración ni cambios en la API. Quien no cumpla las reglas de ADR-133 ve el mensaje del servidor. Falta aún adjuntar foto como evidencia (necesita almacenamiento de archivos). Verificado con `pnpm check`; no se probó en un teléfono real.

## ADR-136 — Ruta afectada al reportar desde la app del pasajero

**Estado:** aceptada.

**Contexto.** El aviso a pasajeros al verificar un reporte (ADR-130) solo funciona si el reporte lleva ruta. La app del conductor ya la pedía (ADR-135); la del pasajero no.

**Decisión.** El formulario de la app del pasajero ofrece, como opcional, la ruta afectada tomada del catálogo público (`/catalog/routes`, sin cuenta). La foto como evidencia sigue pendiente: requiere un endpoint de subida con `FileStorage` y validación del tipo por contenido, y se hará aparte.

**Consecuencias.** Sin migración ni cambios de API. Verificado con `pnpm check`; no se probó en un teléfono real.

## ADR-137 — Foto como evidencia de un reporte de vía

**Estado:** aceptada.

**Contexto.** Prioridad 1 pedía evidencia en los reportes. Una foto puede mostrar rostros, placas o una situación de seguridad, así que no puede ser pública sin revisión.

**Decisión.** El reportante adjunta **una** foto (`PUT /me/road-reports/:id/evidence`, JPG o PNG, validada por contenido con `FileStorage` como las demás). La foto es **privada hasta que un moderador verifica** el reporte: antes solo la ven el reportante (`GET /me/road-reports/:id/evidence`) y el personal con `roads.moderate` (`GET /admin/road-reports/:id/evidence`, visible en el panel de moderación); después, cualquier cuenta. Un reporte **rechazado** borra la foto de inmediato y la depuración diaria borra el resto a los **30 días** (`RETENTION.roadEvidenceDays`, tabla de conservación). El reporte lleva `hasEvidence`. Migración `0099` (dos columnas nulas).

**Consecuencias.** Las apps todavía no ofrecen subir la foto (siguiente paso). La foto no se muestra en las pantallas públicas. Se añadió una fila a `docs/legal/conservacion-y-borrado.md` sin subir la versión del documento: **requiere revisión del abogado** antes del lanzamiento. Verificado con `pnpm check`; el e2e solo corre en el CI.

## ADR-138 — Adjuntar la foto del reporte desde la app del conductor

**Estado:** aceptada.

**Contexto.** ADR-137 dejó la API de la foto de evidencia; falta que las apps la envíen.

**Decisión.** En «Estado de las vías» de la app de transportistas, cada reporte propio tiene «Adjuntar una foto» / «Cambiar la foto»: abre la cámara (calidad 0.6) y la envía como el resto de fotos de la app (`FormData` con `uri`). El tipo lo valida la API por contenido. Se avisa que el equipo la revisa antes de mostrarla. La app del pasajero queda para otro PR: necesita añadir `expo-image-picker` (módulo nativo, otro build de EAS).

**Consecuencias.** Sin migración ni dependencias nuevas. Verificado con `pnpm check`; no se probó la cámara en un teléfono real.

## ADR-140 — Privacidad y borrado de las fotos de reportes de vía

**Contexto.** La foto de un reporte puede mostrar caras o placas (ADR-137). Ya era privada hasta verificarse y se purgaba a los 30 días, pero seguía existiendo tras resolver el reporte y al eliminar la cuenta, y la autora no podía quitarla.

**Decisión.** La autora quita su foto con `DELETE /me/road-reports/:id/evidence` (el reporte queda; auditoría `road_report.evidence_removed`). Al resolver o rechazar un reporte se borra el archivo y luego la referencia. `DELETE /me` borra las fotos de todos sus reportes (los reportes quedan, anónimos). La respuesta de la foto añade `X-Content-Type-Options: nosniff`. Las apps re-codifican a JPEG al comprimir (ADR de compresión), lo que descarta casi todo el EXIF; la API no lo reescribe en subidas directas.

**Consecuencias.** Sin migración. Pruebas e2e: foto quitada, borrada al resolver, cabecera. Pendiente: botón «Quitar la foto» en las apps.

## ADR-139 — Adjuntar la foto del reporte desde la app del pasajero

**Estado:** aceptada.

**Contexto.** ADR-137 (API) y ADR-138 (app del conductor) dejaron la foto de evidencia; falta la app del pasajero, que no tenía `expo-image-picker`.

**Decisión.** Se añade `expo-image-picker` a la app del pasajero, con el plugin que declara solo el permiso de la **galería** (sin cámara ni micrófono) y un texto de uso. En «Estado de las vías», un reporte propio sin foto ofrece elegir una imagen de la galería (JPG o PNG, máximo 5 MB, comprobado en el teléfono; la API vuelve a validar por contenido) y enviarla; si falla la red, la selección se conserva para reintentar. La foto sigue privada hasta que el equipo verifica el reporte (ADR-137).

**Consecuencias.** **Requiere un nuevo build de EAS** de la app del pasajero (módulo nativo y permiso nuevo). La app del conductor usa la cámara y la del pasajero la galería. Verificado con `pnpm check`; no se probó en un teléfono real.

## ADR-141 — Viajes con una conexión (Prioridad 2, primera parte)

**Estado:** aceptada.

**Contexto.** Hoy la búsqueda solo encuentra salidas directas entre dos paradas. Muchos viajes del país exigen cambiar de vehículo (Caracas → Barquisimeto por Valencia) y la persona lo arma a mano. La propuesta pide un planificador con conexiones donde `Journey` sea un concepto aparte de `Trip`, `Booking` y `Ticket`.

**Decisión.** Un endpoint público `GET /search/journeys` calcula, con las salidas ya publicadas, viajes con **un solo transbordo**: busca las paradas donde una ruta que sale de `from` y otra que llega a `to` se encuentran (hasta 5), y une salidas con al menos 45 minutos para cambiar y como máximo 8 horas de espera. La regla de unión es una función pura (`journeys.ts`) con pruebas. `Journey` **no se guarda**: es una sugerencia calculada; no existe en la base de datos ni cambia reservas, boletos ni liquidaciones. Cada tramo se reserva y se paga con el flujo normal.

**Alternativas descartadas por ahora.** Dos o más transbordos (la explosión de combinaciones no se justifica con la red actual); proteger la conexión (que la segunda salida espere o se cambie sola si la primera se retrasa) y venderla en un solo pago: requieren un modelo de reserva compuesta y reglas de reembolso, y deben decidirse con las empresas. Transbordos entre paradas distintas pero cercanas (a pie o en taxi): hoy el transbordo es en la misma parada.

**Consecuencias.** Sin migración. Falta mostrarlo en la web y las apps (siguiente paso) y avisar claramente que **cada tramo es una compra aparte y la conexión no está garantizada**. Verificado con `pnpm check`; el e2e nuevo solo corre en el CI.

## ADR-142 — Avisos de retraso de una salida

**Contexto.** Cuando una unidad sale tarde (falta de combustible, espera de pasajeros), quien tiene boleto solo se entera al llegar a la parada. Cancelar (ADR-096) o suspender la línea (ADR-058) son demasiado para un retraso.

**Decisión.** Despacho (`operations.dispatch`) llama `POST /organizations/:id/dispatch/delay` con `tripId`, `minutes` (0, o 5 a 240) y un motivo opcional de hasta 200 caracteres. Se guarda en `trips.delay_minutes/delay_reason/delayed_at` (migración `0100_trip_delay`), solo mientras la salida no haya salido ni esté cancelada. Cada cuenta con reserva confirmada recibe la notificación `trip_delayed` (es/en/pt-BR) y la reserva trae `trip.delay`; el tablero de despacho trae `delay`. La hora de salida original no cambia: cobros, recordatorios y ventana de reseñas siguen usándola. Queda en auditoría (`trip.delayed`, `trip.delay_cleared`).

**Consecuencias.** Pendiente: botón en el portal de despacho y en la app del conductor (hoy solo API y banner en la reserva del pasajero). Pruebas e2e en `cancellations.e2e-spec.ts`.
**Consecuencias.** Sin migración. Se muestra en la búsqueda de la web y en los resultados de la app del pasajero, bajo las salidas directas, con el aviso fijo de que **cada tramo es una compra aparte y la conexión no está garantizada**; no hay botón de compra única: la app abre la reserva normal de cada tramo y la web invita a reservar en la app. Si falla la consulta de conexiones, la sección solo se oculta. Verificado con `pnpm check`; el e2e nuevo solo corre en el CI.

## ADR-143 — Recibos de los pagos de deuda de comisiones

**Contexto.** El conductor independiente reporta el pago de su deuda (ADR-046) y finanzas lo confirma, pero después solo veía que la deuda desaparecía: sin comprobante propio para cualquier reclamo.

**Decisión.** `GET /me/debt-receipts` devuelve los reportes **confirmados** del conductor (hasta 100, el más reciente primero) como recibos: número `RC-` + los 8 primeros caracteres del id, línea, monto, medio, número de operación, fecha del reporte y de la confirmación. «Mis cobros» muestra los últimos 10 y permite compartirlos como texto. Sin migración: se derivan de `driver_debt_reports`.

**Consecuencias.** No es una factura fiscal (esas son las de ADR-031); es un comprobante interno. Los rechazados no generan recibo. Un PDF o recibo con sello queda para cuando haya datos legales de la empresa.

## ADR-144 — Cambio entre paradas cercanas en los viajes con conexión

**Estado:** aceptada.

**Contexto.** ADR-141 solo unía dos salidas en la **misma** parada. En la práctica muchas ciudades tienen la llegada de una empresa y la salida de otra en paradas distintas a pocas cuadras (terminal y parada de la avenida), y esos viajes no aparecían.

**Decisión.** Una pareja «llega a A, sale de B» es válida si A y B son la misma parada o si ambas tienen ubicación y están a **500 m o menos en línea recta**. Con caminata, el tiempo mínimo para cambiar sube en lo que tarda caminar (60 m/min, hacia arriba); la espera máxima no cambia. `Journey` agrega `transferTo` y `walkMeters`; `transfer` sigue siendo la parada de llegada. La regla es pura (`transferPairs`, `distanceMeters`, `connect(…, walkMeters)`) y con pruebas; no hay migración ni tablas nuevas.

**Alternativas descartadas.** Distancia por calle o tiempo real de caminata (requiere un servicio de rutas externo, con costo); radios por ciudad o por parada configurables (más pantallas de admin sin evidencia de que se necesiten); taxi entre las dos paradas.

**Consecuencias.** La distancia es una estimación en línea recta y se muestra redondeada a 10 m con «unos»/«cerca de». Las paradas sin ubicación solo cambian en la misma parada: conviene que el equipo cargue la ubicación de las paradas de los terminales. Cada tramo sigue siendo una compra aparte y la conexión no está garantizada.

## ADR-145 — Correcciones de seguridad de las herramientas de Expo con `overrides`

**Estado:** aceptada.

**Contexto.** `pnpm audit --prod` marcaba 35 alertas (1 crítica, 12 altas), todas en dependencias de las herramientas de Expo de la app del pasajero (`@expo/cli`): `node-forge`, `cross-spawn` y `ws`. No afectan a la API ni a la web, pero conviene no dejarlas abiertas y Expo todavía no sube esas versiones.

**Decisión.** `overrides` en `pnpm-workspace.yaml` con las versiones corregidas (`node-forge ^1.4.5`, `cross-spawn@7 ^7.1.1`, `ws@7 ^7.5.14`, `ws@8 ^8.23.0`), dentro de la misma versión mayor. Con eso quedan 8 alertas moderadas (`glob`, `minimatch`, `semver`, `terser`), que dejan de sumar al subir de versión mayor sin necesidad. Cada línea se quita cuando Expo dependa de la versión corregida.

**Consecuencias.** Sin cambios de código. El CI de móviles (bundles de Android e iOS) comprueba que las herramientas siguen funcionando. Las compilaciones de EAS no se probaron en esta etapa. También se aclaró la numeración: el resumen de administración pasó de «ADR-126» a «ADR-126b», porque las referencias del código a «ADR-126» son las encomiendas.

## ADR-146 — Estado operativo del vehículo: disponible, averiado o en mantenimiento (Prioridad 3, primera parte)

**Estado:** aceptada.

**Contexto.** La propuesta de producto pide saber «si un vehículo puede prestar servicio» y que el despachador consulte qué unidades están en condiciones antes de asignarlas. Hoy un vehículo solo está activo o inactivo (se conserva o se retira de la flota) y los avisos de mantenimiento y gastos de combustible son privados del conductor (ADR-076): la empresa no se entera de que una unidad está parada, y puede asignarla a una salida.

**Decisión.** Un vehículo tiene un **estado operativo** aparte de `active`: `available`, `breakdown` o `maintenance`. Lo cambia quien tiene `operations.dispatch` (dueño, administrador, despachador y supervisor) con `PUT /organizations/:id/vehicles/:vehicleId/availability`; si el vehículo deja de estar disponible hay que escribir qué pasó (hasta 300 letras). Cada cambio queda en `vehicle_availability_log` (estado, motivo, quién y cuándo), con `GET …/availability` para el historial y los días en cada estado, y en la bitácora de auditoría. **Asignar** un vehículo que no está disponible responde 409 con `VEHICLE_UNAVAILABLE`; el tablero de despacho marca esas unidades y las desactiva en la lista. Las salidas que ya tenían la unidad no se tocan: el despachador las reasigna.

**Alternativas descartadas por ahora.** Deducir averías del GPS o de los reportes de vía (ruido y falsas alarmas); un flujo de mantenimiento programado dentro de la empresa y el costo por viaje y la rentabilidad por salida (necesitan los gastos del conductor, hoy privados, y una decisión sobre qué ve la empresa); inventario o existencias de combustible de estaciones (la propuesta lo descarta sin fuentes oficiales).

**Consecuencias.** Una migración (`0101_vehicle_availability`): enum, tres columnas en `vehicles` y la tabla de historial; los vehículos existentes quedan como `available`. Sin pantalla del conductor todavía: lo marca el despachador en el portal. Falta (próximas partes): aviso al dueño cuando una unidad queda parada, ver la lista de unidades paradas en el resumen y el costo de operación por viaje. Verificado con `pnpm check`; el e2e nuevo y la migración solo corren en el CI.

## ADR-147 — Usuarios: ficha, personal y roles de plataforma desde el admin

**Contexto.** «Cuentas» (ADR-078) solo buscaba y bloqueaba; los roles de plataforma solo se daban por línea de comandos (`pnpm platform:grant`) y no había forma de ver a los registrados ni a quién tiene acceso al admin.

**Decisión.** «Cuentas» pasa a llamarse «Usuarios» y suma: los 30 registros más recientes (sin invitados), el personal de la plataforma con su rol y la ficha de cada usuario (`GET /admin/accounts/:id`: empresas y rol en cada una, reservas, verificación). El permiso nuevo `staff.manage` (solo `admin`) permite dar, cambiar o quitar el rol de plataforma (`PUT /admin/accounts/:id/platform-role`): nunca sobre uno mismo, ni sobre un invitado, una cuenta con código de empresa, bloqueada o borrada (`PLATFORM_ROLE_NOT_ASSIGNABLE`). Rige de inmediato porque el rol se lee en cada petición, y queda en la auditoría (`user.platform_role_changed`, de/a). Como quien cambia no es el cambiado y es admin, siempre queda al menos un admin. El CLI sigue siendo la forma de crear el primer admin.

**Consecuencias.** Sin migración. El rol dentro de una empresa se sigue gestionando en el equipo de cada empresa. Pendiente: suspender o editar datos desde la ficha (hoy solo bloquear/desbloquear) y un listado paginado completo.

## ADR-148 — Series de tiempo en las métricas de la plataforma

**Contexto.** `GET /admin/metrics` devolvía solo totales del periodo; no se veía la tendencia ni quién vendía más.

**Decisión.** La respuesta suma `salesByDay` (ventas por día y moneda), `salesByOrganization` (las 10 empresas que más vendieron por moneda) y `activityByDay` (registros y pedidos de taxi o moto por día), con días de Venezuela. La web los agrupa por día, semana o mes según el periodo (`lib/report-charts.ts`) y los dibuja con barras CSS, como en los reportes del portal.

**Consecuencias.** Sin migración ni dependencias. Son consultas agrupadas sobre el rango pedido (máximo un año). Pendiente: un panel con comparación contra el periodo anterior.

## ADR-149 — Viajes con dos cambios (Prioridad 2, tercera parte)

**Estado:** aceptada.

**Contexto.** ADR-141 y ADR-144 ofrecen viajes con **un** cambio. En el interior del país muchos destinos solo se alcanzan con dos: una línea hasta una ciudad grande, otra a un nudo regional y una tercera al destino. Sin esto, el buscador responde «sin salidas» aunque el viaje exista.

**Decisión.** `GET /search/journeys` devuelve también viajes de **tres tramos**, pero solo cuando hay **menos de 3** viajes con un cambio (la búsqueda de tres tramos cuesta tres consultas de salidas por tramo intermedio y no aporta nada si ya hay opciones). Los tramos intermedios salen de las rutas activas: pares de paradas de una misma ruta, en orden de recorrido, desde una parada alcanzable desde el origen hasta una parada que sirve al destino; se prueban como máximo **4**, los de menos paradas entre sí primero. Las reglas de cada cambio son las de siempre (mínimo de 45 minutos, máximo de 8 horas, nunca la misma salida dos veces). Los cambios del segundo punto son **en la misma parada** (sin caminata). El orden pone primero la llegada más temprana, luego los viajes con **menos cambios** y luego el tiempo total. `Journey.legs` pasa de pareja a lista (2 o 3) y se agrega `Journey.changes` (parada, espera y caminata de cada cambio); `transfer`, `transferTo`, `walkMeters` y `waitMinutes` se mantienen como el primer cambio para versiones anteriores de las apps.

**Alternativas descartadas.** Más de dos cambios (el viaje deja de ser razonable para el pasajero y la búsqueda se dispara); caminatas en el segundo cambio (se puede sumar después reutilizando `transferPairs`); buscar siempre tres tramos (costo sin beneficio cuando ya hay opciones); una **conexión protegida con un solo pago** (que la segunda salida espere o se reembolse si la primera se retrasa): implica cobrar, repartir lo cobrado entre empresas, reembolsos y responsabilidad legal, y requiere una decisión de producto y de la asesoría legal antes de escribir código; por ahora cada tramo sigue siendo una compra aparte y se avisa de que la conexión no está garantizada.

**Consecuencias.** Sin migración. Las pantallas de resultados (web y app de pasajeros) muestran cada cambio con su espera y suman las tarifas de todos los tramos. Pruebas unitarias de `connectAgain` y `middleLegs`; el e2e de red agrega un viaje Caracas → Mérida con dos cambios, que solo corre en el CI.

## ADR-150 — Aviso y lista de unidades paradas (Prioridad 3, segunda parte)

**Estado:** aceptada.

**Contexto.** ADR-146 permite marcar una unidad averiada o en mantenimiento, pero solo lo ve quien abre «Vehículos»: el dueño que no está en el patio no se entera, y el resumen de la empresa no lo muestra.

**Decisión.** Cuando una unidad pasa de disponible a averiada o en mantenimiento, los **dueños y administradores** de la empresa (y el conductor independiente dueño de la unidad, ADR-039) reciben un aviso `vehicle_unavailable` (es, en y pt-BR) con la placa y el motivo, salvo quien hizo el cambio. Se envía después del cambio y fuera de su transacción (ADR-026); pasar de averiada a mantenimiento no avisa otra vez. El portal de la empresa muestra, para quien despacha, una tarjeta **«Unidades paradas»** con la lista y el motivo cuando hay alguna.

**Alternativas descartadas.** Avisar también a los demás despachadores (ya lo saben, lo hacen ellos); aviso a los pasajeros de las salidas afectadas (la unidad se reasigna y el pasajero no cambia de salida; el aviso de retraso ADR-142 cubre el caso en que la salida sí se mueve).

**Consecuencias.** Una migración (`0102_vehicle_unavailable_notification`): agrega el tipo de aviso al enum `notification_kind`. Falta el costo por viaje y la rentabilidad por salida, que dependen de decidir qué ve la empresa de los gastos del conductor (hoy privados, ADR-076). El aviso no se probó en un teléfono; el e2e comprueba que se registra para el dueño y no para quien lo cambió.

## ADR-152 — Usuarios: crear, editar, borrar y listar con filtros

**Estado:** aceptada.

**Contexto.** ADR-147 dio la ficha y los roles, pero el módulo solo leía y bloqueaba: no se podía crear un usuario (por ejemplo, un empleado sin autoregistro), corregir un correo mal escrito ni borrar una cuenta a pedido de la persona; y la lista mostraba solo las últimas 30.

**Decisión.** Con el permiso `staff.manage` (solo administradores): `POST /admin/accounts` crea una cuenta con correo y/o teléfono (al menos uno) y contraseña opcional (sin ella entra con código); `PATCH /admin/accounts/:id` edita nombre y contactos, y un contacto cambiado queda sin verificar y cierra sus sesiones; `POST …/close-sessions` cierra todas las sesiones; `DELETE …/:id` reutiliza `AccountDeletionService.deleteUser` (la misma anonimización y las mismas negativas que cuando la persona se borra: viajes próximos, pagos por revisar o devolver, única dueña de una empresa). Nunca sobre uno mismo ni sobre el personal (se le quita el rol antes), ni sobre cuentas ya borradas (`ACCOUNT_NOT_EDITABLE`). Todo queda en la auditoría (`user.created_by_staff`, `user.updated_by_staff`, `user.sessions_closed_by_staff`, `user.deleted` con el administrador como actor). `GET /admin/accounts/list` (cualquiera con `accounts.block`) filtra por texto, rol y estado y pagina de 25 en 25.

**Alternativas descartadas.** Borrado físico (rompe reservas y pagos que la ley obliga a conservar); que quien crea elija el rol al crear (el rol se da en su ficha, con su propia regla ADR-147); un permiso nuevo `users.manage` (hoy solo los administradores gestionan personas, no hace falta otro nivel).

**Consecuencias.** Sin migración. Falta que los permisos de cada rol sean editables desde el admin (siguiente entrega).

## ADR-151 — Resumen de actividad del conductor

**Contexto.** El conductor solo veía sus viajes próximos y sus cobros; no tenía una vista de lo que hizo en los últimos días.

**Decisión.** `GET /me/driving/summary?days=7|30` devuelve, por día de Venezuela (con los días sin movimiento), los viajes que terminó (`trips.arrived_at`, sin cancelados), los pasajeros de reservas pagadas en ellos y las carreras de taxi o moto completadas, más los totales y lo cobrado en carreras por moneda. La app de transportistas lo muestra en «Tu actividad», con barras por día. Los viajes de bus no suman dinero: lo cobra la empresa (ver «Mis cobros» para las rutas que pagan al conductor).

**Consecuencias.** Sin migración. Pendiente: calificación y nivel en la misma tarjeta, y comparación con el periodo anterior.

## ADR-154 — Permisos de los roles editables desde el admin

**Estado:** aceptada.

**Contexto.** Los permisos de cada rol del personal eran una tabla fija en shared-types: para que soporte pudiera, por ejemplo, ver métricas había que cambiar código y desplegar.

**Decisión.** La tabla de shared-types pasa a ser los valores de fábrica. La tabla `platform_role_permissions` guarda solo las **diferencias** (permiso agregado o quitado por rol). `platformRoleHasPermission` consulta el conjunto efectivo del proceso, que la API carga al arrancar, recarga cada 15 s (otras instancias) y recarga al instante al guardar; así los guards y los servicios no cambian. La web no comparte memoria con la API: `UserProfile.platformPermissions` trae los permisos efectivos de quien consulta y las pantallas usan `userHasPermission`. `PUT /admin/platform-roles/:role` (solo `staff.manage`) guarda la lista completa de un rol y la audita (`platform_role.permissions_changed`, con lo agregado y quitado). Administración no se puede editar y `staff.manage` es solo suyo, así el personal nunca se queda sin quien lo administre. Las listas de roles que reciben avisos (finanzas, emergencias) se calculan en cada uso, no al arrancar.

**Alternativas descartadas.** Roles nuevos definidos por el administrador (el rol es un enum de base de datos y mucho código lo asume; es otra entrega); guardar la lista completa por rol (un permiso nuevo en una versión posterior no llegaría a los roles editados).

**Consecuencias.** Migración `0103_platform_role_permissions`. Un cambio tarda hasta 15 s en otra instancia de la API y hasta lo que dure la caché del perfil en la web. Las apps móviles no usan estos permisos.

## ADR-153 — Compra de boletos desde la web (sin app)

**Contexto.** La auditoría de la compra de bus entre terminales mostró que solo se podía comprar en la app de Android: el botón de la búsqueda web llevaba a la descarga del APK, el bot de WhatsApp solo atiende taxis y motos, y en iPhone no hay app. Una persona con poca alfabetización digital, o con un teléfono que no admite el APK, no podía comprar.

**Decisión.** La web vende la salida completa en dos pantallas públicas (es, en y pt-BR), sin app y sin cuenta:

- `/[lang]/reservar?scheduleId&date&from&to`: mapa de asientos (o cantidad de pasajeros en un boleto abierto), datos de cada pasajero, teléfono opcional, resumen con comisión y total, y los Términos. Un solo formulario (`reserveSeats`, Server Action) llama a `POST /bookings`, que aparta los asientos como en la app y valida todo de nuevo.
- `/[lang]/reserva/[id]`: cuenta regresiva (con la hora del servidor), cómo pagar (opciones con el monto ya convertido), instrucciones del pago, aviso «Ya pagué» con el número de operación (pagos manuales), recarga cada 5 s mientras se verifica y, confirmada la reserva, el boleto con QR y PIN. Mismos endpoints `/me/bookings/:id/payment-options`, `/payments`, `/me/payments/:id/report|simulate` que usa la app.

Sesión: se usa la del navegador (cookies httpOnly de siempre); sin ella se crea un **invitado** (ADR-034) con `POST /auth/guest`, que ahora acepta `client: web` además de `passenger` (el invitado de la web no tiene rol de personal, así que el panel sigue cerrado). El invitado se crea solo si la persona marca los Términos y la Política de privacidad. El `proxy` renueva el acceso (15 min) también en `/[lang]/reserva/*`, para no sacar a nadie a mitad del pago.

Los datos bancarios sí se muestran en la web (la regla de no ponerlos aplica a WhatsApp). La búsqueda enlaza cada salida a «Reservar»; las conexiones con cambio siguen enlazando a la app.

**Consecuencias.** Sin migración. Límites conocidos: la reserva de un invitado vive en ese navegador (si borra los datos o cambia de aparato, la pierde; se avisa y se muestra el código); sin paquetes de viajes, recogida en la puerta ni pago en efectivo al abordar (siguen en la app); los Términos 2.1.1 hablan de la app y conviene que el abogado los amplíe a la web. Verificado con `pnpm check`, `pnpm build` y prettier; la prueba de navegador nueva (`purchase.pw.ts`) y el e2e de invitados web solo corren en el CI.

## ADR-156 — Una búsqueda vacía sugiere el próximo día con salidas

**Contexto.** La auditoría de la compra mostró que cuando no hay salidas en el día buscado, la web y la app solo decían «prueba con otra fecha»: la persona tenía que adivinar y probar día por día.

**Decisión.** `GET /search/next-departure?from&to&date[&mode]` (público) devuelve `{ date }`: el primer día **después** del buscado, dentro de `NEXT_DEPARTURE_DAYS` (7) y del horizonte de búsqueda, con al menos una salida entre esas paradas, o `{ date: null }`. Valida igual que la búsqueda (paradas distintas, fecha válida) y nunca mira días pasados. Mira los días juntos con `departures()` (ya acotada por fechas) y solo se llama cuando la búsqueda salió vacía. La web (`/buscar`) y la app (resultados) muestran «La próxima salida es el …» con el botón «Ver ese día». De paso, la nota al pie de la búsqueda web ya no dice que solo se reserva en la app.

**Consecuencias.** Sin migración. Pendiente: sugerir también el día anterior y paradas cercanas.

## ADR-155 — Cola persistente de avisos en PostgreSQL (bandeja de salida)

**Estado:** aceptada.

**Contexto.** Los avisos se enviaban en segundo plano dentro del proceso: si la API se reiniciaba a mitad del envío, o Expo o el servidor de correo estaban caídos, el aviso se perdía y solo quedaba un registro de fallo (ADR-026). El roadmap proponía BullMQ sobre Redis.

**Decisión.** Una **bandeja de salida** en PostgreSQL (`notification_outbox`) en lugar de BullMQ: ya tenemos la base, y Redis sería una pieza más que pagar, vigilar y respaldar para un fundador solo. Al enviar un aviso se guarda con su texto ya escrito en es, en y pt-BR (el texto era una función y no se puede guardar) y lo que falta por hacer (push, la dirección de una invitación y las personas por avisar por correo). Se intenta de inmediato; si todo salió bien la fila se borra, y si algo falló queda solo lo pendiente, con un reintento en 1 min, 5 min, 30 min y 3 h (después pasa a `dead` y se conserva 30 días para soporte). Un barrido cada 30 s (`NotificationsService.sweep`) toma los vencidos con `FOR UPDATE SKIP LOCKED`, así varias instancias no repiten un aviso; una fila en curso no se toma durante 2 min, que cubre el reinicio a mitad del envío. Telegram se intenta una sola vez (reintentar repetiría el mensaje en los chats que ya lo recibieron).

**Alternativas descartadas.** BullMQ + Redis (más infraestructura sin necesidad al volumen actual; si algún día hace falta, la bandeja se puede vaciar hacia una cola); reintentar todos los canales (duplicaría avisos).

**Consecuencias.** Migración `0104_notification_outbox`. Un aviso puede llegar hasta unos minutos tarde si un proveedor cayó, o repetirse una vez si la API muere justo después de que el proveedor aceptó el envío y antes de borrar la fila. La bandeja guarda el texto del aviso hasta que se entrega; las filas `dead` se borran a los 30 días. Los barridos de recordatorios, vencimientos y pagos siguen con su propio temporizador.

## ADR-159 — Limpieza periódica de apartados vencidos

**Estado:** aceptada.

**Contexto.** Un apartado sin pagar deja de ocupar el puesto al vencer su tiempo (`occupiesSeat` lo ignora), pero su estado seguía `held` y su pago `pending` hasta que su dueño o alguien que reservara el mismo viaje lo tocara. Para la ocupación no importaba, pero los reportes, las listas y el conteo de apartados veían datos viejos.

**Decisión.** `HoldsSweepService` corre cada minuto (no en pruebas, que llaman a `sweep()`): `PaymentsService.sweepExpired` marca `expired` todos los apartados vencidos y libera sus pasajeros (la misma `expireHolds`, ahora sin alcance y devolviendo cuántos), anula los pagos pendientes de lo que ya no espera dinero y vence los paquetes de viajes sin pagar. Es idempotente y no toca los pagos ya reportados: el dinero que llega tarde sigue confirmando si los puestos están libres, o se devuelve (ADR-018). Varias instancias pueden correrlo a la vez sin duplicar nada.

**Alternativas descartadas.** Quitar la limpieza al leer (sigue siendo la que da la respuesta correcta al instante); un trabajo con cola (para un `UPDATE` idempotente no hace falta).

**Consecuencias.** Sin migración. Una consulta por minuto sobre `bookings` con índice por estado. Las solicitudes de taxi vencidas siguen marcándose al leer.

## ADR-158 — Preferencias de avisos por grupo y canal

**Estado:** aceptada.

**Contexto.** Todos los avisos llegaban siempre por todos los canales; quien se cansaba de los recordatorios o de los premios solo podía desinstalar la app o quitar los permisos del teléfono, y perdía también los avisos importantes.

**Decisión.** Los 38 tipos de aviso se reúnen en 8 grupos (`NOTIFICATION_KIND_CATEGORY`, 4 por app: reservas y pagos, recordatorios, taxis y motos, premios; trabajo, pagos y deudas, documentos, calidad). La persona apaga un grupo por canal, teléfono o correo (Telegram sigue al teléfono). Se guardan solo los apagados (`notification_mutes`: usuario, grupo, canal), así «encendido» es el valor por omisión y un grupo nuevo llega a todos. Al entregar, `NotificationsService.deliver` consulta los apagados de los destinatarios y los salta (también en los reintentos de la bandeja, ADR-155). Los tipos de seguridad (SOS), estado de la cuenta o la empresa, invitaciones y cambios de comisión o de ajustes quedan con grupo `null` y no se pueden apagar; el compilador obliga a que un tipo nuevo elija. `GET|PUT /me/notification-preferences` y un componente compartido en `@vtp/mobile-core` (es, en, pt-BR) en ambas apps. El borrado de cuenta elimina las preferencias.

**Alternativas descartadas.** Preferencia por cada uno de los 38 tipos (una lista inmanejable en un teléfono); un interruptor general (apaga también lo importante); horario de silencio (otra entrega).

**Consecuencias.** Migración `0105_notification_mutes`. Apagar «Mis reservas y pagos» también apaga cambios de salida y cancelaciones por ese canal; el texto de la pantalla lo dice y el correo queda como respaldo. La web no tiene esta pantalla todavía (los avisos web no existen; el correo sí se puede apagar desde las apps). No probado en un teléfono.

## ADR-157 — Control de cumplimiento: puntualidad por ruta y parada (Prioridad 4, primera parte)

**Contexto.** La empresa sabe qué porcentaje de sus salidas se cumplen (ADR-131), pero no si salen y llegan a su hora: no hay forma de ver dónde se atrasan sus rutas.

**Decisión.** `GET /organizations/:id/reports/punctuality?from&to` (`reports.view`) compara el horario con lo que marcan los conductores, sin migración: la salida (`trips.departed_at` contra `departs_at`) y la llegada a cada parada siguiente (`trip_stop_arrivals.arrived_at` contra `departs_at + minutes_from_origin`; en la última parada también cuenta `trips.arrived_at`). Por ruta: salidas, puntuales (hasta `PUNCTUAL_TOLERANCE_MINUTES` = 10 de retraso; salir antes también es puntual), retraso promedio y peor; y lo mismo por parada, solo con las paradas marcadas. Solo cuenta lo marcado: una parada o un viaje sin marcas no se juzga como retraso. El cálculo es una función pura (`punctuality.ts`) con pruebas. El portal lo muestra en Reportes, con las paradas de cada ruta en un desplegable.

**Consecuencias.** Depende de que los conductores marquen «Salí» y «Llegué» (ADR-033/052). Pendiente de la prioridad: desvíos del recorrido y reportes de los pasajeros (GPS opcional), y exportar a CSV.

## ADR-162 — Comprobante adjunto al pago de deuda de un independiente

**Estado:** aceptada.

**Contexto.** El conductor reporta el pago de su deuda de comisión con el número de operación (ADR-046) y finanzas lo busca en el banco. Un comprobante (captura o PDF) acelera la revisión y deja respaldo cuando el número está mal escrito.

**Decisión.** Mientras el reporte espera revisión, el conductor puede adjuntar o cambiar un archivo (JPG, PNG o PDF, validado por su contenido y por el tamaño máximo de subida) con `PUT /me/debt-payments/:reportId/receipt`; se guarda por `FileStorage` y queda en `driver_debt_reports.receipt_key`. Lo ve su dueño y finanzas (`GET …/receipt`, con `no-store` y `nosniff`); en la web, por una ruta que reenvía el archivo con la sesión. Una vez confirmado o rechazado ya no se cambia (`DEBT_REPORT_NOT_WAITING`). Es opcional: el reporte funciona sin comprobante. Queda en la auditoría (`settlement.debt_receipt_attached`).

**Alternativas descartadas.** Exigir el comprobante (con poca señal bloquearía el pago); borrarlo al confirmar (es respaldo contable del cobro y se conserva con el registro fiscal).

**Consecuencias.** Migración `0106_debt_report_receipt`. El borrado de cuenta conserva el comprobante junto con el registro del cobro, como el resto de los registros que la ley exige guardar. No probado en un teléfono.

## ADR-160 — Control de cumplimiento: reportes de los pasajeros y CSV (Prioridad 4, segunda parte)

**Contexto.** La puntualidad (ADR-157) solo muestra lo que marcan los conductores. Los pasajeros ya pueden reportar un problema en su reserva (ADR-059: «la salida no ocurrió», «no completaron la ruta», «manejo peligroso»…), pero la empresa solo los veía uno por uno, sin saber en qué ruta se repiten.

**Decisión.** El mismo reporte `GET /organizations/:id/reports/punctuality` trae `complaints`: por ruta, cuántos reportes de pasajeros hubo en las salidas del rango (por la fecha de servicio del viaje) y de qué tipo, de más a menos reportada. Sin migración: se cuenta `problem_reports` por ruta del viaje y tipo. El portal los muestra bajo la puntualidad y se puede descargar todo en CSV (`kind=punctuality`: una fila «Salida» por ruta, una por parada con marcas y los reportes de la ruta). Una ruta con reportes pero sin salidas marcadas también aparece.

**Consecuencias.** Los reportes cuentan los problemas que el pasajero declara, no los verifica nadie: sirven para ver patrones, no como prueba. Siguen pendientes de la prioridad los desvíos del recorrido (necesitan GPS, opcional).

## ADR-161 — Archivo de los documentos de los vehículos

**Contexto.** Los papeles del vehículo (certificado, póliza, permiso) solo guardaban el vencimiento; la empresa seguía teniendo el papel en una carpeta.

**Decisión.** `vehicle_documents` gana `file_key` y `file_content_type` (migración 0106). `PUT /organizations/:id/vehicles/:vehicleId/documents/:kind/file` (`fleet.manage`, multipart `file`) guarda JPG, PNG o PDF por `FileStorage` validando el contenido; el documento debe estar registrado antes (404 si no) y subir otro reemplaza y borra el anterior. `GET` del mismo camino lo entrega a cualquier miembro (no-store, nosniff). `Quitar` el documento borra su archivo. El portal lo sirve con el proxy de archivos.

**Consecuencias.** Un solo archivo por documento; sin vista previa de PDF en el celular de la app de transporte (pendiente).

## ADR-163 — Reventa de un puesto liberado en una parada intermedia

**Contexto.** Un puesto quedaba ocupado durante todo el viaje, aunque el pasajero bajara en una parada intermedia: el puesto liberado iba vacío el resto de la ruta.

**Decisión.** `booking_passengers` gana `from_sequence` y `to_sequence` (orden de las paradas de subida y bajada en la ruta; migración 0108). El índice único parcial por (viaje, puesto) se reemplaza por una restricción de exclusión `booking_passengers_active_seat_excl` (`btree_gist`: mismo viaje y puesto, rangos `[desde, hasta)` que se cruzan, solo filas activas), así dos reservas simultáneas no pueden vender el mismo puesto en tramos que se cruzan. La disponibilidad (`takenSeats`) y el mover pasajeros a otra salida cuentan como ocupados solo los puestos que se cruzan con el tramo. Los boletos abiertos y las filas anteriores cubren todo el viaje (rango 0–1.000.000). La violación de la restricción responde `SEAT_TAKEN` como antes.

**Consecuencias.** Requiere la extensión `btree_gist` en PostgreSQL (incluida en el paquete estándar y en los servicios gestionados habituales). El conteo de puestos libres en la búsqueda de salidas sigue sumando los puestos ocupados en cualquier tramo, así que puede mostrar menos libres de los que hay para un tramo corto.

## ADR-164 — Avisos de cada cambio de estado del taxi y barrido de solicitudes vencidas

**Contexto.** Los avisos cubrían tomar, soltar, no-show y completar un viaje, pero no que la solicitud venciera sin conductor, que el conductor recogiera al pasajero ni que el pasajero cancelara un viaje ya tomado. Y las solicitudes vencidas solo se marcaban cuando alguien leía.

**Decisión.** Tres avisos nuevos (migración 0109): `taxi_expired` (al pasajero, «Nadie tomó tu solicitud»), `taxi_picked_up` (al pasajero) y `taxi_cancelled` (al conductor que había tomado el viaje, no cuando él mismo lo suelta o reporta el no-show). `TaxiService.sweepExpired()` corre cada minuto junto al ensanchado de solicitudes: marca las vencidas y avisa una vez (`taxi_rides.expired_notice_at`, actualizado con `UPDATE … RETURNING` para que varias instancias no repitan); solo avisa las que vencieron en la última hora, así que los viajes anteriores no generan avisos tardíos.

**Consecuencias.** Faltan de la lista original las tarifas fijas por zona y la ubicación del pasajero en el mapa.

## ADR-165 — Ubicación del pasajero para el conductor

**Contexto.** El conductor solo tenía la dirección escrita del pasajero; el pasajero veía al conductor en el mapa, pero no al revés.

**Decisión.** `POST /me/taxi-rides` acepta `location` opcional (`latitude`, `longitude`), que se guarda en `taxi_rides.passenger_latitude/longitude` (migración 0110). `OperatorTaxiRide.passengerLocation` la entrega solo a la línea del viaje y solo mientras está aceptado o en curso; no la ven otros conductores antes de tomarlo ni el enlace compartido. Se borra al completarse, cancelarse o vencer el viaje. La app de pasajeros ofrece «Compartir mi ubicación» (permiso del teléfono, sin seguimiento continuo) y la de transportistas abre la posición en el mapa del teléfono.

**Consecuencias.** Es un dato personal nuevo: la política de privacidad y los términos lo mencionan (borrador para revisión legal; no se subió la versión de los documentos). Es una sola posición del momento de pedir, no se actualiza si el pasajero se mueve.

## ADR-166 — Tope de reservas con apartado extendido en revisión de pago

**Contexto.** Al informar un pago manual («Ya pagué»), los puestos quedan apartados hasta 6 horas (ADR-027). Cualquiera, incluso un invitado, podía informar un número de operación inventado y mantener puestos fuera de venta durante horas (hallazgo de la auditoría de compra de boletos).

**Decisión.** Solo las primeras `MAX_REVIEW_HOLDS_PER_USER` (2) reservas de una misma persona que estén apartadas y con un pago informado reciben el apartado extendido. Desde la tercera, el pago igual se registra y entra en la cola de revisión (si el dinero llegó, se confirma o se reembolsa como siempre), pero el apartado conserva su tiempo normal de `BOOKING_HOLD_MINUTES`. Sin migración ni cambios en las apps.

**Consecuencias.** Quien pague tres reservas a la vez y tarde en verificarse puede perder los puestos de la tercera: se reembolsa. Es un caso raro frente al abuso que evita. Sigue pendiente de la auditoría: apartar el puesto al elegirlo, y sacar `voidStale()` de cada petición.

## ADR-168 — Compartir los boletos y consultar una reserva sin sesión

**Contexto.** Un invitado (ADR-034) solo veía su reserva en el navegador donde compró: sin cuenta, perdía los boletos al cambiar de teléfono, y no podía enviárselos a quienes viajan con él.

**Decisión.** `POST /bookings/lookup` (público, con el límite estricto de las rutas de acceso) recibe el código y el número de documento de cualquiera de los pasajeros activos y devuelve la reserva sin su pago; cualquier error responde 404 sin decir cuál dato falló (el documento se compara sin puntos, guiones ni la letra V/E/J/G/P). `POST /me/bookings/:id/email` envía por correo el resumen y el enlace `/{idioma}/buscar-reserva?codigo=…` de una reserva pagada (409 `BOOKING_NOT_CONFIRMED`, `EMAIL_UNAVAILABLE` si el correo está apagado, `TICKET_EMAIL_LIMIT` a los 5 envíos por reserva en 24 h, contados en la auditoría). La web gana `/[lang]/buscar-reserva` (código y documento; el resultado se guarda 30 minutos en una cookie httpOnly, no en la dirección) y, en la reserva pagada, «Compartir por WhatsApp» (enlace `wa.me` con el código y la dirección de la consulta) y «Enviar por correo».

**Consecuencias.** Quien tiene el código y un documento ve los boletos (QR y PIN): igual que una aerolínea con código y apellido, y por eso el límite por IP. Los 6 caracteres del código y el documento dificultan adivinarlo, pero el documento de un viajero no es secreto: compartir el código por un canal abierto es una decisión de quien comparte. La app de pasajeros todavía no tiene estos botones.

## ADR-167 — La limpieza de pagos vencidos de cada petición solo toca los pagos de quien la hace

**Contexto.** Cada vez que alguien veía las opciones de pago, creaba un pago o informaba uno, la API anulaba con una sola sentencia los pagos pendientes de **todos** los usuarios cuyo apartado o paquete ya no esperaba dinero (`voidStale`). Con pocos datos no se nota; con muchos pagos pendientes cada pantalla de pago habría escrito sobre filas ajenas (hallazgo de la auditoría de compra de boletos).

**Decisión.** `voidStale(userId)` limita el cambio a los pagos de esa persona. La limpieza de todos queda en el barrido periódico (ADR-159, `sweepExpired`), que ya la llama sin usuario cada minuto. Un pago pendiente ajeno puede tardar hasta un minuto más en pasar a «cancelado», pero la pantalla ya lo ignora (`currentPayment` solo muestra pagos pendientes de reservas que esperan) y la persona dueña lo limpia al instante cuando mira o paga. Sin migración.

**Consecuencias.** Menos escrituras por petición y menos bloqueos entre usuarios. Sigue pendiente: `packs.sweep()` en «Ya pagué» también es global, pero solo escribe cuando hay paquetes vencidos.

## ADR-169 — La app de pasajeros comparte boletos y consulta reservas sin sesión

**Contexto.** ADR-168 dio a la web compartir los boletos, enviarlos por correo y consultar una reserva con código y documento. La app de pasajeros no tenía nada de eso.

**Decisión.** Sin cambios en la API. En la reserva pagada, `ShareTickets` ofrece «Compartir boletos» (`Share.share` con el código y un enlace a `/{idioma}/buscar-reserva?codigo=…`, que sigue exigiendo el documento de un pasajero) y «Enviar por correo» (`POST /me/bookings/:id/email`, con el límite diario del servidor). La pantalla pública `lookup-booking` llama a `POST /bookings/lookup` sin sesión y muestra estado y boletos con QR; no guarda el resultado en el teléfono. Textos en es/en/pt-BR.

## ADR-171 — Centro de ayuda de operadores y conductores

**Contexto.** Operadores y conductores solo tenían un botón de WhatsApp; no había preguntas frecuentes, guías ni forma de proponer mejoras dentro de los productos.

**Decisión.** El contenido (`HELP_FAQ`, `HELP_GUIDES`, `HELP_NEWS`, filtrado con `forHelpAudience`) vive en `@vtp/shared-types/api/help.ts`, solo en español, y lo usan el portal web (`/portal/help` y `/portal/organizations/:id/help`, grupo «Ayuda» del menú) y la app de transportistas (pantalla `help`). Soporte y sugerencias abren WhatsApp con el número del servidor (`SUPPORT_WHATSAPP`); sin número, no se muestran. Sin tablas ni API nuevas. Queda pendiente poder editar el contenido desde el panel de administración y llevarlo a la app de pasajeros (traducido).

## ADR-170 — El tope de apartados sin pagar se vuelve a revisar dentro de la transacción

**Contexto.** Una persona no puede tener más de 3 apartados sin pagar a la vez (`TOO_MANY_HOLDS`). La cuenta se hacía antes de abrir la transacción de la reserva, así que varias peticiones simultáneas de la misma persona (un script, o la app y la web a la vez) podían pasar todas por debajo del tope (hallazgo de la auditoría de compra de boletos).

**Decisión.** La revisión de antes se mantiene como rechazo rápido y se repite dentro de la transacción, después de tomar un candado de PostgreSQL por persona (`pg_advisory_xact_lock`, como ya hace la asignación de vehículos): las reservas simultáneas de la misma persona se hacen una por una y solo entran las que caben. Pagar con paquete de viajes no cuenta (se confirma al instante). Sin migración.

**Consecuencias.** Las reservas de una misma persona se serializan durante la transacción (milisegundos); las de personas distintas no se afectan. Sigue pendiente de la auditoría: apartar el puesto al elegirlo.

## ADR-172 — El centro de ayuda se edita desde el panel y llega a la app de pasajeros

**Contexto.** ADR-171 dejó el contenido de ayuda fijo en el código y solo para empresas y conductores.

**Decisión.** Tabla `help_entries` (migración 0111): tipo (`faq`, `guide`, `news`), públicos (`organization`, `driver`, `passenger`), orden, publicada, fecha (novedades) y texto por idioma (`es` obligatorio; si falta otro idioma se muestra el español). `GET /help?audience=&locale=` es público; `/admin/help` (CRUD y `POST /admin/help/defaults`) exige `site.manage`. Mientras la tabla esté vacía se sirve el contenido base de `HELP_DEFAULTS` (incluye el de pasajeros en es/en/pt-BR); al guardar la primera entrada manda solo la tabla, y «Cargar contenido base» copia el base para editarlo. Una guía escribe un paso por línea. El portal, la app de transportistas y la de pasajeros leen la misma API. Pendiente: reordenar con arrastrar y soltar (hoy el orden es el de creación).

## ADR-174 — Las apps móviles fijan las versiones de React que pide Expo

**Contexto.** `expo install --check` marcaba react 19.3.1 (catálogo compartido con la web), react-native 0.88.0 y safe-area-context 5.10 frente a lo que espera el SDK instalado (19.3.0, 0.88.1, 5.11): el bundle de Expo Go llevaba un `react` distinto del reconciliador de React Native, y además el firewall de Windows puede tener reglas de bloqueo para `node.exe` que ganan a las de permiso.

**Decisión.** Catálogo con nombre `expo` en `pnpm-workspace.yaml` que usan las dos apps y `@vtp/mobile-core` (así hay una sola copia de React en el bundle); la web conserva el catálogo general. Se actualiza junto con `expo` a partir de `expo/bundledNativeModules.json`. El menú detecta las reglas de entrada con acción Bloquear sobre Node y ofrece desactivarlas (no borrarlas), e imprime los enlaces `exp://` de cada app en «Todo junto».

## ADR-173 — Las etiquetas de las instrucciones de pago se traducen en las apps

**Contexto.** Al pagar con transferencia o pago móvil, la API guarda con cada pago las líneas de instrucciones (`Banco`, `Teléfono`, `Concepto o referencia`…) con la etiqueta en español. Quien usa la web o la app en inglés o portugués veía esas etiquetas en español (hallazgo D5 de la auditoría de compra de boletos).

**Decisión.** Cada línea de `Payment.instructions` trae además una `key` (`bank`, `phone`, `document`, `account`, `holder`, `pixKey`, `pixHolder`, `network`, `address`, `memo`, `reference`) calculada al leer el pago con `instructionKeyOf(label)`, así que también sirve para los pagos ya guardados. La web y la app de pasajeros muestran la etiqueta del diccionario (`instructionLabels`, es/en/pt-BR) y, si la `key` es `null`, la etiqueta tal como viene. Los valores (cuenta, teléfono, referencia) no se traducen. Sin migración ni cambio en lo que se guarda.

**Consecuencias.** Si se agrega un campo nuevo a las cuentas de cobro hay que darle una `key`, su etiqueta en los 3 idiomas y una entrada en `INSTRUCTION_LABEL_KEYS`; la prueba de `payments.test.ts` avisa si falta. Las pantallas de administración y empresa siguen en español.

## ADR-175 — El asiento elegido se guarda 5 minutos mientras se llenan los datos

**Contexto.** En la compra por la web el asiento solo se apartaba al pulsar «Reservar», después de escribir los datos de todos los pasajeros; si otra persona lo había tomado entretanto, la persona perdía lo escrito y veía `SEAT_TAKEN` (hallazgo de la auditoría de compra de boletos). No existía ningún apartado previo: el «apartado» era la reserva misma (estado `held`, ADR-159).

**Decisión.** Tabla `seat_picks` (viaje, asiento, `holder`, IP, vencimiento; clave primaria viaje + asiento). `PUT /trips/seat-picks` (pública, con límite de peticiones) recibe los asientos elegidos y un `holder`: una clave aleatoria que el navegador genera para esa compra, porque un invitado aún no tiene cuenta (se crea al aceptar los Términos). Reemplaza los asientos anteriores de ese `holder`, rechaza con `SEAT_TAKEN` los vendidos o apartados (`occupiesSeat` + `overlapsSegment`) o los elegidos por otro `holder`, y guarda `SEAT_PICK_MINUTES` (5). Repetir la misma elección no alarga el tiempo (nadie bloquea un asiento indefinidamente). Una misma IP no pasa de 24 asientos por viaje. Un asiento elegido bloquea todo el viaje, sin importar el tramo (más simple y prudente que el cálculo por tramos de ADR-163). `TripAvailability.pickedSeats` los publica; `POST /bookings` acepta `pickToken` (el mismo `holder`): rechaza con `SEAT_TAKEN` lo que eligió otro, y al crear la reserva borra los asientos de ese `holder`. Los vencidos se ignoran siempre y se borran al siguiente `PUT` del viaje, así que no hay tarea periódica. La web renueva el apartado antes de que venza y avisa qué asiento perdió. Los servicios de boleto abierto no tienen asientos que elegir.

**Consecuencias.** Un cliente viejo, sin `pickToken`, sigue funcionando pero respeta los asientos elegidos por otros. La app móvil de pasajeros aún no llama al `PUT` (sigue como antes); queda para otro pull request sin cambios en la API. Cinco minutos es una constante de `shared-types`; si se quiere configurable habría que moverla a la configuración.

## ADR-176 — «Mi reserva» en el menú y consulta pública más estricta

**Contexto.** La consulta pública (ADR-168) estaba solo en el pie de la página, aceptaba solo números como documento (excluía pasaportes) y mostraba errores genéricos.

**Decisión.** Nueva entrada de menú `booking` (`/buscar-reserva`) con las mismas opciones de edición que las demás. `parseLookupCode`/`parseLookupDocument` (shared-types) validan en el formulario (cliente), en la acción del servidor y, para el documento, también en la API (5 a 14 letras o números; si no, 404 sin tocar la base). La cookie de la consulta pasa a `SameSite=Strict` y, en producción, a `__Host-vtp_lookup`; un enlace de WhatsApp o correo abre el formulario vacío con el código rellenado. La ruta responde con `Cache-Control: no-store` y `Referrer-Policy: no-referrer`, y `noindex, nofollow`. El 429 de la API se muestra como «demasiados intentos». Sin cambios de base de datos.
**Consecuencias.** Un cliente viejo, sin `pickToken`, sigue funcionando pero respeta los asientos elegidos por otros. La app móvil de pasajeros hace lo mismo que la web: el `holder` es un `pickToken` aleatorio (`expo-crypto`) que vive en el borrador de la compra y se renueva al terminar; la pantalla del viaje envía la elección tras 0,4 s, la renueva antes de vencer y, si alguien se adelantó, vuelve a los asientos que ya eran suyos y lo avisa. Cinco minutos es una constante de `shared-types`; si se quiere configurable habría que moverla a la configuración.

## ADR-180 — Cancelar desde la web y portal del pasajero

**Contexto.** Quien reservaba por la web no podía cancelar (la API y la app móvil sí), y el portal web (`/portal`) era solo para empresas: un pasajero no tenía dónde ver sus viajes sin instalar la app.
**Decisión.** La página `/[lang]/reserva/[id]` muestra «Cancelar reserva/viaje» para reservas apartadas o confirmadas sin cancelación en curso; `?cancelar=1` abre un panel de confirmación con la cotización de `GET /me/bookings/:id/cancellation` (gratis si no se pagó, política y porcentaje si se pagó, aviso si el boleto venía de un paquete o se pagaba a bordo) y la acción de servidor `cancelBooking` llama a `POST /me/bookings/:id/cancel`. Nueva página `/portal/bookings` («Mis viajes», próximos y anteriores) dentro del portal existente; es el primer elemento del menú del portal, tanto para pasajeros como para operadores (al iniciar sesión se sigue llegando a donde indica el portal de cuenta, ADR anterior). El encabezado público tiene un botón «Mi cuenta» (reemplaza «Portal») y el pie un enlace al mismo lugar. Sin cambios en la API ni en la base de datos.
**Consecuencias.** La app móvil sigue siendo opcional para comprar, pagar, cancelar y ver boletos. «Mis viajes» está solo en español, como el resto del portal; las pantallas de reserva y cancelación sí están traducidas (es, en, pt-BR). Pruebas de navegador en `apps/web/e2e/cancel.pw.ts`.

## ADR-177 — «Avísame cuando haya salidas» en una búsqueda vacía

**Contexto.** Cuando no hay salidas el día buscado, la persona solo podía probar otra fecha (ADR-156 sugiere el próximo día con salidas, pero no avisa cuando aparezca una en el día que quería). La auditoría de compra de boletos lo marcó como pérdida de ventas.

**Decisión.** Tabla `search_alerts` (pasajero, parada de origen, parada de destino, día, `notified_at`; única por pasajero y búsqueda; migración 0113 y el aviso nuevo `departure_available` en el enum de avisos, grupo «reservas»). `POST/GET /me/search-alerts` y `DELETE /me/search-alerts/:id`: solo se puede seguir una búsqueda que hoy está vacía (si hay salidas, `409 DEPARTURES_EXIST`), dentro del horizonte de búsqueda, hasta 20 pendientes (`TOO_MANY_ALERTS`). Cada 15 minutos `SearchAlertsSweepService` (no corre en `NODE_ENV=test`; las pruebas llaman a `sweep()`) borra los días pasados, mira cada búsqueda **una vez** aunque varias personas la sigan y, si ya tiene salidas, marca cada alerta antes de enviar (así varias instancias no avisan dos veces) y manda `departure_available`. Solo cuentas registradas: un invitado no tiene a dónde recibir el aviso. La web (`/buscar`) y la app (resultados) muestran el botón en la búsqueda vacía. Borrar la cuenta borra sus alertas.

**Consecuencias.** No hay pantalla para ver o quitar alertas (caducan solas al pasar el día); la API ya lo permite. El aviso no reserva nada: la persona entra a buscar y compra. Si se quiere avisar también por WhatsApp o a invitados, habría que guardar un contacto con la alerta.

## ADR-178 — Posibles desvíos de ruta, medidos solo con la ubicación que el conductor ya comparte

**Contexto.** La prioridad 4 (control de cumplimiento) tenía puntualidad (ADR-157) y reportes de pasajeros (ADR-160); faltaba saber si el carro se salió del recorrido. No existe el recorrido dibujado de cada ruta: solo sus paradas.

**Decisión.** No se pide ubicación nueva ni se guarda historial. Cuando llega una posición del conductor (`PUT /me/driving/:tripId/position`, solo si la ruta tiene mapa en vivo y el conductor comparte, ADR-062), `LiveMapService` mide la distancia a la línea recta que une las paradas de la ruta en orden (`metersOffRoute`, plano local en metros). Si supera `ROUTE_DEVIATION_METERS` (3 km, generoso porque el camino real no es recto) abre o actualiza un episodio en `trip_deviations` (inicio, última vez fuera, distancia máxima; sin coordenadas); si vuelve, o llega, o el conductor pausa, lo cierra. Solo se mide si **todas** las paradas de la ruta tienen ubicación; si no, no pasa nada. El informe de puntualidad (`GET /organizations/:id/reports/punctuality`) suma `deviations` por ruta: viajes con desvío, veces y mayor distancia, contando solo episodios de al menos `ROUTE_DEVIATION_MINUTES` (3) para ignorar un cruce de señal o una vuelta corta. El portal los muestra con una nota de que es orientativo y el CSV de puntualidad trae la columna «Viajes con posible desvío».

**Consecuencias.** Es una pista, no una prueba: sin el trazado real puede haber falsos positivos en rutas muy curvas o falsos negativos en desvíos cortos; si hace falta más precisión se puede guardar un trazado por ruta y comparar con él. Un viaje sin ubicación compartida no aparece (no se sabe nada de él), y no hay denominador de «viajes medidos». Cada posición hace una consulta más (las paradas de la ruta); a la escala del piloto no pesa. Faltan las ubicaciones de varias paradas de terminal (decisión pendiente), así que muchas rutas todavía no se miden.

## ADR-183 — Una clave de idempotencia por intento de compra

**Contexto.** `POST /bookings` no distinguía un reintento (respuesta perdida, doble toque, red lenta) de una compra nueva: en servicios de boleto abierto o por frecuencia, que no tienen asiento que choque, cada reintento creaba otra reserva con su propio cobro (hallazgo de la auditoría de compra, fase A).
**Decisión.** `CreateBookingRequest.idempotencyKey` (opcional, 16 a 64 caracteres, un valor aleatorio por intento) se guarda en `bookings.idempotency_key` con un índice único parcial `(user_id, idempotency_key)`. Si ya existe una reserva `held` o `confirmed` con esa clave, la API devuelve esa reserva (con los mismos datos, aunque la petición repetida difiera) sin tocar nada más; si dos copias llegan a la vez, la que pierde la carrera (`bookings_idempotency_key`) devuelve la reserva ganadora. Si la reserva anterior ya no retiene puestos (vencida o cancelada), la clave se libera y la compra sigue como nueva: volver atrás en la web y reintentar funciona. La web genera la clave en el navegador al abrir el formulario de compra y la app de pasajeros reutiliza su `pickToken` del borrador (que se renueva al terminar la compra). Las clientes viejos, sin clave, se comportan como antes.
**Consecuencias.** La clave pertenece al usuario: otro usuario con la misma clave no ve reservas ajenas. Los reintentos de pagos y de abordaje ya eran idempotentes por sus propias condiciones (ADR-181 y ADR-182). Prueba: `bookings.e2e-spec.ts` envía tres copias simultáneas, un reintento posterior, y una compra tras cancelar. Migración 0117 (`bookings_idempotency_key`).

## ADR-182 — El abordaje y el cobro en efectivo se confirman juntos

**Contexto.** Al validar un boleto de una reserva «pago a bordo» (ADR-077), `TicketsService` marcaba primero al pasajero como abordado y después registraba el cobro (ganancia de la empresa y factura de servicio) en otra transacción. Si el cobro fallaba, el pasajero quedaba abordado sin ingreso, y el reintento respondía `already_boarded` sin volver a cobrar (hallazgo de la auditoría de compra, fase A).
**Decisión.** `validate` y `offlineBoardings` hacen en una sola transacción la marca de abordaje, el cobro (`collectCash` recibe la transacción) y la asignación del conductor en servicios de frecuencia. Si algo falla, nada se confirma: el pasajero sigue sin abordar y volver a escanear reintenta todo. La idempotencia viene de las condiciones existentes: `boarded_at is null` para el abordaje y `cash_collected_at is null` más la clave única `(booking_id, kind)` de los asientos contables, así que repetir un escaneo o una sincronización no duplica el cobro. La auditoría se escribe tras confirmar.
**Consecuencias.** En la sincronización offline un fallo de base de datos hace fallar la petición y el teléfono reintenta el boleto completo (comportamiento ya previsto en ADR-049). Prueba: `cash-reservations.e2e-spec.ts` rompe el registro contable con un disparador de PostgreSQL, comprueba que no queda abordaje ni ingreso, y que el reintento los registra una sola vez.

## ADR-181 — Un número de operación solo paga una cosa, y el sobrepago se registra aparte

**Contexto.** La auditoría de compra (fase A) señaló que `PaymentsService.report` comprobaba que el número de operación bancario no se hubiera usado y luego actualizaba el pago, sin ninguna restricción en la base de datos: dos solicitudes simultáneas con el mismo número podían pasar ambas la comprobación. Además, cuando llegaba más dinero del pedido el pago se confirmaba pero el excedente solo quedaba en `received_amount`, sin forma de distinguirlo del ingreso por pasaje.
**Decisión.** Índice único parcial `payments_operation_number_key` sobre `(provider, method, lower(payer_reference))` para los pagos en estado `reported`, `confirmed` o `refund_due` con número informado: el número se guarda ya recortado y se compara sin distinguir mayúsculas. La comprobación previa se queda como mensaje amable; si la carrera la gana otra solicitud, el error de unicidad se traduce al mismo `409 OPERATION_NUMBER_USED`. Un pago rechazado o cancelado libera el número. Nueva columna `payments.excess_amount`: al confirmar un pago recibido por encima de `amount` guarda la diferencia; la ganancia de la empresa y la factura de servicio se siguen calculando sobre la tarifa, nunca sobre lo recibido, y el excedente consta en la auditoría (`payment.confirmed`). Finanzas lo concilia (acreditar o devolver) con el mismo flujo de reembolsos.
**Consecuencias.** La migración 0115 falla si ya hubiera dos pagos vivos con el mismo número (hay que resolverlos a mano antes: no se descarta dinero automáticamente). El excedente aún no tiene pantalla propia ni reembolso parcial automático; queda disponible en la tabla para reportes. Pruebas: carrera de dos reportes simultáneos (`manual-payments.e2e-spec.ts`), sobrepago (`payments.e2e-spec.ts`) y `subtractAmounts` (`money.spec.ts`).

## ADR-179 — Transporte fluvial: «lancha» como un tipo de vehículo más

**Contexto.** Las comunidades ribereñas de Casacoima y del Delta se mueven en lanchas y curiaras (prioridad 6). Ya existen rutas, horarios, tarifas, boletos, despacho, «sale con retraso» ([ADR-142](#)) y boleto abierto del día; lo único que no existe es el tipo de vehículo.

**Decisión.** El transporte fluvial viene **desactivado**: un interruptor en el panel de administración («Transporte fluvial», permiso `network.manage`, `GET/PUT /admin/river-transport`, columna `platform_settings.river_transport_enabled`, auditado) lo activa. Mientras esté apagado, crear una ruta o un vehículo `boat` y publicar una ruta `boat` fallan con `RIVER_TRANSPORT_DISABLED`, y las lanchas no salen en la búsqueda, el catálogo ni el GTFS; lo ya creado se conserva y reaparece al activarlo. El portal consulta `GET /river-transport` (público) y ofrece «Lancha» solo si está activo. Se agrega el modo `boat` («Lancha») a `TRANSPORT_MODES`, sin tipo de organización nuevo: una empresa de transporte (`bus_company`) puede correr rutas y registrar vehículos de modo `bus` o `boat` (el primero sigue siendo el predeterminado). La capacidad de una lancha es el número de puestos de la salida o del vehículo, con o sin mapa de puestos (como un carro por puesto). Migración 0115 (valor `boat` del enum y la columna del interruptor). El portal pide el tipo de vehículo al crear una ruta o un vehículo solo si la organización corre más de un tipo. GTFS exporta las lanchas como `route_type` 4 (ferry); la carga masiva entiende «lancha», «bongo» y «curiara». Los viajes a pedido (taxi/moto) siguen limitados a `car` y `motorcycle` (`ON_DEMAND_MODES`).

**Horarios por marea.** No hay un calendario de mareas: la hora de la tabla es la habitual y, cuando la marea la mueve, el despachador usa «sale con retraso» (o vende boleto abierto del día con ventana de salida). Así no se agrega nada que mantener.

**Consecuencias.** Es lo mínimo útil para el piloto y no cambia lo ya vendido. No hay chalecos, tope de carga ni clima: si hace falta, son un campo por vehículo más adelante (la capacidad y los chalecos llegaron con el [ADR-202](#)). Una cooperativa fluvial aparece como «empresa de autobuses» en el registro; si estorba, se le pone un nombre más general. Un viaje por río no tiene mapa en vivo propio: se usa el mismo de las demás rutas.

## ADR-184 — Venta según la salida real, ocupación por tramo y documentos distintos

**Contexto.** La auditoría de compra (fase B) encontró que la venta dependía solo del horario programado: una salida adelantada seguía vendiendo puestos en paradas que el vehículo ya había pasado, y una salida retrasada desaparecía de la búsqueda aunque aún no hubiera salido (el despacho guardaba `delay_minutes` solo para avisar). Además, el conteo de puestos de la búsqueda sumaba todos los pasajeros del viaje sin mirar el tramo, y la API no impedía el mismo documento en dos pasajeros de una reserva.
**Decisión.** `runShiftMs` calcula cuánto se aleja la marcha real del horario: la salida real marcada por el conductor menos la programada (negativa si salió antes) o, antes de salir, el retraso anunciado. Todas las paradas del viaje se mueven por ese desplazamiento, y `hasLeft`/`isBookable` comparan la hora de la parada ya desplazada: la búsqueda, la disponibilidad, la selección de puestos y `POST /bookings` usan la misma regla, así que un viaje retrasado sigue a la venta y uno que salió antes deja de venderse en las paradas ya pasadas sin bloquear las paradas futuras. En frecuencia (muchas unidades bajo un mismo viaje) solo cuenta el retraso anunciado, no la salida real de la primera unidad. `Departure` y `TripAvailability` llevan `delayMinutes`. La búsqueda cuenta los puestos ocupados del tramo pedido (`takenSeatCounts` recibe los segmentos y cuenta asientos distintos que se solapan, la misma regla de `overlapsSegment` de la disponibilidad). `POST /bookings` rechaza con 400 dos pasajeros con el mismo tipo y número de documento (normalizado).
**Consecuencias.** La hora programada que ven los pasajeros y que se guarda en la reserva no cambia; el aviso de retraso se muestra con `delayMinutes` (las pantallas aún no lo usan en los resultados). La salida real se conoce solo en el origen: para paradas intermedias es una estimación que traslada el mismo desplazamiento. Pruebas: `departures.spec.ts` (retraso y salida anticipada), `bookings.e2e-spec.ts` (tramo, salida anticipada, documento repetido).

## ADR-185 — El servidor revalida la ventana de abordaje de lo que llega sin señal

**Contexto.** El teléfono del conductor comprueba la ventana de abordaje sin señal (ADR-049), pero al sincronizar `offlineBoardings` aceptaba cualquier hora que el teléfono dijera (solo recortada a «no futura» y a 48 horas): un reloj mal puesto, o uno manipulado, podía abordar un boleto de otro día y, con pago a bordo, registrar el ingreso (hallazgo de la auditoría de compra, fase C). La asignación del conductor ya se verifica (ADR-049: viaje reasignado → incidencia).
**Decisión.** Al sincronizar, la hora reportada (ya recortada por `offlineTime`) debe caer en la ventana del boleto con la misma regla del escaneo en línea (`inBoardingWindow`, de `shared-types`). Si no cae, el boleto no se aborda ni se cobra: la respuesta es `outside_window` y se crea una incidencia nueva `outside_window` («Fuera del horario de abordaje») que la línea revisa donde ya revisa `double_use` y `not_paid`. Un viaje cancelado responde `not_paid`. Repetir el envío no repite la incidencia (clave única existente) y el boleto sigue libre para escanearse bien. El doble escaneo desde dos móviles ya queda como `double_use` (el primero gana, el segundo se registra con ambas horas y conductores) sin sobrescribir.
**Consecuencias.** Migración 0118 (valor nuevo del enum `boarding_issue_kind`). Un teléfono con la fecha mal puesta ve sus abordajes rechazados y la línea los ve como incidencias; el conductor debe escanear de nuevo con la hora correcta. Aún no hay lista de dispositivos autorizados por viaje (queda para después). Prueba: `offline-boarding.e2e-spec.ts` (40 horas antes → `outside_window`, sin abordaje, incidencia única, y luego aborda con hora válida).

## ADR-186 — Cierre de caja por viaje y discrepancias para revisar

**Contexto.** El efectivo se registraba al abordar (reservas de pago a bordo, ADR-077) o como venta en efectivo del conductor (ADR-033), pero nada comparaba lo que el conductor tenía en la mano con lo que el sistema sabía: si cobraba y no escaneaba el boleto, o una reserva de pago a bordo no abordaba, el ingreso quedaba fuera del libro sin que nadie lo notara (hallazgo de la auditoría de compra, fase D).
**Decisión.** Tabla `trip_closures`, una fila por viaje (`trip_id` único: reintentar un cierre no lo duplica). `POST /organizations/:id/trips/:tripId/close` (permiso `trips.drive`; solo el conductor asignado, o cualquiera si el viaje no tiene conductor) recibe el efectivo declarado por moneda y exige que el viaje haya salido (`TRIP_NOT_DEPARTED`; ya cerrado: `TRIP_ALREADY_CLOSED`). En una transacción con el viaje bloqueado calcula el manifiesto (pasajeros activos de reservas confirmadas, abordados y sin abordar), el efectivo esperado (reservas de pago a bordo cobradas más las ventas en efectivo no anuladas de ese conductor, ruta y día) y las discrepancias: `cash_short`, `cash_over` (por moneda) y `unboarded_cash_bookings`. Sin discrepancias el cierre queda `balanced`; con ellas, `review`. `GET /organizations/:id/trip-closures?date=` (permiso `reports.view`) las lista y `POST …/trip-closures/:id/review` (permiso `finance.manage`) las marca `reviewed` con una nota; el primer resultado es definitivo. Auditoría `trip.closed` y `trip.closure_reviewed`.
**Consecuencias.** Migración 0119. El cierre no mueve dinero ni cambia el libro de liquidación: solo deja constancia y señala qué revisar. Las ventas en efectivo no se atan a un viaje (solo a ruta, día y conductor), así que dos viajes de la misma ruta el mismo día por un conductor deben cerrarse sumando; queda por hacer la pantalla del conductor para declarar el efectivo y la del portal para revisar (hoy se usan por la API). Pruebas: `trip-closures.spec.ts` y el cierre completo en `cash-reservations.e2e-spec.ts`.

## ADR-188 — Pantallas del cierre de caja

**Contexto.** El cierre de caja por viaje (ADR-186) solo existía en la API.
**Decisión.** En la app de transporte, el viaje del conductor muestra la tarjeta «Cierre de caja» cuando ya salió: dos campos (dólares y bolívares), `parseCash`/`declaredCash` validan lo escrito (coma o punto, hasta 2 decimales) y el resultado muestra si cuadra y sus diferencias. En el portal web, la página `/portal/organizations/:id/closures` («Viajes → Cierres de caja», permiso `reports.view`) lista los cierres por revisar y los anteriores, y quien tiene `finance.manage` los marca revisados con una nota. Sin cambios de API ni de base de datos.
**Consecuencias.** El cierre no funciona sin señal (a diferencia de las ventas en efectivo, ADR-051): el conductor lo hace con conexión, al terminar. Las pantallas están solo en español, como el resto de la app de transporte y del portal.

## ADR-187 — Reportar el estado de las vías: solo sobre la ruta del viaje, y hasta 48 horas después

**Contexto.** Los pasajeros podían reportar con cualquier reserva confirmada de los últimos 30 días y sin relación con la ruta del reporte ([ADR-128](#)): era fácil enviar reportes sin haber viajado por ahí, y quien revisa pierde tiempo.

**Decisión.** Un pasajero (quien no es personal de VTP ni miembro de una empresa activa) solo reporta sobre **una ruta de un viaje suyo que ya salió hace como máximo 48 horas** (`ROAD_REPORT_TRIP_WINDOW_HOURS`), con la reserva confirmada y la salida no cancelada: viajando ahora o recién viajó. La ruta es **obligatoria** y debe ser una de esas. Sin ningún viaje así responde `ROAD_REPORT_NOT_ELIGIBLE`; con una ruta que no es de sus viajes, `ROAD_REPORT_ROUTE_NOT_TRAVELLED`. La hora que cuenta es la de la reserva (`bookings.departs_at`, la salida desde su parada), la misma de las reglas de cancelación. Un viaje futuro no habilita: nadie puede reportar un camino que aún no recorre. `GET /me/road-reports/routes` dice dónde puede reportar la persona (`anyRoute` para el personal; las rutas de sus viajes para un pasajero) y lo usan el portal web y la app para ofrecer solo esas rutas y para explicar por qué no hay formulario. Sin cambios para el personal ni para el límite diario (3 y 5). Sin migración.

**Consecuencias.** Menos reportes sin fundamento, con la ruta siempre presente (también mejora el aviso a quienes viajan en ella al verificarse). Un pasajero que vio un problema fuera de ese plazo, o sin haber comprado en la plataforma, ya no puede reportarlo; sigue pudiendo confirmar los de otros. **Confirmar** («sigue así» / «ya pasó») no se restringió: cualquier cuenta puede hacerlo, y tres «ya pasó» marcan un reporte como probablemente terminado, así que queda como posible abuso a vigilar.

## ADR-190 — La venta en efectivo se ata al viaje que el conductor está haciendo

**Contexto.** Las ventas en efectivo (ADR-033) solo conocían ruta, día y conductor; el cierre de caja (ADR-186) las sumaba por esos tres datos, así que dos viajes de la misma ruta el mismo día se mezclaban en el primer cierre.
**Decisión.** `cash_sales.trip_id` (nullable): al registrar la venta se busca el viaje de esa ruta asignado al conductor que ya salió y todavía no llegó (el más reciente); si hay uno, la venta queda atada a él. El cierre de un viaje espera las ventas atadas a él y, solo para las que no se pudieron atar (`trip_id` nulo, por ejemplo las anotadas sin señal fuera del viaje), las del mismo conductor, ruta y día. Las ventas sin viaje no se pierden ni se cuentan dos veces.
**Consecuencias.** Migración 0120. Las ventas ya registradas quedan sin viaje y siguen sumándose por ruta, día y conductor. Una venta anotada sin señal se ata al viaje que estaba en curso cuando llega al servidor, no necesariamente cuando se vendió. Prueba en `cash-reservations.e2e-spec.ts`.

## ADR-189 — El retraso se ve en los resultados y en el viaje

**Contexto.** La búsqueda y la disponibilidad ya conservan una salida retrasada y exponen `delayMinutes` (ADR-184), pero ninguna pantalla lo mostraba antes de reservar.
**Decisión.** Los resultados de la web (`/buscar`) y de la app de pasajeros (resultados y pantalla del viaje) muestran «Sale con N min de retraso» (es, en, pt-BR) cuando `delayMinutes` viene informado. La hora que se muestra y se guarda en la reserva sigue siendo la programada.
**Consecuencias.** Sin cambios de API ni de base de datos.

## ADR-191 — El excedente de un pago se devuelve por la cola de reembolsos

**Contexto.** ADR-181 guarda `payments.excess_amount` cuando llega más dinero del pedido, pero nadie lo devolvía.

**Decisión.** La reserva queda pagada por su tarifa y el excedente entra a la cola de reembolsos (`GET /admin/refunds` y la de la empresa que cobró) como una entrada `excess: true` con `refundAmount` igual al excedente. Finanzas lo devuelve por fuera y lo marca con la misma acción (`POST …/refunds/:paymentId` con la referencia): se guardan `excess_refunded_at`, `excess_refund_reference` y quién lo hizo, sin cambiar el estado del pago, y queda en auditoría (`payment.excess_refunded`). Se devuelve una sola vez. Si el pasajero cancela antes de que se devuelva, el excedente pendiente se suma al reembolso de la cancelación.

**Consecuencias.** Migración 0121. No hay crédito en cuenta: siempre se devuelve dinero. Las entradas de excedente se muestran en las mismas pantallas de reembolsos, con su propio texto.

## ADR-257 — Confirmar un reporte de vía sigue la misma regla que reportar

**Contexto.** [ADR-187](#) limitó quién reporta, pero «Sigue así» / «Ya pasó» seguía abierto a cualquier cuenta; con tres «Ya pasó» un reporte se marca como probablemente terminado, así que era la vía más fácil de abusar.

**Decisión.** `POST /me/road-reports/:id/confirm` aplica la misma regla: un pasajero (no personal ni miembro de una empresa activa) confirma solo si está viajando o viajó en las últimas 48 horas por **la ruta del reporte** (reserva confirmada, salida no cancelada). Si el reporte no tiene ruta (los del personal pueden no tenerla), basta cualquier viaje reciente. Si no, responde `ROAD_REPORT_CONFIRM_NOT_ELIGIBLE` (es/en/pt). Ver los reportes sigue siendo público. Sin migración.

**Consecuencias.** Quien ve un problema sin tener un viaje reciente en esa ruta ya no puede votar; el personal sí. Las pantallas siguen mostrando los botones y explican el error al pulsarlos (ocultarlos requeriría saber la ruta de cada reporte en el cliente).

## ADR-192 — La empresa pide cobrar con sus cuentas, y ve lo que se debe con la plataforma

**Contexto.** Cobrar con cuentas propias ([ADR-027](#)) solo lo cambiaba un administrador desde la ficha de la empresa; la pantalla de Cobros decía «pídeselo a VTP» sin dar dónde, ni mostraba lo que se debe. Además, el interruptor de la empresa para apagar un método ([ADR-105](#)) fallaba con «Request validation failed»: la ruta recibía `:method` con un DTO sobre `@Param()`, y el validador global rechaza propiedades desconocidas, así que también llegaba `organizationId`.

**Decisión.** (1) **Solicitud**: tabla `payment_collection_requests` (migración `0122`), una pendiente por empresa (índice único parcial), con nota de 10 a 500 caracteres. `POST/GET/DELETE /organizations/:id/collection-requests` (`finance.view` para ver, `finance.manage` para pedir o cancelar); exige al menos una cuenta de cobro activa. `GET /admin/collection-requests`, `POST …/:id/approve` y `…/reject` (`finance.manage` de plataforma; rechazar pide motivo de 3 a 300 caracteres). Aprobar, en una transacción, vuelve a comprobar la cuenta activa, cambia `organization_policies.payment_collection` a `operator`, anota el cambio en el historial de ajustes y se audita; rechazar y cancelar también. Razones nuevas `COLLECTION_ALREADY_OWN`, `COLLECTION_REQUEST_PENDING`, `COLLECTION_REQUEST_NEEDS_ACCOUNT` y `COLLECTION_REQUEST_DECIDED`. (2) **Cuentas**: `paymentAccountProblem` valida el formato (teléfono de Pago móvil de 11 dígitos que empieza por 04, RIF o cédula, cuenta bancaria de 20 dígitos, dirección USDT alfanumérica, sin saltos de línea) con mensajes en español que nombran el campo; la web lo corre antes de llamar a la API y el formulario muestra ayudas bajo cada campo. Las cuentas se pueden preparar antes de la aprobación. (3) **Deuda**: Cobros muestra por moneda lo que la plataforma le debe a la empresa o la empresa a la plataforma, con enlace a Liquidaciones. (4) Los dos `PUT …/:method` de reglas de pago usan `@Param('method', pipe)`.

**Consecuencias.** No hay aviso por push ni correo a la empresa cuando se responde: lo ve en la pantalla (agregarlo requiere un tipo de aviso nuevo). Volver al cobro por VTP sigue siendo solo del administrador (Política de la empresa), porque hay pagos y reembolsos pendientes que resolver. El formato de las cuentas es una ayuda contra errores de tecleo, no verifica que la cuenta exista.

## ADR-193 — Los teléfonos que abordan pasajeros se registran y los aprueba la empresa

**Contexto.** El abordaje sin señal (ADR-049/185) valida la cuenta, la asignación y la hora, pero no desde qué teléfono se escaneó: una cuenta prestada o un token robado podía sincronizar abordajes (y, con pago a bordo, ingresos) desde cualquier equipo. Exigir una autorización por viaje habría añadido un paso que puede fallar sin señal y no resuelve a los conductores independientes (no tienen empresa que autorice cada salida).

**Decisión.** Cada instalación de la app del conductor genera un id aleatorio guardado en el almacenamiento seguro (`device-id.ts`) y lo envía con la sincronización (`deviceId`, `deviceLabel`). La API registra el teléfono por cuenta (`field_devices`, único por usuario e id, máximo 5): el **primero** queda `trusted` (bajo un candado de PostgreSQL para que dos teléfonos simultáneos no sean ambos el primero), los siguientes `pending`. Un abordaje desde un teléfono `trusted` sigue igual; desde uno `pending`, sin id (app vieja) o más allá del límite se **acepta** pero en la misma transacción queda una incidencia `unknown_device` para revisar; desde uno `revoked` se **rechaza** (`device_revoked`, con incidencia, el boleto sigue libre). La empresa (permiso `members.manage`; para la línea de la plataforma, el personal de VTP) aprueba o revoca en el portal (**Teléfonos**), con auditoría (`field_device.approved/revoked`). Se aplica a quien sincroniza abordajes sin señal; el escaneo en línea no cambia.

**Consecuencias.** Migración 0124 (tabla y dos valores del enum de incidencias). Un teléfono perdido se cambia sin bloquear la operación: el nuevo se acepta con revisión hasta que lo aprueben. El id vive junto al token, así que robar solo el token no basta, pero un teléfono completo robado sigue siendo un teléfono aprobado: se revoca desde el portal. Pruebas: `offline-boarding.e2e-spec.ts`.

## ADR-194 — Cada venta guarda cómo se pagó y a qué tasa del BCV, y los reportes dan un total de referencia

**Contexto.** Los pagos ya congelan monto y tasa (ADR-021), pero el libro (`settlement_entries`) y los reportes solo conocían la moneda de la tarifa: no había un total único cuando se vende en dólares y bolívares, ni se sabía con qué medio se pagó cada venta.

**Decisión.** `settlement_entries.payment_method` guarda cómo se pagó (`pago_movil`, `bank_transfer`, `pix`, `usdt`, `cash` al cobrar a bordo, `trip_pack`) y `settlement_entries.ves_per_usd` y `cash_sales.ves_per_usd` la tasa BCV vigente al registrarse. La tasa la pone un disparador de PostgreSQL (`fill_ves_per_usd`, con `bcv_rate_on(día)` = la última tasa del BCV de ese día o anterior) cuando no viene dada, así vale para toda vía de escritura; una cancelación hereda la tasa y el medio de su venta. La migración rellena el historial con la tasa del día de cada movimiento y el medio del pago confirmado. Los reportes (`/reports/sales` y `/admin/metrics`) conservan las filas por moneda y añaden `reference` (todo valorado en USD y en VES: los dólares tal cual, los bolívares divididos por la tasa congelada, y al revés), `byMethod` (por medio de pago y moneda) y, para el efectivo de conductores, `cash.reference`. Los movimientos sin tasa (no había tasa BCV cargada) se cuentan en `unvalued` y no entran en el total. El CSV incluye las filas por medio y los dos totales.

**Consecuencias.** Migración 0125. Un total de referencia es una estimación a la tasa de cada día, no lo cobrado en esa moneda: los montos por moneda siguen siendo la fuente. Las carreras de taxi y moto no guardan medio de pago (salen como "Sin dato"). Pruebas: `reports.e2e-spec.ts`, `cash-reservations.e2e-spec.ts`. Revisión fiscal: las facturas ya congelan la tasa BCV del día de emisión (ADR-031) y es la que vale para el libro de ventas; puede diferir de la tasa de la venta (se emite después), por eso los totales de referencia de los reportes no se usan como cifras fiscales. La tabla de movimientos de la liquidación (`/settlement/entries`) muestra ahora el medio de pago y la tasa de cada movimiento. Taxi y moto: las carreras pagadas con paquete se guardan como `trip_pack`, y la tasa de cancelación y la comisión de conductores independientes como `cash` (migración 0126 para el historial). Las carreras que el pasajero paga en efectivo al conductor de una línea no pasan por el libro, así que no aparecen en estos reportes; solo dejan comisión cuando el conductor es independiente.

## ADR-195 — La flota se ve de un vistazo: contadores, filtros, detalle por vehículo y papeles en un paso

**Contexto.** La página de Vehículos era una lista larga donde cada unidad mostraba tres bloques (datos, estado del día, documentos con hasta tres formularios por papel). Con 20 unidades no se veía cuáles estaban averiadas ni qué papeles vencían, no había búsqueda, y el historial de estados que la API ya guardaba (ADR-146) no aparecía en ninguna pantalla.

**Decisión.** Sin migración. API: `GET /organizations/:id/vehicles?q=&filter=` (`q` busca en placa, nombre y dueño; `filter` es uno de `available`, `unavailable`, `inactive`, `documents`, `no_policy`), `GET …/vehicles/summary` (contadores: total, disponibles, averiados, en mantenimiento, inactivos, con documentos vencidos y por vencer, sin póliza RCV) y `GET …/vehicles/:vehicleId`. El filtrado se hace en memoria sobre la lista ya cargada: una flota tiene decenas de unidades, así que no hay paginación (si una empresa llegara a cientos, se pagina entonces). La regla «sin póliza» (solo líneas de taxi y moto, vehículo activo) vive en una función del servicio. Web: la lista muestra cuatro contadores que filtran al tocarlos, buscador, filas compactas (placa, nombre, estado «Operativo»/«Averiado»/«Inactivo» y tres chips de documentos en semáforo) y un enlace «Gestionar»; cada vehículo tiene su página con datos, estado del día con **historial** (fecha, días en ese estado, quién y por qué) y documentos con «vence en N días». Cada documento se guarda en un solo paso (número, vencimiento y archivo opcional); si el archivo falla, los datos ya quedaron guardados y se avisa.

**Consecuencias.** Se quitan las acciones `saveVehicleDocument` y `uploadVehicleDocumentFile` de la web (la API no cambia). Marca, modelo, año, archivar, reporte de días fuera de servicio e importación por CSV quedan para un siguiente paso con migración. Pruebas: `fleet.e2e-spec.ts` (filtros, contadores, detalle y aislamiento entre empresas).

## ADR-196 — Las carreras de la plataforma pagadas en efectivo son ventas; las del conductor por su cuenta no

**Contexto.** Una carrera de taxi o moto pedida por la plataforma y pagada en efectivo al conductor no deja fila en el libro (el dinero no pasa por la plataforma; solo deja comisión si el conductor es independiente), así que no salía en los reportes de ventas ni en «Mi ganancia». Aparte, el efectivo que el conductor anota por su cuenta (ADR-033, `cash_sales`) es un registro privado suyo.

**Decisión.** Las carreras `completed`, sin paquete y con tarifa, se cuentan como ventas en los reportes (`rideCash` en `/reports/sales` y en `/admin/metrics`: carreras, pasajeros y monto por moneda y modo, más el total valorado en USD y VES) y su tarifa suma a lo que el conductor ganó con la plataforma en «Mi ganancia» (la comisión que debe ya restaba). `taxi_rides.ves_per_usd` guarda la tasa BCV del día en que se completó (disparador `fill_taxi_ride_rate`, con historial relleno). El libro de liquidaciones no cambia: saldos, pagos y deudas siguen igual. Lo que el conductor anota por su cuenta **no** es una carrera de la plataforma: nunca entra en nivel, reputación ni elegibilidad para financiamiento (ADR-044, 075), que solo miran `taxi_rides` y viajes de la plataforma; sigue solo en su «Mi ganancia» y, para rutas de una empresa, en el bloque de efectivo de sus reportes (ADR-033).

**Consecuencias.** Migración 0127. Las carreras anuladas, expiradas o pagadas con paquete no entran en `rideCash` (las de paquete ya están en el libro). Pruebas: `taxi.e2e-spec.ts`.

## ADR-197 — Ficha del vehículo, archivo, importación por CSV e informe de días sin servicio

**Contexto.** Tras ADR-195 la flota se veía mejor, pero seguía sin poder anotarse marca, modelo, color ni año; una unidad que sale de la flota solo podía quedar «inactiva» y seguía estorbando en la lista; una empresa con 30 unidades tenía que teclearlas una a una; y el historial de estados (ADR-146) no se convertía en una cifra útil («¿cuántos días estuvo parada la unidad 12 este mes?»).

**Decisión.** Migración 0128: `vehicles.brand`, `model`, `color`, `year` (todos opcionales; el año entre 1950 y 2100) y `archived_at`. **Archivar** (`PATCH` con `archived: true`) marca la unidad inactiva y la oculta de la lista y de los contadores (que ahora traen `archived` aparte); se ve con el filtro «Archivados» y se restaura con `archived: false` (queda inactiva hasta que alguien la active). No se borra nada: conserva viajes, documentos y bitácora. **Importar** (`POST …/vehicles/import`, `fleet.manage`, hasta 200 filas): la web lee el CSV (coma, punto y coma o tabulador; primera fila con `placa`, y opcionalmente `nombre`, `marca`, `modelo`, `color`, `año`) y la API crea cada línea por separado con las mismas reglas que el alta individual; las placas repetidas o inválidas se devuelven con su motivo en español y no impiden el resto. **Días sin servicio** (`GET …/vehicles/out-of-service?month=YYYY-MM`, `operations.dispatch`): se calcula en el momento recorriendo `vehicle_availability_log` dentro del mes (hora de Venezuela, UTC−4 fijo; el mes en curso cuenta hasta ahora); el estado al inicio del mes es el último cambio anterior. Devuelve por unidad días averiada, días en mantenimiento y veces que se detuvo; solo aparecen las que se detuvieron.

**Consecuencias.** Sin tablas nuevas: es lo que ya se guardaba, bien explotado. El informe recorre el log del mes cada vez; con decenas de unidades es trivial y no justifica una tabla de resumen. Archivar no impide que una salida ya asignada conserve su unidad (igual que «inactivo»). Pruebas: `out-of-service.spec.ts` (cálculo), `vehicle-csv.test.ts` (lectura del CSV) y `fleet.e2e-spec.ts` (ficha, archivo, importación e informe).

## ADR-198 — El conductor lleva su propio libro de carreras por fuera de la plataforma

**Contexto.** Taxistas, mototaxistas y choferes de bus también trabajan por fuera: pasajeros de la calle, rutas que no venden por VTP. Sin dónde anotarlas, la app no les servía para saber cuánto ganan. Debe valer incluso como si fuera una app local, sin señal y sin que la plataforma lo vea.

**Decisión.** Tabla `driver_own_rides` (taxi, moto, bus u otro; monto y moneda; pasajeros; medio de pago: efectivo, pago móvil, transferencia, Pix, USDT u otro; fecha; nota). Se anotan con `POST /me/own-rides` (idempotente por `clientId`, así se puede reenviar desde la cola sin señal, ADR-051) y se anulan con `DELETE /me/own-rides/:id` (no se borran). Valen la tasa BCV del día de la carrera (disparador `fill_own_ride_rate`). «Mi ganancia» las suma como `own` (también por medio de pago) y entran en «Te quedó». Son **privadas**: nunca entran en reportes de empresa ni de plataforma, ni en nivel, reputación o financiamiento (ADR-044, 075, 196). La eliminación de cuenta las borra.

**Consecuencias.** Migración 0132. La app del conductor tiene el formulario «Anotar una carrera por mi cuenta» en Mi ganancia, con cola sin señal. Pruebas: `driver-tools.e2e-spec.ts`. El portal web del conductor tiene la misma pantalla en `/portal/profit` (Mi ganancia).

**Consecuencias.** Migración 0132. La app del conductor tiene el formulario «Anotar una carrera por mi cuenta» en Mi ganancia, con cola sin señal. Pruebas: `driver-tools.e2e-spec.ts`.

## ADR-199 — Costo por viaje: el conductor decide qué gasto comparte con la empresa

**Contexto.** ADR-076 dejó los gastos del conductor privados. Las empresas piden saber si una salida deja ganancia, pero un conductor no debe ser vigilado: sus gastos son suyos salvo que él lo decida.

**Decisión.** Migración 0133: `driver_expenses.trip_id` (opcional, la salida a la que pertenece el gasto) y `shared_with_organization` (por defecto `false`; una restricción exige salida para poder compartir). El conductor elige la salida de entre las suyas de los últimos 14 días (`GET /me/expenses/trips`) y, gasto por gasto, si la empresa lo ve (`PUT /me/expenses/:id/sharing` lo cambia después). Un gasto sin salida o no compartido sigue siendo solo suyo. La empresa ve `GET /organizations/:id/reports/profitability` (`finance.view`): por salida, lo ganado (líneas de su libro, sin comisión y con reembolsos restados) contra los costos compartidos, con las pérdidas primero. La app del conductor muestra «Lo que te costó cada viaje».

**Consecuencias.** Aviso honesto: el efectivo vendido por el conductor fuera del libro no cuenta en lo ganado, y una salida sin costos compartidos no tiene resultado (no se supone que no tuvo costos). Quedan para la parte 2: kilómetros por ruta, sugerencia de tarifa y resumen semanal de rutas con pérdida. Sin tablas nuevas.

## ADR-200 — Kilómetros por ruta, tarifa sugerida y resumen semanal de rutas con pérdida

**Contexto.** ADR-199 dejó que el conductor comparta sus costos por salida. Con eso la empresa puede preguntarse cuánto cobrar y enterarse sin entrar al portal cuando una ruta pierde dinero.

**Decisión.** Migración 0134: `routes.distance_km` (opcional, lo escribe la empresa; mayor que cero, un decimal), la tabla `profitability_digests` (una fila por empresa y lunes) y el aviso `profitability_weekly` (categoría «dinero»). `GET /organizations/:id/reports/fare-suggestions` (`finance.view`) toma los últimos 90 días: costo compartido por kilómetro de toda la empresa (por moneda, sobre las salidas con costos compartidos de rutas con kilómetros), por los kilómetros de cada ruta, entre los pasajeros que esa ruta suele llevar: la tarifa por pasajero que cubre los costos, sin ganancia, junto a la tarifa de punta a punta de hoy. Sin sugerencia si faltan 3 salidas con costos compartidos, los kilómetros de la ruta o pasajeros en el periodo; el informe dice cuál falta. Cada hora un job revisa la semana anterior (lunes a domingo, hora de Venezuela); por empresa inserta su fila con `on conflict do nothing` y, si lo logró y alguna ruta sumó pérdida con costos compartidos, avisa al dueño y a quien maneja las finanzas (push y correo). Una caída el lunes se recupera el resto de la semana; no corre con `NODE_ENV=test`.

**Consecuencias.** Es una ayuda, nunca cambia tarifas. El costo por kilómetro se queda corto si los conductores comparten solo parte de sus gastos, y no se convierte entre monedas: un costo en una moneda solo da resultado si la salida ganó en esa moneda (o no ganó nada). Una caída entre insertar la fila y avisar pierde ese resumen de la semana (preferible a avisar dos veces).

## ADR-201 — Conexión protegida sin dinero: se avisa y se ofrecen otras salidas

**Contexto.** La búsqueda ofrece viajes con cambio (ADR-141) y cada tramo es una compra aparte: si el primero se retrasa, el pasajero se entera tarde de que perderá el segundo. Se quiso ayudarle sin prometer dinero (sin cobros, reembolsos ni garantía legal).

**Decisión.** Migración 0136: `bookings.connects_from_booking_id` (el tramo anterior, de la misma persona) y `connection_notice_delay` (el último retraso avisado), y el aviso `connection_at_risk` (categoría «reservas»). No hay nada que los clientes tengan que enviar: al crear una reserva, `ConnectionsService.link` busca, dentro de la misma transacción, otra reserva viva (pagada, o retenida sin vencer) de la misma persona cuyo destino sea la parada de salida de esta, que llegue antes de que esta salga y no más de 8 horas antes (`JOURNEY_MAX_WAIT_MINUTES`); si esta es la anterior y la otra ya existía, enlaza la otra a esta. Los cambios caminando entre paradas cercanas no se enlazan (solo la misma parada). Cuando la empresa anuncia un retraso (ADR-142), si la llegada esperada del primer tramo más 10 minutos (`CONNECTION_MARGIN_MINUTES`) pasa de la salida del segundo, un `UPDATE … RETURNING` marca el retraso avisado y manda una sola notificación con la próxima salida alternativa; si la salida vuelve a su hora, se reinicia. `Booking.connection` dice el tramo anterior, la llegada esperada y `atRisk`; `GET /me/bookings/:id/connection-alternatives` da hasta 5 salidas de las mismas paradas con puestos, tarifa y sin aviso de «sin servicio» que salen después de la llegada esperada. La app y la web muestran el aviso y las opciones (la web enlaza a la búsqueda).

**Consecuencias.** Es solo información: no se cobra, no se reembolsa ni se cambia la reserva sola; la advertencia «la conexión no está garantizada» de la búsqueda sigue vigente. Dos reservas seguidas sin intención de conexión (por ejemplo, ida y vuelta el mismo día en la misma parada) también se enlazan y solo producen un aviso si el retraso lo justifica. Cancelar o vencer el primer tramo borra la conexión de la vista; si se borra la reserva enlazada, el enlace queda nulo.

## ADR-202 — Lanchas: capacidad, chalecos y papeles propios antes de zarpar (seguridad fluvial, parte 1)

**Contexto.** El transporte fluvial ([ADR-179](#)) trataba a la lancha como un bus con otro nombre: el despacho la eximía del seguro RCV pero no le pedía nada a cambio, y el vehículo no guardaba cuántos pasajeros puede llevar, así que una lancha de 12 podía asignarse a una salida de 40 puestos. En el agua eso es un riesgo para las personas, no solo un error de datos.

**Decisión.** Migración 0137: `vehicles.passenger_capacity` y `vehicles.life_jackets` (solo lanchas; en otro vehículo la API responde `VEHICLE_BOAT_ONLY`) y dos tipos de documento de vehículo, `boat_registration` («Matrícula de la embarcación») y `boat_navigability` («Certificado de navegabilidad»), con número y vencimiento como los demás. Al asignar una lancha a una salida (`DispatchService.assign`), la función pura `boatSafetyProblem` revisa, en este orden: que la capacidad esté escrita (`VEHICLE_CAPACITY_MISSING`), que los puestos de la salida no la superen (`VEHICLE_CAPACITY_EXCEEDED`), que haya al menos un chaleco por puesto de la salida (`VEHICLE_LIFE_JACKETS_MISSING`), que existan la matrícula y el certificado (`VEHICLE_BOAT_PAPERS_MISSING`) y que ninguno venza antes del día del viaje (`VEHICLE_BOAT_PAPERS_EXPIRED`). Los papeles de carretera (circulación, RCV) no sustituyen a los de la lancha, y los de la lancha no se piden a un bus. El portal muestra para cada vehículo los papeles de su tipo (`documentKindsFor`), pide capacidad y chalecos en la ficha de una lancha y avisa qué le falta. Los avisos de vencimiento de documentos y el verificador de QR de vehículos entienden los tipos nuevos sin más cambios.

**Alternativas descartadas.** Una confirmación del piloto antes de zarpar: obliga a cambiar el «salió» del conductor, que también se marca sin señal y se reenvía después ([ADR-051](#), [ADR-185](#)), y queda para otro PR. Exigir capacidad al crear la lancha: rompería la carga masiva y lo ya creado; se exige al asignarla. Un tope por peso o por clima: no hay dato confiable que mantener.

**Consecuencias.** Los nombres y los vencimientos de los dos papeles son los que la plataforma da por buenos hoy; **hay que confirmar con la autoridad acuática y con un abogado qué exige de verdad para llevar pasajeros** y ajustar `BOAT_REQUIRED_DOCUMENT_KINDS` si hace falta. Que la lancha tenga la capacidad y los chalecos escritos no prueba que existan: el dato lo declara la empresa. Nada cambia mientras el transporte fluvial siga apagado en el admin. Una salida con boletos ya vendidos no se vuelve a revisar si después se baja la capacidad de la lancha: se revisa en cada asignación.

## ADR-204 — Papeles de la empresa o línea al afiliarse, con revisión de la plataforma

**Contexto.** Registrar una organización solo pedía RIF y nombre: la plataforma aprobaba a una línea de buses o de taxis sin ver ningún papel. Los conductores y los vehículos sí tienen documentos revisados ([ADR-161](#)), la empresa que los opera no.

**Decisión.** Migración 0139: tabla `organization_documents` (un archivo por tipo; subir otra vez lo reemplaza y lo devuelve a «en revisión»). Tipos: RIF, acta constitutiva (empresas de autobuses y terminales), permiso de transporte (con vencimiento, todo menos terminales) y cédula del representante legal. La empresa los sube en `/portal/organizations/:id/documents` (permiso `organization.manage`); el revisor los abre (cada apertura queda en la auditoría) y los acepta o rechaza con motivo desde `/admin/organizations/:id/documents`. Con `ORGANIZATION_DOCUMENTS_REQUIRED=true` la aprobación de la organización responde `409 ORGANIZATION_DOCUMENTS_INCOMPLETE` mientras falte alguno por subir, aceptar o renovar. El tipo de archivo se valida por contenido, como en el resto de la plataforma.

**Alternativas descartadas.** Exigirlo siempre: rompe los entornos de desarrollo y las pruebas que aprueban organizaciones sin papeles; por eso es una opción que se enciende en producción. Reutilizar `application_documents`: cuelga de una solicitud de persona, no de una organización.

**Consecuencias.** **Qué papeles exige de verdad cada tipo de línea en Venezuela hay que confirmarlo con un abogado**: la lista es una propuesta. El permiso de transporte vigente avisa a quienes administran la organización (push y correo) 30 días antes y al vencer, con el mismo barrido horario de vencimientos (ADR-042; sin migración); suspender sola a una organización por vencimiento queda para después; el revisor ve la fecha y la aprobación no pasa si el permiso ya venció. Los archivos de una organización borrada quedan en el almacenamiento hasta limpiarlos a mano.

## ADR-203 — Lo propio del río: embarcaderos, reportes fluviales y sin alertas de desvío (seguridad fluvial, parte 2)

**Contexto.** Tras el [ADR-202](#), una lancha ya no sale sin capacidad, chalecos ni papeles propios, pero casi todo lo demás seguía pensado para la carretera: no existía el «embarcadero», los reportes de vía solo hablaban de carreteras y puentes, la matrícula de una embarcación tenía que parecerse a una placa, y la detección de desvíos medía la distancia a la línea recta entre paradas, que en un río que serpentea habría dado alertas falsas en cada viaje.

**Decisión.** Migración 0138: el tipo de parada `dock` («Embarcadero»; `STOP_KINDS`, valor del enum `stop_kind`, texto en es/en/pt-BR y «embarcadero»/«muelle» en la carga masiva). Los destinos públicos (`/catalog/destinations`, el detalle de un destino) cuentan terminales **y** embarcaderos. Cuatro categorías de reporte de vía (`water_low`, `water_rough`, `river_debris`, `dock_closed`: «Río: poca agua», «Río: oleaje fuerte», «Río: troncos o escombros» y «Embarcadero cerrado»); la columna de la categoría es texto, así que no hay migración para ellas, y se aceptan como cualquier otra en las apps, el portal, el admin y el aviso a los pasajeros. `plateProblem(plate, mode)`: la matrícula de una lancha acepta de 3 a 12 letras o cifras, y el campo del portal dice «Placa o matrícula» si la empresa corre lanchas. `LiveMapService` no mide desvíos en rutas `boat` (el mapa en vivo y la posición se guardan igual).

**Alternativas descartadas.** Restringir las categorías fluviales a rutas de lancha (y las de carretera a las demás): el reporte ya nace de una ruta que el pasajero viajó y moderar un reporte raro cuesta menos que mantener la regla. Medir el desvío de una lancha contra el trazado del río: no hay trazado que mantener. Un título de piloto como documento del conductor: la plataforma hoy no exige licencia a los conductores de una empresa de buses (solo a los independientes de taxi y moto), así que no hay a qué parecerse; queda para cuando se decida qué exige la autoridad.

**Consecuencias.** Los textos de las categorías llevan el prefijo «Río:» para que se entiendan en la misma lista que las de carretera; la lista se hace más larga para todos. El formato de matrícula de 3 a 12 es una suposición generosa, no el de la autoridad. Sigue pendiente la confirmación del piloto antes de zarpar.

## ADR-205 — Salidas libres: el independiente toma una salida interurbana con su propio vehículo

**Contexto.** En la línea que la plataforma opera para independientes ([ADR-039](#)), cada salida programada la tenía que asignar el despacho a un conductor con su vehículo; «Voy saliendo» ([ADR-056](#)) solo publica salidas de hoy que el propio conductor inventa. Un independiente no podía tomar una salida ya programada de la ruta Casacoima–Tucupita.

**Decisión.** Sin migración. `GET /me/driving/open` lista las salidas sin conductor, no canceladas ni salidas, de hoy a 2 días (`DRIVER_CLAIM_AHEAD_DAYS`), de las líneas de la plataforma donde el usuario es conductor, con su vehículo propio, activo y disponible del mismo tipo que la ruta. `POST /me/driving/claims` la toma con ese vehículo: reutiliza `assign` (RCV vigente, mapa de asientos, lancha, solapes) y bloquea la fila del viaje, así que si dos piden a la vez gana el primero (`DEPARTURE_ALREADY_TAKEN`; sin vehículo, `NO_VEHICLE_FOR_ROUTE`; ya no libre, `DEPARTURE_NOT_OPEN`). `DELETE /me/driving/claims/:tripId` la devuelve mientras no haya salido. En la app de transporte: tarjeta **Salidas libres** en el inicio cuando hay alguna.

**Alternativas descartadas.** Dejar solo al despacho: no escala con muchos independientes. Tomar salidas de empresas normales: un conductor empleado no se asigna solo.

Tomar una salida cuenta como la confirmación operativa del propio conductor (la salida queda reservable al instante); devolverla quita la asignación y la confirmación.

**Consecuencias.** Si el conductor devuelve una salida con pasajeros ya reservados, la salida queda sin conductor y el despacho debe reasignarla: desde la migración 0144 se avisa (`departure_released`, app de transporte) a dueños, administradores y despachadores de la línea con el número de pasajeros; falta definir si hay penalización por devolver tarde. No hay todavía un tope de salidas por conductor ni prioridad por nivel.

## ADR-206 — Límites por cuenta, por IP y por código contra bots (auditoría de seguridad)

**Contexto.** La auditoría de seguridad de diciembre de 2026 encontró que los límites de peticiones eran solo por IP y en memoria: un bot que rota de IP podía probar contraseñas de un mismo correo sin tope, pedir códigos a muchos destinos distintos, abrir invitados sin freno y adivinar cédulas contra un código de reserva.

**Decisión.** Sin migración ni servicios nuevos: los contadores se leen de `audit_events` (`AuditService.countRecent`, índice `action + createdAt`), que ya registra cada acción. (1) **Contraseña:** `LOGIN_MAX_FAILURES` (10) fallos por correo en `LOGIN_LOCK_MINUTES` (15) y el inicio de sesión responde `RATE_LIMITED` aunque la IP cambie; el correo se cuenta como HMAC (`targetId`), nunca en claro, y un correo desconocido se comporta igual que uno real. (2) **Códigos:** `OTP_MAX_PER_IP_HOUR` (30) por IP, sea cual sea el destino, en pedir código y en olvidé mi contraseña. (3) **Invitados:** `GUEST_MAX_PER_IP_HOUR` (30) por IP. (4) **Buscar reserva:** 10 cédulas falladas en 15 minutos por código y el código espera (`booking.lookup_failed`). (5) `es-toolkit` ≥ 1.53.1 por un aviso alto en `@nestjs/config` (override en `pnpm-workspace.yaml`).

**Alternativas descartadas.** Redis para el límite de peticiones: otro servicio que mantener con una sola instancia. Bloquear la cuenta de forma permanente: permite que un tercero deje fuera al dueño; aquí la espera es corta y se levanta sola. CAPTCHA: costo y fricción para personas con poca alfabetización digital.

**Consecuencias.** Quien se equivoque 10 veces espera 15 minutos aunque cambie de teléfono; alguien que conozca un código de reserva y falle 10 cédulas lo deja en espera 15 minutos para el dueño (aceptado: necesita conocer el código). Si el registro de auditoría falla, ese intento no se cuenta (el registro es de mejor esfuerzo). Con varias instancias de la API estos contadores sí se comparten (están en la base), a diferencia del límite por minuto, que sigue en memoria.

## ADR-207 — Controles del dinero: cuenta de cobro, PIN de encomiendas, referencias y reportes falsos

**Contexto.** La revisión a fondo de pagos y liquidaciones (diciembre de 2026) encontró cinco huecos: la cuenta de cobro de un conductor independiente se cambiaba al instante y el pago semanal salía a ella; el PIN de entrega de una encomienda (4 dígitos) no tenía límite de intentos; una misma referencia bancaria podía respaldar dos pagos a empresas o conductores; un pasajero podía reportar números de operación falsos sin tope diario; y el seguimiento público de encomiendas solo tenía el límite global.

**Decisión.** Sin migración. (1) `PUT /me/payout-account`: si los datos no cambian no hace nada; si cambian, avisa al conductor (aviso de seguridad `safety_alert`, push y correo, en es/en/pt-BR) y el pago semanal automático espera `PAYOUT_ACCOUNT_HOLD_HOURS` (48 h) desde el cambio. (2) Encomiendas: 5 PIN incorrectos por encomienda en 60 minutos la bloquean (`RATE_LIMITED`), contados en `audit_events` (`parcel.pin_failed`); `track/:code` lleva `@AuthThrottle()`. (3) `payoutReferenceUsed`: la referencia de un pago a empresa o conductor (al crearlo o al marcarlo enviado) no puede repetirse entre pagos no anulados del mismo método; anular libera la referencia. (4) Un pasajero con 5 reportes de pago rechazados en 24 horas espera al día siguiente.

**Alternativas descartadas.** Pedir contraseña o código al cambiar la cuenta: muchos conductores entran solo con códigos. Bloquear la encomienda hasta que la empresa la revise: más pantallas para una sola desarrolladora; la espera de una hora basta contra un ataque por fuerza bruta.

**Consecuencias.** Un conductor que cambia su cuenta cobra hasta 48 horas después (se avisa en el mensaje). El pago manual que ya esté creado y pendiente no se retiene. Una persona que conoce la encomienda y falla 5 PIN la deja una hora en espera para quien la entrega. Siguen pendientes: segunda aprobación para pagos grandes y anulaciones, y conciliación diaria.

## ADR-208 — Confirmación operativa de la salida antes de reservar

**Contexto.** Asignar un vehículo y un conductor no significaba que el transportista confirmara el servicio: se podían vender puestos de una salida que nadie había aceptado hacer.

**Decisión.** Migración 0141: `trips.confirmed_at` y `confirmed_by_user_id`. `POST /organizations/:id/dispatch/confirm` confirma una salida con vehículo y conductor asignados (cambiar la asignación quita la confirmación). Con `DEPARTURE_CONFIRMATION_REQUIRED=true` no se puede reservar, registrar una encomienda ni marcar la salida sin esa confirmación (`DEPARTURE_NOT_CONFIRMED`), y la búsqueda muestra el estado operativo de cada salida (`confirmed`, `pending`, `vehicle_unavailable`). Las salidas que publica el propio conductor («Voy saliendo») y las que toma un independiente (ADR-205) nacen confirmadas.

**Alternativas descartadas.** Exigirla siempre: obligaba a todas las líneas a confirmar cada salida a diario, justo cuando una línea nueva con poca gente de oficina puede no hacerlo y venderse cero. Por eso se enciende con `DEPARTURE_CONFIRMATION_REQUIRED` (apagada por defecto); las pruebas de reservas, despacho y encomiendas la encienden.

**Consecuencias.** Antes de encenderla en producción hay que decidir quién confirma cada día en una línea pequeña (por ejemplo, confirmar solas las salidas ya asignadas) y avisarle a la línea.

## ADR-209 — Reparto de la ganancia por socio (dueño de la unidad)

**Contexto.** Una línea interurbana suele ser una cooperativa: las unidades tienen varios dueños (socios) y la directiva reparte lo que entra. La plataforma liquida a la empresa como un todo.

**Decisión.** Migración 0143: `vehicles.partner_name`, texto libre opcional (la ficha del vehículo, API y portal). `GET /organizations/:id/settlement/partners?month=` (permiso `finance.view`) suma el mes por socio y moneda: puestos, pagado, cargo por servicio y lo que gana la empresa, solo de las reservas cuyo dinero es de la organización (no de conductores). Los nombres se agrupan sin distinguir mayúsculas ni espacios de más; las unidades sin socio van juntas. La unidad es la que tiene el viaje ahora.

**Alternativas descartadas.** Cuentas de usuario para cada socio y pagos por socio: exigen identidad, cuenta de cobro y firma de cada uno, y la empresa suele repartir por fuera. Una tabla de socios: más pantallas para un dato que es un nombre.

**Consecuencias.** Es un reporte, no mueve dinero. Si se reasigna un viaje a otra unidad, sus entradas pasan al socio de la nueva. Un pago por socio queda para cuando alguna línea lo pida.

## ADR-210 — Bandeja de avisos dentro de las apps

**Contexto.** Los avisos ya salían por push, correo y Telegram, y la web tenía una campana (ADR-155, 158), pero en las apps un push que se pasaba por alto no se podía volver a ver.

**Decisión.** Las dos apps tienen «Mis avisos»: la lista de la misma bandeja de la web, filtrada por app (`?app=`), con no leídos marcados, «marcar todo como leído», pull to refresh y apertura de la pantalla a la que se refiere cada aviso. El número de no leídos se muestra en la portada y sobre el ícono de la app. Los títulos se escriben por tipo en los tres idiomas, sin datos personales.

**Consecuencias.** Sin migraciones ni tablas nuevas. `/me/notices` acepta `app` y `limit` (máximo 100). Pruebas: `notifications.e2e-spec.ts`.

## ADR-211 — Segunda aprobación de pagos grandes y de toda anulación

**Contexto.** Una sola persona de finanzas podía registrar un pago a una empresa de cualquier monto y anularlo después sin que nadie lo viera (ADR-207 dejó esto pendiente).

**Decisión.** Migración 0145. Un pago (`direction = to_operator`, registrado a mano) de al menos `payout_approval_usd` (100 por defecto) o `payout_approval_ves` nace con `approvals_needed = payout_approvals_required` (1 a 3 personas además de quien lo registra, editable en Liquidaciones con `PUT /admin/payout-approval`, auditado). `POST /admin/payouts/:id/approve` lo aprueba otra persona con `finance.manage`; quien lo registró recibe `PAYOUT_CANNOT_APPROVE_OWN`. Anular ahora es una solicitud (`POST …/void`) que otra persona aprueba (`…/void/approve`) o quien la pidió retira (`…/void/cancel`); con las aprobaciones se anula. El pago cuenta contra el saldo desde que se registra y hasta que se anule, así que una solicitud pendiente no libera saldo. Con menos de 2 personas de finanzas activas, la misma persona puede aprobar (`effectiveApprovals`), se anota `selfApproved` en la auditoría y la pantalla lo avisa. Los pagos semanales automáticos a conductores independientes no pasan por aquí.

**Alternativas descartadas.** Retener el pago hasta aprobarlo: el pago es el registro de una transferencia ya hecha fuera del sistema, no se puede frenar. Una tabla de aprobaciones: dos arreglos de ids en la fila bastan para un tope de 3.

**Consecuencias.** El control solo protege con dos personas de finanzas. El umbral en bolívares es un valor de partida que hay que ajustar a la tasa del día. Sigue pendiente la conciliación diaria.

## ADR-212 — Horas de silencio para los avisos del teléfono

**Contexto.** Los avisos de reservas, taxis o trabajo podían sonar a cualquier hora, y apagar un grupo entero (ADR-158) era demasiado.

**Decisión.** Cada persona puede definir una ventana diaria (hora de Venezuela, puede cruzar la medianoche, por defecto 22:00–06:00 al activarla). Dentro de ella el push de los grupos que se pueden apagar se envía **sin sonido** (`sound: null`, prioridad normal): llega a la bandeja del teléfono y a «Mis avisos», pero no despierta. Los avisos sin grupo (seguridad, estado de la cuenta, cambios legales) suenan siempre. No se difiere ni se pierde nada; el correo no cambia. La ventana es una sola por persona para las dos apps (`notification_quiet_hours`, migración 0146; se borra al eliminar la cuenta).

**Consecuencias.** `GET/PUT/DELETE /me/quiet-hours`. Ajuste en Cuenta → Avisos de las dos apps, en pasos de 30 minutos. Sin sonido no garantiza que Android no vibre: depende del canal de notificación del teléfono.

## ADR-213 — Conciliación diaria de los registros de dinero

**Contexto.** Los pagos, las ganancias de las empresas y los pagos a empresas se escriben en transacciones distintas; si una falla a medias o alguien toca la base, nadie lo notaba hasta que una empresa reclamaba.

**Decisión.** `ReconciliationService` (sin tablas ni migración) revisa tres cosas con consultas de solo lectura: pagos confirmados hace más de una hora sin la ganancia de su reserva (`payment_without_earning`), ganancias cobradas por la plataforma sin un pago confirmado detrás (`earning_without_payment`; se excluyen efectivo y paquetes de viajes) y pagos o anulaciones que llevan más de 2 días esperando su segunda aprobación (`approval_stuck`, ADR-211). `GET /admin/reconciliation` (`finance.manage`) la muestra en Liquidaciones. Un trabajo cada 6 horas (se salta en `NODE_ENV=test`) la corre; si hay diferencias manda un correo a las personas de finanzas de la plataforma (aviso `safety_alert`, que no se puede silenciar) **solo si el conjunto de diferencias es nuevo**: una huella se guarda en la auditoría (`settlement.reconciliation_flagged`) y la misma huella no se repite por 7 días. Un candado de PostgreSQL (`pg_try_advisory_xact_lock`) hace que con varias instancias solo una avise.

**Alternativas descartadas.** Un correo diario «todo bien»: el aviso que siempre llega deja de leerse. Comparar el saldo por empresa contra los pagos: con efectivo cobrado por la empresa el saldo es legítimamente negativo, así que daría falsas alarmas. Una tabla de corridas: la auditoría ya sirve de registro.

**Consecuencias.** Detecta registros que faltan o sobran, no errores de monto. Un pago que llegó tarde y se devolvió (`refund_due`) no tiene ganancia a propósito y no se marca. Si finanzas no corrige una diferencia, el correo se repite cada 7 días.

## ADR-214 — Avisos parecidos agrupados en la bandeja

**Contexto.** Un conductor con varias carreras nuevas o un pasajero con varios cambios seguidos veían una lista larga de avisos casi iguales.

**Decisión.** La bandeja (`GET /me/notices?group=1`, que usan las apps y la campana web) pliega en una sola entrada, con `×N`, los avisos del mismo tipo, con el mismo estado de lectura y a menos de 6 horas del más nuevo del grupo (`groupInboxNotices`). Los avisos sin grupo que se pueda apagar (seguridad, estado de cuenta…) nunca se pliegan. Cada entrada trae `count` e `ids`; abrirla marca todos como leídos (`POST /me/notices/read` con `{ ids }`, hasta 100; sin `ids` marca todos). El contador de no leídos sigue contando avisos, no entradas.

**Consecuencias.** Sin migraciones. El push no se agrupa: cada aviso sigue llegando al teléfono (con las horas de silencio, ADR-212, para no molestar). Sin `group=1` la API devuelve la lista completa, como antes.

## ADR-215 — Avisos al cambiar dónde se cobra y límite a las tasas manuales

**Contexto.** La revisión de dinero de ADR-213 encontró que cambiar las cuentas donde cobra la plataforma o una empresa quedaba en el historial pero no avisaba a nadie, que la tasa BRL (PIX) que fija a mano la empresa no tenía ningún tope, y que el cobro de comisiones a conductores heredaba la segunda aprobación de ADR-211 sin necesitarla.

**Decisión.** Sin migración. Guardar o quitar una cuenta de cobro, y guardar las tasas de cambio (de una empresa o de la plataforma), avisa por correo y notificación a las demás personas de finanzas de la plataforma y, si es de una empresa, a sus dueños y personas con `finance.manage`, nunca a quien hizo el cambio (aviso `safety_alert`, que no se puede silenciar). Una tasa a mano no puede moverse más de `RATE_MAX_CHANGE_PERCENT` (50 %) respecto a la guardada en un mismo guardado (`RATE_CHANGE_TOO_BIG`): atrapa un dígito mal escrito; un cambio real se hace en dos pasos, cada uno auditado y avisado. Los cobros de comisiones a conductores (`from_operator`) ya no piden segunda aprobación: es dinero que entra y finanzas lo verifica contra el banco.

**Alternativas descartadas.** Retener el cambio de cuenta como con la cuenta de conductores (ADR-207): aquí cobra la empresa y frenar cobros reales de pasajeros costaría más que avisar. Rango fijo para el BRL: la moneda se mueve y habría que mantenerlo.

**Consecuencias.** El aviso llega después del cambio: avisa, no impide. Los textos del aviso nombran la configuración en español. Sigue sin resolverse el cierre de meses fiscales (emitir con fecha pasada) ni la segunda persona para anular facturas emitidas o borrar compras.

## ADR-216 — Estado de entrega de los avisos para soporte

**Contexto.** El registro de envíos (`notifications`) y la cola de reintentos (`notification_outbox`, ADR-155) existían, pero solo se podían ver con SQL; soporte no podía responder «¿por qué no me llegó?».

**Decisión.** `GET /admin/notification-delivery` (permiso `accounts.block`: soporte y administración) devuelve el resumen de las últimas 24 h (enviados/fallidos), los avisos esperando reintento o que se rindieron (tipo, cuántas personas, intentos, último error) y el registro filtrable por estado, canal, tipo y persona, con el correo de la persona. `POST /admin/notification-delivery/:id/retry` devuelve a la cola un aviso que se rindió. Pantalla «Entrega de avisos» en Personas y empresas. No se guarda ni se muestra el texto de los avisos.

**Consecuencias.** Sin migraciones. El reintento manual reinicia los intentos y lo toma el siguiente barrido; si el canal sigue caído volverá a rendirse. Los avisos que se rindieron se borran a los 30 días, como antes.

## ADR-217 — Producción lista: solo faltan las credenciales de terceros

**Contexto.** El Compose de producción era una referencia: había que escribir a mano cuatro archivos
de entorno con secretos, el despliegue no comprobaba nada antes de actuar, no había forma ordenada de
volver atrás y la CI no levantaba el stack real. Además, si se activaba Redis y este caía, cada
petición daba 500.

**Decisión.**

- `init-env.sh` genera los cuatro archivos de entorno con todos los secretos del servidor (clave de
  sesión, contraseñas de la base) al azar y nunca sobrescribe; lo único que queda por escribir son
  las credenciales que solo emiten terceros (SMTP, Expo, WhatsApp, Telegram), en bloques marcados.
- `deploy.sh` comprueba antes de tocar nada (permisos, contraseñas coherentes, disco, memoria, DNS,
  puertos y `check-env` con la imagen nueva), hace copia de seguridad si ya hay datos, migra,
  actualiza, verifica por HTTPS y vuelve solo a las imágenes anteriores si falla. `rollback.sh` lo
  hace a mano. Las migraciones siguen siendo compatibles hacia atrás, por eso no se deshacen.
- `compose.yml`: red de datos interna (sin internet), contenedores propios sin privilegios y de solo
  lectura, límites de memoria, healthchecks de _readiness_, PostgreSQL dimensionado para 4 GB con
  registro de consultas lentas, Redis como perfil opcional. Caddy muestra un mensaje de
  mantenimiento y reintenta mientras un servicio se reinicia.
- API: `DATABASE_STATEMENT_TIMEOUT_MS` (30 s) y cierre de transacciones inactivas a 60 s, tiempos de
  espera de SMTP, _keep-alive_ de Node por encima del de Caddy, y el limitador de peticiones con Redis
  degrada a memoria (por instancia) si Redis no responde, en vez de fallar cada petición.
- La CI levanta base, migración, API y web con el Compose de producción, comprueba que la web no llega
  a la base de datos, valida el Caddyfile y pasa `shellcheck` a los scripts.

**Consecuencias.** Se mantiene **una sola instancia** de la API: más de una exige Redis y
almacenamiento compartido de documentos (hoy solo `local`). Un solo VPS sigue siendo un punto único de
falla, con pérdida máxima de 24 h; ver `docs/deployment/resilience.md` para lo que falta medir y las
decisiones (Cloudflare, réplica, entorno de pruebas) que quedan al dueño.

## ADR-218 — Alerta al operador cuando un aviso se rinde

**Contexto.** Un aviso que agota sus reintentos (ADR-155) quedaba en la cola como «rendido» y solo se veía si alguien abría «Entrega de avisos» (ADR-216); un correo o un push caído podía pasar días sin que nadie lo notara.

**Decisión.** Al pasar un aviso a «rendido», el servicio avisa por el mismo canal de alertas de errores (`reportJobFailure('notifications-dead', …)`, correo a `ALERT_EMAIL`, con su límite de repetición y de cantidad por hora) con el tipo de aviso, los intentos y el último error. No lleva nombres ni direcciones de las personas. La persona no pierde el aviso: ya está en «Mis avisos» desde que se encoló, aunque el push o el correo hayan fallado.

**Consecuencias.** Sin migraciones. Sin `ALERT_EMAIL` o sin correo activo no hay alerta (como los demás avisos del operador). Un reintento manual que vuelve a rendirse alerta otra vez.

## ADR-219 — Conservación de los documentos de las organizaciones para auditoría

**Contexto.** Los documentos que una organización entrega al afiliarse (RIF, acta, permiso, cédula del representante legal; ADR-204) no tenían plazo: los de una organización rechazada quedaban para siempre en el almacenamiento, con datos personales del representante. Pero tampoco conviene borrarlo todo: hay que poder probar qué se entregó y qué se decidió.

**Decisión.** Migración 0147: `organization_documents.erased_at`. Mientras la organización exista (en revisión, activa o suspendida) los archivos se conservan: son la base de la afiliación. Si fue **rechazada**, `RetentionService` borra los archivos a los 5 años de la decisión (`RETENTION.rejectedOrganizationYears`, el mismo plazo que los expedientes KYC rechazados) y marca `erased_at`; **el registro queda para siempre** (tipo, nombre, tamaño, huella SHA-256, estado, motivo y quién revisó), que prueba qué se entregó sin guardar el contenido. Un archivo borrado responde 404 y las pantallas lo dicen. Al subir una copia nueva se registra su huella y nombre en la auditoría (`organization.document_uploaded`, 2 años), porque la copia anterior se borra al reemplazarla. La tabla de `conservacion-y-borrado.md` lleva la nueva fila.

**Alternativas descartadas.** Guardar cada versión reemplazada: duplica datos personales sin que nadie los pida. Borrar el registro con el archivo: se pierde la prueba. Un plazo distinto del KYC: dos plazos para el mismo tipo de expediente.

**Consecuencias.** Las organizaciones no se borran por la API; si alguna vez se borra una fila de `organizations` (cascada), sus archivos quedan huérfanos en el almacenamiento: borrarlos antes. El plazo de 5 años lo debe confirmar un abogado, como el resto de la política (`docs/legal`). La sección de la política no cambia obligaciones de los usuarios, así que no se subió la versión de los textos.

## ADR-221 — Despacho de taxis: tablero propio que se refresca solo y formularios accesibles

**Contexto.** La página de taxis del portal recargaba entera cada 10 s (`router.refresh()`), el tablero escribía en la base al leerse (`expireTaxiRequests`) y los formularios no avisaban a lectores de pantalla qué campo fallaba.

**Decisión.** (1) El tablero se lee por `GET /portal/organizations/:id/taxi/board` (JSON, sin caché) y solo él se refresca cada 10 s, con pausa (WCAG 2.2.2), «actualizado hace X s», anuncio `aria-live` de solicitudes nuevas y su conteo en el título de la pestaña. (2) `dispatchBoard` vence solicitudes como máximo cada 20 s por instancia y oculta con `expiresAt > now` las ya vencidas. (3) Las tarifas por tramo se editan con filas que se agregan y quitan (`fieldset` por tramo); la acción lee las filas por índice, no contiguo. (4) `ActionForm` marca `aria-invalid`/`aria-describedby` y enfoca el primer campo con error del API (`fieldErrors`).

**Consecuencias.** Sin migración ni cambio de contrato del API. Las demás pantallas con `ActionForm` ganan el marcado de campos inválidos.

## ADR-220 — Pagar los puestos vacíos para salir ya o viajar solo (API)

**Contexto.** En el por puesto el carro sale cuando se llena; quien tiene prisa paga los asientos que faltan por fuera, sin que la plataforma lo vea ni lo cobre. El diseño y las decisiones del dueño están en `docs/architecture/empty-seats.md`.

**Decisión.** Migración 0149. Una reserva puede pedir `buyEmptySeats: true`: además de sus puestos paga **todos los puestos libres del tramo**, que quedan como filas de `booking_passengers` con `kind = 'empty'` (sin nombre real, sin PIN, sin boleto ni aviso) y `bookings.empty_seats`. Reglas:

- Solo en horarios con `route_schedules.allow_empty_seats` (la línea de la plataforma, `operated_by_platform`; salida única, vehículo de hasta 8 puestos; lo exige la API y un `check`). El precio de cada puesto vacío es el porcentaje del horario (`empty_seats_percent`, 50–100) o el de la plataforma (`platform_settings.empty_seats_percent`, 100 por defecto; `GET/PUT /admin/empty-seats`, `finance.manage`).
- Se cuenta **dentro de la transacción**, con la salida bloqueada y los apartados vencidos liberados: así el precio y los puestos son los de ese instante. Si el comprador mandó `expectedEmptyFares` y no coincide, `409 RELOAD_AND_RETRY` (no se cobra algo distinto de lo que vio). `GET /trips/availability` trae `emptySeatsOffer` (`seats`, `each`, `fares`, `percent`).
- Siempre pago en línea: no admite pagar al abordar (`EMPTY_SEATS_NEED_PAYMENT`) ni paquete de viajes. El apartado dura 5 minutos (`EMPTY_SEATS_HOLD_MINUTES`) y cada persona tiene a lo sumo uno sin pagar (`EMPTY_SEATS_HOLD_PENDING`). Si ya no queda ningún puesto, `EMPTY_SEATS_NONE_LEFT`; si el horario no lo permite, `EMPTY_SEATS_NOT_ALLOWED`.
- El cargo por servicio (ADR-029) se calcula sobre el total de pasajes, vacíos incluidos. La cancelación sigue la política normal de la reserva entera y la liberación de puestos es la de siempre (`active = false`); si la empresa cancela la salida, reembolso total (ADR-055).
- Los puestos vacíos **cuentan** para ocupación, reportes, liquidación y «sale cuando se llena» (ADR-132), y **no** son personas: se filtran con `kind = 'person'` en boletos (validar, lista sin señal), lista del conductor y manifiesto, avisos de llegada/salida, resumen del conductor, cierre de viaje, compartir reserva y factura (comprador). Mover pasajeros a otra salida omite estas reservas (`empty_seats`).

**Alternativas descartadas.** Un contador `empty_seats` sin filas: el choque de asientos (`booking_passengers_active_seat_excl`) ya garantiza que nadie más los compre. Cobrar al abordar al conductor: sin garantía de pago. Descuento por «todo el carro»: se decide con datos reales.

**Consecuencias.** La web, las apps y el portal (alta del horario, interruptor de «Salir ya») van en los siguientes PR; hasta entonces nada en la web ofrece esto y el interruptor por API está apagado por defecto. Un abuso (apartar y no pagar) lo frena el apartado de 5 minutos y el tope de uno por persona; el aviso de varios vencidos por día queda para cuando haya datos.

## ADR-222: Señales para el revisor del KYC, y fotos de documentos más livianas

**Contexto.** El revisor decidía solo con lo que veía en cada archivo. Hay trampas que un humano no ve fácil: la misma foto subida como cédula y como licencia, el mismo archivo en la solicitud de otra persona, un documento que vence en semanas, una cuenta sin contacto verificado. Y en el teléfono, una foto de 12 megapíxeles pesa unos 5 MB: con poca señal (Casacoima) la subida falla o tarda.

**Decisión.** `GET /admin/applications/:id` (solo el detalle del revisor) devuelve `reviewSignals`: `file_reused_in_application`, `file_seen_in_other_application` (misma huella SHA-256 en otra persona), `document_expires_soon` (menos de 90 días), `previous_rejections` y `contact_unverified`. Son **avisos, no vetos**: nada se bloquea ni se aprueba solo; el revisor los ve arriba del formulario y decide. El solicitante siempre recibe la lista vacía, para no enseñarle cómo evadirlas ni mostrar que su archivo está en otra solicitud. La app del conductor ahora puede **tomar la foto con la cámara** y reduce las fotos a 1800 px de lado largo en JPEG antes de subirlas; el formulario valida cédula, mayoría de edad y placa al escribir con las mismas reglas del servidor (`normalizeDocumentNumber`, `ageOn`, ahora en `@vtp/shared-types`), y la pantalla de la solicitud muestra el avance (datos, documentos, envío).

**Alternativas descartadas.** Bloquear al subir el mismo archivo dos veces: hay quien escanea una hoja con dos documentos, y un bloqueo sin salida frena a gente honesta. Una puntuación de riesgo: opaca y difícil de explicar a quien se rechaza. Reconocimiento de imagen o de texto (OCR) del documento: requiere un proveedor externo y datos personales fuera de la plataforma; sigue pendiente la verificación de identidad con prueba de vida.

**Consecuencias.** La huella solo detecta archivos idénticos: una foto vuelta a tomar no coincide. Al reducir la foto en el teléfono, su huella cambia respecto al original, lo que no afecta la comparación entre solicitudes subidas desde la app (todas se reducen igual). Las señales se calculan al abrir el detalle, no se guardan.

## ADR-223 — Puestos vacíos pagados: conductor y app del pasajero

**Contexto.** Faltaba que el conductor supiera que el carro es de un solo pasajero, y que la app (no solo la web) pudiera comprarlo.

**Decisión.** `TripManifest` y `DriverManifest` traen `emptySeatsPaid` (puestos vacíos de reservas **confirmadas**; las apartadas no cuentan). La app del conductor y la página del viaje en el portal muestran un aviso «Un pasajero pagó los N puestos vacíos: puede salir ya»; la lista de recogida sigue siendo solo de personas. En la app del pasajero (`passengers`), un selector «Solo mi puesto / Pagar también N vacío(s)» aparece cuando la oferta trae puestos libres, nunca con paquete de viajes, y envía `expectedEmptyFares`.

**Consecuencias.** Sin migraciones ni cambios de contrato para las apps que no se actualicen. Las apps necesitan una versión nueva (EAS) para ofrecerlo; hasta entonces solo la web.

## ADR-224 — Puestos vacíos pagados: web, administración y portal

**Contexto.** El ADR-220 dejó la API lista y apagada; faltaba que alguien pudiera usarla.

**Decisión.** En la compra web (`/reservar`) aparece «Salir ya o viajar solo» cuando `emptySeatsOffer` trae puestos libres y la persona ya eligió el suyo: el resumen suma «N × puesto vacío» y se envía `expectedEmptyFares` (los puestos que quedan tras los suyos × `each`); si no coincide con lo que cuenta la API, `RELOAD_AND_RETRY` (texto ya traducido). En el portal, los horarios de la línea de la plataforma (salida única, hasta 8 puestos) tienen el alta y la edición «Puestos vacíos» con su porcentaje; en Liquidaciones (admin) el porcentaje por defecto. Textos de la compra en es/en/pt-BR.

**Consecuencias.** Las apps móviles aún no ofrecen la compra (siguen sin verla: la oferta es opcional y la API no cambia para ellas). La guía del pasajero, de empresas y de administración lo explican.

## ADR-225: Verificación progresiva del pasajero

**Contexto.** El pasajero no sube documentos para comprar un boleto, y no debe: sería fricción y datos personales de más (se descartó un KYC completo). Pero reservar para pagar en efectivo al abordar (ADR-077) le cuesta al operador un puesto vacío si la persona no aparece, y hasta ahora cualquier cuenta nueva con correo podía reservar igual que una con años de viajes.

**Decisión.** La confianza se gana usando el servicio, sin trámites. Un nivel calculado, no guardado (`passengerTrustTier` en `@vtp/shared-types`): `new` (ningún viaje abordado), `regular` (al menos uno) y `trusted` (5 o más y ningún no-show de reserva en efectivo en 90 días). Reglas de la reserva en efectivo por nivel (`cashRules`): `new` necesita un **teléfono verificado** (el conductor debe poder avisarle) y reserva hasta **2 puestos** por vez; `regular` sin esos topes; `trusted` puede tener **3** reservas abiertas a la vez en vez de 2. Se mantienen los topes de ADR-077 (2 horas antes, 2 no-shows en 90 días bloquean). Un viaje cuenta como abordado si alguna persona de la reserva fue validada. `GET /me/cash-reservation` devuelve el nivel, lo que falta (`blockedBy`) y los topes, y las apps lo explican antes de que la persona toque el botón. El teléfono se verifica cuando hace falta con un código por WhatsApp (`VerifyPhone` en `@vtp/mobile-core`, mismas rutas `/me/contact-verification`), no al registrarse; también está en «Mi cuenta». Nuevas razones: `CASH_NEEDS_VERIFIED_PHONE` y `CASH_RESERVATION_TOO_MANY_SEATS`.

**Alternativas descartadas.** Pedir cédula y foto al pasajero: fricción y riesgo de privacidad desproporcionados para un boleto. Exigir teléfono verificado a todos para siempre: frena a quien ya demostró que aborda. Guardar un puntaje: se calcula de los viajes reales, así no se desincroniza ni hay que explicarlo.

**Consecuencias.** Las cuentas que ya tenían reservas en efectivo abordadas pasan a `regular` sin hacer nada; las nuevas sin teléfono verán el aviso en la app. La web pública aún no ofrece reservar en efectivo, así que el cambio solo se ve en la app de pasajeros. Otras acciones de riesgo (encomiendas, reembolsos grandes) pueden usar el mismo nivel después. Un teléfono verificado no prueba identidad: prueba que alguien lo controla.

## ADR-258 — El nombre de la cuenta no lo cambia el usuario

**Contexto.** El nombre y el apellido salen en boletos, facturas y manifiestos; dejar que cualquiera los cambie cuando quiera rompe esa trazabilidad (y la verificación de identidad, ADR-225).

**Decisión.** `PATCH /me` solo escribe el nombre mientras esté vacío (cuentas creadas con un código, sin nombre); si ya hay uno y es distinto responde 409 con la razón `NAME_LOCKED` (textos es/en/pt-BR). Enviar el mismo nombre es inofensivo. Mi cuenta (web) muestra el nombre fijo con la indicación de escribir a soporte; soporte lo corrige con `PATCH /admin/accounts/:id` (`staff.manage`), que ya existía y deja auditoría. Las apps móviles no editaban el nombre.

**Consecuencias.** Sin migración. Los nombres que corrige soporte quedan en la auditoría de la cuenta.

## ADR-226: Tarifas por tramo con control de versión

**Contexto.** Guardar las tarifas por tramo de una línea (`PUT /organizations/:id/taxi/stretch-fares`) las reemplaza todas. Con dos personas editando a la vez, la última en guardar borraba sin aviso el trabajo de la otra.

**Decisión.** Control de concurrencia optimista sin columna nueva. `onDemandFaresVersion` (`@vtp/shared-types`) calcula una huella corta de las tarifas (paradas en orden de almacenamiento, vehículo, monto y moneda; no depende del orden de la lista). La página la calcula de lo que muestra y la manda como `expectedVersion`; la API la recalcula de lo guardado, dentro de la transacción y con la fila de la organización bloqueada (`FOR UPDATE`), y si difiere responde **409 `FARES_CHANGED`** sin tocar nada. El formulario (`FareRows`) congela la versión al mostrarse y se vuelve a montar tras cada guardado; si hay conflicto no se refresca sola, para que la persona no sobrescriba al recargar sin querer. Sin `expectedVersion` no se verifica (otros clientes, pruebas). Es una huella para detectar cambios, no un token de seguridad.

**Alternativas descartadas.** Columna `version` o `updatedAt` en la organización: una migración y un campo más que mantener por algo que se deduce de las propias filas. Fusionar los cambios de las dos personas: ambigua (¿quién borró un tramo, y quién lo cambió?); avisar y recargar es más simple y seguro.

**Consecuencias.** La segunda persona ve «Otra persona cambió las tarifas mientras las editabas. Recarga la página…» (es/en/pt-BR) y rehace sus cambios. Dos tramos idénticos guardados por dos personas no chocan (misma huella).

## ADR-227: La tasa del real (PIX) se trae sola del Banco Central do Brasil

**Contexto.** Los bolívares ya usan la tasa oficial del BCV, buscada sola (ADR-048); los reales (PIX) seguían escribiéndose a mano, por cada empresa y por la plataforma (con tope de salto, ADR-215), y una tasa vieja hace perder dinero.

**Decisión.** Una tasa oficial del real para toda la plataforma, traída por un job hermano del del BCV, más simple: cada `BCV_RATE_SYNC_HOURS` (sin variable nueva) pide el **PTAX del Banco Central do Brasil** (`CotacaoDolarPeriodo` de la última semana, la **cotización de venta** más reciente: lo que paga quien compra dólares) y, si falla, **Frankfurter** (`/v1/latest?base=USD&symbols=BRL`, referencia del Banco Central Europeo). Se guarda por día en `brl_rates` con su fuente. Un salto de más de 15 % frente a la anterior se rechaza (probable dato malo); una ejecución sin respuesta se reintenta a los 15 minutos y avisa a la segunda; quien pide la tasa y la ve vieja dispara una búsqueda limitada a una cada 10 minutos. Pública en `GET /exchange-rates/official-brl`; el personal (`finance.manage`) la ve y la actualiza ya en Facturación. Los pagos usan la oficial mientras tenga a lo sumo 5 días (el PTAX no se publica en fines de semana ni feriados); si no, la escrita a mano; sin ninguna, PIX no se ofrece.

**Alternativas descartadas.** Quitar ya la tasa en reales escrita a mano: se deja como respaldo hasta ver el job funcionar en producción (después puede retirarse con un PR corto). Reutilizar `bcv_rates`: mezclaría monedas y fuentes con otras reglas (tasa escrita, fecha valor, facturación). Un servicio con clave o de pago: no hace falta.

**Consecuencias.** El servidor debe poder salir a `olinda.bcb.gov.br` y `api.frankfurter.dev`. **Las formas de las respuestas de PTAX y Frankfurter están escritas de la documentación y de la experiencia, sin haberlas visto en vivo** (la sesión de desarrollo no alcanzaba esos hosts): al desplegar, pulsa **Actualizar la tasa del real (PIX)** en Facturación; si falla, el mensaje dice por qué y PIX sigue con la tasa escrita a mano. Las pruebas usan respuestas de ejemplo.

## ADR-228: Control de abuso: apartar sin pagar, invitados que cobran invitaciones y señales para el personal

**Contexto.** Ya había frenos sueltos: 3 reservas sin pagar a la vez, tope de invitados por IP (ADR-034), aviso de muchos invitados (ADR-082), espera tras pagos rechazados (ADR-207) y tope de reservas en efectivo sin abordar (ADR-077, ADR-225). Quedaban dos huecos: quien aparta puestos, los deja vencer y vuelve a apartar sin parar (nadie más puede comprar esos puestos mientras dura el apartado), y los invitados, que no cuestan nada, podían aplicar códigos de invitación y cobrar la exoneración de comisión (ADR-113). Y el personal no tenía dónde ver quién hace esto.

**Decisión.** (1) **Enfriamiento al apartar**: con 6 reservas sin pagar vencidas en las últimas 24 horas (4 para un invitado, que es gratis de crear) no se puede apartar más puestos hasta que algunas salgan de esa ventana (`HOLD_COOLDOWN`, 409, con su texto en es/en/pt-BR); pagar con un paquete de viajes sigue permitido y cada rechazo queda en la auditoría (`booking.hold_cooldown`). Cancelar a tiempo no cuenta. (2) **Los invitados no usan invitaciones**: aplicar un código y ver el propio exigen cuenta registrada (`ACCOUNT_REQUIRED`). (3) **Señales para el personal**: `GET /admin/accounts/abuse` (permiso `accounts.block`) lista las cuentas con apartados vencidos sobre el límite, 2 o más reservas en efectivo sin abordar en 90 días, o 3 o más pagos rechazados en 7 días; la pantalla Usuarios las muestra junto al aviso de invitados, con enlace a la cuenta para ver el detalle o bloquearla. Los umbrales viven en `@vtp/shared-types` y el cálculo es una función pura con pruebas (`abuse-signals.ts`).

**Alternativas descartadas.** Bloquear cuentas automáticamente: una red móvil compartida o una persona con mala conexión pueden parecer abusivas, y bloquear es una decisión humana con motivo (ADR-078); la plataforma solo frena el apartar y avisa. Contar también las reservas canceladas: castigaría a quien se arrepiente a tiempo. Un puntaje único de riesgo: se explica peor que tres señales concretas.

**Consecuencias.** Un usuario honesto al que se le vencen 6 reservas en un día (por ejemplo, pagos que no completa) queda sin apartar unas horas y puede pagar al reservar; el texto se lo dice. Un abusador con muchas cuentas registradas lo esquiva con más cuentas, pero cada una necesita contacto verificado y pasa por los topes de efectivo; las ráfagas de invitados siguen visibles. Las señales no se guardan: se calculan al abrir la pantalla.

## ADR-229: Los métodos de pago se muestran antes de apartar los puestos

**Contexto.** Los métodos de pago se calculaban solo en el paso de pago, con la reserva ya apartada. Si la línea cobra con sus propias cuentas y no tiene ninguna activa, o los bolívares se quedan sin tasa, el pasajero elegía salida, escribía sus datos y apartaba los puestos para descubrir al final que no había con qué pagar; perdía el apartado sin saber por qué, y nadie del personal se enteraba.

**Decisión.** `GET /payments/available-methods?organizationId=&currency=` (pública) devuelve los métodos en línea que un comprador de esa línea puede usar ahora, con **los mismos filtros** que el paso de pago (`PaymentsService.availableMethods`): quién cobra, cuenta activa, bloqueos de la plataforma y de la empresa (ADR-103) y una tasa para convertir. La web la pregunta al abrir el resumen: si no hay ningún método, avisa en rojo y no deja reservar («elige otra salida o escríbele a la línea»); si hay, dice «Podrás pagar con: …». Si la pregunta falla no se bloquea nada (el paso de pago sigue validando). La pantalla de pago sin métodos ahora dice qué hacer. Para el personal, `GET /admin/payment-collection-gaps` (`finance.manage`) lista las empresas que cobran con sus cuentas sin ninguna activa y avisa si la plataforma misma no tiene cuenta; se muestra en rojo en Pagos. El efectivo al abordar (ADR-077) no depende de esto.

**Alternativas descartadas.** Validar al crear la reserva (rechazaría desde las apps, que pueden reservar en efectivo, y devuelve el problema al último paso igual). Un aviso por correo al personal: otra alerta que mantener; la página de Pagos ya es donde se arregla.

**Consecuencias.** Una llamada más al abrir el resumen. La app del pasajero aún no muestra el aviso (necesita una versión nueva por EAS); sigue ofreciendo efectivo. Si en la web no se puede reservar por falta de métodos, la línea sigue vendiéndose en taquilla y en las apps.

## ADR-255 — Historial de cambios de una salida en Despacho

**Contexto.** Quien despacha no veía quién asignó, confirmó, retrasó o canceló una salida; solo estaba en la auditoría del servidor.

**Decisión.** `GET /organizations/:id/dispatch/history?tripId=` (permiso `operations.dispatch`) devuelve los últimos 30 eventos de auditoría `trip.*` de esa salida (asignó, confirmó, retraso, movió pasajeros, canceló, el conductor la tomó o soltó), con quién lo hizo y, en las asignaciones, vehículo y conductor. Solo de salidas de la organización (404 si no). La pantalla lo carga al abrir «Historial de cambios» (ruta JSON `dispatch/history`), no con cada refresco. Sin migración: reutiliza `audit_events`. Además, `ActionForm` abre el `<details>` que contiene a un formulario cuando este falla.

**Consecuencias.** La consulta usa `target_id` sin índice propio; con 30 filas por salida y una salida a la vez es barata, pero si la auditoría crece mucho conviene un índice `(target_type, target_id)`.
**Consecuencias.** Una llamada más al abrir el resumen. La app del pasajero muestra el mismo dato en la pantalla del viaje (`PaymentMethodsNotice`), pero solo **informa**: no bloquea, porque la app puede reservar para pagar en efectivo al abordar. Llega con la próxima versión por EAS; las versiones anteriores siguen como estaban. Si en la web no se puede reservar por falta de métodos, la línea sigue vendiéndose en taquilla y en las apps.

## ADR-230: «¿Todo bien?»: aviso de seguridad cuando un viaje a pedido se alarga

**Contexto.** En un viaje de taxi o moto el pasajero tiene compartir el viaje y el botón de Emergencia (ADR-043), pero solo sirven si la persona puede usarlos. Si no puede (teléfono sin batería, sin señal, una situación que no le permite tocar la pantalla), nadie en VTP se entera hasta que el viaje se cierra solo a las 6 horas (`RIDE_ABANDONED_HOURS`).

**Decisión.** Un viaje pedido desde la app que lleva **2 horas a bordo** (`RIDE_CHECKIN_AFTER_MINUTES`) le pregunta una sola vez al pasajero «¿Todo bien?» (aviso `ride_checkin`, siempre se entrega, como los de seguridad), y la pantalla del viaje muestra **Estoy bien** (`POST /me/taxi-rides/:id/checkin`, campo `checkinDue`). Si pasan **15 minutos** (`RIDE_CHECKIN_GRACE_MINUTES`) sin respuesta, la plataforma crea una alerta como si el pasajero hubiera tocado Emergencia, marcada **automática**, con la última ubicación del conductor, y avisa por push y correo a quienes tienen `safety.manage`; queda en la auditoría (`taxi.checkin_unanswered`). Un trabajo periódico (`sweepCheckins`, junto con los de las solicitudes vencidas) lo hace una sola vez por viaje; si el pasajero ya tocó Emergencia, esa alerta vale y no se duplica. La pantalla Emergencias del portal muestra «El pasajero no respondió ¿Todo bien?» con la etiqueta Automática. Migración 0151.

**Alternativas descartadas.** Preguntar a los 30 o 60 minutos: los viajes interurbanos de la zona pueden durar más de una hora, y una pregunta falsa a cada viaje normal enseña a ignorarla. Alertar directamente sin preguntar: demasiadas falsas alarmas (un conductor que olvidó cerrar el viaje). Aplicarlo a los pedidos por WhatsApp o por el personal: no hay app en la que responder. Detectar desvíos de ruta con el GPS del conductor: queda para después, necesita una ruta esperada que los viajes a pedido no tienen.

**Consecuencias.** Un viaje largo pero normal pide una respuesta de un toque; si el pasajero tiene el teléfono apagado el equipo recibe una alerta que quizá era falsa, y por eso el texto pide llamar antes de actuar. Los viajes por WhatsApp no tienen esta red de seguridad. El umbral de 2 horas es una decisión de producto que conviene revisar con los viajes reales de Casacoima.

## ADR-231: Elegir asientos y reservar bloquean el viaje en el mismo orden

**Contexto.** Un 500 intermitente aparecía en CI al reservar o elegir asientos a la vez. Reservar bloquea primero la fila del viaje y luego inserta los asientos; elegir asientos (`seat-picks`) insertaba sin bloquear el viaje. Dos personas que eligen los mismos asientos en orden distinto podían quedar en un deadlock de Postgres, que la API devolvía como 500. No logré reproducirlo en local: es una ventana de tiempo estrecha que solo aparece con carga.

**Decisión.** `seat-picks` bloquea la fila del viaje (`for update`) igual que una reserva, así que todo lo que toca los asientos de un viaje va en fila. Además, si aun así Postgres cancela una reserva por deadlock o fallo de serialización (`40P01`, `40001`), se reintenta como ya se hace con los choques de PIN. Prueba e2e nueva: doce personas eligen los mismos asientos en orden opuesto a la vez, tres rondas.

**Consecuencias.** Elegir asientos de un mismo viaje se serializa: son transacciones de milisegundos y solo compiten por ese viaje. Si el 500 reaparece, el registro `Database error:` dirá la causa real.

## ADR-232: Los avisos de la bandeja dicen de qué tratan

**Contexto.** La bandeja (la campana de la web y «Mis avisos» de las apps) solo mostraba el título del tipo de aviso («Pago confirmado…», «Nadie aceptó tu taxi a tiempo»): con varias reservas o taxis no se sabía cuál era sin abrirlo.

**Decisión.** `GET /me/notices` agrega `detail` a cada aviso: nombres de paradas y códigos, sin idioma («Casacoima → San Félix · VTP-7K3QXA», «A ↔ B · PAQ-…», o la parada/dirección del taxi). Se calcula al leer la bandeja, con tres consultas por lote como mucho (taxis, paquetes, reservas) y un nombre de paradas, **solo si lo referenciado es del propio usuario**: el aviso de un conductor sobre el viaje de un pasajero no lleva detalle. No hay columna nueva ni migración: el dato siempre es el vigente. La web y las apps lo muestran bajo el título.

**Alternativas descartadas.** Guardar el texto en la fila del aviso (migración, y queda viejo si la reserva cambia de salida). Un texto traducido por tipo (obliga a resolver el idioma en la API; los nombres y códigos no lo necesitan).

**Consecuencias.** Los avisos de solicitud de alta (`applicationId`) y de organizaciones no tienen detalle ni página en la web: se trabajan en la app de transportistas. Un tipo de aviso con referencia nueva debe sumarse a `noticeDetails` y a `noticeHref`.

## ADR-233 — Panel del pasajero: lo que importa antes de salir

**Contexto.** La portada del pasajero mostraba cifras y un solo botón; no decía de dónde sale el bus, qué puesto y conductor tiene, ni avisaba de retrasos. Además, en desarrollo Next marcaba un error en cada página por leer la marca del sitio en `generateMetadata()` con `connection()`.

**Decisión.** La portada muestra el próximo viaje con día, salida/llegada (con el retraso si lo hay), terminal, empresa, puestos, conductor y unidad, cuenta regresiva en vivo, y acciones: boletos, agregar al calendario (`GET /portal/bookings/:id/calendar`, `.ics` con aviso 2 h antes, solo de reservas por pagar o confirmadas del propio pasajero), avisar a alguien por WhatsApp (solo dónde y cuándo, nunca el boleto) y taxi al terminal. Avisos arriba para reservas por pagar y retrasos; las cifras enlazan a su lista; sin viaje, tres pasos para empezar; accesos nuevos a taxi/moto, estado de las vías y cuenta. `getBrandForMetadata()` lee la marca del caché sin `connection()` para que el `<head>` no vuelva dinámica la ruta.

**Consecuencias.** Sin cambios de API ni migración. El texto del panel sigue en español (portal).

## ADR-234 — Registro de organizaciones guiado

**Contexto.** El registro era un formulario de ocho campos con el tipo en un `select` sin explicación, el RIF sin ayuda, errores genéricos y sin decir qué sigue.

**Decisión.** Se mejora por entregas, de mayor a menor impacto: (1) el tipo se elige con tarjetas que dicen qué se puede hacer y qué documentos se pedirán después (`requiredOrganizationDocuments`, la misma regla de la revisión); (2) RIF validado al escribir con dígito verificador y aviso de RIF ya registrado; (3) errores por campo; (4) asistente de tres pasos; (5) pantalla «Qué sigue» tras registrar; (6) estado y ciudad con lista; (7) borrador guardado en el navegador; (8) ayuda en el lugar. Sin cambios en la regla de la API: crear sigue dejando la organización en revisión.

**Consecuencias.** Solo web (portal en español); cada entrega es un PR aparte.

## ADR-238 — La tarjeta de acceso de Mi cuenta solo la ven quienes tienen un cargo

**Contexto.** Mi cuenta mostraba a todos «Tu identidad y nivel de acceso», incluso a pasajeros, con la jerarquía completa de cargos de una organización (descripciones de lo que puede hacer un dueño o un administrador).

**Decisión.** La tarjeta (`AccessCard`) solo se muestra a quien tiene un cargo de plataforma o pertenece a una organización. Cada quien ve sus cargos, el estado de su organización y sus permisos efectivos, y la estructura de cargos desde su nivel hacia abajo (`visibleRoleGroups`: nunca los niveles superiores), con «Tu cargo» marcado. Es solo presentación: la API ya autoriza cada acción y `GET /me/organizations` solo devuelve las membresías propias.

**Consecuencias.** Sin cambios de API. Un pasajero ya no ve nada de roles internos.

## ADR-235: Consulta pública de reservas: límites que nadie puede usar para bloquear, datos mínimos y resultado completo

**Contexto.** `POST /bookings/lookup` (ADR-168, ADR-206) bloqueaba un código tras 10 cédulas falladas **desde cualquier lugar**: quien conocía un código (se comparte por WhatsApp) podía dejar sin consulta al dueño, y una misma dirección podía probar códigos sin límite. La respuesta incluía el documento completo de cada pasajero, la factura, los datos de facturación y el teléfono de contacto de quien reservó; la web mostraba solo un boleto básico y el mensaje de «demasiados intentos» decía «espera un minuto» cuando el bloqueo dura 15.

**Decisión.** Tres contadores sobre `booking.lookup_failed` en 15 minutos: 10 por código **y dirección** (quien se equivoca espera solo él), 40 por código desde cualquier dirección (frena adivinar desde muchas) y 30 por dirección entre todos los códigos (frena probar códigos). La respuesta pública ya no trae pago, factura, facturación ni teléfono, y enmascara el documento (`12••••78`). La web reutiliza las piezas de la reserva con sesión: pase de abordar por pasajero, avisos de retraso o conexión, calendario, imprimir, línea de tiempo, compartir; si falta pagar, cuenta regresiva y enlace para continuar (solo funciona para quien reservó); si venció o se canceló, lo dice y ofrece buscar otro viaje. Se ve a qué hora se cierra sola la consulta (la cookie guarda cuándo se escribió), el código pegado desde un mensaje se limpia solo, el cursor va al campo que falta y el mensaje de bloqueo dice 15 minutos. Sin migración.

**Alternativas descartadas.** Cifrar la cookie: la web no tiene un secreto propio y un secreto por proceso rompería varias instancias; sigue siendo httpOnly, `SameSite=Strict` y `__Host-` en producción, y caduca a los 30 minutos. Seguimiento GPS y reportar un problema en la consulta pública: piden la sesión de quien reservó.

**Consecuencias.** Alguien que controle muchas direcciones aún puede gastar los 40 intentos de un código y bloquearlo 15 minutos; es mucho más caro que antes y no hay forma de evitarlo sin cuenta. Una oficina con una sola dirección pública comparte los 30 fallos por dirección.

## ADR-240: Barra inferior en las dos apps móviles

**Contexto.** Las apps no tenían navegación fija: pantallas apiladas y una portada larga. En la de transportistas la portada mezclaba trabajo, dinero, cuenta y ayuda en unas 530 líneas de desplazamiento; para llegar a «Mis cobros» o a los avisos había que volver y bajar. Es una barrera para quien lee poco.

**Decisión.** Una barra inferior compartida (`BottomBar` en `@vtp/mobile-core`, con su lógica pura y pruebas en `bottom-bar-rules`) con etiqueta bajo cada ícono, blancos de 56 px, el número de avisos sin leer y accesibilidad de pestañas. Cada app define sus pestañas (`lib/bar-tabs.ts`):

- **Pasajero:** con sesión (invitado incluido) Inicio, Mis viajes, Avisos y Cuenta; sin sesión Inicio, Mi reserva, Ayuda y Entrar. Los textos están en es, en y pt-BR.
- **Transportistas:** Inicio, Trabajo, Avisos y Más. «Trabajo» solo existe si la persona es miembro de una organización activa. Las herramientas por organización pasaron de la portada a `OrganizationTools` con **el mismo permiso que tenían**; «Más» recibe dinero, vías, ayuda y cuenta.
- La barra solo se ve en las pantallas principales (no dentro de un viaje, un pago o un formulario) y se esconde con el teclado abierto. No se mueve ninguna ruta, así que los enlaces de avisos y los QR siguen igual. Cambiar de pestaña no apila pantallas: desde Inicio abre encima; entre pestañas reemplaza; a Inicio vuelve cerrando lo abierto.

**Alternativas descartadas.** Un menú lateral deslizable (no se descubre y es peor con una mano); pestañas de `expo-router` con rutas en un grupo `(tabs)` (mueve rutas y arriesga los enlaces de avisos sin poder probarlo en un teléfono); solo ordenar la portada (no cambia que haya que volver para ir a otro lado).

**Consecuencias.** Sin cambios de API ni migración. Hay que generar las apps de nuevo con EAS para verlo. No se probó en un teléfono: lo cubren el tipado, el lint, las pruebas de la lógica y el empaquetado de Android e iOS de la CI. Las opciones de la portada del pasajero (mis viajes, cuenta, avisos) se dejaron donde estaban; se pueden quitar cuando se confirme que la barra basta.

## ADR-237: Solicitudes de soporte dentro de la plataforma

**Contexto.** La única forma de pedir ayuda era un enlace a WhatsApp: la persona no sabía si su mensaje llegó, no veía la respuesta en la plataforma ni podía dar seguimiento, y soporte no tenía una bandeja con estado. La página de ayuda era una lista plana de preguntas.

**Decisión.** Tabla `support_tickets` (código `SOP-XXXXXX`, categoría, asunto, estado `open` / `answered` / `closed`, reserva propia opcional, valoración 1–5) y `support_messages` (mensaje de la persona o del equipo). La persona abre una solicitud desde **Ayuda y soporte** (`POST /me/support/tickets`), ve su estado y la conversación (`/portal/help/requests/:id`), responde, la cierra y valora. Soporte (permiso nuevo `support.manage`, rol `support` y `admin`) tiene la bandeja `/admin/support`: las que llevan más tiempo esperando van primero; al responder, la persona recibe el aviso `support_replied` (campana, push y correo, no se puede apagar) que lleva a la solicitud. El hilo nunca muestra qué miembro del equipo escribió. Escribir de nuevo en una solicitud cerrada la reabre. Límites contra abuso: 5 abiertas por persona y 3 mensajes seguidos sin respuesta (`SUPPORT_TOO_MANY_OPEN`, `SUPPORT_AWAITING_REPLY`); el código de reserva debe ser de la propia cuenta (`SUPPORT_NOT_YOUR_BOOKING`); los invitados no pueden escribir. La ayuda gana un buscador sobre preguntas y guías, accesos rápidos y «Mis solicitudes» con punto de respuesta nueva; cada persona lee la ayuda de su público (pasajero, conductor u organización). WhatsApp queda para lo urgente. Borrar la cuenta borra sus solicitudes. No se prometen tiempos de respuesta.

**Alternativas descartadas.** Chat en vivo (no hay equipo que lo atienda en vivo); correo como único canal (no se ve el estado); reutilizar las incidencias de reservas (esas las responde la empresa, no la plataforma).

**Consecuencias.** Las solicitudes cerradas no se purgan todavía: pendiente una política de retención. Adjuntar archivos queda para después. Los textos son solo en español porque soporte se atiende en español; los avisos sí van en los tres idiomas.

## ADR-236: Menú lateral: buscar, un submenú a la vez, contadores y grupos por tema

**Contexto.** El menú de administración creció a 40 páginas. «Personas y empresas» tenía 10 entradas y no cabía en la pantalla; con la pantalla angosta el menú se reduce a íconos y cada grupo llevaba solo a su primera página, así que el resto quedaba fuera de alcance. Lo que espera una decisión (reembolsos, solicitudes) solo se veía en la campana, y el color del contador de esa campana (`bg-orange`) no existe en el tema.

**Decisión.** Un solo componente, `DashboardShell`, sirve al administrador, al portal y a cada organización, así que mejora a todos los roles a la vez:

- **Buscador** (desde 9 páginas): filtra al escribir, sin importar acentos ni mayúsculas, y cada palabra debe aparecer en la página, su bloque, su submenú o su grupo (`filterNav`, con pruebas). Se enfoca con `/` y Esc lo limpia. Solo filtra lo que el menú ya trae, que cada layout ya recortó por permisos: una búsqueda nunca muestra una página que el rol no puede abrir.
- **Un submenú abierto a la vez** (el de la página actual); al cambiar de página vuelve al actual.
- **Encabezados dentro del submenú** (`section`) para los largos (Operación, Red y tarifas); se ocultan si el rol ve un solo bloque.
- **Contadores** (`badge`) en las páginas con trabajo pendiente: Resumen (empresas, solicitudes, renovaciones y fotos por revisar) y Reembolsos. Salen de `pendingCounts`, que comparte con la campana una sola lectura por petición (`cache` de React); si la API falla cuenta cero y el menú no se rompe.
- **Contraer o expandir a mano**, recordado en el navegador (`vtp.sidebar`); sin elección decide el ancho de pantalla, como antes. Con íconos, cada grupo abre una lista flotante con todas sus páginas.
- **Grupos nuevos en el administrador**: «Personas y empresas» se divide en **Cuentas y accesos**, **Transportistas** y **Comunidad**. El portal del pasajero, del conductor y del operador pasa de una lista plana a bloques con título.

**Alternativas descartadas.** Un menú distinto por rol (duplica lo que ya recortan los permisos); guardar en el navegador los submenús abiertos (el de la página actual basta y no deja estados viejos); contadores por llamada desde el cliente (más tráfico y la API ya se lee al cargar el layout).

**Consecuencias.** Sin cambios de API ni migración. El texto del menú sigue en español (portal). Las páginas y direcciones no cambian: solo cambian los títulos de los grupos. Las apps móviles no tienen barra lateral y se revisan aparte.

## ADR-242: Buscar viajes dentro del portal

**Contexto.** En el panel del pasajero, **Buscar viajes** llevaba a la web pública (`/es/buscar`): se perdía el menú lateral y la persona tenía que volver a mano a **Mis viajes**.

**Decisión.** La página de resultados y el formulario pasan a componentes compartidos (`SearchResults`, `SearchForm`) que reciben el idioma y la página a la que apuntan (`base`/`action`), en vez de leerlos de la ruta `/[lang]`. La web pública los usa igual que antes; el portal tiene `/portal/search`, en español y dentro de su menú, con las mismas opciones (filtros, orden, viaje de vuelta, conexiones, «avísame»). El menú del portal gana **Buscar viajes** y los botones del panel y de **Mis viajes** apuntan ahí. Elegir una salida sigue a la página de reserva actual. Sin migración.

**Alternativas descartadas.** Duplicar la página en el portal (dos sitios que mantener); mover también la reserva al portal (más grande, queda para después).

**Consecuencias.** La reserva sigue en la web pública, con la persona ya identificada.

## ADR-239: El encabezado público muestra la cuenta y los avisos de quien tiene sesión

**Contexto.** Con la sesión iniciada, el sitio público mostraba solo un botón con el nombre que llevaba al panel: no había forma de ver los avisos ni de salir sin entrar antes a un panel. Los paneles ya tenían la campana y el menú de la cuenta.

**Decisión.** Con sesión, el encabezado público muestra la campana (`NoticeBell`) y un menú desplegable con iniciales y nombre: Mi panel, Mis viajes, Mi cuenta, Administración (solo con rol de plataforma) y Salir. En teléfono, la campana queda junto al botón del menú y el bloque de la cuenta va dentro de él. El menú se arma en el servidor (`PublicAccountMenu`/`PublicAccountList`) porque lleva el formulario de salir; `loadHeaderProfile` lee `/me` una sola vez. Los textos del menú están traducidos (es, en, pt-BR) en `header.user`. El selector de idioma deja de ser una fila de enlaces `ES EN PT`: es un botón con globo y el idioma actual que abre una lista con el nombre de cada idioma en su propia lengua (`LanguageSwitcher`, sobre `TopMenu`). La lista sale de `LOCALES`, así que agregar un idioma solo pide su diccionario y el encabezado no crece; cada opción sigue siendo un enlace real a la misma página en ese idioma.

**Alternativas descartadas.** Reutilizar `UserMenu` de los paneles (está en español fijo y no entiende el idioma de la página); dejar solo el botón (no resuelve avisos ni salir).

**Consecuencias.** Sin cambios de API ni migración. Las páginas del portal a las que lleva el menú, y el contenido de la campana (títulos de avisos), siguen en español: lo traducido es el menú. El test e2e que buscaba el enlace con el nombre ahora comprueba el menú.

## ADR-241: Pedir taxi desde el terminal también en la web

**Contexto.** `/es/taxi` explicaba cómo pedir un taxi y terminaba en «Descargar la app»: quien estaba en la web no podía pedirlo, aunque la API (`POST /me/taxi-rides`) ya lo permite. La página del viaje en el portal era de solo lectura.

**Decisión.** `/portal/taxi` (en el menú del pasajero y en el panel) pide un taxi **desde o hacia un terminal**: terminal, sentido (la pregunta de la dirección cambia: «¿A dónde vas?» / «¿Dónde te recogen?»), pasajeros, teléfono y notas; si ya hay un taxi abierto muestra ese en vez de un segundo formulario, y lista los últimos. La página del viaje (`/portal/taxi/:id`) se actualiza sola mientras está abierto, muestra sentido y dirección, deja **cancelar** (con el costo si es tardío) y **calificar** al terminar. `/es/taxi` (en los tres idiomas) ofrece **Pedir un taxi ahora**, un **Pedir desde aquí** por terminal y las garantías (pagas al conductor, cancelar es gratis antes de que acepten, seguridad); la app queda como alternativa. Sin cambios en la API ni migración.

**Alternativas descartadas.** Viajes por tramo y paquetes en la web (necesitan zonas, tarifas y mapa: siguen en la app); mapa del conductor en la web (sigue en la app).

**Consecuencias.** Los avisos de «tu taxi» de la campana ya llevan a una página donde se puede actuar.

## ADR-244: La lista de espera conserva a las rutas que ya volvieron y ofrece las que siguen paradas

**Contexto.** «Mi lista de espera» (ADR-131) mostraba solo lo que se esperaba: al volver el servicio la entrada desaparecía justo cuando la persona la necesitaba, y sin esperas la página era un texto sin salida.

**Decisión.** Sin migraciones (usa `notified_at` de `route_waitlist`). Dos rutas nuevas de lectura, privadas y del propio pasajero: `GET /me/waitlist/resumed` (rutas ya avisadas en los últimos `WAITLIST_HISTORY_DAYS` = 14 días) y `GET /me/waitlist/suggestions` (rutas activas sin servicio a las que aún no espera, las más antiguas primero, máximo `WAITLIST_SUGGESTIONS_MAX` = 10). `GET /me/waitlist` no cambia, así que la app del pasajero y los contadores siguen igual. La página del portal agrupa en «Ya volvieron» (con Reservar y Quitar), «Esperando» (motivo, desde cuándo espera y desde cuándo está parada, Ver la ruta) y «Otras rutas sin servicio ahora»; el vacío ofrece Buscar viajes y avisa si se llegó al tope de 20.

**Consecuencias.** `DELETE /me/waitlist/:routeId` sirve también para quitar una entrada de «Ya volvieron». La app móvil no muestra aún esas secciones (sigue con la lista de espera de siempre).

## ADR-243: Las tasas de cambio tienen su propia página y los paquetes se pueden editar

**Contexto.** Las tasas de cambio de la plataforma estaban al pie de «Paquetes de viajes», aunque sirven a todo el dinero en bolívares y reales, y solo las veía quien tenía el permiso de paquetes aunque la API las pide con `finance.manage`. El catálogo era una lista plana sin filtros y un paquete mal puesto solo se podía dejar de vender.

**Decisión.** Nueva página `/admin/exchange-rates` («Tasas de cambio», grupo Dinero, permiso `finance.manage`, el mismo que exige la API) con las oficiales automáticas y el respaldo de reales a mano. «Paquetes de viajes» queda solo con el catálogo: resumen (en venta, sin vender, zonas), grupos por zona, filtros por estado y vehículo en la URL, **Editar** por paquete (viajes, precio, vigencia, tope; usa el `PATCH` que ya existía) y el formulario de alta plegado. Sin cambios de API ni migración.

**Consecuencias.** Los enlaces viejos a las tasas dentro de paquetes desaparecen (se reemplazan por un enlace a la página nueva). Editar un producto no cambia los paquetes ya comprados, que copian sus condiciones al venderse (ya era así).

## ADR-245: La app del pasajero muestra la lista de espera completa

**Contexto.** La web ya conserva las rutas que volvieron y ofrece las paradas (ADR-241), pero la app seguía con la lista simple: al volver el servicio la entrada desaparecía y la pantalla vacía no daba salida.

**Decisión.** La pantalla `waitlist` de la app usa los mismos endpoints (`/me/waitlist`, `/resumed`, `/suggestions`) y las mismas secciones: Ya volvieron (Buscar un viaje / Quitar), Esperando (motivo y desde cuándo) y Otras rutas sin servicio ahora (Avísame). El inicio avisa con un botón cuando una ruta esperada ya volvió. Los textos están en es, en y pt-BR; `daysSince` (`lib/waitlist-view.ts`) cuenta los días. Sin cambios de API.

**Consecuencias.** La app no tiene página de ruta, así que «Buscar un viaje» abre la búsqueda y no la ruta. Hay que reconstruir la app con EAS para que los usuarios la vean.

## ADR-246: El menú local no abre la API a la red sin preguntar y no deja procesos ni descargas a medias

**Contexto.** Una auditoría de `infrastructure/scripts/menu.mjs` encontró: argumentos de la línea de comandos perdidos (`menu phone passenger wifi` volvía a preguntar), el menú leyendo el teclado mientras Expo corría, un Node descargado a medias que se daba por bueno, la API compilada sin compilar `@vtp/shared-types`, la API abierta a toda la red (`0.0.0.0`) con cuentas de ejemplo de contraseña conocida, un script de PowerShell elevado en una carpeta temporal, procesos hijos que sobrevivían a Ctrl+C en Windows y comandos de Docker sin tiempo límite.

**Decisión.** Cambios solo en el menú, sin tocar la API ni la base: todos los argumentos llegan a la opción; el menú suelta el teclado antes de Expo; Node se extrae en una carpeta temporal y se renombra al terminar, y solo cuenta si contiene el ejecutable; la API se compila con `turbo` (shared-types primero y con caché); abrir la API a la red local pide confirmación (`VTP_LAN_OK=1` responde que sí en scripts) y avisa de otras redes detectadas; el PowerShell elevado viaja con `-EncodedCommand`, no en un archivo; solo se ofrece desactivar reglas de bloqueo de `node.exe`, listadas antes de preguntar; `stopChild` también se usa al detener servidores y escala a `SIGKILL` a los 5 s; `output()` y las descargas tienen tiempo límite; `restore` valida la copia con `pg_restore --list` antes de borrar, y `restore`/`reset` guardan antes una copia automática (`antes-de-restaurar-…`, `antes-de-borrar-…`); `eas-cli` queda fijado a una versión; reinstalar depende del hash de `pnpm-lock.yaml`, no de su fecha; los argumentos con sintaxis de shell no se envían a otra ventana (se ejecutan en la misma).

**Consecuencias.** Quien usaba `dev` en red o `phone` sin preguntas ahora debe confirmar o fijar `VTP_LAN_OK=1`. Subir la versión de `eas-cli` es una decisión explícita (constante `EAS_CLI`). Quedan para otro PR: unificar bloques repetidos, pruebas de las funciones puras, copias por flujo con rotación y un `monitor` sin parpadeo.

## ADR-248: Las funciones puras del menú local viven en un módulo con pruebas

**Contexto.** Tras la auditoría del menú (ADR-246) quedaban bloques repetidos en `menu.mjs` (comprobar dependencias, preparar la pila, esperar a la API, preguntar sí/no, puertos escritos a mano) y ninguna prueba: el archivo ejecuta el menú al importarse, así que no se podía probar nada.

**Decisión.** `infrastructure/scripts/menu-lib.mjs` reúne lo que no toca disco ni red (`PORTS`, `nodeFits`, `newestNodeFirst`, `isPrivateIPv4`, `shQuote`, `SAFE_ARGS`, `isYes`, `closeKeys`, `tail`) y `menu-lib.test.mjs` lo prueba con `node --test` (`pnpm test:scripts`, también en el CI). En `menu.mjs`: `ensureDeps()` y `ensureStack()` sustituyen las secuencias repetidas, `waitForApi()` las dos esperas de la API, `confirm()` todas las preguntas sí/no y la tabla `PORTS` los números de puerto. De paso se corrige que la versión de Node más reciente en `.tools/` se elegía por orden alfabético (24.9 antes que 24.15).

**Consecuencias.** Sin cambios de comportamiento para quien usa el menú, salvo el orden numérico de las versiones. Los textos de ayuda que citan puertos siguen escritos a mano. Quedan para otro PR copias por flujo con rotación, `monitor` sin parpadeo y la opción para quitar las reglas de firewall `VTP phone *`.

## ADR-247: Menores de edad que viajan en una reserva

**Contexto.** Las cuentas son solo para mayores de 18 años (Términos 2.2), así que un menor siempre viaja como pasajero dentro de la reserva de un adulto. Hasta ahora nada distinguía al menor: un niño de 5 años podía ir solo en un autobús interurbano y el conductor no tenía cómo saberlo. La LOPNNA exige autorización para ciertos viajes de menores; el alcance exacto (¿viaje nacional con el representante, con terceros, ruta interurbana?) está como pregunta abierta para el abogado en `docs/legal/README.md` (punto 7), por eso la política va en constantes que se pueden cambiar sin tocar la lógica.

**Decisión.** El pasajero declara si es menor de 18 años y, solo en ese caso, da su fecha de nacimiento (`booking_passengers.birth_date`; sin fecha es adulto). La edad se cuenta el día del viaje. La regla vive en `@vtp/shared-types` (`minorsProblem`, con pruebas) y la comparten la API y las dos apps: si la reserva tiene un adulto, no hay nada más que pedir; un niño menor de 12 años sin adulto en la reserva se rechaza siempre (409 `MINOR_TOO_YOUNG_ALONE`, ni con autorización); de 12 a 17 años sin adulto, quien compra debe declarar que es el representante y autoriza el viaje (`bookings.minor_authorization`; sin ello, 409 `MINOR_NEEDS_AUTHORIZATION`). La fecha de nacimiento de un adulto no se guarda. La API nunca devuelve la fecha: solo `minor` (y `minorAuthorized` al personal). El personal lo ve en la lista de pasajeros (insignia «Menor»), en el escáner de boletos (también sin señal, con la lista descargada) y en la recogida del conductor, con el aviso de pedir el documento y la autorización escrita. Los datos de un menor no se guardan en el navegador ni en el teléfono para «mis viajeros». La fecha se borra con los demás datos del pasajero (retención).

**Alternativas descartadas.** Pedir la fecha a todos (datos personales de más); verificar la autorización con un documento subido (carga y fricción para el piloto, queda como mejora si el abogado lo exige); dejar que cada empresa decida la regla (la responsabilidad legal es de la plataforma y el cobro es único); bloquear a todo menor sin adulto (corta viajes legítimos de adolescentes).

**Consecuencias.** Migración `0153`. Es una declaración del comprador: la plataforma no puede comprobar que sea el representante ni que la fecha sea cierta; la verificación real ocurre al abordar, cuando el conductor revisa el documento y la autorización escrita. Hasta que el abogado revise el punto 7, es una política de la plataforma, no una garantía legal. La política de privacidad y el registro de tratamientos ya mencionan datos de menores; hay que confirmar con el abogado que cubren la fecha de nacimiento.

## ADR-256: Novedades del centro de ayuda: más fáciles de publicar y de leer

**Contexto.** Las novedades se escribían en `/admin/help` mezcladas con preguntas y guías, con la fecha a mano, y en el portal salían en el orden de la lista, con la fecha cruda (`2026-12`) y el texto pegado al borde de la tarjeta.

**Decisión.** En `/admin/help` se filtra por tipo (con conteo) y en **Novedades** el formulario ya trae el tipo y la fecha de hoy, y la lista sale de la más nueva a la más vieja. En el portal las novedades salen ordenadas (un mes sin día cuenta como el último día del mes), con la fecha escrita («20 de diciembre de 2026»), la etiqueta **Nuevo** durante 14 días si tienen día, y un texto cuando no hay ninguna. Solo web, sin cambios de API.

**Alternativas descartadas.** Avisar en la campana a todos al publicar (a quién avisar y con qué frecuencia es una decisión de producto; la etiqueta «Nuevo» cubre lo básico), programar la publicación y la vista previa por público (siguen pendientes).

**Consecuencias.** Las novedades que el código agrega al contenido base no aparecen solas si ya se cargó la ayuda editable: hay que escribirlas en el panel.

## ADR-249: Las copias del menú local se escriben en flujo, rotan y el firewall se puede deshacer

**Contexto.** Tras ADR-246 y ADR-248 quedaban tres cabos de la auditoría del menú: `backup` y `restore` cargaban toda la base en memoria (`maxBuffer` de 4 GB) y las copias se acumulaban sin límite y legibles por cualquier usuario del equipo; el `monitor` borraba la terminal entera cada 2 s (parpadeo y pérdida del historial); y el menú creaba reglas de firewall `VTP phone …` sin ninguna forma de quitarlas.

**Decisión.** Las copias van de Docker a un archivo `.partial` por descriptores de archivo, se verifican con `pg_restore --list` leyendo el archivo (sin memoria), se renombran solo si son legibles, quedan con permiso `600` y se rotan: las últimas 10 de cada tipo (`vtp-…`, `antes-de-borrar-…`, `antes-de-restaurar-…`; `VTP_BACKUPS_KEEP`), sin tocar archivos que no sigan el patrón (`backupsToDelete`, con pruebas). `restore` lee igual por descriptor. El `monitor` arma cada pantalla completa y la escribe una vez sobre la anterior. `menu network` ofrece «Revisar y arreglar» o «Quitar las reglas» (`network remove`), que solo toca reglas llamadas `VTP phone <puerto>` y pide permiso de administrador.

**Consecuencias.** `pnpm menu network` ahora pregunta qué hacer (`network check` va directo a la revisión). En Windows la protección de los archivos depende de los permisos de la carpeta, no de `chmod`. Sin cambios de API ni base.

## ADR-252: La página de la app explica qué hace, cómo instalarla y que no es obligatoria

**Contexto.** `/es/app` (el enlace estable para carteles y respuestas rápidas de WhatsApp) tenía un título, una frase y un botón, o un «muy pronto». No decía qué hace la app, no ayudaba a instalarla (un APK pide un permiso extra en Android) y quien la abría desde una computadora no tenía cómo llevarla al teléfono.

**Decisión.** La página queda con: un encabezado con el botón de descarga y, en pantallas grandes, un QR del mismo enlace (`qrSvg`, dibujado en el servidor) para escanearlo con el teléfono; un boleto de ejemplo (ilustrativo y marcado así); seis tarjetas con lo que la app hace de verdad (salidas, puestos, pago móvil o transferencia, boleto QR, avisos, taxi y moto); los pasos de instalación (con el permiso de «fuente desconocida» solo si el enlace termina en `.apk`; con una tienda, no); un bloque que dice que la app **no es obligatoria** (web, reserva por código y WhatsApp si está configurado) con la nota de iPhone; y preguntas frecuentes. Sin enlace configurado (`ANDROID_APP_URL`) se muestra el aviso «muy pronto» y se ocultan el QR y los pasos. Textos nuevos en `appPage` (es, en, pt-BR). Sin cambios de API ni de base.

**Consecuencias.** No se promete nada que la app no haga: el boleto sin conexión es de la web, no de la app, y no aparece aquí. Cambiar el enlace de descarga sigue siendo solo cambiar `ANDROID_APP_URL`.

## ADR-253: Turismo, fase 1: catálogo completo (fotos, qué incluye, cancelación, filtros y código)

**Contexto.** Turismo (ADR-117) era una vitrina mínima: una foto por oferta, texto corto y un botón de WhatsApp. No se podía comparar ofertas, ver qué incluye el precio ni citar una oferta al consultar. Venderlas con reserva y pago (fases 2 y 3: operadores locales, salidas con cupo, voucher) necesita antes un catálogo que genere confianza.

**Decisión.** Sin cambiar el modelo de venta (sigue siendo consulta por WhatsApp):

- **Fotos.** La «Foto» de cada idioma sigue siendo la portada y se suma `tourism_items.gallery` (jsonb, hasta 8 direcciones `https`, sin repetidas, igual en todos los idiomas). La tarjeta de la lista muestra la portada y el detalle una galería. No se suben archivos todavía: el sitio público no tiene una ruta para servirlos y abrirla es una decisión de la fase 2.
- **Qué incluye y política.** `includes`, `excludes` (una línea por ítem) y `cancellation` dentro del texto por idioma (`content`, sin migración), con respaldo en español.
- **Filtros.** La lista filtra por tipo, ciudad (sin acentos ni mayúsculas), precio máximo (las ofertas «consultar» no se excluyen) y texto; es un formulario GET, así que se puede compartir el enlace. La lógica es pura (`filterTourism`, `tourismCities`) y está probada.
- **Código.** Cada oferta tiene un código corto derivado de su id (`TUR-1A2B3C`, sin columna) que se ve en el detalle, en el panel y en el mensaje de WhatsApp, para que quien atiende sepa de cuál oferta se habla.

**Consecuencias.** Una migración (`gallery`). Las fotos siguen dependiendo de sitios externos. Las ofertas con precio pero sin reserva siguen sin cupo ni fechas: eso es la fase 2.

## ADR-251: Novedades: aviso en la campana, publicación programada y vista previa por público

**Contexto.** Publicar una novedad no avisaba a nadie (había que entrar a Ayuda a verla), no se podía dejar lista para un día y no había forma de ver cómo la vería cada grupo antes de publicarla.

**Decisión.** Tres cosas sobre `help_entries` (`publish_at`, `notify`, `notified_at`):

- **Programar.** Una entrada publicada con `publish_at` futuro no es pública hasta esa hora (la ayuda y las apps la ocultan); el formulario pide la hora de Venezuela.
- **Aviso.** En una novedad con «Avisar en la campana», al hacerse pública se manda **una vez** el aviso `help_news` (categoría «Premios y novedades», que cada persona puede apagar): cuentas de trabajo (conductores y miembros de organizaciones, según los públicos elegidos) en la app de transportistas y el resto de pasajeros registrados activos (no invitados) en la de pasajeros, **una sola vez por persona**, con el título en su idioma. La frecuencia se controla con la casilla (nada se avisa sin pedirlo), con `notified_at` (se reclama antes de enviar, así dos instancias o editar después no lo repiten) y con una tarea cada minuto que avisa las programadas cuando llega su hora (omitida en `NODE_ENV=test`). El aviso lleva a `/portal/help#novedades`.
- **Vista previa.** `GET /admin/help/preview?audience=&locale=` devuelve la ayuda de un público con borradores y programadas marcadas, y `/admin/help/preview` la muestra con los mismos componentes del portal (buscador, guías, novedades) por público e idioma.

**Alternativas descartadas.** Avisar siempre al publicar (se avisaría de cambios menores); push o correo para todos (demasiado ruido para una novedad; solo campana y push según las preferencias de «Premios y novedades»); una vista previa con datos aparte (se duplicaría el diseño).

**Consecuencias.** Un envío masivo llega a todos los pasajeros activos: conviene usarlo solo para novedades que importen. La pantalla de avisos de la app de transportistas no lista «Premios y novedades», así que quien trabaja ahí solo puede apagarlo desde la web (Mi cuenta → Avisos). Editar el texto de una novedad ya avisada no la vuelve a avisar.

## ADR-250: El resumen de la organización muestra qué hacer y manda cada recurso a su página

**Contexto.** El resumen de una organización era una página larga: cifras del día, pero también el equipo completo, el formulario de invitación, los códigos de acceso, la lista de rutas, los mapas de puestos y las tasas de cambio, todo uno debajo del otro. Quien entraba no veía qué le faltaba por hacer, y «Primeros pasos» marcaba casi todo como pendiente porque no sabía qué ya existía.

**Decisión.** El resumen conserva lo que se mira a diario (cabecera, avance de primeros pasos, pendientes, accesos rápidos, cifras y próximas salidas, unidades paradas) y una fila de recursos con su conteo. Equipo (con invitaciones, códigos de acceso y fotos de conductores), Rutas, Mapas de puestos y Tasas de cambio pasan a `/team`, `/routes`, `/seat-layouts` y `/exchange-rates`, con su entrada en el menú; los enlaces `#rutas` y `#equipo` se reemplazan. Un solo endpoint, `GET /organizations/:id/overview`, devuelve los conteos (rutas, horarios, unidades activas y paradas, mapas, equipo, conductores, invitaciones pendientes, documentos que faltan): alimenta el avance, los pendientes, la fila de recursos, los números del menú y los pasos hechos de «Primeros pasos». Solo son conteos, así que lo ve cualquier miembro; cada página enlazada vuelve a comprobar el permiso.

**Alternativas descartadas.** Pedir cada lista a su endpoint desde el servidor web para contar (varias llamadas y datos de más para mostrar un número); un tablero configurable por el usuario (el piloto necesita una guía fija, no opciones).

**Consecuencias.** Sin migración. Las páginas y acciones son las mismas, solo cambian de lugar: quien tenía guardado el resumen para invitar ahora entra por «Equipo». Si el endpoint falla, el resumen y el menú muestran menos (sin avance ni números), no se rompen.

## ADR-254: Turismo, fase 2: salidas con fecha y cupo

**Contexto.** Para vender una oferta de turismo hace falta saber cuándo sale y cuántos cupos hay. La fase 1 (ADR-253) solo tenía un «precio desde» y una duración como texto. El plan de fases original ponía primero a los operadores locales; se invierte el orden: las salidas y la venta (fase 3) no dependen de quién publica, y el registro de operadores (un tipo de organización nuevo, con alta, revisión y liquidaciones) es lo más pesado, así que va después, sobre un catálogo que ya vende.

**Decisión.** Tabla `tourism_departures` (oferta, fecha y hora, capacidad 1–200, precio por persona opcional, estado abierta o cancelada; única por oferta y hora). La plataforma las gestiona en el panel de cada oferta (`site.manage`, hora de Venezuela, con auditoría `tourism.departure_*`). La web pública muestra las próximas abiertas de una oferta publicada con los cupos que quedan y el precio de esa fecha (el propio, o el «desde» de la oferta), y el botón de WhatsApp incluye la fecha elegida. `booked` y `available` salen de un único punto (`bookedSeats`), hoy en cero: la fase 3 lo conecta con las reservas, y desde entonces la capacidad no puede bajar de lo vendido ni se puede borrar una salida con cupos vendidos (ya validado).

**Consecuencias.** Una migración. Los cupos que ve la web pasan por la caché de unos minutos; al reservar (fase 3) se comprueban en vivo. Aún no se puede reservar ni pagar desde la plataforma.

## ADR-262: Turismo, fase 3: reservar cupos y pagar a la plataforma

**Contexto.** Con catálogo (ADR-253) y salidas con cupo (ADR-254), faltaba que alguien pudiera comprar. La plataforma ya cobra bus y paquetes de viajes con `payments`, así que se reutiliza el mismo motor (métodos, tasas oficiales, pago manual con verificación, simulado en pruebas, reembolsos) en vez de armar otro.

**Decisión.**

- **Reserva.** `tourism_bookings` (código `TB-XXXXXX`, cupos 1–10, precio por persona y total en US$ copiados al reservar, contacto, estado `pending_payment`, `confirmed`, `cancelled`, `expired`). Al reservar se bloquea la fila de la salida y se cuentan los cupos retenidos (confirmadas, o pendientes dentro de su plazo de 2 horas), así que dos personas nunca toman los últimos cupos. `booked` y `available` de la salida salen de ese conteo.
- **Pago.** `payments` gana `tourism_booking_id` (exactamente uno de tres sujetos). Mismo flujo que los paquetes de viajes: opciones convertidas con las tasas de la plataforma, pago a las cuentas de la plataforma, «Ya pagué» con verificación del personal (que extiende el plazo mientras se verifica), rechazo con nuevo plazo, y reembolso si el dinero llega cuando ya no hay cupo. No genera ganancias de operador (vende la plataforma).
- **Avisos.** `tourism_confirmed` (no se puede apagar) al confirmarse; el rechazo usa `payment_rejected`.
- **Web.** Botón «Reservar» por salida, formulario en el portal, página de la reserva con el área de pago del bus (`PaymentArea`, ahora reutilizable con otras acciones) y «Mis reservas de turismo»; el panel lista los viajeros de cada salida.
- **Cuenta.** Borrar la cuenta cancela las reservas sin pagar, se niega con una confirmada futura y anonimiza el contacto.

**Límites.** Una reserva pagada no se cancela ni reembolsa sola: se hace por soporte (política de la oferta). Cancelar una salida con reservas pagadas requiere avisar y reembolsar a mano. Sin ganancias ni liquidación para operadores externos: los operadores locales siguen siendo la fase siguiente. Una migración (`tourism_bookings`, columna en `payments`, restricción de sujeto única, tipo de aviso).

## ADR-259: La página de rutas compara las empresas de cada recorrido

**Contexto.** `/es/rutas` era una lista plana de tarjetas con origen, destino, empresa y número de paradas. Quien quería viajar de Casacoima a Tucupita no podía saber cuánto costaba, cuánto tardaba ni cuándo salía sin abrir cada ruta, y dos empresas con el mismo recorrido salían como tarjetas sueltas lejos una de otra.

**Decisión.** La página agrupa por recorrido (origen → destino) y muestra las empresas dentro de la tarjeta, la más barata primero: tarifa de punta a punta, duración (el tiempo de la última parada), número de horarios con la primera y la última hora, paradas, tipo de transporte si no es autobús, aviso de «sin servicio» y puntualidad (ADR-131). Arriba hay búsqueda por texto (sin acentos, cada palabra debe aparecer), filtros por origen, destino, empresa y transporte, y orden por recorrido, precio, duración o salidas. Los filtros son parámetros de la dirección de un formulario `GET`: se pueden compartir y funcionan sin JavaScript. Para eso `GET /catalog/routes` devuelve además `fare`, `durationMinutes`, `scheduleCount`, `firstTime`, `lastTime` y `reliability`, calculados en la misma consulta; el detalle de la ruta reutiliza los mismos campos. La lógica de filtrar, agrupar y ordenar es una función pura con pruebas (`routes-list.ts`).

**Alternativas descartadas.** Filtrar en el navegador con JavaScript (la página es pública y pesa poco; el servidor ya tiene la lista completa); calcular la próxima salida de hoy en la lista (cada ruta tendría que resolver días, vigencias y zonas horarias: queda para «Ver salidas», que ya lo hace); mezclar tarifas de monedas distintas para ordenar (se ordena por el monto numérico de cada una, sin convertir; si el piloto mezcla dólares y bolívares habrá que convertir).

**Consecuencias.** Sin migración. La lista trae hasta 500 rutas con seis subconsultas cada una: está bien para el piloto y conviene vigilarla (y cachearla) si el catálogo crece. La duración sale de los tiempos entre paradas que escribe la empresa: sin ellos no se muestra.

## ADR-261: Turismo, fase 4: operadores locales que venden sus propias ofertas

**Contexto.** Hasta la fase 3 solo la plataforma publicaba y vendía turismo. En Delta Amacuro quienes tienen las lanchas, las posadas y las guías son agencias y familias locales: para que la oferta crezca sin que el equipo cargue todo, ellos mismos deben poder publicar sus salidas y cobrar su parte.

**Decisión.**

- **Nuevo tipo de organización `tourism_operator`** (agencia, guía o posada). Se registra y la revisa la plataforma como cualquier organización; pide RIF y cédula del representante (sin permiso de transporte ni acta). Roles: dueño, administrador y contador.
- **Ofertas propias.** `tourism_items.organization_id` (null: oferta de la plataforma). El operador crea y edita sus ofertas y salidas desde el portal (`/organizations/:id/tourism`, permiso `organization.manage`) y ve los viajeros de cada salida. **Nunca publica ni destaca**: lo que guarda queda «en revisión» hasta que el personal de la plataforma la publique, y el orden lo fija la plataforma. Las ofertas y salidas de otro operador son «no encontradas» para él. La web pública muestra «Operada por …».
- **Cobro y liquidación.** La plataforma cobra (igual que en la fase 3) y al confirmarse la reserva escribe una entrada en `settlement_entries` (nuevo sujeto `tourism_booking_id`; ahora exactamente uno de tres): bruto en US$, comisión según la política de la organización (su tasa propia o la de la plataforma) y el resto para el operador. Con eso su saldo, sus pagos y los reportes existentes funcionan sin cambios; el pago al operador lo hace finanzas como a las demás organizaciones.
- **Borrado.** Una oferta con reservas no se borra (se despublica).

**Límites.** Las reservas pagadas siguen cancelándose y reembolsándose por soporte: aún no hay reverso de la ganancia del operador (se registra a mano como una cancelación). No hay fotos subidas (solo enlaces https) ni reseñas. El operador no cobra directo al viajero.

## ADR-260: La página de empresas deja comparar y elegir

**Contexto.** `/es/empresas` era una lista de nombre, ciudad y número de rutas, sin logo ni forma de buscar, y la página de cada empresa listaba solo «origen → destino». Para escoger entre empresas había que abrirlas una por una.

**Decisión.** `GET /catalog/companies` devuelve además `logoUrl` (la misma ruta pública del logo de marca), `rating` (estrellas de los pasajeros, visibles desde `RATING_PUBLIC_MIN_COUNT` valoraciones, ADR-073), `cities` (las ciudades que tocan sus rutas), `cheapestFare` y `scheduleCount`, calculados con la lista de rutas del catálogo (ADR-259) para que ambas páginas muestren lo mismo. La página tiene búsqueda por texto sin acentos, filtro por ciudad y orden por nombre, valoración, puntualidad, rutas o precio, todo en la dirección de un formulario `GET` (compartible, sin JavaScript); las empresas sin el dato que se ordena quedan al final. El detalle muestra logo, estrellas y, por ruta, tarifa, duración y horarios.

**Alternativas descartadas.** Un filtro por estado o por tipo de organización (hoy solo hay empresas de autobús); ordenar por precio convirtiendo monedas (se compara el monto de cada una, igual que en rutas); paginar (el catálogo del piloto es pequeño).

**Consecuencias.** Sin migración. La lista consulta las rutas con sus subconsultas una vez por petición; si el catálogo crece conviene cachearla.

## ADR-261: La página de destinos enseña la ciudad, no solo su nombre

**Contexto.** `/es/destinos` era una cuadrícula de nombre, estado y dos números (terminales y rutas que llegan). La foto y el texto que escribe la plataforma (ADR-120, ADR-124) solo se veían en la portada y en el detalle, y el detalle listaba rutas sin precio ni duración.

**Decisión.** `GET /catalog/destinations` devuelve además `routesOut`, `companies` (empresas con una ruta que llega o sale), `cheapestFare` (la tarifa de punta a punta más baja de las rutas que llegan) y `summaries` (la frase de la ciudad en cada idioma), calculados con la lista de rutas del catálogo (ADR-259) para que todas las páginas coincidan. La página muestra tarjetas con foto (la del administrador, la nuestra por nombre o una genérica: `lib/city-photos.ts`, compartida con la portada), búsqueda sin acentos, filtro por estado y orden por nombre, rutas, empresas o precio, en la dirección de un formulario `GET` (compartible, sin JavaScript). El detalle usa la foto como cabecera, lista las empresas y da tarifa y duración por ruta, con los botones «Viajar a» y «Salir de» hacia la búsqueda.

**Alternativas descartadas.** Un mapa (necesita una clave y red en el cliente, y la gente del delta usa datos limitados); paginar (el catálogo del piloto es pequeño); ordenar el precio convirtiendo monedas (se compara el monto de cada una, igual que en rutas y empresas).

**Consecuencias.** Sin migración. La lista llama una vez a la consulta de rutas por petición; si el catálogo crece conviene cachearla.

## ADR-264: Turismo: reembolsar una reserva pagada revierte la ganancia del operador

**Contexto.** Hasta ahora una reserva de turismo pagada solo se cancelaba «por soporte» y nada tocaba el libro: el operador seguía con una ganancia que ya no existía (ADR-261, límites).

**Decisión.** Finanzas (`finance.manage`) cancela una reserva confirmada con `POST /admin/tourism-bookings/:id/refund { refundPercent }` (0 a 100; 0 cancela sin devolver). En una transacción: la reserva pasa a `cancelled` (los cupos vuelven), el pago pasa a `refund_due` con el monto proporcional en la moneda pagada y entra a la cola de reembolsos de siempre (`/admin/refunds`, que ahora muestra el código `TB-…`; al marcarlo enviado se avisa al viajero), y en `settlement_entries` se escribe un asiento `cancellation` negativo, una sola vez por reserva. Como en los buses, el reembolso sale primero de lo que ganó el operador y la plataforma conserva su comisión (solo lo que exceda la ganancia toca la comisión). Las ofertas de la plataforma no tienen asiento y no cambian. Un panel de Turismo ofrece «Cancelar y reembolsar» por viajero.

**Límites.** Solo un reembolso por reserva (el asiento negativo es único); no hay reembolso parcial por cupo ni aviso al viajero al cancelar (sí al enviarse el dinero); el viajero sigue sin cancelar una reserva pagada por su cuenta.

## ADR-263: Cada terminal tiene su página

**Contexto.** `/es/terminales` era una lista de nombre, ciudad, dirección y número de rutas (incluidas las suburbanas, que no se venden en el catálogo), sin buscador, sin mapa y sin página propia: quien iba a una terminal no podía saber qué empresas paraban allí ni a qué precio.

**Decisión.** `GET /catalog/terminals` devuelve además `kind` (terminal o muelle), `latitude`, `longitude` y `companies`, y cuenta solo rutas interurbanas activas, igual que destinos y rutas. Nuevo `GET /catalog/terminals/:id` con la terminal, las rutas que paran en ella (las mismas tarjetas del catálogo, con tarifa, duración, horarios y puntualidad) y las otras terminales de la ciudad. La lista tiene búsqueda sin acentos (nombre, ciudad, dirección), filtros por estado y tipo y orden por estado y ciudad, nombre, rutas o empresas, en la dirección de un formulario `GET`; con el orden por defecto se agrupa por estado. La ubicación es un enlace a OpenStreetMap, sin mapa incrustado. La terminal se enlaza desde el detalle de cada destino.

**Alternativas descartadas.** Un mapa incrustado (clave o teselas de terceros y datos móviles limitados en el delta); mostrar la próxima salida desde la terminal (hay que resolver días, vigencias y paradas intermedias: «Salidas desde aquí» abre la búsqueda, que ya lo hace); servicios de la terminal (baños, equipaje…) porque hoy no existe el dato.

**Consecuencias.** Sin migración. Contar solo rutas interurbanas baja el número que antes veían algunas terminales con rutas suburbanas. La lista y el detalle consultan las rutas del catálogo en cada petición; si crece conviene cachearlas.

## ADR-264: El estado de las vías se puede leer y filtrar

**Contexto.** `/es/estado-vias` era una cuadrícula con los avisos activos, los verificados primero, sin buscador ni filtros. Con varios avisos de tipos muy distintos, un viajero no podía ver de un vistazo cuáles le impiden salir, cuáles son de su ruta ni cuánto tiempo les queda.

**Decisión.** Solo cambia la web; el endpoint ya devolvía todo. La página muestra un resumen (avisos, verificados, los que pueden detener el viaje y rutas afectadas) y ordena por defecto: verificados, luego los de categorías que detienen un viaje (carretera intransitable, puente dañado, salidas suspendidas, seguridad y embarcadero cerrado; `SERIOUS_CATEGORIES`), luego los más recientes. Los graves llevan borde y una frase; cada aviso muestra hace cuánto se reportó, cuánto falta para que venza (o «vence pronto» por debajo de una hora), la foto solo si está verificado (como ya dice el contrato de `hasEvidence`) y un enlace a OpenStreetMap si trae ubicación. Búsqueda sin acentos por lugar, ruta y nota, filtros por tipo, ruta y «solo verificados», y orden por importancia, recientes o más confirmados (los que dicen que sigue menos los que dicen que ya pasó), en la dirección de un formulario `GET`. Un aviso sin verificar sigue sin suspender nada (ADR-128).

**Alternativas descartadas.** Un mapa incrustado (claves o teselas de terceros y datos móviles limitados); refrescar la página sola cada minuto (la hora «Actualizado» y los tiempos relativos se calculan al cargar; la persona recarga); permitir reportar desde la web pública (exige cuenta y las reglas de ADR-128; se hace en el portal y la app).

**Consecuencias.** Sin migración ni cambios de API. Los tiempos relativos dependen del reloj del servidor.

## ADR-266 — Boletos para impresora térmica en la taquilla

**Contexto.** Las taquillas de las líneas atienden en efectivo y el pasajero espera un papel; el boleto solo existía en pantalla (y como PDF del navegador) para el pasajero.

**Decisión.** `POST /organizations/:id/bookings/:code/print` (permiso `bookings.view`, que ya tiene `ticket_agent`) devuelve la reserva **pagada** de un viaje de esa empresa con sus boletos (QR y PIN) y registra `booking.ticket_printed` en auditoría; una reserva de otra empresa es 404 y una no pagada 409. La página `/portal/organizations/:id/boletos/:code` dibuja un papelito por pasajero (80 mm, o 58 mm con `?w=58`) con `@page` y el diálogo de impresión del navegador; se llega desde el código de reserva en la lista de pasajeros de la salida. El documento va enmascarado como en el boleto del pasajero.

**Alternativas descartadas.** ESC/POS directo por WebUSB o Bluetooth (solo algunos navegadores y equipos) y un agente local o app nativa (mantenimiento sin demanda aún): se revisan si el diálogo resulta lento. Una impresora fiscal es otro tema regulado y no queda cubierta.

**Consecuencias.** Sin migración. Cada impresión o reimpresión deja rastro en auditoría; el papel térmico se borra con el calor, por eso el pasajero conserva su boleto también en la app.

## ADR-265 — Turismo: reembolso parcial por cupo, aviso al cancelar, fotos subidas y opiniones

**Contexto.** El reembolso de una reserva pagada (ADR-264) era todo o nada, el viajero no sabía que se la cancelaron, las fotos solo podían ser enlaces `https` y no había opiniones de quien ya hizo el viaje.

**Decisión.** (1) `POST /admin/tourism-bookings/:id/refund` acepta `seats` (opcional). Con todos los cupos la reserva se cancela y el pago entra en la cola de reembolsos (`refund_due`) como antes. Con menos, la reserva sigue `confirmed` con los cupos que quedan y el dinero a devolver sale como _exceso_ del pago (`excessAmount`, misma cola y mismo «marcar reembolsado»); el asiento de liquidación `cancellation` descuenta esos cupos y su parte de la ganancia del operador. Se permite **un solo reembolso por reserva** (un asiento `cancellation` o un exceso previo da 409 `TOURISM_BOOKING_NOT_REFUNDABLE`). (2) Al cancelar se avisa al viajero (`tourism_cancelled`, app y correo, en su idioma) con lo cancelado y el monto a devolver. (3) Las fotos se suben (JPG/PNG de hasta 3 MB, validadas por contenido) a `POST /admin/tourism/:id/photos` y `POST /organizations/:id/tourism/:itemId/photos`; se guardan con `FileStorage`, se registran en `tourism_photos` y su dirección `/api/v1/tourism/photos/:id` se agrega a la galería (que también acepta esa dirección y la portada). `GET /tourism/photos/:id` es público. (4) `tourism_reviews`: una opinión (1–5 y comentario opcional) por reserva pagada, solo cuando la salida ya ocurrió (`POST /me/tourism-bookings/:id/review`); pública en `GET /tourism/:slug/reviews` con el nombre y la inicial del apellido; el personal con `site.manage` puede ocultarla.

**Alternativas descartadas.** Varios reembolsos parciales por reserva (hay que seguir el saldo del pago y de la liquidación; un solo reembolso cubre el caso del grupo que se reduce); opiniones antes del viaje o sin pago; moderación previa de cada opinión (el personal oculta después).

**Consecuencias.** Migración `0159`. Al borrar la cuenta se borra el comentario de sus opiniones (queda la calificación como «Viajero»). Las fotos subidas no se borran del almacenamiento al quitar su dirección de la galería.

## ADR-267 — Turismo: el viajero cancela su reserva pagada

**Contexto.** Una reserva de turismo pagada solo la cancelaba el personal (ADR-264, ADR-265); el viajero tenía que escribir a soporte.

**Decisión.** `POST /me/tourism-bookings/:id/cancel` cancela también una reserva **pagada** (toda, no por cupos) y la reembolsa según las horas que faltan para la salida: 100 % hasta 72 h antes, 50 % hasta 24 h antes y nada después (`TOURISM_REFUND_TIERS`). `GET /me/tourism-bookings/:id/cancellation` devuelve el porcentaje y el monto que volvería. Reutiliza `refundPaid` (cola de reembolsos, reverso de la ganancia del operador y aviso al viajero), limitado a las reservas de quien llama. No se cancela una salida que ya ocurrió ni una reserva que ya tuvo un reembolso. El pago confirmado pasa a `refund_due` y el personal lo marca reembolsado como siempre.

**Alternativas descartadas.** Reutilizar los tramos de los buses (48 h/2 h): un paquete turístico se organiza con más anticipación; tramos por oferta u operador (más configuración; se pueden añadir si hay demanda); cancelar solo algunos cupos desde el viajero (queda para el personal).

**Consecuencias.** Sin migración. La política en texto de cada oferta (`cancellation`) sigue siendo informativa: lo que se reembolsa automáticamente son los tramos de la plataforma.

## ADR-268 — Turismo: respuestas a las opiniones y limpieza de fotos subidas

**Contexto.** Las opiniones (ADR-265) no admitían respuesta y las fotos subidas quedaban en el almacenamiento aunque se quitaran de la galería.

**Decisión.** `tourism_reviews` gana `reply`, `replied_at` y `replied_by`. El personal con `site.manage` responde con `PUT /admin/tourism/reviews/:id/reply` y la empresa operadora con `PUT /organizations/:id/tourism/reviews/:reviewId/reply` (solo opiniones de sus ofertas; ve las suyas en `GET /organizations/:id/tourism/:itemId/reviews`); un texto vacío quita la respuesta (máx. 600 caracteres) y se audita. La respuesta sale bajo la opinión en la página pública. Al guardar una oferta se borran el archivo y la fila de las fotos subidas que ya no aparecen en su galería ni en sus portadas, y al borrar la oferta se borran sus archivos.

**Alternativas descartadas.** Avisar al viajero de la respuesta (otro tipo de notificación; queda para después); varias respuestas por opinión o hilos.

**Consecuencias.** Migración `0160`. Quitar una foto de la galería es definitivo: para recuperarla hay que subirla de nuevo.

## ADR-269 — Turismo: aviso al viajero cuando responden su opinión

**Contexto.** Las respuestas a las opiniones (ADR-268) se publicaban sin avisar a quien opinó.

**Decisión.** Nuevo tipo de notificación `tourism_review_reply` (es/en/pt-BR, app del pasajero y correo, sin categoría opcional): al guardar una respuesta nueva o distinta se avisa al autor de la opinión con el nombre de la oferta y un extracto (140 caracteres). No se avisa al quitar la respuesta ni al guardar el mismo texto otra vez. Se envía después de guardar, fuera de la transacción.

**Consecuencias.** Migración `0161` (valor del enum `notification_kind`). El aviso usa el título de la oferta en español.

## ADR-270 — «Listo para abrir»: comprobación de lanzamiento del servicio suburbano

**Contexto.** Abrir carros y motos exige muchas piezas repartidas entre la configuración del servidor y datos que el personal carga en varias pantallas; faltar una (correo para el SOS, póliza RCV, tarifas por tramo) deja el servicio roto sin avisar.

**Decisión.** `GET /admin/launch-readiness` (permiso `organizations.view`) devuelve una lista de comprobaciones con estado `ok`, `warn` o `fail`, grupo y, si aplica, una cantidad. Solo expone si algo está configurado, nunca valores. La web la muestra en `/admin/launch` con el texto en español y el enlace para corregir cada una.

**Alternativas descartadas.** Un documento estático (se desactualiza); reutilizar `check-env` (solo mira variables y corre al desplegar, no ve los datos).

**Consecuencias.** Sin migración. Las comprobaciones miran la primera zona activa; si hay varias zonas, solo se evalúa esa.

## ADR-272 — Cobros de la empresa: lista compacta y reglas más firmes

**Contexto.** En `/portal/organizations/:id/payments` los métodos permitidos y las cuentas de cobro eran dos tarjetas largas, y nada impedía que una empresa que cobra con sus cuentas se quedara sin ninguna activa (sus pasajeros no podrían pagar en línea) ni que se aceptaran cuentas con datos mal escritos.

**Decisión.** La pantalla muestra una sola lista, una fila por método, con su estado real (se ofrece, falta la cuenta, cuenta inactiva, apagado, bloqueado), el resumen de la cuenta y la edición en la misma fila. Si no queda ningún método ofrecible, un aviso lo dice. `paymentAccountProblem` (compartida por la API y el formulario) valida además el código de 4 dígitos del banco, que los 4 primeros dígitos de la cuenta sean ese código, el titular, la chave PIX (correo, CPF, CNPJ, teléfono +55 o aleatoria) y la dirección USDT según la red (TRON, Ethereum/BSC). La API rechaza con 409 desactivar o eliminar la última cuenta activa y que la empresa apague su único método ofrecible, mientras cobra con sus propias cuentas.

**Alternativas descartadas.** Bloquear también a la plataforma (sus cuentas son asunto del administrador y ya hay un aviso de «huecos» de cobro); validar la dirección USDT con su suma de control (dependería de librerías por red).

**Consecuencias.** Sin migración. Cuentas guardadas antes con datos que no cumplen se aceptan hasta que se editen.

## ADR-271 — Caché corta de lecturas públicas e índices de rendimiento

**Contexto.** Una auditoría de carga (50 usuarios simultáneos, API compilada) mostró que la búsqueda de salidas se satura por CPU de Node (unas 15 consultas Drizzle por petición), no por la base de datos: subir el pool de conexiones no cambió el techo. Además, la búsqueda de paradas cercanas convertía `location` a `geography` y no podía usar el índice `gist` sobre `geometry`.

**Decisión.** `TtlCache` (`common/ttl-cache.ts`): memoria por instancia, con vida corta, una sola ejecución para peticiones simultáneas con la misma clave, sin guardar errores, con tope de claves y apagada en `NODE_ENV=test`. Se usa en los tres endpoints públicos de búsqueda (8 s) y en el catálogo (30 s; `updateDestination` lo vacía). Las llamadas internas (alertas de lista de espera, conexiones, Telegram) siguen leyendo en vivo. Migración `0162`: índice `gist` sobre `(location::geography)` y índices de clave foránea para `trips.service_date`, `trips.route_id`, `payments.user_id`, `problem_reports.user_id` y `trip_id`, `otp_challenges.user_id`.

Migración `0163`, con índices parciales que se eligieron midiendo (base de prueba con ~480 mil reservas, pagos y pasajeros): `bookings(departs_at, arrives_at) where status = 'confirmed'`, `bookings(user_id, arrives_at)` para el efectivo pendiente, `payments(collector_organization_id, updated_at)` para la cola de reembolsos y `trips(driver_user_id, arrived_at)`. La conciliación (`/admin/reconciliation`, ~220 ms con 480 mil pagos) recorría todos los pagos confirmados buscando los que no tienen asiento de liquidación, así que un índice solo no la arreglaba: ahora las dos revisiones de pagos miran solo los últimos 30 días (`RECONCILIATION_WINDOW_DAYS`) con dos índices parciales (migración `0165`) y su costo ya no crece con el historial. Una diferencia con más de 30 días sin corregir deja de listarse (se avisó por correo cuando apareció).

**Alternativas descartadas.** Redis para la caché (más piezas para un dato que se recalcula barato); subir `DATABASE_POOL_MAX` (no era el límite); `pg_trgm` para las búsquedas con `ilike` (necesita una extensión y no pesa con el volumen actual).

**Consecuencias.** Con varias instancias de la API cada una guarda su caché; un número de puestos puede tener hasta 8 s de retraso en la lista, pero reservar siempre lo vuelve a comprobar. Un cambio del personal en rutas o empresas tarda hasta 30 s en verse en el catálogo público.

## ADR-274 — Portada: una sola petición pequeña, atajos de ruta y precios

**Contexto.** La portada pedía a la API las listas completas de rutas y destinos solo para mostrar 4 y 8 tarjetas, la foto principal era un fondo CSS (el navegador la descubre tarde) y el buscador era lo único accionable.

**Decisión.** Nuevo `GET /catalog/home` (público, `Cache-Control: public, max-age=30, stale-while-revalidate=120`): arma con las listas ya cacheadas en memoria (ADR-271) las cifras de la plataforma, las ciudades con más rutas, las rutas en servicio con más salidas (una por par de ciudades) y los atajos. La web lo pide una vez (`getCatalogHome`, caché de minutos). Bajo el buscador salen los atajos de ruta (búsqueda de hoy con un toque) y las cifras; las tarjetas muestran precio «desde» y salidas por semana, con botón «Buscar salidas». La foto principal es un `<img fetchpriority="high">`.

**Consecuencias.** Sin migración. Los textos están en es/en/pt-BR. Si la API falla, la portada se muestra sin esos bloques.

## ADR-273 — Ruta en vivo desde memoria e índice de pasajeros por salida

**Contexto.** La página pública de una ruta (`/ruta/[id]`) se refresca sola cada 15 segundos para cada persona que la tiene abierta, y la respuesta (`GET /routes/:id/live`) es la misma para todas. Cada refresco hacía sus consultas de nuevo, de modo que la carga crecía con el número de visitantes anónimos. Aparte, los tres índices de `booking_passengers` que empiezan por `trip_id` son parciales (`WHERE active`); las consultas que no filtran por `active` (el reporte de ocupación y el conteo de abordados) no pueden usarlos.

**Decisión.** El endpoint público de la ruta en vivo usa `TtlCache` (ADR-271) con 5 segundos de vida, por ruta: peticiones simultáneas comparten una sola consulta y los errores no se guardan. Migración `0164`: índice `booking_passengers_trip_idx` sobre `trip_id`, para todas las filas.

**Alternativas descartadas.** Guardar en caché el resumen de la organización del portal (`/organizations/:id/overview`): son conteos baratos sobre índices por organización y la página de inicio y «Primeros pasos» deben verse al día después de cada acción. `Cache-Control` en el catálogo: la web lo pide con `no-store` y la API ya lo guarda 30 s en memoria (ADR-271); solo serviría con un CDN delante, que aún no existe.

**Consecuencias.** Un coche en la ruta en vivo puede verse hasta 5 s más tarde (el refresco ya era de 15 s), por instancia de la API. El índice se creó sin medirlo en una base grande, a diferencia de los de ADR-271: ocupa espacio y suma un poco al insertar pasajeros; si no se nota mejoría en el reporte de ocupación con datos reales, se puede quitar con otra migración.

## ADR-276 — «Saldo»: movimientos del mes por páginas y totales en el servidor

**Contexto.** `GET …/settlement/entries` devolvía todos los movimientos del mes, y la página de Saldo los sumaba en el servidor web para mostrar los totales por moneda. Con una empresa de muchos movimientos al mes, cada visita bajaba y dibujaba la lista entera, y los totales dependían de tener todas las filas.

**Decisión.** `entries` acepta `limit` (1 a 100, 100 por defecto) y `offset`, ordenado del más nuevo al más viejo con `id` como desempate para que filas escritas a la vez no cambien de página. Nuevo `GET …/settlement/entries/summary` (portal y admin): los totales del mes por moneda, USD primero, que calcula la base de datos con el mismo filtro que la lista; cuentan como venta solo los movimientos `booking`. El portal y el admin piden 50 por página (más una, para saber si hay otra) y muestran «← Más recientes» / «Más antiguas →» con `?entriesPage=N`. Se quita `summarizeMonth` del web: ya no tiene de dónde sumar.

**Alternativas descartadas.** Un cursor por `createdAt` como el de los pagos: varios movimientos pueden compartir el mismo instante. Seguir sumando en la página con todas las filas: justo lo que se quería evitar. Paginar también las demás listas (cierres, cobros, reembolsos): no se midió que lo necesiten.

**Consecuencias.** Sin `limit` la API ya no devuelve más de 100 movimientos (antes, todos): un cliente que necesite el mes completo debe pedir páginas. Con `offset`, un movimiento nuevo mientras se pasa de página puede correr la lista una fila; es aceptable en una lista de consulta. Sin medir con una base grande: el filtro por organización y fecha ya usa los índices de `settlement_entries`.

## ADR-277 — Tasas de cambio: solo las fija la plataforma, con histórico y variación

**Contexto.** Cada empresa podía escribir su tasa de reales (PIX) de respaldo. Un dato de dinero que afecta lo que paga el pasajero quedaba en manos de cada operador, y nadie veía cómo se movían las tasas oficiales.

**Decisión.** Se elimina `PUT /organizations/:id/exchange-rates`; el `GET` devuelve la tasa de respaldo de la plataforma. Los cobros convierten con `platform_exchange_rates` (la oficial del BCV y del Banco Central do Brasil siguen primero). La tabla `exchange_rates` queda sin uso, sin migración, para no perder el rastro. Nuevo `GET /exchange-rates/history?days=` (público, 7 a 90 días, `max-age=60`): por moneda, los días con su variación contra el día anterior y la variación del último dato contra 1, 7 y 30 días antes (`buildRateSeries`). El portal de la empresa es de solo lectura y la administración muestra el mismo panel de histórico (cifras, mini gráfico y tabla).

**Consecuencias.** Las empresas que tenían una tasa propia pasan a la de la plataforma. Quien administre la plataforma debe mantener la tasa de respaldo en reales si quiere PIX cuando falle la oficial.

## ADR-275 — Conciliación del admin: caché de un minuto y carga aparte

**Contexto.** La página «Liquidaciones» del admin hacía 10 llamadas en paralelo en cada visita. Nueve son lecturas baratas de configuración; la décima, `GET /admin/reconciliation` (ADR-213), ejecuta tres consultas seguidas que cruzan todos los pagos confirmados con todas las ganancias y todos los pagos a empresas, y crece con el historial completo. El sistema ya la corre solo cada 6 horas y avisa por correo; la página la repetía en cada visita y cada recarga, y la página entera esperaba su resultado.

**Decisión.** El endpoint guarda el informe 60 s en memoria (`TtlCache`, ADR-271), con una sola entrada porque el informe es el mismo para cualquier persona con `finance.manage`; el informe lleva su propio `checkedAt`. El trabajo de correo llama a `check()` directamente y no pasa por esta caché. En la página, la tarjeta «Conciliación» es un componente aparte dentro de su `<Suspense>`: el resto de «Liquidaciones» se muestra sin esperarla.

**Alternativas descartadas.** Quitar la tarjeta y dejar solo el correo: finanzas quiere ver «todo cuadra ahora mismo». Una tabla de resultados guardados por el trabajo: más piezas para algo que se arregla con un minuto de memoria. Aligerar las consultas: sin medir con datos grandes no se sabe cuál aprieta.

**Consecuencias.** La tarjeta puede mostrar una diferencia que ya se corrigió hasta 60 s después (por instancia de la API), pero la página dice cuándo se revisó. No se midió el tiempo de las consultas con una base grande. `TtlCache` se documentó para lecturas públicas; aquí se usa en una ruta con permiso porque el resultado no depende de quién la pide.

## ADR-278 — Validar boletos desde el portal web, con cámara

**Contexto.** La validación de boletos (ADR-049/052) solo existía en la app de transportistas. Un taquillero o despachante sin app, o con el teléfono dañado, no podía marcar un abordaje desde la computadora, y quien entra al portal desde el celular tampoco tenía cámara.

**Decisión.** Página `/portal/organizations/:id/validar` (permiso `tickets.validate`, el mismo del API) y botón en el detalle de cada salida. Una Server Action (`validateTicket`) solo transporta la petición a `POST /organizations/:id/tickets/validate`; las reglas y el resultado son los del API. En el navegador: la cámara trasera con `getUserMedia`; se lee con `BarcodeDetector` si existe y, si no, con `jsQR` (cargada solo entonces), a 8 cuadros por segundo y 640 px; se ignora el mismo código durante 4 s; la cámara se apaga al ocultarse la página, al cambiar de pestaña o al salir. Siguen disponibles el código de reserva con el puesto y el PIN, que no necesitan cámara. El veredicto (`ticketVerdict`, `ticketErrorMessage`) pasó de la app a `@vtp/shared-types` para que ambos muestren lo mismo. Caddy: `Permissions-Policy: camera=(self)` (antes `camera=()` la bloqueaba para todos).

**Alternativas descartadas.** Reescribir la validación en el cliente (duplicaría reglas); validar sin señal en la web (necesita un almacén local y la sincronización de ADR-049: queda para la app).

**Consecuencias.** Nueva dependencia `jsqr` (~130 KB, solo se descarga si el navegador no trae lector). Hace falta HTTPS para la cámara (en `localhost` también funciona). El permiso de cámara es por navegador y puede estar denegado: entonces la página lo dice y quedan las otras dos formas. La web no registra el id de teléfono de ADR-193 (solo aplica a la sincronización sin señal).

## ADR-280 — Inicio de sesión: avisos con números y preferencias del dispositivo

**Contexto.** Quien se equivocaba de contraseña solo veía «credenciales inválidas», y tras el límite de intentos «demasiados intentos» sin saber cuánto esperar ni qué hacer.

**Decisión.** La API añade a los errores dos números opcionales: `attemptsLeft` (intentos que quedan antes del bloqueo, en el 401 de la contraseña) y `retryAfterSeconds` (en el 429 del bloqueo, calculado desde el fallo más antiguo de la ventana; también va en la cabecera `Retry-After`). Cuentan igual para correos desconocidos, así que no revelan si la cuenta existe. La web los convierte en mensajes («Te quedan 2 intentos…», «Podrás volver a intentarlo en 11 minutos») y ofrece pasar a entrar con un código. La pantalla recuerda en el dispositivo el método (código o contraseña) y el canal del código (solo esa preferencia, nunca el correo ni el teléfono), y sugiere la corrección de errores de dominio frecuentes (`gmial.com` → `gmail.com`).

**Consecuencias.** Sin migración. Los errores sin esos campos se muestran como siempre.

## ADR-279 — Clases Confort y Premium, y comodidades por unidad

**Contexto.** La clase de servicio de un horario solo tenía tres valores (Convencional, Ejecutivo, Buscama) y el vehículo no guardaba nada de lo que ofrece: ni aire, ni Wi-Fi, ni agua. Las empresas venden categorías más finas (Confort, Premium) y el pasajero quiere saber si su unidad tiene aire o baño. La clase está en el **horario**, no en el vehículo, así que no garantiza lo que trae la unidad asignada.

**Decisión.** Dos clases más, `comfort` y `premium` (migración 0166, `ALTER TYPE … ADD VALUE`), con sus textos en es, en y pt-BR; la importación masiva de horarios entiende «normal», «convencional», «confort» y «premium». Las comodidades se guardan **por unidad**, no por clase: `vehicles.amenities`, una lista de texto con valores de `VEHICLE_AMENITIES` (aire acondicionado, Wi-Fi, agua, baño, USB, pantallas, mantas, asientos reclinables, equipaje en bodega), validada por la API, ordenada y sin repetidos. Es texto y no una enumeración de PostgreSQL para que agregar una comodidad sea tocar la lista y los tres diccionarios, sin migración. La empresa las marca en la ficha del vehículo; el pasajero las ve en su boleto (web y app) y quien despacha, junto a cada unidad al asignarla.

**Alternativas descartadas.** Comodidades por clase (todo Premium tiene aire): sería una promesa que la unidad asignada puede no cumplir. Texto libre: no se traduce ni se compara. Mostrarlas en los resultados de búsqueda: el viaje se crea al primer uso y la unidad se asigna después, así que ahí no hay unidad de la que hablar y se prometería algo sin certeza.

**Consecuencias.** El pasajero solo ve las comodidades cuando ya tiene unidad asignada. Los horarios ya guardados siguen como estaban (nadie cambia de clase solo). Taxis y motos pueden marcar comodidades en su ficha, pero el pasajero de una carrera no las ve todavía: este cambio cubre el boleto de bus. Las clases nuevas aparecen en las listas de selección y en el boleto sin más cambios, pero no se filtra la búsqueda por clase ni por comodidad.

## ADR-333 — Confirmación antes de las acciones difíciles de deshacer

**Contexto.** `SubmitButton` ya aceptaba `confirm`, pero lo usaban 8 de unos 220 botones y lo mostraba el `window.confirm` del navegador (feo, sin título, sin botón rojo, distinto en cada navegador). Acciones como borrar una cuenta, quitar a un miembro, rechazar una solicitud, anular un pago o cancelar una salida con reembolso se ejecutaban con un solo clic.

**Decisión.** Nuevo componente `ConfirmDialog` (`components/ui/confirm-dialog.tsx`, Radix AlertDialog): título, texto, botón «Cancelar» con el foco inicial (un Enter suelto no confirma), Esc cierra y el botón de seguir es rojo si la acción es destructiva. `SubmitButton` lo usa por dentro: la API no cambia (`confirm`, más `confirmTitle` y `confirmLabel` opcionales), así que los usos antiguos mejoran solos. Se aplicó a unas 60 acciones del portal y de la administración que cumplen alguna de estas reglas: no se pueden deshacer (borrar, eliminar, anular), mueven dinero (aprobar un pago, marcar un reembolso, cancelar y reembolsar), llegan a otras personas (rechazar, bloquear, quitar un miembro, publicar un aviso) o quitan acceso (revocar, cerrar sesiones). No llevan confirmación las acciones reversibles o de rutina (aprobar un documento, pausar un horario, cerrar la propia sesión, guardar). El texto de la confirmación dice qué pasa, no repite el botón.

**Consecuencias.** Sin migración. Las pantallas traducidas (seguimiento del taxi) llevan sus textos en los tres idiomas. Una acción nueva destructiva debe pasar `confirm`; está en `CLAUDE.md`.

## ADR-281 — Comodidades del carro en la carrera de taxi (solo carros)

**Contexto.** El ADR-279 permitía marcar comodidades en cualquier vehículo, pero el pasajero de una carrera a pedido (taxi o mototaxi) no las veía: solo placa y nombre del conductor.

**Decisión.** Cuando un conductor toma la carrera, el pasajero ve lo que ofrece su **carro**: campo `vehicleAmenities` en `TaxiRide` (app y portal) y en `PublicTaxiRide` (la página de seguimiento por enlace, también para invitados), con «Incluye: aire acondicionado · Wi-Fi» en la app y la página web. **Las motos no lo muestran**: la regla vive en `rideAmenities` (`taxi/ride-amenities.ts`, con prueba) y devuelve vacío para una moto aunque la empresa haya marcado casillas. Antes de que un conductor la tome, la lista va vacía.

**Alternativas descartadas.** Ampliar `TripVehicle` con las comodidades: lo comparten el tablero del despacho, los viajes de bus y los taxis, y el operador de un taxi no las necesita. Mostrarlo también en motos: poco sentido (sin aire, baño ni pantallas).

**Consecuencias.** El formulario de la ficha de una moto sigue mostrando las casillas (no se ocultan para no tocar la pantalla que cambia el ADR-280); se guardan pero no se muestran. Los carros sin marcar no muestran nada. La carrera que ve el conductor u operador no cambia. La app necesita un nuevo build (EAS) para mostrar la línea.

## ADR-282 — Comodidades que promete el horario, visibles al buscar y al comprar

**Contexto.** El ADR-279 guardó las comodidades en la unidad y las muestra al pasajero cuando ya tiene unidad asignada. Pero la decisión de compra ocurre antes: al buscar y al elegir la salida no hay unidad, así que el pasajero no sabía si el servicio «Confort» trae aire o Wi-Fi.

**Decisión.** El horario guarda `amenities` (`route_schedules.amenities`, texto con la misma lista fija `VEHICLE_AMENITIES`, migración 0167): lo que **la línea promete** en ese servicio. Se marca al crear el horario o después, en «Comodidades que promete este servicio» (no en motos). Se muestran en el resultado de búsqueda (`Departure.amenities`), en la pantalla de compra (`TripAvailability.amenities`, web y app) y en el portal de la empresa. El boleto sigue mostrando lo que de verdad tiene la unidad asignada (ADR-279): son dos datos distintos a propósito, la promesa y la realidad.

**Alternativas descartadas.** Copiar las comodidades de la última unidad que hizo ese horario: automático, pero puede prometer algo que ese día no hay. Comodidades por clase: obligaría a todo «Premium» a tener lo mismo. Mostrar solo la clase: es lo que había y no responde la pregunta del pasajero.

**Consecuencias.** La empresa marca dos veces (horario y unidad) si quiere ambas; es opcional y sin marcar no se muestra nada. Los horarios ya guardados quedan sin comodidades hasta que la empresa las marque. No se valida que la unidad asignada cumpla lo prometido (se podría avisar al despachar; queda como mejora). Precisión sobre el ADR-279: la búsqueda **ya** se puede filtrar por clase de servicio (botones que aparecen cuando hay más de una clase, en web y app), y las clases nuevas entran solas; lo que no existe es filtrar por comodidad.

## ADR-283 — Resumen de la administración: una lectura, antigüedad de las colas y cifras del día

**Contexto.** El inicio del panel de la plataforma contaba cinco colas leyendo cada lista completa, y lo repetían el menú, la campana y la página en cada pantalla (cinco llamadas al API por navegación). No decía cuánto llevaba esperando cada asunto, ni cubría emergencias, incidencias, soporte ni vías, ni mostraba cómo iba el día.

**Decisión.** `GET /admin/overview` (cualquier rol de la plataforma, `RequirePlatformStaff`) devuelve las colas que el rol puede ver, cada una con su tamaño y la fecha de su asunto más antiguo (un `count` y un `min` por cola, sin traer filas), y, con `metrics.view`, las cifras del día venezolano frente a ayer hasta la misma hora, y las salidas de hoy por estado. La respuesta se guarda 10 s por rol (`TtlCache`): es la misma para todas las personas de un rol. La web la lee una vez por solicitud (`adminOverview`, `cache` de React) para el menú, la campana y la página; la página solo pide una lista completa si su cola tiene algo y muestra las 10 más antiguas. Cada cola tiene un límite de espera (`ADMIN_QUEUE_LATE_HOURS`) y una que lo pasa sube al principio con «Atrasada»; una emergencia cuenta como atrasada de inmediato.

**Alternativas descartadas.** Un endpoint por cola (más llamadas y más código en la web); calcular las colas con los servicios de cada módulo (traen filas que no se usan); comparar hoy con el día completo de ayer (siempre se vería mal por la mañana).

**Consecuencias.** Las cifras y los números pueden tener hasta 10 s de retraso (la hora de lectura se ve en la página); decidir un asunto lo quita de la lista en cuanto se recarga, y de los contadores en pocos segundos. Las ventas del día son tarifas pagadas, sin descontar reembolsos. Si el API de resumen falla, la página muestra las listas completas como antes y los números del menú quedan en cero.

## ADR-284 — Despacho avisa si la unidad no tiene lo que promete el horario

**Contexto.** El ADR-282 dejó dos datos distintos: lo que el horario promete y lo que la unidad tiene. Nadie los comparaba, así que quien despachaba podía asignar una unidad sin Wi-Fi a un servicio que lo promete sin enterarse.

**Decisión.** Cada salida del tablero de despacho trae `amenities` (lo que promete su horario). En «Despacho», cada unidad del selector muestra «⚠ le falta: Wi-Fi» cuando le falta algo, y bajo la salida con unidad asignada aparece un aviso amarillo. La comparación es la función `missingAmenities` (`shared-types`, con prueba). **Solo avisa, no bloquea**: a veces la unidad de reemplazo es la única disponible y quien despacha decide; el pasajero ve en su boleto lo que de verdad tiene la unidad.

**Alternativas descartadas.** Bloquear la asignación: dejaría salidas sin unidad por un detalle. Avisar al pasajero del cambio: queda como idea aparte. Avisar por correo al dueño: ruido sin acción clara.

**Consecuencias.** Sin comodidades prometidas no hay aviso (los horarios existentes quedan así hasta que la empresa las marque). Una unidad que el tablero no lista (inactiva o de otro mapa de puestos) no genera aviso porque no se conocen sus comodidades. El aviso es de la pantalla; la API no rechaza nada.

## ADR-285 — Operación del panel: espera a la vista, cámara compartida y listas acotadas

**Contexto.** Las pantallas del grupo Operación mostraban listas sin decir cuánto llevaba esperando cada asunto, mezclaban lo pendiente con lo ya atendido, y tenían fallos de lectura: la bandeja de soporte con la pestaña «Cerradas» enseñaba las 200 más viejas (orden ascendente con tope), y las incidencias offline contaban las pendientes como «revisadas». El escáner del personal solo aceptaba el código pegado, aunque la cámara ya existía en Validar boletos (ADR-278).

**Decisión.** En cada pantalla: lo pendiente primero y el que más espera arriba, con su espera (`waitLabel`, en minutos, horas o días) y, pasado el límite de su cola (`ADMIN_QUEUE_LATE_HOURS`, 10 min para taxis sin conductor), la marca de atrasada; lo ya atendido, aparte y acotado a las últimas 10 o 20. Soporte cuenta por estado en la base de datos (`GET /admin/support/tickets/counts`) y ordena las cerradas de la más reciente. Las acciones que no se deshacen (atender una emergencia, aceptar o no un reporte offline) piden confirmar (ADR-333). El lector de QR por cámara pasa a un componente compartido (`QrCamera`) que usan Validar boletos y el Escáner del personal; el escáner envía el código leído por el mismo formulario, así el resultado y la auditoría son los de siempre.

**Consecuencias.** Sin migraciones. La espera se calcula al cargar la página (se recarga sola en las pantallas que ya lo hacían). Las listas cortadas por la API (200) siguen sin mostrar más: el aviso de cada pantalla lo dice.

## ADR-334 — Las apps se refrescan al llegar un aviso push, y el sondeo del taxi baja a 15 s

**Contexto.** Las apps no tienen tiempo real: el pasajero consultaba el estado del taxi cada 5 s y el conductor su tablero cada 5 s, aunque casi nunca hubiera cambios, y las notificaciones push que ya llegan con la app abierta solo mostraban el banner.

**Decisión.** Un aviso que llega con la app abierta emite una señal (`push-signal` en `@vtp/mobile-core`). `usePolling` (ambas apps) pide los datos al instante cuando la señal llega y la pantalla está al frente, y la campana (`useInbox`) también. Con eso el sondeo es solo una red de seguridad: el del taxi (pasajero y conductor) pasa de 5 s a 15 s. No hay cambios en la API: los avisos ya se envían después de confirmar la acción, así que el dato está en la base cuando llega el push.

**Consecuencias.** Menos peticiones y batería con la misma sensación de inmediatez; si el push no llega (permiso denegado, Expo Go) la pantalla se actualiza como mucho cada 15 s. Un SSE solo para el taxi queda para cuando haga falta bajar más la latencia.

## ADR-286 — Conciliar los pagos informados con los movimientos del banco pegados

**Contexto.** Con pago móvil y transferencia verificados a mano (ADR-027), quien confirma busca cada número de operación en su banco, uno por uno. No hay integración bancaria ni se va a pagar una.

**Decisión.** «Conciliar con el banco» (Cobros de la empresa que cobra y Pagos del admin): la persona pega los movimientos copiados de su banco y el navegador marca cada pago informado como _coincide_ (la línea trae el número de operación, completo o sus últimos dígitos, y el mismo monto), _monto distinto_ o _no aparece_. Un botón confirma solo los que coinciden, hasta 50 por clic, con el mismo `confirm` de siempre (un pago a la vez, con su auditoría y el bloqueo de confirmar el propio). La comparación es texto puro en `shared-types` (`matchStatement`): entiende `1.234,56` y `1,234.56`, ignora fechas y el número tras «Ref», exige 4 caracteres mínimos de referencia.

**Alternativas descartadas.** Integración con bancos o lectura automática del estado de cuenta: costo y dependencia externa. Guardar lo pegado: son datos bancarios de terceros sin necesidad. Confirmar sin que una persona pulse el botón: el dinero lo decide una persona.

**Consecuencias.** Sin cambios de API ni de base de datos. Un movimiento ambiguo (número repetido en otra línea) se resuelve a favor de coincidir si alguna línea trae el monto; por eso el botón avisa que se confirma solo si el banco muestra ese dinero. Un banco que exporte con otro formato de monto puede dar «no aparece»: se cae al método manual.

## ADR-287 — SOS: «Tomar la alerta» y recordatorio a todo el personal si nadie responde

**Contexto.** El SOS (ADR-043) avisaba una sola vez al equipo con `safety.manage` y se cerraba escribiendo qué se hizo. Si ese aviso no se veía (teléfono en silencio, nadie en turno) no pasaba nada más, y dos personas podían actuar a la vez sin saberlo.

**Decisión.** Dos pasos nuevos, decididos por el dueño del producto. (1) **Tomar la alerta**: `POST /admin/safety-incidents/:id/claim` guarda quién y cuándo (`claimed_at`, `claimed_by`); el resto ve «La atiende …». Tomar la propia otra vez no hace nada; la de otro da `RELOAD_AND_RETRY`. Cerrar una sin tomarla cuenta como tomada. (2) **Escalada**: cada 10 s el servicio revisa las alertas abiertas sin tomar; a los 3 minutos (`SAFETY_ESCALATION_MINUTES`) y luego cada 3 se avisa a **todo el personal de la plataforma** (administración, soporte, finanzas y revisión; push y correo) con el tiempo que lleva sin atender. El `UPDATE … RETURNING` que marca el recordatorio es el que lo reclama, así que con varias instancias de la API cada recordatorio sale una vez. Se omite con `NODE_ENV=test`; las pruebas llaman a `sweepEscalations()`.

**Alternativas descartadas.** Avisar a un contacto de confianza de la persona: pide pantallas, datos personales y revisión legal. Escalar solo a quien ya tenía el permiso: ya recibió el primer aviso. Cerrar sola la alerta tras un tiempo: nunca debe cerrarse sin una persona.

**Consecuencias.** Migración 0168 (4 columnas y un índice parcial de las alertas sin tomar). Sin tope de recordatorios: insiste hasta que alguien la tome. No hay llamada ni SMS: sigue siendo push y correo, así que un equipo sin conexión no se entera.

## ADR-288 — Prueba de carga con un script de Node, sin herramientas nuevas

**Contexto.** La guía de resistencia pedía medir la hora pico «con k6» y no había nada hecho. k6 es un programa aparte que instalar, mantener y aprender, y el proyecto lo mantiene una sola persona.

**Decisión.** `infrastructure/scripts/load-test.mjs` (Node 24, `fetch` incluido, sin dependencias) simula curiosos (búsqueda de salidas y mapa de puestos) y compradores (cuenta de invitado y apartar puestos), imprime p50/p95/p99 por tipo de petición y sale con código 1 si hay errores 5xx, peticiones sin respuesta, rechazos inesperados o lecturas lentas (`--browse-p95-ms`, 800 por defecto). Los conflictos de puesto (409) y el límite de peticiones (429) se cuentan aparte y no la hacen fallar. Escribe en la base, así que se niega a correr contra un anfitrión que no sea la máquina propia o una red privada salvo con `--allow-remote`. La lógica pura está en `load-test-lib.mjs`, con pruebas en `pnpm test:scripts`. La guía `docs/deployment/load-and-recovery.md` explica cómo correrla, leerla y registrar el resultado, y ordena el ensayo de recuperación con los procedimientos que ya existían (copias, `restore-check.sh`, fallos a propósito).

**Alternativas descartadas.** k6: más potente (rampas, métricas por escenario) pero una herramienta más. Un servicio de carga en la nube: costo y datos fuera. Inventar un procedimiento nuevo de respaldos: ya existían y solo faltaba ordenarlos como ensayo.

**Consecuencias.** Un solo proceso de Node genera la carga de un VPS pequeño, no la de miles de usuarios: sirve para encontrar el primer cuello de botella, no para dimensionar un lanzamiento masivo. Las pruebas del script se hicieron contra una API simulada; contra la API real con base de datos todavía no se ha corrido y las cifras reales están pendientes. Con una sola IP choca con los topes por IP: hay que subir `RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_MAX` y `GUEST_MAX_PER_IP_HOUR` en la copia que se mide.

## ADR-289 — Red y tarifas del panel: catálogo filtrable, edición de paradas y confirmaciones

**Contexto.** El catálogo de paradas solo se buscaba por texto, sin paginar y sin poder corregir un nombre, una dirección o unas coordenadas mal escritas (solo zona y activa); las zonas, las tarifas oficiales y las bajas no mostraban dónde mirar primero, y pausar una zona (deja de vender) o apagar las invitaciones no pedían confirmar (ADR-282).

**Decisión.** Las cifras de cada pantalla enlazan a la lista ya filtrada; las listas ordenan por lo más grave (mayor rebaja, mayor sobreprecio). El catálogo de paradas filtra y pagina en el servidor web sobre `GET /admin/stops` (el catálogo es de cientos, no de miles) con los chips de `ActiveFilters`, y `PATCH /admin/stops/:id`, que ya existía, se usa también para editar nombre, tipo, ciudad, estado, dirección y coordenadas. Acciones que cambian lo que venden los pasajeros piden confirmar.

**Consecuencias.** Sin cambios de API ni migraciones. Si el catálogo creciera a miles de paradas habría que mover el filtro y la paginación a la API.

## ADR-335 — La app de pasajero guarda la última respuesta de sus pantallas

**Contexto.** La caché de respuestas (ADR-051) existía solo en la app de transportista. Sin señal, el pasajero veía un error en lugar de lo último que vio (paradas, ayuda, sus viajes), aunque casi todo cambia poco.

**Decisión.** El almacén sellado pasa a `@vtp/mobile-core` (`createSealedResponseCache`, con el archivo de cada app como adaptador) y lo usan las dos apps. En la de pasajero se guardan las respuestas con sesión (`/me/...`) y, con `cache: true` en `useApi`, algunos catálogos públicos: paradas, terminales de taxi, rutas del catálogo, ayuda y contacto, paquetes de viajes. Nunca se muestran desde el teléfono las respuestas que caducan en segundos (asientos libres, estado del pago, posición en vivo). Mismos plazos y cifrado que en transportista: 3 días, 120 entradas, archivo sellado con la clave del dispositivo, borrado al cerrar sesión o entrar otra cuenta. Una pantalla servida desde la copia muestra «Actualizados el… a las…» (es/en/pt-BR). Con perfil guardado, la app abre sin señal en lugar de la pantalla de «no disponible».

**Consecuencias.** Sin cambios en la API. Una pantalla nueva con un catálogo público lento de cambiar puede pedir `cache: true`; una con datos que caducan, no.

## ADR-290 — Gastos por unidad: la empresa anota lo de su vehículo y se ve la rentabilidad por unidad

**Contexto.** Los costos de una salida dependían de que cada conductor decidiera compartir los suyos (ADR-199). Una empresa con buses no podía anotar lo que ella paga por una unidad (gasolina, repuestos, peajes) ni ver cuánto deja cada vehículo.

**Decisión.** Tabla `vehicle_expenses` (migración 0169): la empresa anota gastos por vehículo (tipo, monto, moneda, día, nota, quién). Lo hacen quienes tienen `finance.manage` (dueño y finanzas; decidido por el dueño del producto) y lo leen los de `finance.view`, en la ficha del vehículo (`/organizations/:id/vehicles/:vehicleId/expenses`). `GET /organizations/:id/reports/unit-profitability` agrupa por unidad lo ganado en el libro (como la rentabilidad por salida, solo salidas con unidad asignada), los gastos de la empresa fechados en el rango y los que los conductores comparten en esas salidas; el resultado no convierte monedas (solo donde hay gastos en la moneda en que ganó, o no ganó nada). «Peaje» (`toll`) se agrega a los tipos de gasto de todos, incluidos los conductores. La cuenta pura está en `unit-profitability.ts`, con pruebas.

**Alternativas descartadas.** Reutilizar `driver_expenses` con un usuario «empresa»: mezcla gastos privados con los de la empresa. Obligar a los conductores a compartir: ADR-199 los protege. Evitar el doble conteo con una regla automática: no hay forma fiable de saber que dos gastos son el mismo; la guía lo advierte.

**Consecuencias.** Si el conductor comparte un gasto que la empresa también anotó, se cuenta dos veces. Las salidas sin vehículo asignado no aparecen por unidad. Un gasto anotado en un día sin salidas de esa unidad resta igual (es el costo de tenerla). Sin edición de un gasto: se borra y se vuelve a anotar. Esta migración y la del SOS (ADR-287, PR #641) usaban el número 0168: esta quedó como 0169.

## ADR-291 — Dinero y pendientes de Red: cifras que piden acción y confirmación de lo que cambia el cobro

**Contexto.** Reembolsos y Liquidaciones no decían cuánto había por hacer ni desde cuándo, y varias acciones que cambian lo que se cobra o se factura (tasas de respaldo, datos fiscales, tasa escrita a mano) o lo que se vende (paquetes, transporte fluvial, carga masiva) se guardaban sin confirmar (ADR-282).

**Decisión.** Cada pantalla abre con las cifras de lo que requiere acción, calculadas con los datos que ya carga (sin endpoints nuevos); los montos se suman por moneda, nunca entre monedas. Las acciones anteriores piden confirmar con el texto de lo que ocurre.

**Consecuencias.** Sin cambios de API ni migraciones. Pagos y la ficha de cada empresa en Liquidaciones ya tenían cifras y confirmaciones y no cambian.

## ADR-292 — Cuentas y accesos del panel: cifras y confirmación de lo que da o quita acceso

**Contexto.** Cambiar los permisos de un rol, el rol de una persona, su correo o teléfono, o desbloquearla cambia quién puede entrar y qué puede hacer, pero se guardaba sin confirmar (ADR-333). Entrega de avisos y Roles no mostraban de entrada dónde mirar.

**Decisión.** Las cifras se calculan con los datos que cada pantalla ya carga, y las de entrega filtran el registro. Las acciones que dan, quitan o devuelven acceso o cambian los datos con los que alguien entra piden confirmar con el texto de lo que ocurre.

**Consecuencias.** Sin cambios de API ni migraciones. La lista de Usuarios ya tenía vistas rápidas, filtros con chips y paginación, y no cambia.

## ADR-294 — Mapa en vivo del pasajero: sin recentrado forzado, marcador que se desliza y botón «Centrar»

**Contexto.** `LiveMap` y `DriverMap` pasaban `region` como propiedad controlada: con cada actualización (cada 10–15 s) el mapa volvía al encuadre y se perdía cualquier desplazamiento o zoom del pasajero, y el coche saltaba de un punto a otro.

**Decisión.** El mapa usa `initialRegion` y se mueve con `animateToRegion` solo mientras sigue a los coches; en cuanto la persona lo arrastra o hace zoom deja de seguirlos y aparece el botón «Centrar» (es/en/pt-BR) para volver a hacerlo. Cada coche es un marcador animado (`Marker.Animated`) que se desliza hasta su nueva posición y se orienta según su último movimiento (rumbo entre dos posiciones, ignorando movimientos de menos de 8 m para que el GPS parado no gire el icono). `DriverMap` reutiliza `LiveMap`, con la recogida como pin fijo. La geometría (encuadre, rumbo) está en `lib/map-geometry.ts` con pruebas. No cambia la API.

**Consecuencias.** No probado en un teléfono (Google Maps en Android y Apple Maps en iOS); conviene revisar el deslizamiento del marcador en ambos.

## ADR-293 — Gastos por unidad: enlazar el gasto de la empresa con el que compartió el conductor

**Contexto.** ADR-290 sumaba los gastos de la empresa y los compartidos por los conductores; si era el mismo dinero (el conductor pagó el combustible y la empresa lo anotó después), se restaba dos veces y la unidad parecía peor de lo que era. La guía solo pedía no anotarlo.

**Decisión.** `vehicle_expenses.covers_driver_expense_id` (migración 0170, índice único parcial): un gasto de la empresa puede decir que es el mismo que uno compartido por un conductor, y solo el de la empresa se resta (el del conductor sigue existiendo y privado/compartido como antes). Nada se borra y lo decide una persona (`finance.manage`): `PUT …/vehicles/:vehicleId/expenses/:expenseId/covers` (`{ driverExpenseId }`, `null` lo quita) y `coversDriverExpenseId` al crear. Solo se puede cubrir un gasto compartido en una salida de ese vehículo y de esa empresa, que otro gasto no cubra ya. `GET …/expenses/shared` lista los compartidos de la unidad sin cubrir (últimos 60 días). Una función sin efectos (`looksLikeSameExpense`: mismo tipo y moneda, ±3 días, monto dentro del 10 % del mayor) solo **sugiere**: cada gasto de la lista trae `possibleMatches`, y el reporte «Por unidad» trae `linkedExpenses` y `possibleDuplicates` (y el total). El formulario obliga a decidir antes de guardar cuando hay compartidos sin cubrir («Sí, es…» / «No, es otro gasto»).

**Alternativas descartadas.** Descartar duplicados en silencio (puede ocultar un gasto distinto parecido). Una sola fuente por unidad (pierde lo que aporta la otra). Borrar el gasto del conductor (es suyo y privado por defecto, ADR-076).

**Consecuencias.** Si nadie enlaza, el reporte sigue sumando los dos, pero ahora lo marca. El enlace no exige que los montos coincidan (puede ser un pago parcial); se resta el de la empresa. El conductor que deja de compartir el gasto lo saca del reporte como antes. El aviso al guardar solo cubre lo que el conductor ya compartió; si lo comparte después, queda como posible duplicado en la lista y en el reporte.

## ADR-296 — Comunidad del panel: lo urgente primero y confirmación al moderar

**Contexto.** Moderar reseñas y reportes de vías cambia lo que ven los pasajeros (promedios, avisos de ruta), pero se hacía sin confirmar (ADR-333); la cola de vías no ponía primero lo que varias personas dicen que ya pasó y las reseñas no se podían acotar a las críticas duras ni a las ocultas.

**Decisión.** Cifras con los datos que cada pantalla ya carga; vistas por query (`?show=`) para reseñas; orden de vías por urgencia (ya pasó, sin verificar, resto; más antiguo primero) y tiempo restante hasta el vencimiento de 48 horas; confirmación en ocultar, restaurar, verificar, resolver y descartar.

**Consecuencias.** Sin cambios de API ni migraciones. Reseñas muestra las 50 más recientes de la vista.

## ADR-295 — Transportistas del panel: cifras que piden acción y confirmación de lo que reubica o habilita

**Contexto.** Levantar una suspensión, guardar la escalera de niveles (reubica a todos), las reglas de excepciones de documentos, crear una línea o generar un código de acceso se guardaban sin confirmar (ADR-333); las pantallas no decían de entrada cuántos casos requerían atención ni mezclaban bien lo abierto con la historia.

**Decisión.** Cifras con los datos que cada pantalla ya carga; lo abierto primero y la historia acotada a las últimas 10; confirmación con el texto de lo que ocurre en esas cinco acciones.

**Consecuencias.** Sin cambios de API ni migraciones.

## ADR-298 — Avisos en vivo del taxi por SSE (PostgreSQL NOTIFY, sin servicio extra)

**Contexto.** Pasajero y conductor sondeaban cada 5 s el estado del taxi (y el tablero de solicitudes); bajarlo a 15 s (ADR-334) dejaba el mapa hasta 30 s atrasado. Los WebSockets exigen un servicio con estado y sesión pegajosa; aquí solo hace falta que el servidor avise «algo cambió».

**Decisión.** Dos flujos SSE (`GET /me/taxi-rides/:id/stream` para el pasajero dueño de la carrera y `GET /me/taxi/stream` para el tablero del conductor) que emiten `ready` al conectar, `changed` cuando hay algo nuevo y `ping` cada 20 s; terminan a los 10 minutos y la app reconecta y recarga. El aviso no lleva datos: la app pide la carrera con la API de siempre, así que quién ve qué se decide en un solo lugar. Los cambios los anuncia PostgreSQL: triggers (migración 0172) hacen `pg_notify('taxi_events', …)` con ids y estado en cada cambio de `taxi_rides` y cada posición nueva de `driver_presence`; cada instancia de la API escucha con una conexión (`LISTEN`, con reconexión y un `resync` al volver) y reparte a sus flujos con un máximo de un `changed` por segundo. Funciona con varias instancias y sin Redis. En las apps, `useEventStream` (XMLHttpRequest, porque `fetch` de React Native no lee cuerpos en streaming): mientras el flujo está abierto el sondeo baja a 60 s y es solo una red de seguridad; sin flujo vuelve a 5 s. Caddy no almacena en búfer (`flush_interval -1`); la web sigue con `router.refresh()`.

**Consecuencias.** Un trigger más por escritura en `taxi_rides` y en la posición del conductor (barato). Cada pasajero con carrera abierta y cada conductor en el tablero mantienen una conexión HTTP; el límite práctico es el de conexiones del proceso Node, no la base de datos. Lo mismo para la reserva de autobús: ADR-303.

## ADR-297 — Sitio web del panel: lo que falta por traducir o escribir, a la vista, y confirmación al publicar

**Contexto.** Guardar el nombre de la marca, el menú y la portada cambia la web pública para todos y se hacía sin confirmar (ADR-333). Turismo y Destinos no decían qué ofertas se veían en español en los otros idiomas ni qué ciudades seguían sin texto.

**Decisión.** Cifras y filtros con los datos que cada pantalla ya carga (filtros por query en Turismo y Destinos); las ofertas publicadas sin título en inglés o portugués y las ciudades sin texto se marcan y salen primero o se pueden filtrar; confirmación al guardar marca, portada y menú, y al cargar el contenido base de ayuda.

**Consecuencias.** Sin cambios de API ni migraciones.

## ADR-336 — Doble conteo de gastos: enlace automático, aviso al compartir después y diferencia con motivo

**Contexto.** ADR-293 dejó tres límites: si nadie enlazaba, el reporte seguía sumando los dos gastos (solo lo marcaba); si el conductor compartía el gasto después de que la empresa lo anotara, solo quedaba como posible duplicado, sin avisar; y el enlace no exigía que los montos coincidieran, de modo que se podía enlazar cualquier cosa sin dejar rastro del porqué.

**Decisión.** Migración 0171. (1) **Enlace automático solo si es idéntico**: si al anotar un gasto no se dice nada («No, es otro gasto» envía `notDuplicate`) y hay **un solo** gasto compartido sin cubrir con el mismo tipo, moneda, día y monto, el sistema lo enlaza (`cover_auto`, auditoría `vehicle.expense_linked` con `automatic`). Lo mismo cuando el conductor comparte después (`VehicleExpensesService.afterShared`, tras guardar y fuera de transacciones, sin romper nunca la petición del conductor): si hay exactamente un gasto idéntico de la empresa sin enlazar se enlaza; si solo hay parecidos queda como sugerencia. En ambos casos se avisa (aviso `expense_duplicate`, bandeja + push, es/en/pt-BR) al dueño y a quien lleva las finanzas, con enlace a la empresa. (2) **Recordatorio semanal** (`ExpenseDuplicatesDigestService`, mismo patrón que el resumen de rentabilidad, tabla `expense_duplicate_digests` por empresa y lunes, no corre en `NODE_ENV=test`): lista las placas con gastos de la empresa sin enlazar ni descartar que se parecen a uno compartido; el mensaje sale una vez por semana mientras haya pendientes. (3) **Diferencia con motivo**: enlazar es posible solo en la misma moneda (`EXPENSE_COVER_CURRENCY`); si el monto o el tipo difieren, el motivo (3 a 200 caracteres, `coverNote`) es obligatorio (`EXPENSE_COVER_NOTE_REQUIRED`), se guarda, y la lista y el formulario muestran la diferencia con signo (`coverDifference`, empresa menos conductor); se sigue restando el de la empresa. (4) **«No es duplicado»** (`duplicate_reviewed_at`): lo marca quien dice «No, es otro gasto» al guardar o el botón de la lista; ese gasto no se sugiere, no se enlaza solo, no se recuerda y no cuenta en `possibleDuplicates`. Quitar un enlace hecho por el sistema también lo marca, para que no se vuelva a enlazar solo.

**Alternativas descartadas.** Enlazar solo por parecido (puede ocultar un gasto distinto: ADR-293). Exigir montos iguales (impide pagos parciales y propinas reales). Avisar a todo el equipo (solo quien maneja el dinero puede decidir).

**Consecuencias.** Un gasto idéntico anotado en silencio se enlaza sin que nadie lo vea hasta el aviso: se puede deshacer con «Quitar enlace». Si dos gastos de la empresa son idénticos a uno compartido, ninguno se enlaza solo (hay ambigüedad) y queda la sugerencia. El recordatorio semanal se calcula sobre los últimos 60 días de gastos de la empresa. Pendiente de medir con una base grande (el recordatorio lee hasta 5000 gastos por empresa).

## ADR-299 — Métricas: comparar con el periodo anterior sin pagar por ello si falla

**Contexto.** Las cifras de Métricas se veían sin referencia: no se sabía si un periodo era bueno o malo, y las que apuntan a trabajo pendiente (reembolsos, problemas) no llevaban a su pantalla.

**Decisión.** La página pide también las métricas del periodo anterior de la misma duración (`previousPeriod`) en paralelo, y la variación se calcula en el servidor web con `percentChange` (sin cifra si el periodo anterior no tuvo nada). Si esa segunda lectura falla se ignora y se muestra solo el periodo actual. Como el fallo se traga, la página declara `await connection()` antes (Cache Components: si no, el prerender confunde el aborto con un error).

**Gráficos.** El tipo de gráfico sigue al trabajo del dato, no al componente que ya existía: una serie en el tiempo es una **línea con área** (`TrendChart`), una división de un total en pocas partes es una **barra segmentada con leyenda** que lleva nombre, cifra y porcentaje (`SegmentedBar`, hasta 6 partes), una cifra con su historia lleva una **mini línea** (`Sparkline`, `PortalStat trend`) y una espera frente a su límite un **medidor** (`Meter`, `PortalStat meter`). Las **barras horizontales** (`HBars`) se quedan para comparar empresas y rutas. No se usan tortas ni anillos. Todo es SVG y CSS sin script ni dependencias, con los colores del tema (modo oscuro incluido); el valor se lee al pasar el cursor por cada punto (título nativo). Se retira `WeekBars`.

**Consecuencias.** Sin cambios de API ni migraciones; una lectura más por visita (el cálculo de métricas del servidor se repite para el periodo anterior). Los puntos no tienen una línea guía ni un tooltip propio, solo el título nativo.

## ADR-300 — Mapa del viaje en la app del conductor de taxi y mapa compartido en mobile-core

**Contexto.** El conductor con un viaje aceptado solo tenía un botón que abría Google Maps con un pin del pasajero: no veía su posición junto a la del pasajero y la app de transportistas no tenía ningún mapa. El mapa en vivo del pasajero (ADR-294) vivía solo en esa app.

**Decisión.** `LiveMap` y su geometría pasan a `@vtp/mobile-core` (con su variante web vacía); `react-native-maps` es dependencia entre pares del paquete y de la app de transportistas, que toma `GOOGLE_MAPS_ANDROID_API_KEY` en `app.config.ts` como la de pasajeros. En «Tu viaje» (aceptado o en curso, con la ubicación del pasajero compartida) el conductor ve el mapa con su posición (`useOwnPosition`, solo con el permiso que ya dio al conectarse; no se envía a ningún lado) y el pin del pasajero; «Cómo llegar» abre la navegación del teléfono con la ruta hasta el pasajero. No se dibuja la ruta dentro de la app: eso exigiría una API de rutas de pago; la navegación del teléfono ya da la ruta real y las indicaciones.

**Consecuencias.** La app de transportistas necesita una compilación nueva (módulo nativo) y la clave de Google Maps restringida a su paquete (`ve.vtp.transportistas`) para Android. No probado en un teléfono.

## ADR-301 — Trazado real de las rutas

**Contexto.** Las rutas solo guardaban paradas: el mapa del viaje dibujaba una línea recta punteada entre origen y destino, que en carretera no dice nada. Una API de rutas (Google Directions) es de pago y el sandbox/producción no deben depender de un servicio externo para pintar un mapa.

**Decisión.** Cada ruta puede tener un trazado: la tabla `route_geometries` (una fila por ruta, puntos `[lat, lng]` en orden, cantidad y kilómetros). La empresa lo carga en el portal (tarjeta «Trazado en el mapa» de la ruta, permiso `routes.manage`) subiendo un archivo GPX o GeoJSON (se exporta de OpenStreetMap con BRouter/GraphHopper/Google My Maps, o se graba con un GPS); el archivo no se guarda: se valida (dos puntos como mínimo, todos dentro de Venezuela, para cazar latitud/longitud invertidas), se simplifica con Douglas–Peucker (5 m, duplicando la tolerancia hasta 1500 puntos como máximo) y se guarda el resultado. Si la ruta no tenía `distance_km`, se rellena con el largo del trazado. `PUT/GET/DELETE /organizations/:id/routes/:routeId/geometry` (auditado) y `GET /catalog/routes/:routeId/geometry` público para rutas activas (caché de 5 min). La app de pasajeros dibuja la línea real en `TripMap` (resultados), en el mapa de la ruta en vivo y en el del carro de la reserva (`LiveMap` recibe `line`); sin trazado, igual que antes. El portal muestra una vista previa en SVG.

**Consecuencias.** Es solo dibujo: tarifas, horarios, desviaciones y ETA siguen usando las paradas (ADR-304 lo usa para la ETA y el desvío). No hay importación automática desde un servicio de rutas: la empresa sube el archivo. Una ruta nueva sin trazado se ve como hasta ahora.

## ADR-302 — Límite de solicitudes por IP: cubeta aparte para sesiones iniciadas

**Contexto.** El límite global era de 120 solicitudes por minuto por IP para todo. Con el tiempo real (sondeo cada 5 s, SSE, mapas) cada teléfono gasta ~15-25 por minuto: unos diez teléfonos tras la misma IP (el wifi de un terminal, un CGNAT móvil) agotaban el límite y todos recibían 429.

**Decisión.** Dos cubetas por IP en el `ThrottlerGuard`: `default` (`RATE_LIMIT_MAX`, 120) para solicitudes sin `Authorization: Bearer`, y `signed` (`RATE_LIMIT_SIGNED_MAX`, 1200) para las que lo traen. El token no se valida en ese punto (lo hace `AuthGuard` después): un encabezado falso solo compra el límite alto, nunca uno ilimitado, y las solicitudes anónimas no gastan la cubeta de las sesiones ni al revés. `AuthThrottle` (login, códigos, registro) aplica su límite estricto en las dos cubetas, así que un encabezado falso no lo salta.

**Consecuencias.** Un terminal con ~50 teléfonos ya cabe. Quien inunde con tokens falsos tiene 10 veces más margen que antes antes de recibir 429, a cambio de que sus solicitudes fallen en 401 sin tocar la base de datos. Se descartó limitar por usuario con el token como clave: un atacante rotaría tokens falsos y tendría una cubeta nueva cada vez.

## ADR-303 — Avisos en vivo de la reserva de autobús (SSE)

**Contexto.** La pantalla de una reserva no se actualizaba sola (el pago confirmado solo llegaba por la notificación push o al reabrirla) y el mapa del carro sondeaba cada 10 s. El taxi ya empuja sus cambios por SSE (ADR-298); era lo pendiente de ese ADR.

**Decisión.** Misma técnica que ADR-298, sin Redis: la migración 0174 añade triggers que avisan con `NOTIFY booking_events` cada cambio de estado de una reserva y de su pago (`bookings`, `payments`) y de un viaje (`trips`), y cada posición nueva del carro (`trip_positions`); el aviso solo lleva ids. `BookingEventsService` escucha en una conexión por instancia y `GET /me/bookings/:bookingId/stream` (solo el dueño; 404 a otro) empuja `ready`/`changed`/`ping` (como el taxi: máximo uno por segundo, 10 min de vida). La app de pasajeros abre el stream mientras la reserva está retenida o pagada: al recibir `ready`/`changed` recarga la reserva y el mapa del carro; con el stream abierto el sondeo del carro baja de 10 s a 60 s. El stream solo dice «algo cambió»: la app pide los datos y quién ve qué se decide en un solo lugar (el retraso del mapa público, ADR-063, sigue aplicándose en `/live`).

**Consecuencias.** Un trigger más por escritura en esas cuatro tablas (barato; las posiciones llegan cada 10 s por viaje). Un servicio de escucha casi igual al del taxi (`BookingEventsService`): si aparece un tercer canal conviene extraer la base común. No probado en un teléfono ni tras el Caddy real (ya tiene `flush_interval -1` de ADR-298).

## ADR-304 — El trazado de la ruta mide la ETA y el desvío

**Contexto.** ADR-301 dejó el trazado solo como dibujo: la hora de llegada estimada y el aviso de desvío (ADR-178) seguían usando las líneas rectas entre paradas. En una carretera con curvas, un carro que va por la vía parece «desviado» y su avance se calcula mal.

**Decisión.** Si la ruta tiene trazado (`route_geometries`), `LiveMapService` lo usa (caché de 60 s por ruta): el **desvío** se mide contra la línea del trazado en vez de la de las paradas, y la **ETA** ubica cada parada y el carro a lo largo del trazado (`track.ts`: distancia recorrida y distancia al trazado) e interpola el horario por distancia recorrida entre las dos paradas en que va (el retraso se calcula igual que antes). Si el trazado no encaja con las paradas (una parada a más de 1,5 km, o paradas en otro orden a lo largo del trazado) la ETA vuelve a las rectas entre paradas; sin trazado todo funciona como antes. Los barcos siguen sin medirse (ADR-203).

**Consecuencias.** Mejor ETA y menos falsos desvíos en rutas con curvas, sin cambios de esquema ni de app. Un trazado nuevo o cambiado se aplica en menos de un minuto. Un trazado de mala calidad (con un tramo que no es de la ruta) ahora afecta lo que se mide: la vista previa del portal ayuda a revisarlo.

## ADR-305 — Carros agrupados en el mapa cuando son muchos

**Contexto.** El mapa de una ruta con muchos carros en camino (`route-live`) se llenaba de marcadores animados encimados, ilegibles y pesados de dibujar.

**Decisión.** `LiveMap` agrupa los carros por cuadrícula (`clusterMarkers`, en `map-geometry`) a partir de 12 carros: el mapa se divide en unas 6 celdas a lo ancho según el zoom visible y los carros de una misma celda se muestran como un círculo con su cantidad; al tocarlo el mapa se acerca a esos carros. Al acercarse, las celdas se achican y los carros se separan solos; con menos de 12 carros, o muy cerca (celda menor de ~50 m), no se agrupa. Los puntos fijos (recogidas) nunca se agrupan. Solo cambia el dibujo: la API y los datos no cambian, y se reagrupa únicamente con un cambio real de zoom (más de 15 %).

**Consecuencias.** Solo en la app; probado con pruebas de la función de agrupación, no en un teléfono. Un grupo muestra la cantidad pero no los asientos libres de cada carro: hay que acercarse o tocar para verlos.

## ADR-337 — Mapa en la web del seguimiento del taxi

**Contexto.** Las páginas públicas de seguimiento (`/taxi/<token>`) y de viaje compartido (`/taxi/shared/<token>`) solo tenían un enlace «Ver dónde está el conductor» que abría Google Maps; la persona que sigue el taxi desde el navegador no veía el mapa en la página.

**Decisión.** `DriverMap` incrusta el mapa de OpenStreetMap (`openstreetmap.org/export/embed.html`) en un `iframe` con un marcador sobre la última ubicación del conductor y unos 600 m alrededor; la página ya se refresca sola cada 15 s y el mapa con ella. El enlace a Google Maps se mantiene debajo. Se descartó Leaflet: añadiría una dependencia y su CSS, y obligaría a cargar teselas desde nuestro código con las condiciones de uso de OSM; el `iframe` no necesita script propio ni cambia el CSP, va con `sandbox`, `referrerPolicy="no-referrer"` y carga diferida.

**Consecuencias.** Mientras la ubicación existe, el navegador de quien tiene el enlace consulta openstreetmap.org (la ubicación del conductor ya era visible para esa persona; el sitio de OSM recibe ese punto). El marcador salta cada 15 s en vez de deslizarse. Si OSM deja de permitir la inserción o el tráfico crece mucho, hay que pasar a teselas propias o de pago. No probado en un navegador real (los e2e no tienen red hacia OSM).

## ADR-306 — Moto y taxi sin crear cuenta, con teléfono de contacto y paradas con buscador

**Estado:** aceptada. **Fecha:** 2026-12-26.

**Contexto.** Comprar un boleto de bus ya se podía sin cuenta (invitado, ADR-034), pero pedir un taxi o una moto mandaba a iniciar sesión con correo. En Casacoima, con poca señal y gente que quizá no usa correo, la moto es el servicio más corto y frecuente. Además el pedido por tramo no pedía teléfono: el conductor solo recibe el del pasajero si la cuenta lo tiene verificado, así que con un invitado o una cuenta de correo no tenía cómo llamar. Y origen y destino eran listas con todas las paradas de la zona, que crecen con el levantamiento real.

**Decisión.**

- «Pedir taxi o moto» (terminal y tramo) ofrece **Continuar sin crear cuenta** (`StartWithoutAccount`, el mismo componente que usa el boleto de bus) o iniciar sesión. La API ya aceptaba invitados en `/me/taxi-rides` (el bot de WhatsApp pide a nombre de un invitado); se agregó una prueba e2e que lo fija.
- El pedido por tramo lleva un campo de **teléfono**: obligatorio si la cuenta no tiene teléfono verificado, opcional (pero válido si se escribe) si lo tiene. La app solo descarta texto obviamente malo (10 a 13 dígitos); la API valida de verdad. La dirección de recogida **sigue siendo opcional**: sin ella el conductor va a la parada (decisión de ADR-028); el teléfono es lo que permite encontrarse.
- Origen y destino se eligen con `StopSelect`: unas pocas paradas, un buscador cuando hay más de seis y, en el origen, **Usar mi ubicación** (la parada más cercana, a menos de 30 km, calculada en el teléfono como en ADR-064; la posición no se envía). `nearestStop` y `filterStops` son funciones puras con pruebas.

**Consecuencias.** Un invitado pierde sus viajes si pierde el teléfono (puede crear cuenta después y conservarlos, ADR-034). **Los paquetes de viajes siguen pidiendo cuenta**: son dinero prepagado y un invitado que pierde el teléfono lo perdería. No cambia la API, ni la base de datos, ni las tarifas.

## ADR-307 — Metas de la plataforma en el admin

**Contexto.** No había un lugar donde ver qué queremos lograr (dinero, uso, calidad, estrategia) ni cuánto falta. Las métricas (`/admin/metrics`) dicen qué pasó, no contra qué se compara.

**Decisión.** Tabla `goals` (migración 0175) con dos clases: `metric`, una cifra del catálogo `GOAL_METRICS` (comisión, ventas brutas, reservas pagadas, usuarios nuevos, empresas activas, carreras de taxi y moto completadas) con período (`month` o `quarter`, el que contiene hoy en hora de Venezuela), meta y moneda cuando es dinero; y `milestone`, un hito sin cifra con estado `pending`/`in_progress`/`done` y fecha límite opcional. Una restricción de la tabla impide mezclar los campos. El avance de las metas con cifra no se guarda: `GoalsService.list` lee `ReportsService.platform` una vez por período en uso y `progressOf` (función pura, probada) calcula lo logrado, el porcentaje, cuánto del período pasó y la proyección al ritmo actual (las cifras acumulativas se proyectan; «empresas activas» es una foto de hoy y se compara tal cual); estados `reached`, `on_track`, `behind` (no se marca atrasada en los primeros 3 días: sin ritmo no hay proyección). El dinero se mide en la moneda de la meta, nunca se suman dólares con bolívares. Permisos nuevos `goals.view` (admin y finance) y `goals.manage` (solo admin por defecto, configurables como los demás, ADR-154). Cada lunes `GoalsDigestService` (mismo patrón que el resumen de rentabilidad, tabla `goal_digests`, no corre con `NODE_ENV=test`) avisa (bandeja, push y correo, es/en/pt-BR) a quienes pueden ver las metas, solo si hay metas atrasadas o hitos vencidos. Crear, cambiar y borrar quedan en la auditoría.

**Alternativas descartadas.** Metas que cualquiera escribe con cifras a mano (se desactualizan). Un panel configurable con gráficos (mantenimiento alto para una sola persona). Guardar el avance en la tabla (otra fuente que puede discrepar de las métricas).

**Consecuencias.** Las métricas del catálogo son las que ya calcula la plataforma; agregar otra es una línea en `metricValue` y en `GOAL_METRICS` (más una migración del enum). Calidad y operación (ocupación, SOS, reclamos) no están en el catálogo todavía. La lectura de la lista calcula las métricas del mes y del trimestre en cada visita; no se midió con una base grande.

## ADR-309 — Estado de la ruta: «¿está funcionando hoy?»

**Contexto.** La pregunta más frecuente de quien viaja entre Casacoima, San Félix y Tucupita es si la ruta está saliendo hoy. La respuesta existía repartida: el aviso de «sin servicio» (ADR-058), los días cerrados (ADR-085), las salidas canceladas y retrasadas (ADR-142), los horarios y los carros en camino.

**Decisión.** `GET /catalog/routes/:routeId/status` (público, rutas activas de empresas aprobadas, caché de 30 s) junta todo en un solo estado con una función pura (`routeStatusToday`): `no_service` (la línea avisó), `running` (hay carros en camino, también los de una salida de la noche anterior), `upcoming` (queda una salida hoy, con su hora y el retraso anunciado), `finished`, `closed` (día cerrado) y `not_today` (los horarios no corren hoy), más la cantidad de salidas de hoy, las canceladas y los carros en camino. Los horarios con frecuencia ofrecen la próxima unidad del día. La app de pasajeros lo muestra como una línea (`RouteStatus`) en «Carros en camino» y al abrir el mapa del trayecto en los resultados, y se actualiza cada minuto. Es un dato derivado: no hay tablas ni migración ni nada que mantener a mano.

**Consecuencias.** Solo cuenta lo que la empresa ya registra: una ruta sin salidas confirmadas por la empresa se ve como «sale a las…» por su horario. No se muestra en cada tarjeta de resultados (serían N peticiones); aparece al abrir el mapa del trayecto o la pantalla de carros. Falta llevarlo a la web pública y a la ficha de la ruta.

## ADR-308 — Niveles de conductores: descuento de comisión, documentos al día, aviso, historial y proyección

**Contexto.** Los niveles (ADR-075) solo ordenaban a los conductores y mostraban un texto de beneficios: nada cambiaba para el conductor al subir, nadie le avisaba cuando su nivel cambiaba y no sabía por qué bajaba ni cuándo llegaría al siguiente. Tampoco se miraban sus documentos.

**Decisión.** (1) Cada nivel tiene un **descuento de comisión en puntos** (`driver_levels.commission_discount`, 0 a 20): `commissionForDriver` (ledger) resta el descuento del nivel actual del conductor a la comisión de los independientes vigente (ADR-045) al liquidar su carrera, nunca por debajo de 0 y sin tocar las demás; el primer nivel no da descuento y un nivel superior no puede dar menos que el anterior (`ladderProblem`). Lo cobrado ya registrado no cambia. (2) Nueva exigencia opcional **documentos al día** (`driver_level_settings.documents_up_to_date`, encendida por defecto): quien no puede conducir por la licencia o el certificado médico (`cannotDriveSql`, ADR-042/072) queda en el primer nivel, igual que por pagos atrasados o suspensión; `heldReason` da la causa (suspensión, pagos, documentos). (3) Cada cambio de nivel se guarda con su causa (`driver_level_changes.held`) y **avisa al conductor** (bandeja y push, es/en/pt-BR, categoría calidad) después de guardar, nunca dentro de la transacción (ADR-026). (4) `GET /me/driver-level` devuelve además `held`, `projection` (`projectNext`: los meses se cuentan desde que entró, los viajes al ritmo medio por día; las calificaciones no se predicen) y `history` (últimos 10 cambios). (5) Admin: el campo de descuento, el interruptor de documentos, la causa de retención por conductor y un contador de documentos vencidos; la tarjeta del conductor muestra todo.

**Alternativas descartadas.** Descuento en porcentaje relativo (más difícil de explicar a un conductor que «2 puntos menos»). Aplicar el descuento a lo ya liquidado (cambiaría libros cerrados). Estimar la calificación futura (no se puede predecir).

**Consecuencias.** El descuento sale de la comisión de la plataforma: el primer mes con descuentos conviene revisar el reporte de comisiones. La consulta de documentos vencidos recorre las solicitudes aprobadas en cada pasada horaria (no se midió con una base grande). La proyección es una estimación y se dice así. Los adelantos con descuento (financiamiento) vienen en el siguiente PR y se apoyan en estos niveles.

## ADR-338 — Seguimiento en vivo de las encomiendas

**Contexto.** La página pública `/encomiendas?codigo=…` (ADR-126) solo mostraba el estado por pasos: quien espera una encomienda no sabía dónde viene el carro ni cuándo llega, aunque la línea ya comparte la posición de sus carros (ADR-062).

**Decisión.** `GET /parcels/track/:code` añade `routeId` y `live`: mientras la encomienda está «en tránsito», `LiveMapService.parcelLive` devuelve la posición del carro del viaje que la lleva y la ETA a su parada de destino (el mismo cálculo que la reserva, con el trazado de la ruta si existe, ADR-309/304). Solo se muestra si la línea dejó el mapa en **público** (quien envía no tiene boleto, así que «solo con boleto» no cuenta), con el retraso público de ADR-063, mientras el viaje salió y no ha llegado a su destino, el conductor comparte y la posición es reciente; si no, `live` es nulo. La web lo dibuja con el mapa incrustado de OpenStreetMap (como el seguimiento del taxi, ADR-337) y la ETA, y la página se refresca sola cada 30 s mientras la encomienda va en camino. El código de seguimiento sigue siendo el único secreto y la respuesta no lleva nombres, teléfonos ni contenido.

**Consecuencias.** Sin tablas ni migración. La app de pasajeros no tiene pantalla de encomiendas (solo la web), así que allí no hay cambios; el SSE no se usa (una página pública que se actualiza cada 30 s no lo necesita). Una encomienda sin viaje asignado, o en una ruta sin mapa público, se ve como antes.

## ADR-310 — Moto y taxi por tramo desde la web, y la zona activa en la página pública

**Estado:** aceptada. **Fecha:** 2026-12-27.

**Contexto.** La revisión de la web pública del suburbano encontró tres cosas: `/es/taxi` prometía pedir «por tramo» pero el pedido web era solo desde un terminal (el tramo, la moto y el pago con paquete eran de la app); el título de la portada habla de viajes largos y no decía que existe el servicio de la zona; y el pedido web no pedía teléfono, igual que la app antes de ADR-306.

**Decisión.**

- `/portal/taxi?tipo=tramo` agrega el pedido por tramo en la web (`StretchRequestForm`, acción `requestStretch`), con el mismo `POST /me/taxi-rides` (`kind: 'stretch'`) que la app. Es un flujo en dos pasos sin JavaScript obligatorio: un formulario GET con las dos paradas de la zona (los vehículos y tarifas salen de `GET /taxi/stretch-options`, público) y luego el formulario del pedido (vehículo, ahora o más tarde, teléfono, recogida opcional). El teléfono es obligatorio si la cuenta no tiene uno verificado (como en la app).
- Las pestañas «Taxi en el terminal» / «Moto o taxi por tramo» solo aparecen si hay una zona activa (`getActiveZones`, sin caché: encender o apagar una zona se ve al instante).
- La portada muestra bajo el buscador una franja `ZoneBand` con el acceso al pedido y a `/es/taxi`; `/es/taxi` ofrece el botón y corrige el paso «Pide desde la app» a «en la web o en la app». Textos en es, en y pt-BR (el portal, como siempre, en español).

**Consecuencias.** El pedido web sigue exigiendo cuenta (el invitado de la web no llega al portal): es la diferencia que queda con la app (ADR-306). Los paquetes de viajes siguen siendo solo de la app. Sin cambios de API, de base de datos ni de tarifas.

## ADR-312 — El estado de la ruta en la web pública

**Contexto.** El estado «¿está funcionando hoy?» (ADR-309) solo se veía en la app de pasajeros; quien llega por buscador a la ficha de una ruta en la web no lo veía.

**Decisión.** La ficha pública de la ruta (`/rutas/<id>`) muestra una tarjeta «Hoy» con la misma información (en camino, próxima salida con su retraso, sin salidas, día cerrado, salidas canceladas), leída de `GET /catalog/routes/:id/status` con una caché de segundos y sin romper la página si la API no responde. Si la línea publicó un aviso de «sin servicio» no se repite: ya tiene su tarjeta propia con «Avísame cuando vuelva». Textos en es/en/pt-BR.

**Consecuencias.** Un dato derivado más por visita a la ficha (cacheado). No está en el listado de rutas (una petición por ruta); ahí sigue la insignia de «sin servicio».

## ADR-311 — Adelantos con descuento para conductores de niveles con financiamiento

**Contexto.** El financiamiento (ADR-075) solo era un interruptor y una marca por nivel, sin ninguna lógica de crédito. Se decidió ofrecer adelantos de dinero a los conductores independientes, aprobados a mano por finanzas y devueltos con descuento de sus pagos, sin tocar la deuda de comisiones ni el límite que deja a un conductor fuera de línea.

**Decisión.** (1) Cada nivel marcado para financiamiento tiene un **límite de adelanto** en dólares (`driver_levels.advance_limit`, máximo 10 000) y la configuración tiene el **porcentaje del pago semanal** que se retiene (`advance_weekly_percent`, 50 por defecto). Todo sigue detrás de `financingEnabled`: apagado, `GET /me/advances` responde 404 y nada se muestra. (2) El conductor pide hasta el límite de su nivel (`driver_advances`): debe estar en un nivel con límite, sin retención (`held`), con cuenta de cobro registrada y sin otro adelanto abierto (índice único parcial). (3) Finanzas (`finance.manage`) **aprueba o rechaza** cada solicitud, transfiere por fuera y registra método y referencia: recién ahí el conductor lo debe (`sent`). El conductor puede cancelar mientras no se transfirió. Cada paso queda en auditoría y avisa (`advance_requested` a finanzas, `advance_update` al conductor, es/en/pt-BR). (4) **Devolución automática**: al crear el pago semanal (ADR-045), si el conductor tiene un adelanto entregado en esa línea y el pago es en dólares, se retiene `min(porcentaje del pago, lo que falta)` (`advanceDeductionFor`, aritmética en centavos). El saldo del libro se paga completo, pero la transferencia es menor: `payouts.advance_deduction` guarda lo retenido, la lista de pagos pendientes muestra el neto y el aviso de pago enviado también. La fila del adelanto se bloquea (`for update`) y cada pago repaga una vez (índice único). (5) **Devolución manual**: si no alcanza, el conductor reporta un pago por USDT con número de operación (`driver_advance_reports`, uno esperando por adelanto, misma operación no repetible) y finanzas lo confirma o rechaza; al confirmar se registra la devolución y, si ya no falta nada, pasa a `repaid`. (6) El adelanto es una deuda **aparte** de las comisiones: no entra en `debts()`, ni en el límite de deuda que saca de línea, ni vuelve «atrasado» al conductor para el nivel. (7) Al borrar la cuenta se conserva el adelanto como registro de dinero y se borra el texto libre.

**Alternativas descartadas.** Registrarlo en el libro de liquidaciones como deuda negativa (se mezclaría con comisiones, el límite de deuda y la puntualidad del nivel). Reusar `driver_debt_reports` (acopla el pago de un adelanto al flujo de comisiones y a su índice de un reporte por línea). Crédito automático sin aprobación (riesgo de dinero sin control).

**Consecuencias.** Es dinero real: antes de encender el financiamiento hay que revisar con un abogado los textos (contrato, intereses o recargos: hoy **no se cobra interés ni recargo**, el «descuento» es el de comisión del nivel y el adelanto no lo incluye). Si se anula un pago semanal que retuvo una parte, la devolución ya registrada no se revierte sola. Solo dólares. El pago manual lleva número de operación pero **no foto del comprobante** todavía. No se midió con muchos conductores ni con una base grande.

## ADR-315 — El último tramo después del bus: taxi o moto al llegar

**Contexto.** La búsqueda de viajes con cambios (ADR-141) solo combina salidas con horario; el taxi y la moto son bajo demanda (sin horario ni cupo, tarifa del tramo de cada línea), así que no caben en ese motor. Aun así, quien llega en bus a un terminal casi siempre necesita seguir en taxi o moto.

**Decisión.** Sin cambios en la API ni migración: en la reserva confirmada de la app de pasajeros, si el destino del viaje es un terminal que atiende alguna línea de taxi o moto (`GET /taxi/terminals`, ya público y en caché), aparece la tarjeta «Al llegar a …» con cuántos hay cerca (la nota de disponibilidad de ADR-063, solo si alguna línea la muestra) y el botón «Pedir taxi o moto al llegar». El botón abre la pantalla del taxi con ese terminal ya elegido (`/taxi?terminal=<id>`), con el flujo de siempre: la primera línea que acepta dice la tarifa y se paga al conductor. En un destino sin terminal de taxi no aparece nada.

**Consecuencias.** No es un planificador: no calcula tiempos de combinación ni ordena opciones; deja la decisión al pasajero en el momento útil. Si las líneas no cargan su disponibilidad, la tarjeta sigue ofreciendo pedir. El primer tramo (del barrio al terminal) y un planificador completo quedan para cuando se vea si se usa esto.

## ADR-313 — El resumen de las líneas de taxi y mototaxi, centrado en los pedidos

**Estado:** aceptada. **Fecha:** 2026-12-27.

**Contexto.** Las líneas de taxis y mototaxis comparten el portal de los operadores de rutas (`runsRoutes`), así que su resumen era el del bus: ventas de boletos, próximas salidas, «Crear ruta», y unos primeros pasos que pedían una ruta, un horario y publicarla. Lo que de verdad hace falta para recibir pedidos (tarifas por tramo y conductores en línea) estaba escondido en «Taxis», y el fallo más común (nadie recibe solicitudes) no se avisaba.

**Decisión.** Para `taxi_line` y `moto_line`: el resumen reemplaza el panel de ventas por `OnDemandPanel` (los mismos cuatro datos del tablero en vivo, leídos al cargar, y avisos si no hay tarifas, conductores o nadie en línea); los primeros pasos y el «de un vistazo» cuentan tarifas por tramo y conductores en lugar de rutas, horarios y mapas de puestos; las acciones frecuentes son «Atender solicitudes», «Tarifas por tramo», pagos y reportes; y «Taxis» es la primera entrada de Operación. El conteo de tarifas sale de `GET /organizations/:id/taxi/stretch-fares`.

**Consecuencias.** Sin cambios de API ni de base de datos. Las rutas y salidas fijas de una línea siguen en el menú (una línea de mototaxis puede publicarlas) pero ya no son requisito de los primeros pasos. El panel no se actualiza solo: el tablero en vivo sigue siendo «Taxis».

> > > > > > > origin/main

## ADR-314 — Resumen de taxi y mototaxi que se actualiza solo, y menú sin lo del bus

**Estado:** aceptada. **Fecha:** 2026-12-27.

**Contexto.** ADR-313 dejó tres límites: el panel «ahora mismo» no se actualizaba, el menú de estas líneas seguía con las entradas del bus (una línea de mototaxis puede publicar rutas, así que no se podían quitar sin más) y los avisos de «sin tarifas»/«sin conductores» no tenían prueba.

**Decisión.** `OnDemandPanel` incluye `AutoRefresh` (15 s, solo con la pestaña visible). En `organizationNavGroups`, `scheduled` = la organización corre rutas y, si es de taxi o moto, tiene al menos una ruta (`overview.routes.total`): solo entonces aparecen Viajes, Despacho, Encomiendas y Mapas de puestos; «Rutas y horarios» y Flota siguen siempre para poder crear la primera ruta. La lógica de los avisos pasa a `onDemandAlerts` (función pura, con pruebas).

**Consecuencias.** Sin cambios de API ni de base de datos. Una línea que ya tiene rutas ve el menú como antes.

## ADR-315: «Listo para abrir» por tramo y paradas sin zona

**Contexto.** Un viaje de taxi o moto por tramo exige que las dos paradas estén en la misma zona activa (ADR-028). La lista «Listo para abrir» solo miraba la primera zona activa, así que un tramo como El Triunfo – Tucupita, con Tucupita a unos 96 km del centro de la única zona de ejemplo (radio 45 km), fallaba para el pasajero con `STOPS_OUTSIDE_ZONE` sin que el personal lo viera antes.

**Decisión.** `GET /admin/launch-readiness` añade `stretches`: por cada tramo con tarifa cargada (paradas y vehículo), las líneas activas con tarifa, los conductores conectados ahora y los problemas (`zone_inactive`, `stop_inactive`, `no_line`, `nobody_online`). Se añade el chequeo `stops-without-zone` (aviso, con la cantidad de paradas activas con ubicación y sin zona) con enlace a `/admin/stops?zone=none`. No hay cambios de base de datos, ni se crean zonas solas: ampliar o crear una zona es una decisión del personal.

**Consecuencias.** El personal ve antes de abrir qué tramos no pueden recibir pedidos y por qué. Solo lee datos existentes; la lectura es una consulta por tabla y los tramos son pocos (líneas × tramos).

## ADR-319 — Anotar pasajeros sin reserva en el listín del viaje

**Contexto.** El manifiesto de una salida (ADR-052) solo lista a quienes reservaron por VTP; en el terminal también suben personas sin reserva que el despachador anota en papel (el «listín»). Con dos listas, ninguna está completa.

**Decisión.** Migración 0178: tabla `trip_walk_ins` (viaje, nombre, apellido, documento opcional —tipo y número juntos o ninguno—, tramo opcional, quién la anotó, anulación con motivo). `POST /organizations/:id/trips/:tripId/walk-ins` y `.../:walkInId/void`, con el permiso `operations.dispatch` (despachador, administrador, dueño), auditadas; solo en viajes no cancelados ni llegados, tramo en el orden de la ruta, hasta 80 por viaje. El manifiesto añade `walkIns` y la ficha del viaje en el portal una tarjeta «Sin reserva» (formulario, lista, anular con confirmación) que sale en **Imprimir lista**. No ocupan puesto, no llevan boleto ni pago ni comisión, y no entran en reportes ni liquidaciones; si hay más anotados que puestos libres, la tarjeta lo avisa. Una línea equivocada se anula, nunca se borra. Nombre y documento se borran con la retención de los pasajeros (10 años).

**Consecuencias.** El listín puede ser completo en un solo lugar sin cambiar el flujo del terminal. No valida contra el cupo (la capacidad real la conoce quien despacha) ni se muestra en la app del conductor todavía.

## ADR-316 — Moto y taxi por tramo desde la web, sin cuenta

**Estado:** aceptada. **Fecha:** 2026-12-27.

**Contexto.** ADR-310 llevó el pedido por tramo a la web, pero dentro del portal, que exige una cuenta (un invitado es mandado a `/login`); la app ya lo permitía sin cuenta (ADR-306). Para un pasajero ocasional de la zona el registro era la barrera.

**Decisión.**

- `/{lang}/taxi/pedir` es pública, en es/en/pt-BR (`taxiStretch` en los diccionarios). `StretchSection` y `StretchRequestForm` se comparten con el portal: los textos, la acción y el destino del formulario GET los pone quien los usa. Para un invitado el teléfono es obligatorio y hay que aceptar los Términos y la Privacidad.
- `requestStretchAsGuest` usa `ensureBuyerSession` (crea la sesión de invitado cuando se aceptan los Términos, igual que la compra de boletos) y `createStretchRide` (el mismo `POST /me/taxi-rides` de la cuenta; `lib/server/taxi-requests.ts`).
- El seguimiento está en `/{lang}/taxi/viaje/[id]`: `TaxiRideView`, el mismo componente que la página del portal, en español. El proxy renueva el token como en las páginas de reserva. La API solo entrega el viaje a quien lo pidió (404 para otro navegador).
- Quien ya tiene cuenta abierta pasa de `/taxi/pedir` al portal.

**Consecuencias.** Sin cambios de API ni de base de datos. Siguen requiriendo cuenta el pedido al terminal y los paquetes de viajes. El seguimiento no está traducido y no tiene mapa del conductor (eso queda en la app). Un invitado pierde el acceso al viaje si borra las cookies.

## ADR-318 — Cierre del día por carro

**Contexto.** El dueño de una línea tenía los datos del día repartidos: cierres de caja por viaje (ADR-186), rentabilidad por rango (ADR-199, ADR-290), gastos de la unidad y encomiendas. Para saber cuánto dejó un carro un día tenía que sumar a mano.

**Decisión.** `GET /organizations/:id/reports/day-close?date=` (permiso `finance.view`; hoy por defecto) junta, por vehículo y para los viajes del día no cancelados: boletos de la app (líneas del libro de la empresa, sin comisión), efectivo, encomiendas cobradas, gastos de la empresa de ese día y gastos compartidos por el conductor (sin los ya cubiertos por uno de la empresa), con el neto por moneda sin convertir. El efectivo de un viaje cerrado cuenta como lo declaró el conductor; el de uno sin cerrar, como lo espera el sistema (pago a bordo cobrado más ventas en efectivo de ese viaje), y la pantalla muestra la diferencia con lo esperado. Las encomiendas por cobrar se muestran aparte y no suman. Los viajes sin vehículo tienen su línea, y las ventas en efectivo sin viaje (que no están en ningún cierre, ADR-190) se avisan arriba. La cuenta pura está en `reports/day-close.ts`. En el portal, `Reportes → Cierre del día por carro` (`/day-close?date=`): una tarjeta por carro con sus viajes, el estado de cada caja, el estado de cuenta e **Imprimir**.

**Consecuencias.** Sin tablas ni migración; solo lee. No incluye adelantos a conductores (son del conductor, no del vehículo) ni reparte lo que le toca al dueño y al conductor: esa regla todavía no existe y queda para decidirla con las líneas. Un gasto de la empresa se atribuye al día en que se gastó, no al del viaje.

## ADR-317: Tarifas por tramo lejos de la oficial se confirman; las motos dependen de la zona

**Contexto.** Una línea fijaba su tarifa por tramo sin ninguna comparación: un cero de más o de menos (0.20 en vez de 20) se guardaba sin aviso. Y las motos podían ofrecer cualquier tramo de una zona, también uno de decenas de km por carretera (el corredor El Triunfo – Tucupita ronda 59 km en línea recta). El usuario pidió que funcione «como Uber»: la moto existe solo en las zonas de servicio que la permiten, y el conductor ve origen, destino y precio antes de aceptar (ya ocurre).

**Decisión.** (1) `PUT /organizations/:id/taxi/stretch-fares` compara cada tarifa en US$ con la tarifa oficial del mismo tramo y vehículo (ADR-060). Si se aparta más de `FARE_CONFIRM_MARGIN_PERCENT` (50 %) responde 409 `FARE_FAR_FROM_OFFICIAL`; con `confirmFarFromOfficial: true` guarda y deja el número en la auditoría. Sin tarifa oficial, o en bolívares, no se compara (la oficial sigue sin bloquear: ADR-060). (2) Cada zona tiene `motorcycles_allowed` (por defecto sí) y `motorcycle_max_km` (vacío: sin límite; 1–200, distancia en línea recta entre las dos paradas). Fuera de lo que permite la zona, guardar una tarifa de moto o pedirla responde 409 `MOTORCYCLE_NOT_ALLOWED_HERE` / `MOTORCYCLE_STRETCH_TOO_LONG`, y `stretch-options` no ofrece moto. «Listo para abrir» marca los tramos de moto que la zona ya no permite. Los carros no tienen límite.

**Consecuencias.** Migración 0178 sin cambiar el comportamiento actual (motos permitidas, sin límite): el límite lo pone el personal por zona. La distancia es en línea recta, no por carretera. Tarifas de moto ya guardadas que pasen un límite posterior siguen en la base pero no se ofrecen. Los viajes ya pedidos no se tocan.

## ADR-320 — Localidades propuestas por los conductores

**Estado:** aceptada (primera entrega). **Fecha:** 2026-12-27.

**Contexto.** Un taxista interurbano independiente que sale un día a una localidad que no está en el catálogo no tenía cómo decirlo: las paradas solo las crea el personal de VTP (`POST /admin/stops`) y los textos libres no sirven para una red con zonas, tarifas y búsqueda por cercanía. Hace falta una coordenada, no un texto, y que VTP la evalúe antes de que exista.

**Decisión.**

- Tabla `stop_proposals` (migración 0178): punto PostGIS, nombre, ciudad, estado, referencia y nota, estado (`pending`, `approved`, `merged`, `rejected`), quién la revisó y la parada resultante. No es una parada: no se busca ni se vende nada hacia ella.
- `POST/GET /me/stop-proposals`: solo quien conduce para una organización (`trips.drive`); el punto debe estar dentro de Venezuela; hasta 5 en revisión por persona (`TOO_MANY_STOP_PROPOSALS`); si ya hay una parada con ese nombre en esa ciudad, 409 (`STOP_NAME_TAKEN`).
- `GET /admin/stop-proposals` (`network.view`) con quién la propuso y las paradas a menos de 15 km; `approve` (crea la parada con `StopsService.create`: la zona que contiene el punto, o la elegida, o ninguna), `merge` (apunta a una parada existente) y `reject` (con motivo) exigen `network.manage` y cierran la propuesta una sola vez (`STOP_PROPOSAL_DECIDED`). Cada decisión se audita y avisa al conductor (`stop_proposal_decided`).
- Web: `LocationMap` (Leaflet con teselas de OpenStreetMap; se marca con clic, arrastrando el pin o con la ubicación del dispositivo; las paradas existentes salen como puntos), `/portal/driving/localidades` y `/admin/stop-proposals`.

**Consecuencias.** Entregado: proponer, revisar y avisar. Pendiente, en entregas siguientes: (1) publicar una salida a una localidad en revisión con la localidad como «por confirmar» y corregirla (y avisar a los pasajeros) si VTP la une o rechaza; (2) el mismo mapa en la app de conductores; (3) una cola de «propuestas por revisar» en el resumen del admin. El navegador de quien usa el mapa consulta `tile.openstreetmap.org`. Se agrega la dependencia `leaflet`.

## ADR-321: Solicitud de taxi sin conductor: alternativas y aviso a los 5 minutos

**Contexto.** Si nadie tomaba una solicitud por tramo, el pasajero esperaba los 20 minutos completos y recibía solo «Nadie aceptó tu taxi a tiempo», sin otra salida. En un corredor largo como El Triunfo – Tucupita, con pocos conductores conectados, eso es lo normal al principio. El usuario pidió ofrecer las salidas programadas del mismo tramo y avisar pronto, en la app, la web y WhatsApp.

**Decisión.** (1) `TaxiRide` y `PublicTaxiRide` traen `alternatives` (solo solicitudes por tramo vencidas, o abiertas desde hace `TAXI_NO_DRIVER_NOTICE_MINUTES` = 5): hasta 3 salidas programadas de las mismas dos paradas, hoy o mañana, que aún no salieron, sin aviso de servicio, con unidad disponible y puestos libres. Se calculan con la búsqueda de salidas existente, con caché de 60 s por tramo, y un fallo no rompe la vista del viaje. (2) `sweepExpired` marca `taxi_rides.no_driver_notice_at` y envía una sola vez el aviso `taxi_no_driver` a las solicitudes para ya que a los 5 minutos siguen abiertas; el aviso de vencimiento menciona las salidas. (3) La app muestra la tarjeta «Otras formas de hacer este tramo» con un botón que abre la búsqueda con el tramo; la página de seguimiento web lista las salidas con enlace a `/reservar`; el bot de WhatsApp las incluye en el mensaje de vencida y en un aviso a los 5 minutos (una vez por viaje), sin datos bancarios.

**Consecuencias.** Migración 0181 (valor del enum de avisos y una columna). No cambia cuándo vence ni cómo se asigna una solicitud, ni reserva nada solo. Sin salidas programadas en el tramo no aparece nada. Las solicitudes de terminal y las programadas para más tarde quedan igual. Texto de los avisos pendiente de revisión.

## ADR-323 — Salidas programadas de los independientes y enlace de reserva para compartir

**Contexto.** «Voy saliendo» (ADR-056) solo publica una salida de hoy, y «Salidas libres» (ADR-205) solo toma salidas ya programadas, de hoy a 2 días. Un taxista independiente con un viaje dentro de una semana (por ejemplo a Maturín) no tenía cómo ofrecerlo, ni cómo avisar a su gente: el enlace público de reserva existe, pero la app no lo daba.

**Decisión.** Sin migración. `POST /me/driving/departures` acepta `serviceDate` (hasta 14 días adelante, `DRIVER_SCHEDULED_AHEAD_DAYS`) y cualquier hora ese día. Solo en la línea que opera la plataforma, con el vehículo propio del conductor, el mismo horario de un día de «Voy saliendo» y la asignación del despacho (`assign`: seguro RCV vigente ese día, mapa de asientos, solapes con otras salidas del conductor y del vehículo); si algo falla no queda ni horario ni viaje. Como en «Salidas libres», programarla es la confirmación del conductor y se reserva al instante. Hasta 5 abiertas a la vez (`SCHEDULED_DEPARTURE_LIMIT`; `SCHEDULED_DEPARTURE_NOT_ALLOWED` fuera de la línea de la plataforma). El precio **no lo escribe el conductor**: es la tarifa de la ruta, que fija la plataforma. `DELETE /me/driving/departures/:tripId` cancela una salida publicada por el propio conductor antes de que salga, con el flujo de siempre de cancelación de una salida (reservas retenidas liberadas, pagadas reembolsadas, pasajeros avisados). `DriverTrip.ownDeparture` lo indica y `DriverRouteOption.scheduling` dice si la ruta permite programar. En la app de transporte: «Voy saliendo» pide el día cuando la ruta lo permite, y la pantalla del viaje trae **Compartir por WhatsApp** (mensaje con trayecto, día, hora, puestos libres y el enlace público `/reservar?scheduleId&date&from&to`, que sirve sin app ni cuenta, ADR-034) y **Cancelar esta salida** en las propias; «Devolver» queda para las tomadas.

**Consecuencias.** Falta, y se decide aparte: un precio propuesto por el conductor, salidas que se repiten, y los permisos de transporte interurbano para el servicio (asunto legal, para el abogado como las Condiciones para Conductores Independientes). Que la ruta (p. ej. Casacoima–Maturín) exista con tarifas y esté habilitada para salidas del conductor sigue siendo trabajo de la administración. El cobro de las reservas hechas por la app a estas salidas sigue la configuración de la ruta (ADR-030); no se verificó aquí que el pago al conductor de reservas de bus ya funcione de punta a punta. La vista previa del enlace en WhatsApp no se revisó.

## ADR-322 — Salida hacia una localidad en revisión

**Estado:** aceptada. **Fecha:** 2026-12-27. Completa el ADR-320.

**Contexto.** Esperar a que VTP responda antes de poder salir no sirve al taxista que sale mañana a un lugar que no está cargado: la salida tiene que venderse ya.

**Decisión.**

- `stops.provisional` (migración 0182): la parada que se crea para una propuesta. Está activa y sin zona (vende como una parada sin zona asignada), y sus resúmenes llevan el nombre con «(por confirmar)» y `provisional: true`, así que el aviso aparece en búsqueda, pasajes y apps sin tocar cada pantalla. El catálogo y su formulario de edición conservan el nombre real. Se guarda en `stop_proposals.stop_id` mientras la propuesta está en revisión.
- `POST /me/driving/provisional-departures` (`DispatchService.publishProvisionalDeparture`): para una propuesta propia en revisión, un origen existente, día (hoy o los siguientes según `DRIVER_CLAIM_AHEAD_DAYS`), hora, de 1 a 6 puestos y precio por puesto en USD (hasta 200). Crea la parada provisional (una por propuesta, reutilizada), una ruta de dos paradas de la línea de taxis del conductor (la de la plataforma primero) con la tarifa y el tiempo estimado a 45 km/h, el horario de un día y el viaje asignado al conductor y a su vehículo.
- La decisión de VTP la resuelve (`DispatchService.settleProvisional`, que `StopProposalsService` busca con `ModuleRef` porque dispatch importa network): **aprobar** actualiza esa misma parada (nombre, ciudad, estado y zona por el punto o la elegida) y le quita `provisional`, con el mismo id, así que reservas y rutas siguen apuntando bien; **unir** la desactiva (nada nuevo se vende) y deja correr los viajes ya publicados, porque repuntar reservas a otra parada no es seguro; **rechazar** la desactiva y cancela las salidas próximas con `BookingsService.cancelDeparture` (libera lo retenido, devuelve lo pagado y avisa a los pasajeros).
- Las paradas provisionales no se ofrecen como destino para unir otra propuesta.

- App de conductores: `locality` (mapa `LocationPicker` de `@vtp/mobile-core`, con círculos para las paradas existentes, ubicación del teléfono, nombre, ciudad y estado, y la lista de lo enviado) y `locality-departure` (origen entre las paradas cercanas a la localidad, día, hora, puestos y precio). Usa la misma API; la web nativa no tiene mapa (`.web.tsx` vacío).

**Consecuencias.** La ruta provisional queda en la línea del conductor con el nombre «… (por confirmar)». El precio lo pone el conductor, sin las tarifas oficiales ni los topes que sí valen para las rutas de las empresas. Solo líneas de taxis (los mototaxis solo hacen rutas suburbanas). Sigue pendiente el contador en el resumen del admin.

## ADR-323: «Hoy voy a…»: el conductor anuncia el tramo que hará

**Contexto.** En un corredor largo (El Triunfo – Tucupita) un conductor independiente sabe que hará el viaje esta tarde, pero el pasajero solo veía «ninguna línea lo hace» o una solicitud que vence sin respuesta. El usuario pidió que el conductor pueda anunciar tramo y hora, y que lo vean los pasajeros al pedir y quienes ya esperan.

**Decisión.** (1) Tabla `driver_announcements` (conductor, parada de origen y de destino, vehículo, hora de salida, cancelado). Hasta 3 activos por conductor y a lo sumo 12 horas hacia adelante; se ocultan 30 minutos después de la hora. (2) Solo se anuncian tramos que ya se pueden pedir: una línea del conductor tiene tarifa para el tramo, las dos paradas están en una zona activa que vende, y la moto solo donde la zona lo permite; se reutiliza la misma regla que `stretchOptions` (no se abre una vía para saltarse zonas ni tarifas). (3) El anuncio no pone precio ni reserva el viaje: es información. `GET /taxi/stretch-options` devuelve `announced` (horas, sin nombres) del sentido consultado; la app del pasajero, la web y el bot de WhatsApp lo muestran al pedir. (4) Al anunciar, quienes ya tienen una solicitud abierta del mismo tramo y vehículo reciben el aviso `taxi_driver_announced`. (5) El conductor lo gestiona en «Solicitudes de taxi» → «Hoy voy a…» (30 min, 1 h, 2 h o 3 h para salir; se evita elegir fecha y hora a mano). (6) Al borrar la cuenta se borran sus anuncios.

**Consecuencias.** Migración 0183 (tabla, valor del enum de avisos). Un anuncio puede no cumplirse: no hay sanción ni calificación por eso y el pasajero lo ve como una pista, no una promesa; se puede revisar más adelante si los conductores anuncian y no salen. No se pregunta por el conductor concreto ni se le ofrece la solicitud primero. Texto de los avisos y de la pantalla pendiente de revisión con conductores reales.

## ADR-324 — Planificador de viaje: el primer tramo en taxi o moto hasta el terminal

**Contexto.** La búsqueda mostraba salidas directas y, aparte, viajes con cambio (ADR-141). El taxi y la moto solo aparecían después, al llegar en bus (ADR-315). Quien sale de un barrio y quiere ir a otra ciudad tenía que juntar por su cuenta el taxi o la moto hasta el terminal y el bus, sin saber cuánto tarda ni cuánto cuesta el conjunto.

**Decisión.** Sin migración. `GET /search/plans?from&to&date[&mode][&rides]` (pública, en caché 8 s como las demás búsquedas) devuelve hasta 12 planes ordenados por llegada: solo buses (hasta 6 directos y 5 con cambio, los mismos de `departures` y `journeys`) y, si el origen no es un terminal, un taxi o una moto hasta cada uno de los 5 terminales más cercanos con una línea de taxi que atiende el tramo (`taxi/terminals` + `stretchOptions`, solo terminales por ahora) y el bus que sale de ahí. Cada plan trae duración total, precio, cambios, el último momento para pedir el taxi o la moto (`leaveBy`) y las marcas «más rápida», «más barata» y «menos cambios» cuando hay algo con qué comparar. El tramo a pedido es una **estimación**: distancia en línea recta × 1,4 a 35 km/h (taxi) o 40 km/h (moto), en pasos de 5 minutos, y 20 minutos si falta una coordenada; el precio de ese tramo es el rango entre las tarifas de las líneas. Se llega al terminal con 30 minutos de margen: si ya no hay tiempo (menos de 5 minutos desde ahora) el plan no se ofrece, y con menos de 30 sale marcado como «justo». `rides=none|car|motorcycle|all` deja elegir qué acepta el pasajero. En la app de pasajeros, «Ver todas las formas de hacer este viaje» (en los resultados) abre `plan`: orden por llegada, más rápida, más barata o menos cambios; cada plan muestra los tramos, con «Elegir asientos» para el bus y «Pedir taxi/moto» (abre el pedido de tramo con origen, destino y vehículo ya puestos).

**Consecuencias.** Cada tramo se reserva y se paga por separado y nada garantiza la conexión; el taxi o la moto se pide al salir, y la tarifa final la confirma el conductor. No hay puerta a puerta: el origen es una parada. No se cuentan conductores en línea ni se reserva el vehículo con anticipación. Pendiente: paradas que no son terminal, el último tramo dentro del plan (hoy es la tarjeta de ADR-315), la web y la medición de cuántos planes con taxi o moto se reservan de verdad.

## ADR-325 — El planificador de viaje en la web

**Contexto.** El planificador de ADR-324 solo estaba en la app de pasajeros; la búsqueda web (`/es/buscar`) seguía mostrando salidas directas y viajes con cambio, sin el taxi o la moto hasta el terminal.

**Decisión.** Sin cambios de API ni migración. En los resultados de `/[lang]/buscar` hay un enlace «Ver todas las formas de hacer este viaje» a `/[lang]/buscar/plan?from&to&date[&sort][&rides]`, una página que lee `GET /search/plans` en el servidor (`searchPlans`, vacío si falla) y muestra los mismos planes: duración, precio, hora límite, cambios, marcas y los tramos. Orden (`sort`: llegada, más rápida, más barata, menos cambios) y vehículos aceptados (`rides`: taxi y moto, solo taxi, solo moto, solo buses) son enlaces, así que la página se comparte y funciona sin JavaScript. «Reservar» lleva a `/reservar` del bus (solo si la unidad está confirmada) y «Pedir taxi o moto» a `/taxi/pedir?zona&desde&hasta` (pedido de tramo sin cuenta, ADR-034) con el tramo ya puesto. El orden de los planes (`sortPlans`, `PLAN_SORTS`) pasó a `@vtp/shared-types` para que lo usen ambos clientes. Textos en es, en y pt-BR.

**Consecuencias.** Valen los límites de ADR-324 (solo terminales, estimaciones, cada tramo se paga aparte). El tramo en taxi o moto no se reserva desde el plan: el formulario pide el vehículo y la hora. La página no se probó en un navegador real.

## ADR-326 — El último tramo dentro del plan: taxi o moto desde el terminal de llegada

**Contexto.** El planificador (ADR-324, ADR-325) solo ponía un taxi o una moto antes del bus. Al llegar, la tarjeta de ADR-315 ofrecía pedirlo, pero fuera del plan: la duración y el precio totales no lo contaban.

**Decisión.** Sin cambios de API (solo campos ya existentes) ni migración. `GET /search/plans` combina los dos extremos: hasta 3 terminales cercanos al origen y hasta 3 cercanos al destino (antes 5 solo al origen) con una línea que atiende el tramo (`PLAN_MAX_TERMINALS`), y para cada par con un bus entre ellos arma planes «taxi/moto + bus», «bus + taxi/moto» y «taxi/moto + bus + taxi/moto»; el caso sin tramos a pedido sigue siendo la búsqueda de siempre. El tramo de llegada empieza al bajar del bus: `leaveBy` es la hora de llegada del bus, y se suman `PLAN_PICKUP_MINUTES` (10, lo que tarda en llegar el carro) y el tiempo estimado del trayecto para la hora de llegada al destino, que es la del plan. Ese tramo no necesita tiempo desde ahora (solo el primero puede quedar «justo» o descartarse). El precio suma ambos rangos y los cambios cuentan cada vehículo. El mismo tramo de llegada se pide desde la app y la web con el origen y el destino ya puestos, y los clientes dicen «Pídelo al bajar del bus».

**Consecuencias.** Valen los límites de ADR-324: estimaciones, solo terminales, cada tramo se paga aparte. Más combinaciones suponen más búsquedas por consulta (hasta 16 pares con un tope de 6 buses cada uno), mitigado por la caché de 8 s y por el tope de 3 terminales por extremo. La tarjeta de ADR-315 se mantiene en la reserva ya hecha. Un retraso del bus no mueve la hora estimada del último tramo.

## ADR-327 — La regla de reparto entre dueño y conductor en el cierre del día

**Contexto.** El cierre del día por carro (ADR-318) mostraba el neto de cada vehículo, pero no lo que toca al dueño y al conductor: en las líneas de puestos eso se pacta aparte, casi siempre como un porcentaje del neto o como una cuota diaria («la cuota») que el chofer paga al dueño. La plataforma no tenía dónde guardar ese acuerdo.

**Decisión.** Migración 0185: `vehicle_split_rules`, una regla por vehículo (`mode` `percent` con `owner_percent` de 0 a 100, o `quota` con `quota_amount` mayor que cero y `quota_currency`; una restricción impide mezclar los campos). `GET|PUT|DELETE /organizations/:id/vehicles/:vehicleId/split-rule` (ver: `finance.view`; cambiar o quitar: `finance.manage`; se audita). El cierre del día agrega `split` a cada vehículo con regla: **porcentaje**: el dueño recibe su parte de un neto positivo y el conductor el resto (la diferencia por redondeo es del dueño); **cuota**: el dueño recibe la cuota en su moneda los días en que el vehículo tuvo viajes, aunque el neto no la alcance (el conductor queda en negativo: debe la diferencia), y el conductor se queda con el resto del neto y con cualquier otra moneda. Una pérdida con porcentaje la lleva el dueño. Las monedas no se convierten. El cálculo está en `splitNet` (`reports/day-close.ts`). En el portal, la ficha del vehículo trae «Reparto entre dueño y conductor» y cada tarjeta del cierre muestra lo que toca a cada uno, o un enlace para definir la regla.

**Consecuencias.** Es el neto de ese día; no liquida ni paga nada ni lleva un saldo acumulado de lo que el conductor debe. Los gastos se restan antes de repartir, sin distinguir quién los paga (combustible del conductor y mantenimiento del dueño por igual); distinguirlos, las cuotas por días sin trabajar y los adelantos (que son del conductor, no del vehículo) quedan para cuando las líneas lo pidan. La regla es del vehículo, no del conductor: si cambia el conductor, cambia a mano. Sin regla todo sigue como antes.

## ADR-328 — Vales al conductor en el cierre del día

**Contexto.** El cierre del día (ADR-318) y su regla de reparto (ADR-327) dejaron fuera los adelantos: en las líneas de puestos el dueño entrega dinero al chofer durante el día («un vale» para gasolina o comida) y al repartir se descuenta de lo que le toca al chofer.

**Decisión.** Migración 0185: `vehicle_driver_advances` (monto, moneda, día, nombre del conductor y nota en texto libre, quién lo anotó). `GET|POST /organizations/:id/vehicles/:vehicleId/driver-advances` y `DELETE .../:advanceId` (ver: `finance.view`; anotar o quitar: `finance.manage`; se audita; no se aceptan fechas futuras). El cierre del día agrega `advances` por vehículo (el día del vale) y, si el vehículo tiene regla de reparto, `split.driverBalance` = lo que toca al conductor menos los vales (negativo: ya recibió más de lo que le tocaba). **No restan del neto**: no son gasto del vehículo sino dinero que se le adelantó al conductor. Sin conversión de monedas.

**Alternativas descartadas.** Reusar `driver_advances` (ADR-311): son créditos de la plataforma a conductores independientes, con niveles, límite y descuento semanal; aquí es el dinero del dueño a su chofer, sin cuenta de por medio. Ligarlo al usuario conductor: el chofer del día puede no tener cuenta.

**Consecuencias.** Es por día: un saldo negativo no se arrastra al día siguiente ni se liquida. Sin regla de reparto el vale se muestra pero no hay saldo que calcular. El vale se atribuye al vehículo, no al conductor; el nombre es solo una referencia.

## ADR-329 — Política de cancelación equilibrada entre pasajeros y transportistas

**Contexto.** Las reglas de reembolso se sentían duras para el pasajero: el 100 % solo hasta 48 h antes (casi nadie compra con tanta anticipación), el cargo por servicio nunca se devolvía (ADR-029) y la tasa del taxi o la moto era del 50 % desde el minuto 3. Pero a la empresa un puesto vacío le cuesta, así que no se trataba de regalar reembolsos sino de repartir el costo según cuánto tiempo hay para revender el puesto.

**Decisión** (del dueño del producto). (1) Escala interurbana por defecto: 100 % con 24 h o más, 75 % con 6 h, 50 % con 2 h, nada después (`DEFAULT_REFUND_TIERS`); la escala suburbana, la de turismo y la de cada empresa no cambian, y quien no se presenta sigue sin reembolso. (2) El cargo por servicio se devuelve en la misma proporción que el pasaje; lo asume la plataforma, no la empresa: el asiento `cancellation` del libro resta la tarifa de `earned` y el cargo de `commission`, la factura del cargo se anula si vuelve entero, baja su monto si es un borrador y recibe una nota de crédito por la parte devuelta si ya se emitió (`refundFeeInvoice`). Si cancela la empresa, todo sigue igual (ADR-029). (3) Taxi y moto por tramo: 5 minutos gratis (antes 3); luego la tasa es la mitad del porcentaje (25 %) durante `RIDE_EARLY_FEE_MINUTES` (10) minutos y el porcentaje completo (50 %) después; el «va en camino» se mide por tiempo desde que se tomó, porque la plataforma no sabe si el conductor ya salió. Sigue editable el porcentaje y los minutos gratis en Liquidaciones → Política general; la mitad se deriva del porcentaje (`earlyRideFeePercent`).

**Consecuencias.** Migración 0186: cambia el valor por defecto de los minutos gratis y mueve los valores de la política general solo si nadie los había cambiado (las políticas propias de cada empresa no se tocan). Las empresas que cobran con sus propias cuentas reembolsan el pago entero y deben menos comisión a la plataforma. Es un cambio material de los textos legales: sube `LEGAL_VERSION` y los usuarios deben aceptar de nuevo; los borradores siguen pendientes de revisión de un abogado. Los paquetes de viajes no cambian en este ADR (la extensión de vigencia por causa justificada se hará aparte).

## ADR-331 — El saldo del conductor se arrastra de un día al siguiente

**Contexto.** El saldo del conductor del cierre del día (ADR-327/328) era de un solo día: si recibió más vales de lo que le tocaba, la deuda desaparecía al día siguiente.

**Decisión.** Migración 0188: `vehicle_balance_settlements` (un registro por «cuentas saldadas hasta el día X»). `POST /organizations/:id/vehicles/:vehicleId/balance-settlements` y `DELETE .../:settlementId` (`finance.manage`, auditado). `GET .../reports/day-close` suma el `driverBalance` de los días anteriores del vehículo, desde el día siguiente a su último saldo y hasta `CARRY_DAYS_LIMIT` (31) días atrás, y agrega a `split` `carried`, `accumulated`, `settledThrough` y `settlementId`. Solo los vehículos con regla de reparto; uno con saldo pendiente aparece aunque ese día no haya trabajado. El portal muestra el saldo que trae y el saldo al cierre, y los botones «Saldar cuentas hasta este día» y «Deshacer el saldo».

**Alternativas descartadas.** Guardar saldos acumulados en una tabla (habría que recalcularlos al corregir un gasto o un vale de un día pasado); el cálculo en vivo siempre refleja las correcciones.

**Consecuencias.** Es de lectura: el cierre de un día recalcula hasta 31 días anteriores (ocho consultas por día, solo si el negocio tiene alguna regla de reparto), lo que está bien para la escala de una línea; si pesa, se guarda por día. Un saldo más antiguo que 31 días sin saldar se deja de arrastrar: conviene saldar cuentas con regularidad. No registra pagos entre dueño y conductor, solo marca hasta qué día quedaron a mano. Un saldo a favor del conductor (positivo) también se arrastra, por simetría.

## ADR-330 — Extensión de la vigencia de un paquete por causa justificada

**Contexto.** Los paquetes de viajes vencen y no se devuelven (ADR-028), y al evaluar la política de cancelación (ADR-329) el dueño decidió mantener eso, pero permitir **una extensión por causa justificada** para no perder viajes ya pagados por una enfermedad, un viaje cancelado por la empresa o una falla nuestra.

**Decisión** (del dueño del producto). La extensión la hace **soporte, a pedido del pasajero** (sin cola de solicitudes ni pantalla nueva en las apps): Admin → «Extender un paquete» (`/admin/trip-pack-extensions`, permiso `support.manage`) busca el paquete por su código y el personal elige de 7 a 60 días (`TRIP_PACK_EXTENSION`) y escribe el motivo. Solo **una vez por paquete** (`trip_packs.extended_at`), mientras esté activo con viajes sin usar o hasta 7 días después de vencer (si venció vuelve a `active`); los días se cuentan desde el mayor entre el vencimiento actual y hoy. La regla vive en `tripPackExtensionProblem` (shared-types), que usan el API y la pantalla. Queda en auditoría (`trip_pack.extended`, con motivo, desde y hasta), el recordatorio de vencimiento se reinicia para la fecha nueva y el pasajero recibe el aviso `trip_pack_extended`. Errores con `reason` `PACK_ALREADY_EXTENDED` y `PACK_NOT_EXTENDABLE`.

**Consecuencias.** Migración 0187: columna `extended_at` y el valor `trip_pack_extended` del tipo `notification_kind`. El pasajero lo pide por soporte (ayuda de la app, web o WhatsApp); no hay botón propio. Sigue sin haber reembolsos de paquetes. La política de reembolsos (legal) menciona la posibilidad sin cambiar de versión, porque solo favorece al pasajero.

## ADR-332 — Propuestas imprimibles para empresas de transporte

**Contexto.** Para cada reunión con una empresa se rellenaban a mano los borradores del acuerdo de piloto, la hoja del dueño y la lista de «qué traer» (`docs/guides/acuerdo-de-piloto.md`, `incorporar-una-empresa.md`), con la razón social, el RIF, las rutas, la comisión y las fechas entre corchetes.

**Decisión** (del dueño del producto). Una pantalla de administrador, **Propuestas para empresas** (`/admin/proposals`), guarda los datos de cada empresa (tabla `proposals`, ADR-332) y de ahí imprime los **tres documentos**: acuerdo de piloto, propuesta comercial y hoja «qué traer». Se imprime desde el navegador («Imprimir o guardar como PDF»; el menú no sale en el papel con `print:hidden`): sin generar PDF en el servidor ni dependencias nuevas. Lo que queda vacío sale como una línea para llenar a mano. Permiso nuevo `proposals.manage`, que por defecto solo tiene el rol `admin`. Una propuesta nueva arranca con los datos de VTP y las condiciones de la última; «Duplicar» copia una. Auditoría `proposal.created/updated/deleted`. El texto de los documentos vive en `apps/web/src/app/(site)/admin/proposals/documents.tsx` y sigue los borradores de `docs/guides`.

**Consecuencias.** Migración 0189 (`proposals`). Los textos siguen siendo borradores pendientes de un abogado, y la pantalla lo recuerda sin imprimirlo. La comisión escrita en la propuesta solo se imprime: no cambia la comisión real de la empresa, que se fija en su administración y en Liquidaciones. Guarda nombre y cédula del representante de la empresa: está en el registro de tratamientos y se borra a pedido del administrador. Si cambia el borrador del acuerdo en `docs/guides`, hay que cambiar también `documents.tsx` (los dos textos se mantienen a mano).

## ADR-333 — Saldo de un solo vehículo en la API

**Contexto.** La ficha del vehículo mostraba el saldo del conductor (ADR-330/331) pidiendo el cierre del día de toda la empresa, hasta 31 días atrás, y buscando ahí su vehículo.

**Decisión.** `GET /organizations/:id/reports/vehicle-balance/:vehicleId` (`finance.view`) devuelve `{ date, split }` con el saldo de hoy de ese vehículo, arrastre incluido; `split` es `null` si no tiene regla de reparto; 404 si el vehículo no es de la empresa. El cierre del día acepta internamente un vehículo y filtra viajes, gastos, vales y reglas por él, sin tocar las ventas en efectivo sin viaje. La ficha lo usa en lugar del cierre completo.

**Consecuencias.** Sin tablas ni migración. Mismas 31 jornadas hacia atrás, pero solo con los datos de un vehículo. El cierre de la empresa no cambia.

## ADR-339 — Aviso semanal del saldo en contra del conductor

**Contexto.** El saldo acumulado del conductor (ADR-330/331) solo se ve entrando a la ficha o al cierre del día; un saldo en contra podía pasar semanas sin que el dueño lo notara.

**Decisión.** Migración 0190: tipo de aviso `driver_balance_owed` y tabla `driver_balance_digests` (empresa y lunes). Cada hora un chequeo (`DriverBalanceDigestService`, no corre con `NODE_ENV=test`) toma, desde las 8:00 de Venezuela, las empresas con alguna regla de reparto; marca la semana con `on conflict do nothing` **antes** de calcular, así lo calcula una sola instancia por semana, y con el cierre de hoy arma la lista de vehículos con saldo acumulado negativo. Si hay alguno, avisa al dueño y a los roles con `finance.manage` (push y bandeja; sin correo), en es/en/pt-BR. Si nadie debe, no envía nada y no repite esa semana.

**Consecuencias.** Un aviso por semana, no por cada día en rojo, para no insistir; si el servidor estuvo caído el lunes, sale en el primer chequeo siguiente de la semana. Solo cuenta lo no saldado de los últimos 31 días. Quien paga la deuda pone «Saldar cuentas» en el cierre del día; no hay recordatorio al conductor.

## ADR-340 — El conductor ve la cuenta de los carros que maneja

**Contexto.** El saldo del conductor (ADR-330/331) y su aviso al dueño (ADR-339) no le llegaban al propio conductor, que solo lo sabía cuando el dueño se lo decía.

**Decisión.** `GET /me/vehicle-accounts` (solo con sesión; sin permisos de empresa) devuelve, para los vehículos con regla de reparto que la persona manejó en un viaje no cancelado de los últimos 31 días (máximo 5, el más reciente primero), `{ vehicleId, plate, label, organizationName, accumulated, carried, settledThrough, rule }`: dónde está la cuenta tras el reparto y los vales, no las cifras del negocio (ni neto, ni lo que le toca al dueño, ni los gastos). Se calcula con el mismo saldo de un vehículo (ADR-333). La app de transporte lo muestra en «Más → Mi cuenta con la empresa», de solo lectura.

**Consecuencias.** La cuenta es del **vehículo**, no del conductor: si varias personas lo manejan, cada una que lo manejó este mes ve la misma cuenta (el dueño decide cómo reparte la deuda entre ellas). Los vales no llevan al conductor ligado, solo un nombre en texto, así que no se puede mostrar «tus» vales por separado. Sin migración. No hay aviso al conductor ni forma de contestar: queda para cuando las líneas lo pidan.

## ADR-341 — Los vales se ligan a la cuenta del conductor

**Contexto.** Los vales (ADR-328) llevaban solo un nombre en texto, así que el conductor no podía ver cuáles eran suyos (ADR-340).

**Decisión.** Migración 0191: `vehicle_driver_advances.driver_user_id` (opcional, `on delete set null`). Al anotar un vale, `driverUserId` ata el vale a una persona que **manejó un viaje de la empresa en los últimos 62 días** (si no, 400); el nombre se toma de su cuenta. `GET .../vehicles/:vehicleId/driver-advances/drivers` (`finance.view`) da la lista para elegir en el portal. `GET /me/vehicle-accounts` agrega `myAdvances`: los vales de los últimos 31 días de esa persona en cada carro, y la app de transporte los muestra. Sin conductor con cuenta sigue valiendo el nombre suelto. Al borrar una cuenta (`account-deletion.service.ts`) los vales quedan como registros de dinero sin persona ni nombre.

**Consecuencias.** La cuenta sigue siendo del vehículo (ADR-340): `myAdvances` solo muestra lo que se le dio a esa persona, no reparte la deuda. Un vale anotado antes de esta migración sigue sin dueño. Quien no es conductor reciente no se puede elegir.

## ADR-343 — Los mensajes de la revisión de solicitudes salen en español

**Contexto.** En la pantalla donde la administración revisa una solicitud, errores como «Accept every required document before approving» aparecían en inglés: el portal es en español y la API devuelve su texto en inglés cuando un 400 no trae un motivo (`reason`) con texto traducido.

**Decisión.** Las validaciones del servicio de onboarding (documentos que faltan, vencidos o rechazados, documento no exigido o ajeno, renovación sin fecha, notas obligatorias, cédula, mayoría de edad, placa, archivo) llevan un `reason` estable (`ACCEPT_ALL_DOCUMENTS`, `REVIEW_NEEDS_NOTES`, `DOCUMENT_EXPIRED`, etc.) con su texto en es/en/pt-BR en `SHARED_MESSAGES`; el cliente ya lo prefiere al texto de la API. `badRequest(message, reason)` acepta el motivo.

**Consecuencias.** Es solo el flujo de onboarding. Otras validaciones del API siguen devolviendo su texto en inglés cuando no tienen `reason` (hay muchas, en todos los módulos): se van cubriendo por pantalla cuando se vean. Los clientes no deben depender del `message`.

## ADR-342 — La empresa se entera de una incidencia sin abrir el portal, y soporte puede recordársela

**Contexto.** Al reportar un problema (ADR-059) el pasajero esperaba la respuesta de una empresa que solo se enteraba si abría su bandeja de Incidencias; y la cola de plataforma (que ya marca «Atrasada» a las 48 horas) era solo de lectura: soporte veía el atraso pero no podía hacer nada.

**Decisión.** Migración 0192: tipo de aviso `problem_report_received`. Al guardar el reporte se avisa (push de la app de transporte y correo, después de guardar y fuera de la transacción, ADR-026) al dueño y a los roles con `operations.dispatch`, que son quienes pueden responder. Soporte (`support.manage`) tiene `POST /admin/problem-reports/:id/remind` y el botón «Recordar a la empresa» (con confirmación) en cada incidencia pendiente: envía el mismo aviso con texto de recordatorio. Solo se puede una vez cada 24 horas contadas desde el reporte o el último recordatorio (`PROBLEM_REMINDER_TOO_SOON`, 409); el límite se calcula con la auditoría (`problem_report.reminded`), sin columna nueva. Un reporte ya respondido responde `RELOAD_AND_RETRY`.

**Consecuencias.** La vista de plataforma deja de ser solo de lectura, pero soporte sigue sin responder ni cerrar por la empresa. No hay recordatorios automáticos: los manda una persona. Si la empresa no tiene a nadie con esos roles, el aviso no llega a nadie (el reporte sigue visible en la cola).

## ADR-343 — La campana lleva al problema: destino por aviso, bandeja completa y acciones en el aviso

**Contexto.** Un aviso de emergencia (SOS) del personal no abría nada al tocarlo: `noticeHref` solo abría
viajes de taxi para el pasajero. Los otros avisos «de seguridad» del personal (las cuentas no cuadran, cambió
dónde se cobra) ni guardaban a dónde ir, y los tres se llamaban igual: «Aviso de seguridad». La campana,
además, era una lista plana que se refrescaba cada 60 s, sin saber qué hacer con cada aviso.

**Decisión.** (1) _Destino:_ un aviso `safety_alert` con `rideId` abre `/admin/safety`; los avisos sin viaje
guardan una referencia nueva, `screen` (un id de la lista cerrada `NOTICE_SCREENS`: `reconciliation`,
`admin-payments`, que la web convierte en ruta, nunca una ruta guardada) u `orgPaymentsId` (la página de pagos
de la empresa). El cambio de cuentas de cobro ahora son dos avisos, uno al personal y otro a la gente de la
empresa, porque cada grupo abre su pantalla. (2) _Más claro:_ ícono y color por tipo (rojo lo urgente, ámbar lo
malo, azul lo demás), títulos que dicen de qué trata el aviso de seguridad, grupos «Hoy / Ayer / Antes» por
día en Venezuela, hora relativa que se actualiza sola y, para las emergencias, `detail` con placa y ruta
(la API lo calcula sin filtrar por pasajero: solo llega a quien recibe la alerta). (3) _Bandeja completa:_
`/portal/notices` y `/admin/notices` con filtro «Sin leer», «Ver más» y «Marcar todo como leído»;
`GET /me/notices` suma `unread=1` y `hasMore`. (4) _Acciones en el aviso:_ «Tomar la alerta» (busca la alerta
abierta de ese viaje y la toma con el mismo permiso), «Marcar como leído» y «Ajustar estos avisos» (solo los
que se pueden apagar). La campana se refresca cada 30 s.

**Alternativas descartadas.** Guardar la ruta en el aviso (un dato viejo apuntaría a una página que cambió).
Avisos en vivo por SSE: la campana de la web seguiría igual de útil con 30 s y no se agrega un canal más.
Un título por aviso guardado en la base (`kind` ya lo define; el título extra se deduce de la referencia).

**Consecuencias.** Sin migración. Los avisos antiguos de cambios de cobro (sin referencia) siguen sin destino.
El aviso de cambio de cuenta de cobro del conductor (app) no tiene página web y queda como estaba. Un aviso
nuevo con referencia nueva debe sumar su destino en `notice-links.ts` y su prueba.

## ADR-345 — Botón de tema claro, oscuro o del sistema en el portal y la administración

**Contexto.** El CSS ya define los colores del modo oscuro (clase `dark`), pero nada lo activaba: ni el portal ni la administración tenían cómo cambiar de tema.

**Decisión.** `ThemeToggle` en la cabecera del portal y de la administración (`DashboardShell`, junto a la campana) rota claro → oscuro → sistema. La elección se guarda en el navegador (`localStorage`, clave `vtp-theme`), no en la cuenta; sin elección el tema es **claro**: nunca se oscurece solo. Un script en el `<head>` del layout `(site)` (`THEME_SCRIPT`, la misma regla que `isDark`, con prueba que las compara) aplica la clase antes de pintar para que no parpadee. Con «sistema» sigue los cambios del sistema mientras la página está abierta. La lógica pura está en `lib/theme.ts` con pruebas.

**Consecuencias.** El tema no viaja entre dispositivos. El sitio público (`[lang]`) no cambia: no lleva el botón ni el script. Algunas pantallas con colores fijos pensados para claro (documentos para imprimir, boletos, pegatinas QR, pancartas con `bg-white/…`) no se adaptan: son intencionales o se revisan cuando se vean mal. El idioma del portal sigue siendo solo español.

## ADR-344 — Soporte sabe de qué empresa escribe un operador, y los pedidos no se acumulan sin fin

**Contexto.** Una solicitud de la categoría «Mi empresa, línea o terminal» (ADR-237) guardaba solo a la persona: soporte veía un nombre y un correo sin saber a qué empresa pertenecía. Además, escribir de nuevo a una solicitud cerrada la reabría sin contar contra el máximo de 5 abiertas, y las solicitudes cerradas se guardaban para siempre con el texto libre de la gente.

**Decisión.** Migración 0193: `support_tickets.organization_id` (opcional, `on delete set null`). En la categoría `organization`, la solicitud guarda la empresa que la persona elige entre las suyas (`organizationId`; el portal de la empresa lo manda solo) o, si no elige, la única a la que pertenece; una que no es suya da `SUPPORT_NOT_YOUR_ORGANIZATION` (409), y con varias sin elegir queda sin empresa. Otras categorías la ignoran. Soporte la ve en la bandeja y en la ficha. Reabrir una solicitud cerrada respeta el máximo de 5 abiertas (`SUPPORT_TOO_MANY_OPEN`). La retención diaria borra las solicitudes cerradas hace más de 2 años, con sus mensajes (cascada).

**Consecuencias.** Las solicitudes viejas no tienen empresa. Los demás miembros de la empresa siguen sin ver la solicitud (es de quien la escribió). Las apps móviles aún no mandan `organizationId`: sirven la empresa única o ninguna.

## ADR-345 — El pasajero puede contestar la respuesta de la empresa a su incidencia

**Contexto.** Un reporte de problema (ADR-059) tenía un solo ciclo: el pasajero reporta, la empresa responde y se cierra. Si la respuesta no lo resolvía, no podía decirlo; solo le quedaba abrir una solicitud de soporte sin vínculo con la incidencia.

**Decisión.** Migración 0194: tabla `problem_report_messages` (reporte, quién escribe —empresa o pasajero—, texto, fecha). Cada respuesta de la empresa se guarda ahí además de en `resolution` (que sigue siendo la última). El pasajero escribe con `POST /me/bookings/:bookingId/problem-report/messages` cuando el reporte está respondido, dentro de 7 días de la respuesta y hasta 3 veces (`PROBLEM_FOLLOWUP_CLOSED`, `PROBLEM_FOLLOWUP_LIMIT`, 409); el reporte vuelve a `open`, queda en la auditoría como `problem_report.followup` (acción «reopened» en el historial) y la empresa recibe el aviso `problem_report_received` con el texto «El pasajero te contestó». `MyProblemReport` trae `messages` y `canFollowUp`; el portal de la empresa y las apps muestran la conversación. Una respuesta anterior a esta tabla se muestra igual (se arma desde `resolution`). Los textos se borran a los 2 años y, al borrar la cuenta, las réplicas del pasajero (las respuestas de la empresa quedan).

**Consecuencias.** Mientras el reporte está abierto el pasajero no puede escribir otra vez: espera la respuesta. Tras la tercera réplica, o pasados los 7 días, lo que queda es soporte. Soporte de plataforma ve la conversación pero sigue sin responder por la empresa. Las apps de transporte no cambian: la empresa responde desde el portal web.

## ADR-348 — La app de transportistas cambia de idioma, por tandas

**Contexto.** La app de transportistas estaba fijada en español (`fixedLocale="es"`). Hace falta que conductores y operadores que no leen español bien puedan usarla en inglés o portugués, como la app de pasajeros.

**Decisión.** `I18nProvider` de `@vtp/mobile-core` gana `autoLocale`: lo que significa «Automático» cuando la app está traducida solo en parte; la de transportistas usa `autoLocale="es"`, así que **sigue en español hasta que la persona elige otro idioma** (no cambia sola con el idioma del teléfono y no se mezclan idiomas por sorpresa). El selector (`LanguagePicker`) está en «Más». La app tiene su diccionario en `apps/transport-mobile/src/i18n/messages.ts` (es fuente; en y pt-BR no compilan si faltan claves) y `useT()`. Primera tanda: títulos de todas las pantallas, la barra inferior y «Más» (y el inicio de sesión, que ya venía traducido).

**Consecuencias.** Quien elige inglés o portugués ve ese idioma en lo traducido y español en el resto hasta completar las demás pantallas (unas 40, por tandas). Cuando todas estén, `autoLocale` se quita y «Automático» vuelve a seguir al teléfono. El portal web (empresas y administración) sigue en español; si se traduce será otro ADR.

## ADR-346 — El mapa de asientos tiene la forma del vehículo, no la de un rectángulo

**Contexto.** El pasajero veía los asientos en un rectángulo con cuatro por fila, también en un carro de cinco plazas (el conductor y cuatro pasajeros) o en una van: no coincidía con la realidad. Las salidas sin mapa propio caían en esa cuadrícula, y el editor de mapas de las empresas no dejaba decir dónde va el conductor ni qué vehículo es.

**Decisión.** Migración 0195: `seat_layouts.body` (`car`, `suv`, `van` o `bus`) y `seat_layouts.driver` (`{row, column}`, la casilla del conductor, que no se vende). Los dos son opcionales: un mapa viejo sin forma se dibuja adivinándola por su tamaño (`effectiveBody`/`effectiveDriver` en `@vtp/shared-types`: hasta 4 puestos carro, hasta 6 camioneta, hasta 19 van, más autobús; en un carro, camioneta o van el conductor va en la esquina delantera izquierda si está libre). Una salida sin mapa recibe uno hecho con su capacidad (`seatMapForCapacity`): 4 puestos son un carro (conductor y acompañante delante, tres atrás). La web (`VehicleSeatMap`) y la app del pasajero dibujan el contorno con parabrisas, ruedas y volante; en el autobús, la cabina. El editor gana la forma, «Marcar al conductor» y plantillas (carro de 4, camioneta de 6, van de 15, autobuses); la ficha de la unidad muestra el mapa elegido antes de guardar, recomienda los de la forma que le toca y crea el mapa desde una plantilla con un toque (`attachSeatTemplate`).

**Consecuencias.** No se toca ninguna reserva: los números de asiento no cambian. Los mapas viejos se ven distintos (con contorno) sin que la empresa haga nada, y pueden corregirse en el editor. Las motos y las lanchas no usan mapa. La app necesita una nueva compilación (EAS) para mostrar el dibujo.

## ADR-347 — Cómo va el soporte: tiempos de respuesta y valoración en la bandeja

**Contexto.** La bandeja de soporte (ADR-237) solo decía cuántas solicitudes había por estado y marcaba las que llevaban mucho esperando; nadie podía saber si soporte respondía rápido ni si la gente quedaba conforme.

**Decisión.** `GET /admin/support/tickets/metrics` (`support.manage`, sin tablas ni migración) y un resumen arriba de la bandeja con los últimos 30 días: las que esperan ahora (con la más antigua y cuántas pasan de 24 y 72 horas, contadas desde el último mensaje de la persona), la mediana del tiempo hasta la primera respuesta y el porcentaje respondido en menos de 24 horas, las solicitudes abiertas (con el tema más frecuente) y la valoración promedio de las cerradas en el período. Se calcula al pedirlo con las solicitudes del período; no hay histórico guardado.

**Consecuencias.** La «primera respuesta» es la primera de cualquier persona de soporte, no distingue quién. No se mide el tiempo de las respuestas siguientes ni hasta el cierre. Si el volumen crece mucho habrá que pasar el cálculo a SQL o guardar un resumen diario.

## ADR-348 — Soporte se entera cuando alguien escribe

**Contexto.** Una solicitud nueva (o una réplica a una ya respondida) solo se notaba mirando el contador de la bandeja; soporte no recibía ningún aviso (ADR-237, ADR-347).

**Decisión.** Migración 0196: tipo de aviso `support_request_received`. Se avisa (bandeja de la web y correo, con la app de transporte como canal de push) a las personas con un rol de plataforma que atiende soporte (`support.manage`), menos a quien escribió, en dos casos: al abrirse una solicitud y cuando la persona escribe de nuevo a una solicitud que ya estaba respondida o cerrada. Mientras una solicitud espera a soporte, los mensajes que siguen no avisan otra vez (el tope de 3 mensajes sin respuesta ya limita el volumen). Es de la categoría «trabajo»: cada persona puede apagarlo. Apunta a la pantalla `admin-support` de la lista cerrada de pantallas (`/admin/support`). El aviso no lleva el texto del mensaje, solo el código y el asunto.

**Consecuencias.** Los roles con permisos de soporte editados a mano (no por rol) no reciben el aviso, igual que los demás avisos de plataforma. No hay recordatorio si nadie atiende: para eso sigue la marca de atraso de la bandeja.

## ADR-349 — App de transportistas en 3 idiomas, segunda tanda: Inicio y Trabajo

**Contexto.** La primera tanda (ADR-348) puso el selector de idioma y tradujo títulos, barra inferior y «Más». Faltan las pantallas.

**Decisión.** Se traducen `Inicio` (saludo, avisos sin señal, invitaciones, mis viajes, organizaciones, solicitud de conductor independiente), `Trabajo` y los botones de herramientas por organización. Los nombres de roles y de estados de organización y de solicitud (que en `shared-types` solo existen en español) viven en el diccionario de la app. Las funciones de `lib/driver-trip.ts` reciben el idioma (por defecto español, así la pantalla de viaje no cambia hasta su tanda). Los tipos de organización usan el diccionario compartido.

**Consecuencias.** Quedan en español las demás pantallas (viaje y pasajeros, cobros, ganancia, cuenta, ventas en efectivo, operaciones, supervisión, solicitud, ayuda…). Traducciones en/pt-BR sin revisar por un hablante.

## ADR-352 — Tema oscuro del portal: avisos de color y nada de cajas claras

**Contexto.** El botón de tema (ADR-345) activa la clase `dark`, pero los avisos con colores fijos para fondo claro (`bg-amber-50`, `bg-emerald-50`…) se veían como cajas claras brillantes en medio de la pantalla oscura.

**Decisión.** Los avisos y marcas de color del portal y la administración llevan su variante `dark:` (fondo translúcido del mismo color y texto más claro). Se dejan blancos a propósito los documentos para imprimir, los boletos, las pegatinas, los códigos QR y los logos de organización, y la cabecera azul marino de la organización, que ya es oscura.

**Consecuencias.** Al agregar un aviso de color, incluir `dark:bg-<color>-500/15` y `dark:text-<color>-300`. Revisado por código, no en un navegador: si alguna pantalla se ve mal en oscuro, se ajusta.

## ADR-351 — Pantalla de entrada: cuenta regresiva, casillas de código y panel sin foto de terceros

**Contexto.** La pantalla de inicio de sesión funcionaba pero se sentía plana: tras un bloqueo solo decía «unos minutos», el código era un campo con espaciado, no explicaba por qué pedía entrar y el panel de marca dependía de una foto de Pexels (un tercero que además no carga en entornos con red restringida).

**Decisión.** Solo web, sin cambios de API. El bloqueo muestra una cuenta regresiva y deshabilita el botón hasta que termina (usa el `retryAfterSeconds` que el API ya enviaba). Los campos se marcan con `aria-invalid` y apuntan al aviso de error. El código son seis casillas dibujadas sobre **un solo** `input` real (pegar, borrar y el autocompletado del SMS funcionan como en un campo normal). El subtítulo explica el motivo según la página a la que iba la persona (`?next=`). Hay una pestaña deslizante, fundido entre formularios y entrada de la tarjeta, todo con `motion-safe:` para respetar «reducir movimiento». El panel de marca usa dos resplandores animados en lugar de la foto por defecto; si el administrador carga una foto (ADR-120), se sigue usando. El formulario se partió en `password-form`, `code-form`, `code-boxes` y `use-remembered`.

**Consecuencias.** La cuenta regresiva es de la sesión del navegador: si se recarga la página, el botón vuelve a habilitarse y el API responde de nuevo con el tiempo que falta. Quien tenía configurada la foto por defecto de Pexels deja de verla (la sustituye el degradado).

## ADR-350 — Aviso de inicio de sesión desde un dispositivo nuevo y contraseñas filtradas

**Contexto.** Quien se apropia de una cuenta (contraseña filtrada, SIM duplicada) no dejaba ningún rastro visible para su dueño, y se aceptaba cualquier contraseña de 8 o más caracteres, incluidas las que ya circulan en filtraciones.

**Decisión.** (1) Al iniciar sesión, si la cuenta ya tenía sesiones y ninguna con el mismo `User-Agent`, se envía un correo (sin migración, por el `Mailer`) con el dispositivo («Chrome en Windows»), la fecha y hora de Venezuela y qué hacer: cerrar las demás sesiones y cambiar la contraseña, que ya existen en Mi cuenta. El primer inicio de una cuenta no avisa, ni las cuentas sin correo. (2) Al registrarse, restablecer, cambiar la contraseña o convertir un invitado en cuenta, se consulta la API de rangos de Have I Been Pwned: sale solo el prefijo de 5 caracteres del SHA-1 (k-anonimato), con relleno de respuestas; si aparece, 409 `PASSWORD_PWNED` con su texto en español, inglés y portugués. Falla abierto (2 s de espera; si no responde se acepta) para no depender de un tercero. `PWNED_PASSWORDS_CHECK=false` la apaga y no se consulta con `NODE_ENV=test`.

**Consecuencias.** El `User-Agent` no es una huella firme: un navegador que se actualiza de versión cuenta como dispositivo nuevo y puede dar un aviso de más; es preferible a uno de menos. Solo avisa por correo (no por push) porque quien entra desde un aparato nuevo no tiene aún dispositivos registrados. La consulta a un tercero con un prefijo de hash debe mencionarse en la política de privacidad (pendiente de revisión legal; no se tocó `docs/legal`).

## ADR-352 — Verificación en dos pasos (TOTP) en el inicio de sesión

**Contexto.** El esquema ya tenía `users.mfa_secret_encrypted`, `mfa_enabled_at`, `sessions.mfa_verified_at`, `mfa_recovery_codes` y las funciones TOTP (`mfa-crypto.ts`), pero ninguna ruta ni pantalla las usaba: ni siquiera administración y finanzas, que mueven dinero, tenían segundo factor.

**Decisión.** Sin migración. `MFA_ENCRYPTION_KEY` (32 bytes en base64) cifra el secreto; sin ella la función está apagada (`available: false`, 503 al activar). Rutas `GET/POST /me/mfa/{setup,enable,verify,recovery-codes,disable}`: se genera un secreto, se confirma con un primer código (RFC 6238, ±1 paso), se entregan 10 códigos de recuperación (una sola vez; solo se guarda su hash) y la sesión que lo activó queda desbloqueada. **El inicio de sesión no cambia de contrato:** el API sigue entregando tokens pero marca `mfaRequired: true`, y mientras `sessions.mfa_verified_at` esté vacío el `AuthGuard` responde 403 `MFA_REQUIRED` en todo salvo `GET /me`, `POST /auth/logout` y `/me/mfa/*` (decorador `@AllowMfaPending`). Desactivar y renovar códigos piden un código vigente. Cinco códigos errados en 15 minutos por cuenta bloquean la verificación (429 con `retryAfterSeconds`). La web lleva a `/login/mfa` tras la contraseña o el código (y ante cualquier 403 `MFA_REQUIRED`), con seis casillas y la opción del código de recuperación; el alta, los códigos y la baja están en Mi cuenta → Seguridad con el QR dibujado en el servidor.

**Consecuencias.** (1) Las apps móviles todavía no piden el código: una cuenta con segundo factor recibe 403 `MFA_REQUIRED` en la app hasta que se agregue esa pantalla, así que por ahora solo se ofrece en la web. (2) No es obligatorio para el personal de la plataforma; hacerlo exigible (y un aviso en administración) queda para después. (3) No se impide reutilizar un código de la app dentro de su ventana de 30 s. (4) Perder el teléfono sin códigos de recuperación exige que alguien de la plataforma desactive el segundo factor en la base de datos; no hay pantalla para eso.

## ADR-354 — Captcha (Cloudflare Turnstile) tras varias contraseñas erradas

**Contexto.** El bloqueo por correo (ADR-206, 280) frena los ataques de adivinar claves, pero permite que cualquiera bloquee la cuenta de otra persona fallando a propósito, y un bot paciente puede seguir intentando hasta el límite.

**Decisión.** Sin migración. Con `TURNSTILE_SECRET_KEY`, cuando un correo acumula `LOGIN_CAPTCHA_AFTER_FAILURES` (3) fallos dentro de la ventana, el siguiente intento de contraseña debe traer `captchaToken` válido; si no, el API responde 403 `CAPTCHA_REQUIRED` **antes de mirar la contraseña** (ese intento no cuenta como adivinanza y no acerca el bloqueo). La web muestra entonces el widget (script de Cloudflare solo en ese momento, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`) y lo vuelve a dibujar tras cada intento, porque cada respuesta sirve una vez. Entrar con código no cambia. Si Cloudflare no responde se deja pasar (la persona no queda fuera por una caída ajena; el límite de intentos sigue). Apagado mientras la clave secreta esté vacía.

**Consecuencias.** La CSP actual no restringe scripts, así que no hace falta tocarla; si algún día se restringe, habrá que permitir `challenges.cloudflare.com`. Las apps móviles aún no muestran el captcha: una app con una cuenta que ya falló 3 veces recibe 403 y debe entrar con código. No se probó contra Cloudflare real.

## ADR-353 — Un solo campo «correo o teléfono» para pedir el código

**Contexto.** Para entrar con un código había que elegir primero el canal (SMS, WhatsApp, correo) en una lista y después escribir el dato, aunque el dato ya dice cuál es.

**Decisión.** Solo web. La pestaña «Con código» tiene un único campo «Correo o teléfono»: un «@» es un correo (el canal pasa a correo sin preguntar) y cualquier otra cosa es un teléfono, y solo entonces aparece un selector corto SMS | WhatsApp (el último elegido se recuerda en el dispositivo). El selector de tres canales desaparece. No se consulta al API si la cuenta tiene contraseña para decidir la pestaña inicial: eso revelaría qué correos existen; la pestaña abierta sigue siendo la última que la persona eligió en ese dispositivo.

**Consecuencias.** Un teléfono escrito con un «@» por error se trata como correo y el API lo rechaza con su mensaje de validación. Se mantienen las dos pestañas (los e2e de Playwright y los hábitos de quien entra con contraseña dependen de ellas).

## ADR-355 — Una cuenta es de la persona: el conductor entra también a la app de pasajeros

**Contexto.** Se preguntó si un conductor (o el dueño de una empresa) debe poder iniciar sesión en la app de pasajeros. Una persona tiene una sola cuenta; su papel sale de sus membresías en las empresas (`/me/organizations`), y solo la app de transportistas las usa.

**Decisión.** No se bloquea ni se separa: un conductor también viaja, y obligarlo a abrir una segunda cuenta rompería la simplicidad para usuarios con poca experiencia digital. Para evitar confusión, la pantalla «Mi cuenta» de la app de pasajeros muestra, solo a quien trabaja con alguna empresa, con cuáles y que para atender viajes use la app VTP Transportistas con la misma cuenta. Se revisó además que el bloqueo de una cuenta (ADR-078) es por usuario: corta el inicio de sesión, el refresco y las sesiones en las dos apps, y que ningún rol de empresa da descuentos ni comisiones al comprar un boleto.

**Consecuencias.** Un invitado no hace la consulta. Si la consulta falla, la tarjeta simplemente no aparece. Si algún día un empleado tuviera tarifa o comisión propia, el cobro tendría que distinguir a quien compra de quien opera.

## ADR-357 — Barras de desplazamiento con identidad y que siguen el tema

**Contexto.** Las barras de desplazamiento eran las del navegador: gruesas, grises y claras aun con el tema oscuro (ADR-345), porque la página no declaraba su `color-scheme`.

**Decisión.** `globals.css` declara `color-scheme: light` / `dark` según el tema (los controles nativos también lo siguen) y da a todas las barras un diseño propio: delgadas, sin pista, con el verde azulado de la marca (más claro en oscuro). Se usan las propiedades estándar (`scrollbar-width`, `scrollbar-color`) y, para navegadores sin ellas, los pseudoelementos de WebKit con el mismo aspecto.

**Consecuencias.** Se aplica a toda la web (también al sitio público, que no tiene tema oscuro). El color del pulgar sale de `--scroll-thumb`; para cambiarlo, se cambia ahí. Al pasar el cursor solo cambia de color en el fallback de WebKit. Revisado por código, no en un navegador.

## ADR-356 — Kit de diseño nuevo de las apps móviles: acción principal única, listas agrupadas y encabezado claro

**Contexto.** La auditoría de las dos apps mostró una jerarquía plana: pilas de botones y enlaces subrayados, tarjetas con borde duro, una barra navy en cada pantalla y botones de 46 pt. Para quien tiene poca experiencia digital (y para el conductor, que usa la app en movimiento y con sol) no se distinguía lo principal de lo secundario.

**Decisión.** Solo `packages/mobile-core/src/ui`, sin pantallas nuevas: las dos apps lo reciben a la vez. (1) Paleta: fondo `#f5f7fa`, teal `#0f766e` solo para la acción principal (blanco sobre él cumple AA), navy `#0f1b33` para el hero y el chip elegido, verde, ámbar y rojo reservados a estados. (2) `Button` con cinco variantes (`primary`, `secondary` tonal, `outline`, `danger`, `link`), `icon` opcional y `size="large"` de 64 pt para lo que el conductor toca en marcha; 52 pt de alto por defecto. (3) `Card` y `OptionCard` de 20 px de radio, borde fino y sombra suave. (4) `ListGroup`, `ListItem` y `SectionLabel` para ajustes y atajos (reemplazan las pilas de botones; filas de 56 pt con ícono, valor, interruptor o flecha). (5) Barra inferior con la pestaña activa en «píldora» tonal. (6) Encabezado de pila con el fondo de la página y título en negrita en lugar de la barra navy; la barra de estado sigue al tema. (7) `Heading` de 28 pt.

**Consecuencias.** Es un cambio visual de todas las pantallas a la vez, sin probar aún en teléfono: hace falta reconstruir las apps (EAS) o recargar Expo Go. Las pantallas que usaban `Button variant="secondary"` como botón con borde ahora lo ven tonal (el borde es `outline`); se revisan una por una en los PR de Inicio, Mis viajes, Avisos y Cuenta (pasajeros) y de Hoy, Trabajo y Más (transportistas). Los íconos son Ionicons, que ya venía con Expo.

## ADR-357 — Llaves de acceso (passkeys / WebAuthn)

**Contexto.** Entrar con SMS cuesta dinero y es el canal más fácil de atacar (SIM duplicada), y las contraseñas se filtran o se repiten. Los teléfonos y computadores ya guardan llaves que se desbloquean con huella, cara o PIN.

**Decisión.** Migración 0197: `passkeys` (credencial, llave pública, contador, transportes, nombre, último uso) y `passkey_challenges` (desafío de un solo uso, 5 min, que se barre al crear otros). Se usa `@simplewebauthn/server` (API) y `@simplewebauthn/browser` (web). Rutas: `GET /me/passkeys`, `POST /me/passkeys/options` y `POST /me/passkeys` (agregar, máximo 10), `DELETE /me/passkeys/:id`, y públicas `POST /auth/passkey/options` y `/auth/passkey/verify`. Las llaves son **descubribles** (`residentKey: required`) y siempre piden verificar a la persona (`userVerification: required`), así que se entra sin escribir correo ni clave. **Un inicio de sesión con llave cuenta como segundo factor** (la sesión nace con `mfa_verified_at`): es resistente al phishing y ya exige algo que se tiene y algo que se es. Se verifica el origen, el dominio (`WEBAUTHN_RP_ID`/`WEBAUTHN_ORIGINS`; en desarrollo `localhost`; en producción vacío = apagado), el desafío (un solo uso) y que el contador no retroceda. En la web: botón «Entrar con huella o llave de acceso» (solo si el navegador lo admite) y tarjeta «Llaves de acceso» en Mi cuenta → Seguridad. Al borrar la cuenta se borran sus llaves.

**Consecuencias.** (1) Cambiar `WEBAUTHN_RP_ID` invalida todas las llaves ya registradas. (2) Las apps móviles aún no usan llaves (requieren asociar el dominio a la app: `assetlinks.json` / `apple-app-site-association`). (3) No se piden certificados de atestación (`none`): no se distingue qué fabricante es la llave. (4) Perder el dispositivo no bloquea la cuenta: siguen el código por correo o teléfono y la contraseña.

## ADR-358 — Pantallas de la app de pasajeros con el kit nuevo: búsqueda primero, boletos y avisos por día

**Contexto.** Con el kit de la ADR-356 hecho, el inicio de pasajeros seguía enterrando la búsqueda bajo diez elementos secundarios (términos, tarjeta de cuenta, tres enlaces subrayados), «Mis reservas» repetía la pestaña «Mis viajes» y el último enlace quedaba tapado por la barra inferior.

**Decisión.** Solo la app de pasajeros y `NoticeCenter` (compartido). (1) **Inicio:** título grande con el saludo, el viaje en curso (si lo hay) y la tarjeta de búsqueda primero, con origen (punto) y destino (cuadrado) en campos tonales y botón con lupa; los términos pasan debajo de la búsqueda; las rutas de siempre y los enlaces (consultar reserva, vías, ayuda, lista de espera, invitar) son listas agrupadas con ícono (`Atajos`); desaparecen los botones «Mis reservas», «Mi cuenta» y «Avisos» del inicio, que ya son pestañas. (2) **Mis viajes:** pestañas Próximos/Pasados y cada reserva como boleto (estado, fecha, ruta grande, línea punteada, puestos y código). (3) **Avisos:** agrupados por día («Hoy», «Ayer» con `Intl.RelativeTimeFormat`, sin textos nuevos), ícono tonal y punto de no leído. (4) **Cuenta:** iniciales, correo y teléfono como filas con su estado de verificación, «Mis viajes» fuera (es pestaña) y «Cerrar sesión» como botón con borde. (5) `Screen` deja más espacio abajo para que el último elemento no quede bajo la barra.

**Consecuencias.** Nadie pierde una función: todo sigue a un toque, pero lo que ya está en la barra no se repite. «Próximos» y «Pasados» se separan en el teléfono con los datos que ya llegan (cancelada, vencida, finalizada o salida de hace más de 6 horas es pasada). Sin probar en teléfono: hace falta reconstruir la app o recargar Expo Go. Falta aplicar el mismo trato a la app de transportistas.

## ADR-359 — Pantallas de entrada con más presencia

**Contexto.** Tras ordenar el flujo de entrada (ADR-351..357) la pantalla seguía plana: panel azul liso, formulario sobre fondo blanco y un pie igual al de los paneles.

**Decisión.** Solo web, sin cambios de API. Panel izquierdo: rejilla de puntos, una ruta dibujada en SVG con paradas que laten, línea punteada que fluye y un punto que recorre el camino (SMIL), titular con degradado y las tres garantías como tarjetas de vidrio. Lado del formulario: degradado suave, dos brillos y rejilla difuminada; las tarjetas del formulario (entrada, registro, segundo factor) flotan con sombra y fondo translúcido. Pie propio de las pantallas de entrada (`auth-footer.tsx`; `PanelFooter` sigue en los paneles) con marca, lema, aviso de conexión segura y enlaces legales. Todo movimiento usa `motion-safe:`/`motion-reduce:`: con «menos movimiento» queda quieto. Los textos y la foto que el administrador configura para el panel (ADR-120) se respetan.

**Consecuencias.** Más CSS decorativo, sin imágenes ni peticiones nuevas. El pie muestra el año actual al renderizar.

## ADR-360 — Pantallas de la app de transportistas con el kit nuevo: lo urgente en botones grandes y el resto en listas

**Contexto.** El conductor usa la app en movimiento y con sol: «Voy saliendo», validar boletos y atender solicitudes de taxi eran botones del mismo tamaño que «Mi credencial» o «Cierres», dentro de pilas de tarjetas.

**Decisión.** Solo `apps/transport-mobile`. (1) **Hoy (Inicio):** saludo grande; en el primer viaje de la lista, la etiqueta «Próxima salida» y el botón **Ver pasajeros** de 64 pt con ícono (los demás viajes siguen con botón tonal normal). (2) **Trabajo:** título, **Voy saliendo** como botón grande solo y primero; «Mi sector», «Salidas libres» y «Mi foto» como lista agrupada con ícono; por cada empresa, **Solicitudes de taxi/moto** y **Validar boletos** como botones grandes y el resto de herramientas (salidas del día, ventas en efectivo, finanzas, supervisión, escanear QR, mi credencial) como lista; los permisos de cada herramienta no cambian. (3) **Más:** títulos de sección y listas agrupadas con ícono (dinero, en la ruta), «Cerrar sesión» como botón con borde, con el aviso de trabajo sin enviar intacto.

**Consecuencias.** Nadie pierde una función ni cambia de permiso. Sin probar en teléfono: hace falta reconstruir la app o recargar Expo Go. Las pantallas internas (caja, finanzas, escáner, taxi) siguen con el kit nuevo solo en botones y tarjetas; rehacerlas queda para cuando se pruebe esta primera tanda.

## ADR-362 — App de transportistas en 3 idiomas, tercera tanda: «Voy saliendo», «Salidas libres» y «Mi foto»

**Contexto.** Siguen las tandas de ADR-348 y ADR-349.

**Decisión.** Se traducen las tres pantallas de «Mi turno» (publicar salida, tomar una salida libre, foto del conductor). Los textos de fechas de `lib/depart-times.ts` y `lib/open-departure.ts` (hoy, mañana, días de la semana, «en 10 min») salen del diccionario y reciben el idioma (español por defecto, así las pruebas existentes no cambian). Los estados de la foto viven en el diccionario de la app.

**Consecuencias.** Quedan en español: viaje y pasajeros, cobros, ganancia, cuenta, efectivo, operaciones, supervisión, ubicación, solicitud, escáner, mantenimiento, vías y ayuda. Traducciones en/pt-BR sin revisar por un hablante.

## ADR-361 — Resultados y boletos con el kit nuevo: filtros plegados y títulos sin bloque navy

**Contexto.** Tras rehacer el inicio, Mis viajes, Avisos y Cuenta (ADR-358), las pantallas de compra seguían con el bloque navy de título y, en los resultados, cuatro grupos de chips (modo, hora, clase, orden) que empujaban las salidas fuera de la pantalla.

**Decisión.** Solo la app de pasajeros y un componente nuevo del kit. (1) `PageTitle` (título grande y una línea gris) reemplaza a `Hero` en resultados, salida, plan, reserva y ayuda; `Hero` queda para pantallas de inicio que lo necesiten. (2) Resultados: el botón **Filtrar y ordenar** pliega los chips (modo, hora, clase, orden) en una tarjeta; el conteo de salidas queda siempre visible. (3) El boleto (`TicketCard`) toma 20 px de radio, línea punteada más gruesa y nombre más grande.

**Consecuencias.** Los filtros siguen activos aunque la tarjeta esté plegada (el conteo lo refleja). Sin probar en teléfono. Quedan por rehacer la elección de asientos, el pago y el detalle de la reserva por dentro.

## ADR-362 — Elegir asientos y reserva con el kit nuevo: leyenda, puestos de 44 pt y fecha destacada

**Contexto.** En el mapa de asientos nada decía qué significaba cada color y los puestos de 40 pt quedaban justos para un dedo; la elección de «cuántos viajan» y «sentarnos juntos» flotaba suelta entre el texto, y el detalle de la reserva mostraba la fecha y la hora como una línea más.

**Decisión.** Solo la app de pasajeros. (1) `SeatMap`: leyenda (Libre, Elegido, Ocupado) bajo el vehículo, puestos de 44 pt con 12 de radio y número en negrita. (2) Elegir asientos: «¿Cuántos viajan?» y «Sentarnos juntos» van dentro de una tarjeta. (3) Detalle de la reserva: la fecha y la hora del viaje pasan a subtítulo del resumen. Sin cambios en el pago ni en los permisos.

**Consecuencias.** Sin probar en teléfono. El pago (`PaymentPanel`), el recibo y el cierre de la reserva se rehacen en otro paso.

## ADR-363 — App de transportistas en 3 idiomas, cuarta tanda: la pantalla del viaje

**Contexto.** Siguen las tandas de ADR-348, 349 y 362.

**Decisión.** Se traduce la pantalla del viaje del conductor: estado, marcar salida y llegada, cancelar o devolver una salida, mapa en vivo, encomiendas, validar con PIN y la lista de recogida parada por parada. También el aviso «Sin señal: ves lo guardado» (`SavedAt`, que usan varias pantallas) y el mensaje que el conductor envía por WhatsApp (`shareMessage`, que recibe el idioma). Los tamaños y estados de las encomiendas viven en el diccionario de la app. El enlace de reserva que va en ese mensaje abre la web pública en el mismo idioma.

**Consecuencias.** Quedan en español la tarjeta de cierre del viaje, el resultado de validar un boleto (`ResultCard`), la línea de tiempo y el aviso de menores (`minorBoardingNotice`, de `shared-types`). Traducciones en/pt-BR sin revisar por un hablante.

## ADR-364 — Resto de pantallas de las apps con el kit nuevo: títulos sin bloque navy y métodos de pago como filas

**Contexto.** Tras el kit (ADR-356) y las pantallas principales (ADR-358, 360, 361, 362) quedaban 25 pantallas internas con el bloque navy de título (`Hero`) y, en el pago, las opciones de método dibujadas como cajas con borde duro.

**Decisión.** (1) `PageTitle` reemplaza a `Hero` en todas las pantallas internas de pasajeros (taxi, paquetes de viajes) y de transportistas (caja, cobros, finanzas, escáner, validar boletos, salidas del día, supervisión, taxi, credencial, foto, mi carro, mi ganancia, mi cuenta, vías, ayuda, localidad). `Hero` queda en el kit sin uso para pantallas de inicio que lo pidan. (2) El pago: cada método es una fila de 64 pt con sombra suave y el monto en teal. (3) `useShadow` se exporta de `@vtp/mobile-core`.

**Consecuencias.** Solo cambia el aspecto: ninguna ruta, permiso ni texto. Sin probar en teléfono. Las pantallas de transportistas no se rehicieron por dentro (listas y botones grandes): se hace por pantalla cuando se pruebe esta tanda.

## ADR-365 — Pantallas de trabajo de transportistas: acción principal grande y cifra principal destacada

**Contexto.** Tras ADR-364 las pantallas internas de transportistas solo cambiaron de título. El conductor las usa de pie, con una mano y al sol: la acción de cada pantalla debe ser el botón más grande y la cifra que le importa debe verse primero.

**Decisión.** (1) La acción principal es un botón `size="large"` (64 pt): «Validar siguiente» (con icono de escáner), «Registrar venta en efectivo» y «Publicar salida». (2) La cámara del escáner usa esquinas de 20 pt como las tarjetas. (3) En «Cobros», cada saldo muestra primero «Te corresponde» como cifra grande y debajo el desglose (ventas, comisión, cobrado, pagado).

**Consecuencias.** Solo cambia el aspecto; ninguna ruta, permiso ni texto nuevo (el texto de «Te corresponde» ya existía). Sin probar en teléfono.

## ADR-366 — Dos pasos en las apps móviles y obligatorios para el personal

**Contexto.** La verificación en dos pasos (ADR-352) y el captcha (ADR-354) solo existían en la web: una cuenta con 2FA entraba por la app sin dar el código (la sesión quedaba bloqueada con 403 en todo), y tras varios intentos fallidos la app no sabía qué hacer. Además, el personal de la plataforma —que mueve dinero y cuentas— podía no tener 2FA.

**Decisión.** (1) `GET /me` añade `mfaPending: true` si la sesión es de una cuenta con 2FA que aún no pasó el código; así una app que reabre con la sesión guardada lo sabe. (2) `@vtp/mobile-core`: nuevo estado `mfaPending` (las apps lo tratan como sin sesión) y la pantalla de entrada pide el código de la app de autenticación o uno de recuperación (`verifyMfa`, `cancelMfa`); se aplica a todas las vías de entrada (contraseña, código, registro). (3) Captcha en las apps: no llevan WebView ni Turnstile; ante `CAPTCHA_REQUIRED` la app explica y ofrece entrar con un código por SMS, WhatsApp o correo, que no depende de la contraseña. (4) `MFA_REQUIRED_FOR_STAFF` (apagado por defecto; necesita `MFA_ENCRYPTION_KEY`): con él, quien tiene rol de plataforma y no tiene 2FA recibe 403 `MFA_SETUP_REQUIRED` en todo salvo `/me`, `/me/mfa`, `setup`, `enable` y cerrar sesión; la web lo manda a `/login/mfa-setup` y, al activarlo, a `/admin`. `setup` y `enable` quedan abiertos a sesiones pendientes (ya devuelven 409 si el 2FA estaba activo). (5) Sin la variable, el panel de administración muestra un aviso a quien no lo tiene.

**Consecuencias.** Activar `MFA_REQUIRED_FOR_STAFF` deja fuera de la API (también en la app de transportistas) al personal que aún no active el 2FA hasta que lo haga en la web. Las apps no tienen aún pantalla para activar el 2FA (solo para pasarlo). Pasar el código en el móvil no está probado en un dispositivo.

## ADR-367 — App de transportistas en 3 idiomas, quinta tanda: «Mis cobros» y «Mi ganancia»

**Contexto.** Siguen las tandas de ADR-348, 349, 362 y 363.

**Decisión.** Se traducen `Mis cobros` (deuda de comisiones, recibos, dónde te pagamos) y `Mi ganancia` (resumen, gastos, carreras por tu cuenta). Los nombres de medios de cobro, tipos de gasto y modalidades y medios de pago de las carreras propias (que en `shared-types` solo existen en español) viven en el diccionario de la app; los medios de pago usan el diccionario compartido. Montos, fechas y porcentajes se formatean con el idioma activo; `tripPickerLabel` recibe el idioma (español por defecto).

**Consecuencias.** Siguen en español los nombres de los campos de las cuentas de pago (`PAYMENT_ACCOUNT_FIELDS`, de `shared-types`) y los mensajes de error de la API sin `reason`. Quedan por traducir cuenta, efectivo, operaciones, supervisión, ubicación, solicitud, escáner, mantenimiento, vías y ayuda. Traducciones en/pt-BR sin revisar por un hablante.

## ADR-368 — App de transportistas en 3 idiomas, sexta tanda: «Mi cuenta con la empresa» y «Ventas en efectivo»

**Contexto.** Siguen las tandas de ADR-348, 349, 362, 363 y 367.

**Decisión.** Se traducen `Mi cuenta con la empresa` (saldo, arrastre, vales y regla de reparto) y `Ventas en efectivo` (ruta, tramo, pasajeros, ventas por enviar y del día). Los montos usan el idioma activo. El motivo con que el conductor anula una venta se manda al servidor en el idioma de la app y queda guardado así en la venta.

**Consecuencias.** Quedan en español operaciones, supervisión, ubicación, solicitud, escáner, mantenimiento, vías, ayuda, la tarjeta de cierre del viaje y el resultado de validar un boleto. Traducciones en/pt-BR sin revisar por un hablante.

## ADR-369 — Exigir los dos pasos al personal: un interruptor en la administración

**Contexto.** ADR-366 dejó la exigencia detrás de la variable `MFA_REQUIRED_FOR_STAFF`, que obliga a reiniciar el servidor y que un administrador no puede ver. En el piloto no se usará.

**Decisión.** Migración 0198: `platform_settings.staff_mfa_required` (apagado por defecto). La variable de entorno se elimina. Los administradores (`staff.manage`) lo cambian en Roles y permisos (`GET/PUT /admin/staff-security`, con confirmación y registro en auditoría `auth.staff_mfa_policy`); la pantalla muestra cuántas personas del personal ya tienen los dos pasos. El `AuthGuard` consulta el ajuste (caché de 10 s por instancia, como los permisos de rol). Solo puede estar encendido si el servidor tiene `MFA_ENCRYPTION_KEY`. Para encenderlo, el administrador debe tener los dos pasos (409 `MFA_ADMIN_FIRST`), para no dejarse fuera.

**Consecuencias.** Encenderlo se nota en todas las instancias en segundos. Si todo el personal lo perdiera (p. ej. por borrar sus secretos) no habría quién lo apague desde la web: bastaría `update platform_settings set staff_mfa_required = false`.

## ADR-370 — Activar los dos pasos desde las apps

**Contexto.** ADR-366 hizo que las apps pidieran el código de dos pasos al entrar, pero solo se podían activar desde la web.

**Decisión.** Componente compartido `TwoStep` en `@vtp/mobile-core` (tarjeta en la cuenta de la app de pasajeros y en «Más» de la de transportistas): `GET /me/mfa`; **Activar** crea el secreto (`setup`), abre la app de autenticación con el enlace `otpauth://` o deja ver la clave para teclearla (no se dibuja un QR: no se puede escanear la pantalla del mismo teléfono), pide el primer código (`enable`) y muestra una sola vez los códigos de recuperación con **Compartir** (hoja del sistema, sin copiar al portapapeles). Con los dos pasos activos permite generar códigos nuevos o desactivar, siempre con un código. Se oculta a invitados y si el servidor no tiene `MFA_ENCRYPTION_KEY`. Textos en es/en/pt-BR en `core.twoStep`.

**Consecuencias.** Sin cambios de API. No probado en un teléfono: solo tipos y las rutas que ya cubre el e2e de la web.

## ADR-371 — App de transportistas en 3 idiomas, séptima tanda: «Salidas del día» y «Supervisión de hoy»

**Contexto.** Siguen las tandas de ADR-348, 349, 362, 363, 367 y 368.

**Decisión.** Se traducen el despacho móvil (asignar vehículo y conductor, pasar pasajeros, cancelar, aviso de «sin servicio», retraso) y la supervisión del día (salidas, abordajes, boletos con problema, reclamos abiertos). Los estados de una salida (`departureState`, `tripProgress`), el nombre de conductor sin datos y las etiquetas de problemas de abordaje y de reclamos (que en `shared-types` solo existen en español) salen del diccionario y reciben el idioma (español por defecto). Los motivos que escribe el despachador (cancelación, aviso, retraso) se mandan tal cual: los ven los pasajeros en su idioma solo si están escritos así.

**Consecuencias.** Quedan en español ubicación, solicitud, escáner, mantenimiento, vías, ayuda, taxi, credencial, la tarjeta de cierre del viaje y el resultado de validar un boleto. Traducciones en/pt-BR sin revisar por un hablante.

## ADR-372 — App de transportistas en 3 idiomas, octava tanda: validar boletos

**Contexto.** Siguen las tandas de ADR-348 a 371. El veredicto de un boleto (`ticketVerdict`, `ticketErrorMessage`) y el aviso de menores (`minorBoardingNotice`) viven en `shared-types` y los usa también el portal web.

**Decisión.** Se traduce «Validar boletos» (cámara, código manual, lista sin señal) y la tarjeta de resultado. Las tres funciones de `shared-types` reciben un `locale` opcional con español por defecto, así que el portal web no cambia.

**Consecuencias.** Quedan en español taxi, escáner de vehículo, ubicación, solicitud, mantenimiento, vías, ayuda y credencial. Traducciones en/pt-BR sin revisar por un hablante.

## ADR-373 — Taxi, cobros y salidas de transportistas: lo principal grande y lo destructivo en rojo

**Contexto.** Continúa ADR-365 en las pantallas que faltaban de la app de transportistas.

**Decisión.** (1) En las solicitudes de taxi, «Tomar» y «Tomar el viaje» son botones grandes (64 pt) y «Tomar» pasa de secundario a principal: es la acción de la pantalla. (2) «Ya pagué» (cobros del conductor) es grande. (3) «Cancelar la salida» usa la variante `danger` (rojo), como las demás acciones que no se pueden deshacer.

**Consecuencias.** Solo cambia el aspecto; los permisos y las confirmaciones no cambian. Sin probar en teléfono.

## ADR-374 — El tema se elige en un menú

**Contexto.** El botón de tema (ADR-345) rotaba entre sol, luna y monitor con cada toque: el icono mostraba el modo actual, no lo que pasaría, y «Sistema» se confundía con «Claro» porque se ven igual cuando el dispositivo está en claro.

**Decisión.** El botón abre un menú «Tema» con tres opciones con nombre y explicación (Claro: siempre claro; Oscuro: siempre oscuro; Sistema: igual que tu dispositivo) y la actual marcada. Solo cambia la interfaz: la clave guardada, el valor por defecto (claro) y el script de la cabecera siguen igual. Se elimina la función `nextTheme`, que ya no se usa.

**Consecuencias.** Un toque más para cambiar de tema; a cambio, se ve qué opciones hay.

## ADR-375 — Inicio de pasajeros más parecido al boceto: pestañas en una fila, búsqueda compacta e idioma como fila

**Contexto.** Al probar el inicio rediseñado (ADR-358) en un teléfono real, la tarjeta de búsqueda no se parecía al boceto aprobado: los tres modos eran píldoras que saltaban a dos filas, una frase explicativa, «Usar mi ubicación» con su aviso de privacidad e «Intercambiar» ocupaban tres bloques sueltos, y el botón «Buscar salidas» quedaba fuera de la primera pantalla.

**Decisión.** (1) `Segmented` gana la variante `tabs`: una fila de partes iguales sobre una pista gris, con la elegida elevada en blanco; solo la usa el selector de modo del inicio (las demás siguen como píldoras). (2) Las etiquetas pasan a «Viaje largo / Mi zona / Moto o taxi» (en inglés «Long trip / My area / Taxi or moto»; en portugués «Viagem longa / Minha zona / Moto ou táxi») para que quepan en una fila. (3) «Usar mi ubicación» e «Intercambiar» comparten una fila entre origen y destino. (4) La frase de cada modo y el aviso de que la ubicación no se envía pasan a una nota en letra pequeña (`Body small`) debajo del botón; el aviso se mantiene porque es la promesa de privacidad del ADR-064. (5) Los campos de parada son algo más bajos. (6) `useNearMe` reemplaza al botón `NearMeButton` para que la pantalla decida dónde mostrar la ubicación y su nota. (7) `LanguagePicker` deja de ser una fila de botones (que se partía en varias filas al agregar idiomas) y pasa a una fila «Idioma · Español» que despliega la lista de idiomas, cada uno con su propio nombre y una marca en el elegido; es el mismo componente en el inicio y Cuenta de pasajeros y en «Más» de transportistas, y agregar un idioma es una línea en `LOCALES`.

**Consecuencias.** Solo cambia la presentación; la búsqueda, la ubicación en el teléfono y los permisos no cambian. El selector de idioma sigue también al final del inicio (el boceto lo tenía solo en Cuenta) porque quien no ha entrado no tiene esa pestaña. Sin probar de nuevo en teléfono.

## ADR-376 — El menú de la cuenta reúne atajos y el tema

**Contexto.** El menú de la cuenta tenía solo enlaces generales y el selector de tema (ADR-374) era un botón suelto junto a la campana. Para activar los dos pasos (ADR-352, ADR-369) había que entrar a Mi cuenta y buscar. El menú propio (`TopMenu`) no se manejaba con el teclado.

**Decisión.** `UserMenu` muestra el correo, atajos a **Seguridad** (con un punto de aviso «Activa los dos pasos» si el servidor ofrece la verificación y el usuario no la tiene; si `/me/mfa` falla, no se muestra), **Mis avisos** y **Ayuda** (los de la administración dentro de `/admin`), el selector de tema como tres botones (`ThemeChoice`, reemplaza a `ThemeToggle` y al botón de la cabecera; misma clave guardada y mismo script) y **Salir** en rojo. `TopMenu` pasa el foco al primer elemento al abrir, mueve con flechas, Inicio y Fin, y con Esc devuelve el foco al botón; Tab fuera del panel lo cierra. No se añadió cambio de organización ni confirmación al salir: no hay datos que lo pidan hoy.

**Consecuencias.** La cabecera queda sin el botón de tema; quien no ha iniciado sesión no tiene selector (como antes). Los demás menús de `TopMenu` (idioma, herramientas) ganan el manejo de teclado.

## ADR-377 — App de transportistas en 3 idiomas, novena tanda: «Solicitudes de taxi»

**Contexto.** Siguen las tandas de ADR-348 a 372.

**Decisión.** Se traduce la pantalla de taxi y mototaxi (conectarse, tomar viajes, recoger, terminar, liberar, no se presentó, emergencia) y los textos de `lib/taxi-board` (`rideRoute`, `requestSummary`, `feesNotice`), que reciben un idioma opcional con español por defecto. Los estados y direcciones salen del diccionario compartido.

**Consecuencias.** Quedan en español el escáner de vehículo, ubicación, solicitud, mantenimiento, vías, ayuda y credencial, y los textos de `AnnounceCard` y `RatePassengerCard`. Traducciones en/pt-BR sin revisar por un hablante.

## ADR-378 — App de transportistas en 3 idiomas, décima tanda: ayuda, estado de las vías y «Mi carro»

**Contexto.** Siguen las tandas de ADR-348 a 377.

**Decisión.** Se traducen `help`, `roads` y `maintenance`. La ayuda pide al API los textos en el idioma elegido (`/help?locale=`; sin traducción cae a español) y el mensaje de WhatsApp sale del diccionario. Las categorías de reportes de vías y los tipos de mantenimiento, que en `shared-types` solo existen en español, pasan al diccionario de la app.

**Consecuencias.** Los nombres de los avisos ya creados (`item.name`) y los reportes de vías los escribe el API/la gente y no se traducen. Quedan en español el escáner de vehículo, ubicación, solicitud y credencial, y los textos de `AnnounceCard` y `RatePassengerCard`. Traducciones en/pt-BR sin revisar por un hablante.

## ADR-379 — Letra grande del teléfono: se respeta hasta 160 % y las piezas rígidas crecen menos

**Contexto.** La auditoría de UI/UX de las apps (tras ADR-358…375) encontró que ningún texto limitaba la escala de letra del sistema. Mucha gente mayor sube la letra del teléfono; al máximo, las pestañas, los asientos de 44 pt, las insignias y la barra de abajo se rompen o se cortan. Además había letra de 10–12 pt en ocho sitios, difícil de leer con sol y poca costumbre digital.

**Decisión.** (1) Un `Text` propio en `@vtp/mobile-core` (`ui/text.tsx`) reemplaza al de React Native en las dos apps y el kit: respeta la letra grande hasta 160 % (`FONT_SCALE_MAX`) y las piezas de tamaño fijo (`rigid`: pestañas, asientos, insignias, barra de abajo, gráficos) hasta 120 % (`FONT_SCALE_RIGID`). Los campos de texto (`Field`) usan el tope general. (2) Una regla de lint (`no-restricted-imports`) en las dos apps y el kit prohíbe importar `Text` de `react-native`, para que ningún texto nuevo se salte el tope. (3) Mínimo de 13 pt en letras sueltas (leyenda de asientos, etiquetas de origen y destino, boleto, resumen del conductor, avisos, etiquetas de sección, insignias y barra de abajo); gráficos 12 pt.

**Consecuencias.** Con la letra normal casi no cambia nada visible (algunas etiquetas de 12 pt pasan a 13). Con la letra grande el texto crece hasta el tope y las piezas fijas no se desbordan. Sin probar en teléfono: hay que revisar con la letra del sistema al máximo, sobre todo en asientos, pestañas del inicio y barra de abajo.

## ADR-380 — «Voy saliendo» más claro: rutas en tarjetas, puestos con botones y resumen

**Contexto.** La pantalla de ADR-056 elegía la ruta con chips que se cortaban con nombres largos, los puestos con una fila de números, y cuando la empresa no había habilitado rutas mostraba solo un aviso gris sin salida.

**Decisión.** Cada ruta es una tarjeta seleccionable («origen → destino», empresa y nombre; si hay una sola, se muestra sin selección). Los puestos se eligen con un selector − / + (1 a `DRIVER_DEPARTURE_MAX_SEATS`). Antes del botón hay un resumen (ruta, día y hora, puestos y que los pasajeros reservan al momento). Sin rutas habilitadas, un estado vacío explica qué hacer y ofrece **Salidas libres** y **Ayuda y soporte**. Textos nuevos en es/en/pt-BR; la API y las reglas no cambian.

**Consecuencias.** Sin cambios de API. No se recuerda la última ruta ni los últimos puestos entre sesiones. Pantalla no probada en un teléfono.

## ADR-381 — App de transportistas en 3 idiomas, undécima tanda: credencial, «Hoy voy a…» y calificar al pasajero

**Contexto.** Siguen las tandas de ADR-348 a 378.

**Decisión.** Se traducen `credential`, `AnnounceCard` y `RatePassengerCard` (los dos últimos se ven dentro de la pantalla de taxi). El rol de la credencial sale del diccionario `roles`; las esperas de «Sales en» se arman con el idioma.

**Consecuencias.** Siguen en español el escáner de vehículo, ubicación (`locality`), solicitud (`application`), finanzas, avisos, registro e inicio de sesión de la app, así que `autoLocale="es"` se queda hasta traducirlas. Traducciones en/pt-BR sin revisar por un hablante.

## ADR-382 — Errores de carga con «Intentar de nuevo» en las dos apps

**Contexto.** La auditoría de UI/UX encontró que, cuando una pantalla no cargaba por falta de señal, la app de transportistas mostraba solo un aviso rojo, sin salida: quien no sabe que puede deslizar para refrescar se quedaba atascado. La app de pasajeros ya tenía un componente propio (`LoadError`: el aviso y un botón «Intentar de nuevo») en sus pantallas principales, pero no en el panel de pago, donde un fallo al cargar los métodos de pago dejaba el aviso sin botón.

**Decisión.** `LoadError` pasa al kit compartido (`@vtp/mobile-core`, `ui/load-error.tsx`; el texto del botón está en `core.loadError.retry`, en es, en y pt-BR) y las dos apps lo usan. En transportistas, 22 avisos de error de carga (inicio, cobros, rentabilidad, cuenta, mantenimiento, credencial, taxis, salidas abiertas, supervisión, foto, vías, salir ahora, finanzas, solicitud, viaje) pasan a `LoadError` con el `reload` del recurso. En pasajeros, el panel de pago lo usa también para los métodos de pago. Los errores de acciones (guardar, pagar) no cambian: ahí el botón de la acción ya sirve para repetir.

**Consecuencias.** Un fallo de carga siempre tiene un botón. Quien toca «Intentar de nuevo» ve el botón en carga mientras se reintenta. Lo que aún no tiene botón: los avisos de la lista «Cargar más» (pasajeros, `history.error`) y el mapa en vivo (`route-live`), que se actualizan solos.

## ADR-383 — Reservar dentro del portal cuando hay sesión

**Contexto.** La búsqueda del portal (ADR-242) ya se veía dentro del menú, pero «Reservar» llevaba a `/es/reservar`, la página pública: el pasajero con sesión perdía el menú y el idioma de la web pública.

**Decisión.** La página de reserva es un componente servidor compartido, `BookTrip` (`components/checkout/book-trip.tsx`), que usan `/es/reservar` y la nueva `/portal/search/book` (bajo `/portal/search` para que «Buscar viajes» siga marcado en el menú). `DepartureCard` recibe la ruta base de reserva según el contexto (`embedded`). El formulario (`CheckoutForm`) y la acción `reserveSeats` son los mismos; con `portal` la acción redirige a `/portal/bookings/<id>` (la vista de reserva ya existía) en vez de `/es/reserva/<id>`, y «Volver» regresa a la búsqueda del portal con los mismos filtros. La búsqueda de varios tramos (`/es/buscar/plan`) sigue pública. No cambia la API.

**Consecuencias.** Un solo código para reservar en los dos sitios; la reserva sin cuenta sigue en la web pública. La acción confía en el campo `portal` solo para elegir a cuál de las dos páginas de la misma reserva (del propio usuario) redirige.

## ADR-384 — App de transportistas en 3 idiomas, duodécima tanda: «Mi localidad no está»

**Contexto.** Siguen las tandas de ADR-348 a 381.

**Decisión.** Se traducen `locality` (proponer una localidad en el mapa) y `locality-departure` (publicar una salida hacia ella). Los estados de la propuesta, que en `shared-types` solo existen en español, pasan al diccionario.

**Consecuencias.** Siguen en español el escáner de vehículo, la solicitud (`application`, con `DocumentRow` y `ExceptionsCard`), finanzas, avisos, registro e inicio de sesión; `autoLocale="es"` se queda. Traducciones en/pt-BR sin revisar por un hablante.

## ADR-385 — La página de reserva dice la política de cancelación antes de apartar

**Contexto.** El pasajero conocía lo que le devolvían al cancelar solo después de reservar (`Booking.refundPolicy`, ADR-329). Con varios pasajeros, además, el formulario largo quedaba abierto de principio a fin.

**Decisión.** `GET /trips/availability` devuelve también `refundPolicy` (los tramos del operador para el ámbito de la ruta, los mismos de `Booking.refundPolicy`; opcional en el tipo para versiones viejas de la API). `BookTrip` muestra un cuadro plegable con el resumen («reembolso del 100 % hasta 24 h antes»), la lista completa y «Antes de viajar»; `RefundList` es el mismo componente que usa la página de la reserva. Con más de un pasajero, cada uno completo puede plegarse en una línea («Listo» / «Editar»); los campos plegados siguen en el formulario, así que se envían igual. No se tocó el resumen ni el botón fijos, que ya existían.

**Consecuencias.** Un campo más en la respuesta pública de disponibilidad. Los textos del cuadro están en es/en/pt-BR.

## ADR-386 — Tema claro, oscuro o del teléfono en las apps móviles, avisos más claros y «Mi cuenta» ordenada

**Contexto.** Las apps seguían siempre al teléfono (`userInterfaceStyle: automatic`) y no había cómo elegir. La bandeja de avisos era una lista plana de filas iguales y «Mi cuenta» (pasajero) y «Más» (transportista) juntaban todo sin orden, con «Eliminar mi cuenta» a mitad de camino.

**Decisión.** `ThemeProvider` y `ThemePicker` en `@vtp/mobile-core`: la elección (`system`, `light`, `dark`) se guarda en el teléfono (`vtp.theme`, como el idioma) y se aplica con `Appearance.setColorScheme`, así que `useColors`, `useShadow` y los controles nativos la siguen sin tocar pantallas. Los avisos muestran un icono y color por tipo, los sin leer destacados con borde y punto, el contador `×N`, «N sin leer» con «Marcar todo» en una fila, y la entrada de la pantalla de inicio lleva el número sin leer sobre el icono. «Mi cuenta» (pasajero) y «Más» (transportista) se agrupan en Datos de contacto, Seguridad, Preferencias y Ayuda; cerrar sesión va al final y eliminar la cuenta último.

**Consecuencias.** Sin probar en un teléfono real. En Android con pantallas ya abiertas el cambio se ve al instante; el color de la barra de estado sigue `StatusBar style="auto"`.

## ADR-387 — Inicio de sesión y registro con el mismo estilo que el resto de las apps

**Contexto.** Las pantallas de entrada son lo primero que ve una persona nueva y quedaron fuera del rediseño (ADR-356…375): conservaban el bloque azul oscuro de arriba, los botones de tamaño normal, selectores en varias filas y una casilla de «Acepto los términos» de 22 pt, sin marca de verificación, difícil de tocar para quien tiene poca costumbre digital. Son pantallas compartidas (`@vtp/mobile-core`), así que el cambio llega a pasajeros y transportistas a la vez.

**Decisión.** (1) El título pasa a `PageTitle` (sin bloque azul), también en el segundo paso y en el registro. (2) El selector «Con un código / Con contraseña» y el del canal del código (SMS, WhatsApp, Correo) usan las pestañas de una fila (`variant="tabs"`); con la opción «Tengo un código de acceso» de los conductores, que tiene un texto largo, el primero sigue como botones que pueden bajar de fila. (3) Los botones principales de cada paso (enviar código, entrar, verificar, restablecer, crear cuenta) son grandes (64 pt). (4) La casilla de aceptar los términos mide 28 pt con área de toque ampliada y muestra una marca de verificación al elegirla.

**Consecuencias.** Sin cambios de comportamiento ni de textos: solo presentación. Sin probar en teléfono; falta revisar el selector de tres opciones de transportistas con la letra grande.

## ADR-388 — «¿Vuelves?» en la reserva confirmada

**Contexto.** Después de comprar un viaje, buscar el regreso exigía volver a la búsqueda y escribir otra vez origen, destino y fecha. Además, en una reserva vencida o cancelada abierta dentro del portal, «Buscar viajes» llevaba a la búsqueda pública.

**Decisión.** La página de una reserva confirmada que aún no salió muestra `ReturnTrip`: dos enlaces a la búsqueda con las paradas intercambiadas, para la misma fecha del viaje o el día siguiente. La búsqueda es la del sitio donde se abre la reserva (`/portal/search` o `/<lang>/buscar`); el enlace «Buscar viajes» de las reservas vencidas o canceladas usa la misma. Sin cambios de API.

**Consecuencias.** No se reserva solo: el pasajero elige la hora del regreso. Textos en es/en/pt-BR.

## ADR-389 — «Mi ganancia» al siguiente nivel

**Contexto.** La pantalla era una lista larga de tarjetas de texto con los dos formularios (carrera propia y gasto) abiertos siempre y los números en una sola línea; costaba ver si el periodo iba bien.

**Decisión.** Un bloque grande por moneda con lo que le quedó al conductor, la comparación con los mismos días anteriores (una segunda consulta a `/me/profit`, sin cambios en el API), el porcentaje de lo que entró que le quedó, y lo que entró y gastó. Debajo, de dónde viene el ingreso (plataforma, por su cuenta, efectivo), en qué gastó (barras por moneda), el gráfico por día con su mejor día y el promedio por día trabajado. Los formularios se abren con dos botones (**Una carrera**, **Un gasto**) y se cierran con el mismo. Los cálculos viven en `lib/profit-insights.ts` con pruebas.

**Consecuencias.** La comparación aparece solo si el periodo anterior tuvo ganancia distinta de cero. Los textos nuevos están en es/en/pt-BR. Sin probar en un teléfono real.

## ADR-390 — Comprobante, formulario de pasajeros y consulta de reserva con el estilo del resto de la app

**Contexto.** Seguían sin rediseño tres pantallas de la compra de pasajeros: el comprobante del pago (una lista de líneas «Etiqueta: valor» pegadas), el formulario de datos de los pasajeros (título grande, texto de ayuda suelto y botón de tamaño normal) y la consulta de una reserva con su código (usada por invitados y desde otro teléfono).

**Decisión.** (1) El comprobante muestra cada dato con la etiqueta pequeña arriba y el valor debajo en letra más grande y seleccionable, para que una referencia larga ocupe su propia línea y se pueda copiar. (2) El formulario de pasajeros y la consulta de reserva usan `PageTitle` (el texto de ayuda pasa a ser su subtítulo) y el botón principal es grande (`Apartar` / `Consultar` / `Compartir boletos`).

**Consecuencias.** Sin cambios de comportamiento ni de textos: solo presentación. Sin probar en teléfono.

## ADR-391 — «Tu reserva» como un pase de abordar

**Contexto.** La pantalla de la reserva (app de pasajeros) abría con el código suelto, una pila de avisos y una tarjeta con el viaje, y los boletos con su QR quedaban hasta el final, debajo de la línea de tiempo, el conductor, el mapa y los botones.

**Decisión.** `BookingHero`: un bloque con la empresa y la clase, el estado, el trayecto grande, la fecha y la hora, y el código de reserva separado por una línea de corte. Con la reserva pagada, los boletos con su QR van justo después de los avisos (lo que se usa al abordar); en una reserva por pagar siguen después del pago. Lo secundario (reportar un problema, calificar a la línea, factura, soporte) queda bajo «Más opciones» y cancelar al final. No cambia el API.

**Consecuencias.** Sin probar en un teléfono real. El aviso de boleto abierto (frecuencia sin asiento) sigue como aviso informativo bajo el bloque. La web (`/reserva/[id]`) no cambia.

## ADR-392 — «Mis cobros» de la app de transportistas: primero lo que importa ahora

**Contexto.** La pantalla era una lista plana de tarjetas con frases largas («Ganado X · ya pagado Y · pagaste de comisiones Z»), el formulario de la cuenta de cobro siempre abierto y vacío aunque ya hubiera una guardada, y las reglas de la comisión arriba, antes de las cifras.

**Decisión.** Orden nuevo: un bloque por moneda con lo neto (**Por cobrar** o **Debes**), la fecha del próximo pago (`nextPayoutDay`: los lunes desde las 9:00, hora de Venezuela, como el job de la API), lo que falta para el mínimo del pago semanal, lo que está en camino y, para quien conduce con VTP y debe, una barra contra `DRIVER_DEBT_LIMIT`; luego las deudas por pagar, cada empresa con estado y tres cifras, la cuenta de cobro resumida (número oculto, «Cambiar», aviso de las 48 h) y los recibos (los tres últimos y «Ver todos»). Estado vacío con icono, esqueletos al cargar, enlace a Mi ganancia y las reglas en un desplegable. Cálculos puros en `lib/earnings.ts` con pruebas. Sin cambios de API.

**Consecuencias.** No hay historial de cada viaje ni de cada pago semanal: la API solo da saldos; hacerlo pide un endpoint nuevo. Pantalla no probada en un teléfono.

## ADR-393 — Esqueletos de carga en lugar de la ruedita y vibración al confirmar los pasos importantes

**Contexto.** La auditoría de UI/UX de las apps encontró que 16 pantallas mostraban una ruedita sola mientras cargaban (cobros, rutas, salidas, paquetes, referidos, viaje, reserva, solicitud…), aunque el kit ya tiene un esqueleto (`SkeletonList`) que usaban otras pantallas. También eran pocos los pasos que confirmaban con una vibración corta: solo escanear, tomar un taxi, la caja y el pago confirmado.

**Decisión.** (1) Las ruedas de carga de pantalla o de lista pasan a `SkeletonList` (2 o 3 tarjetas, anunciado como «Cargando» a los lectores de pantalla). Quedan las ruedas pequeñas dentro de un botón o de una fila que está trabajando. (2) Vibración de éxito en: pasajeros, al apartar los puestos y al avisar un pago; transportistas, al publicar una salida, al marcar «Llegué» a una parada y al marcar la salida o la llegada del viaje. La app de pasajeros tiene su propio `feedback` (igual al de transportistas); nunca falla si el teléfono no vibra.

**Consecuencias.** Sin cambios de comportamiento ni de textos. Sin probar en teléfono: hay que revisar que la vibración no moleste y que el esqueleto no parpadee en conexiones rápidas.

## ADR-394 — Foto de perfil que sí sube, y «Mi cuenta» con la foto al frente

**Contexto.** Cambiar la foto de perfil fallaba en los teléfonos. Las dos apps pedían permiso a la galería (`requestMediaLibraryPermissionsAsync`) antes de abrir el selector, pero la app de transporte declaraba `photosPermission: false` y Android 13 o superior ya no concede ese permiso: se mostraba «Permite el acceso a tus fotos» y nunca se abría el selector. Además la tarjeta estaba duplicada en cada app, con textos fijos en español y usaba la API `manipulateAsync` ya en desuso.

**Decisión.** Una sola `ProfilePhotoCard` en `@vtp/mobile-core`: abre directo el selector del sistema (no necesita permiso para elegir una foto), la ajusta con el mismo reductor que las demás fotos (`prepareEvidencePhoto`, JPEG liviano) y la sube a `PUT /me/profile-photo`. Muestra la foto grande con el nombre debajo (toque para cambiarla), avisa si se subió o no, y si la imagen no carga vuelve a las iniciales. Textos en es/en/pt-BR (`core.profilePhoto`). «Mi cuenta» abre con esta tarjeta en lugar de las iniciales más una tarjeta aparte.

**¿Pasa por KYC la foto de un transportista?** No esta foto: es de la cuenta, solo la ve su dueño (`/me/profile-photo/file` exige la sesión) y no aparece ante pasajeros ni empresas. La foto que los pasajeros sí ven es la de conductor (ADR-053), que ya se toma con la cámara y la revisa la empresa o VTP; la app de transporte lo explica bajo la tarjeta y enlaza a esa pantalla. Si algún día la foto de perfil se mostrara a otros, tendría que pasar por esa misma revisión.

**Consecuencias.** No cambia el API. Sin probar en un teléfono real.

## ADR-395 — Historial de movimientos del conductor

**Contexto.** «Mis cobros» (ADR-392) solo mostraba saldos: el conductor no podía ver de dónde venía el número ni cuándo le pagamos.

**Decisión.** `GET /me/earnings/history?before=&limit=` devuelve `DriverMovement[]`, del más nuevo al más viejo, sin tabla nueva: asientos del libro (`settlement_entries` con `payee = driver`, por el conductor del viaje o de la carrera) y pagos (`payouts` del conductor sin anular; `to_operator` es un pago recibido, `from_operator` una comisión pagada). La paginación sigue la de los demás historiales (`before` = fecha del último ítem, `limit` hasta 100, 30 por defecto). Cada fuente se consulta con `limit` y se mezcla, así que una página es correcta aunque una fuente tenga muchos más. La app lo muestra como «Movimientos» con «Ver más».

**Consecuencias.** Dos asientos con el mismo instante exacto pueden quedar fuera de una página al paginar por `before` (mismo límite que los demás historiales). Los pagos anulados no aparecen. No hay detalle por viaje (ruta, hora): solo el código de reserva.

## ADR-396 — «Salidas del día»: una acción principal y el resto en «Más acciones»

**Contexto.** En la app de transportistas (despacho), cada salida del día mostraba cinco botones del mismo peso seguidos: asignar o cambiar vehículo y conductor, mover pasajeros, cancelar la salida, sin servicio y avisar retraso. Con varias salidas la pantalla era una pared de botones, y «Cancelar salida» (irreversible) quedaba a la misma altura que las acciones del día a día, a un toque de equivocarse.

**Decisión.** Cada salida tiene dos botones: **Asignar** (principal si aún falta vehículo o conductor; **Cambiar**, secundario, si ya los tiene) y **Más acciones**, que abre una lista con _Mover pasajeros_, _Avisar retraso_ (si el viaje ya existe), _Sin servicio_ (en ámbar) y _Cancelar salida_ (en rojo, al final). Al elegir una, la lista se cierra y se abre el mismo panel de antes, con sus confirmaciones.

**Consecuencias.** Sin cambios de comportamiento: los paneles, los permisos y las confirmaciones son los mismos. Hay un toque más para las acciones menos frecuentes. Texto nuevo «Más acciones» en español, inglés y portugués. Sin probar en teléfono.

## ADR-397 — App de transportistas: tanda 13 de traducciones (solicitud y cobros)

**Contexto.** Quedaban en español la solicitud de conductor (`application`: datos, documentos, avance, plazos), sus componentes `DocumentRow` y `ExceptionsCard`, y «Cobros» (`finances`).

**Decisión.** Bloques `application` y `finances` en el diccionario de la app (es, en, pt-BR); las etiquetas de tipo de documento, estado de revisión y tipo de documento de identidad salen del diccionario y no de `@vtp/shared-types` (que sigue en español para el portal). Las fechas y los montos usan el idioma de la app y las Condiciones para Conductores Independientes se abren en ese idioma. `balanceText` recibe el idioma (con prueba). Los motivos de rechazo y las notas de revisión los escribe el equipo y se muestran tal cual.

**Consecuencias.** Quedan en español el escáner (`scanner`) y unos componentes pequeños (`advance-card`, `driver-level-card`, `driver-summary-card`, `trip-timeline`, `trip-closing-card`), por eso `autoLocale="es"` se mantiene. Traducciones en/pt-BR sin revisión de hablantes nativos.

## ADR-398 — «Mi ganancia»: confirmar, repetir y no perderse en las listas

**Contexto.** Tras ADR-387 la pantalla ya comparaba periodos y mostraba márgenes y fuentes, pero anotar un gasto no daba ninguna confirmación (el formulario seguía abierto), borrar un movimiento era un toque sin confirmar, los gastos repetidos (gasolina) se tecleaban cada vez, las listas crecían sin límite y, sin datos, solo había una línea de texto.

**Decisión.** Guardar una carrera o un gasto cierra el formulario y muestra un aviso de éxito; borrar pide confirmación (`Alert`); cada gasto tiene **Repetir**, que rellena el formulario; las listas muestran 5 y «Ver los N»; esqueleto mientras carga y estado vacío con icono y botón para anotar la primera carrera; enlace a Mis cobros. Sin cambios de API.

**Consecuencias.** Repetir no guarda solo: el conductor revisa y confirma. Pantalla no probada en un teléfono.

## ADR-399 — «Mi carro» pasa a «Mi vehículo»: avisos por tipo de vehículo y más control

**Contexto.** «Mi carro» (ADR-075) servía a un taxista con carro: los avisos eran aceite, cauchos, frenos, batería y revisión, y la pantalla era una pila de tarjetas iguales con el formulario de agregar al final. Pero la plataforma tiene también mototaxis, lanchas y busetas: a un lanchero no le sirven los cauchos ni el kilometraje, y a un mototaxista le falta la cadena. La pantalla tampoco dejaba corregir un intervalo mal puesto (había que quitar el aviso y crearlo de nuevo), ni anotar que algo se hizo «el martes» (solo «hoy»), y «Quitar» borraba sin preguntar.

**Decisión.**

- El nombre pasa a **Mi vehículo** (`My vehicle`, `Meu veículo`), con un ícono de herramienta en «Más». Las claves internas y las rutas no cambian.
- **Avisos por tipo.** `MAINTENANCE_KINDS` gana `filters`, `chain`, `spark_plug`, `propeller`, `hull` y `safety_gear` (migración `ALTER TYPE … ADD VALUE`, solo agrega). `MAINTENANCE_KINDS_BY_MODE` (shared-types) dice qué sugiere cada vehículo; `suggestedInterval` da el intervalo inicial y, en un bote (sin tablero), solo por días. El tipo de vehículo es una elección del teléfono (`vtp.vehicleMode`, preferencia local), sin columna nueva: solo decide qué sugerir. Si no se ha elegido, se deduce de los avisos que ya tiene (una cadena es una moto) o es un carro.
- **Cambiar cada cuánto.** Nuevo `PATCH /me/maintenance/:id` con `everyDays` y `everyKm` (`null` borra uno; debe quedar al menos uno). Reinicia `noticeKey`: el aviso puede volver a salir con el nuevo vencimiento.
- **App.** Resumen arriba (vencidos / por tocar / todo al día), los avisos ya vienen ordenados por urgencia; agregar es un toque sobre lo sugerido (con «Otro aviso» para uno propio); «Ya lo hice» sigue a un toque y «Lo hice antes» usa ayer, hace una semana o hace un mes (y kilometraje) en vez de pedir una fecha; las acciones menos frecuentes van en «Más opciones» y «Quitar» confirma. Éxitos como aviso pasajero en vez de desaparecer en silencio. Accesibilidad: cada botón de un aviso dice a cuál se refiere al lector de pantalla (`Button` gana `accessibilityLabel`), el estado se dice con texto además del color, y todos los textos escalan con la letra grande (ADR-379).

**Consecuencias.** Un aviso existente sigue igual. La migración es compatible hacia atrás; una app vieja que no conoce los tipos nuevos los muestra con el nombre guardado. No se añaden horas de motor: un bote avisa por días. El tipo de vehículo no se sincroniza entre teléfonos (no importa: se deduce de los avisos). Sin probar en teléfono.

## ADR-400 — App de transportistas: tanda 14 de traducciones (escáner, cierre de caja, adelantos, nivel)

**Contexto.** Quedaban en español el escáner de QR (credenciales, pegatinas de vehículos, inspecciones) y las tarjetas del inicio del conductor: nivel, actividad, cierre de caja, adelanto y la línea de ruta de los pedidos.

**Decisión.** Bloques `scanner` y `driverCards` en el diccionario (es, en, pt-BR). Los veredictos del lector (`staffVerdict`, `vehicleVerdict`) y `summaryLine` reciben el idioma; el tono sigue en el código y solo cambia el texto (con pruebas). Las etiquetas de documentos del vehículo, inspecciones, estados de adelanto y diferencias de cierre salen del diccionario y no de `@vtp/shared-types`. Fechas y números usan `INTL_LOCALES`.

**Consecuencias.** Con esto todas las pantallas de la app de transportistas tienen diccionario; falta revisar que no queden textos sueltos para quitar `autoLocale="es"`. Traducciones en/pt-BR sin revisión de hablantes nativos.

## ADR-401 — «Solicitudes de taxi» de la app de transportistas: una acción grande y el resto, confirmado

**Contexto.** Con una carrera en curso, la pantalla mostraba cuatro botones seguidos con casi el mismo peso (pasajero a bordo, «no llegó», «no puedo hacer este viaje» y emergencia), con un texto explicativo suelto bajo cada uno. «No puedo hacer este viaje» y «El pasajero no llegó» cuestan dinero (liberación tardía: 25 % de la tarifa; cancelación al pasajero) y se tocaban sin confirmar, a un dedo del botón de cada minuto. El teléfono del pasajero era texto que había que copiar. El tablero vacío eran frases sueltas y la primera carga, una pantalla en blanco.

**Decisión.**

- **Una acción principal, grande:** «Pasajero a bordo» y luego «Terminar viaje» (64 pt).
- **«Más opciones»** agrupa «El pasajero no llegó» y «No puedo hacer este viaje»; cada una **abre una confirmación** que dice qué pasa (las mismas frases que antes eran textos sueltos). «Emergencia» sigue aparte, en rojo, con su confirmación de siempre.
- **«Llamar al pasajero»** marca desde la tarjeta de la carrera (nombre como título, estado al lado).
- **Conectarse:** el estado en línea / desconectado se lee arriba; conectarse es un botón grande y desconectarse uno discreto, para no apagarlo por error. Sin conexión, el tablero vacío ofrece **Conectarme** ahí mismo.
- **Vacíos y carga:** estados vacíos con ícono y texto (sin línea, desconectado, sin solicitudes) y esqueleto mientras carga la primera vez.

**Consecuencias.** Sin cambios en el API ni en las reglas: los mismos pasos, permisos y cobros. Un toque más para las dos acciones poco frecuentes, a cambio de no equivocarse. Textos nuevos en español, inglés y portugués. Sin probar en teléfono.

## ADR-402 — «Ventas en efectivo»: repetir el tramo, contador grande y anular con confirmación

**Contexto.** Un conductor de ruta urbana anota decenas de ventas al día, y cada una pedía elegir ruta, dónde sube, dónde baja y cuántos pasajeros desde cero. El contador era una fila de seis botones (1 a 6) aunque el tope es 60, y «Anular», que quita dinero de la caja del día, se hacía con un solo toque.

**Decisión.** **Repetir: A → B** aparece mientras no se elige destino y rellena ruta, subida y bajada con el tramo de la última venta de hoy que no esté anulada (`lastSegment`, sin guardar nada en el teléfono: sale de la lista del día). Una línea con una sola ruta publicada la trae elegida. El contador es el `CountStepper` (− y +, de 1 a 60), antes `SeatStepper` de «Voy saliendo» y ahora compartido. Anular pide confirmar. Sin cambios de API.

**Consecuencias.** Repetir no registra: el conductor aún toca «Registrar» (así ve el monto antes de cobrar). Sin señal y sin la lista de hoy cargada no hay tramo que repetir. Pantalla no probada en un teléfono.

## ADR-403 — App de transportistas: traducida por completo, «Automático» vuelve a seguir al teléfono

**Contexto.** Con las tandas 1 a 14 (ADR-348 y siguientes) todas las pantallas de la app de transportistas tienen diccionario en es, en y pt-BR. Una revisión de textos fijos encontró solo tres sueltos: la etiqueta del código QR de la credencial, el visor del escáner (etiqueta y pista de accesibilidad) y el subtítulo del inicio de sesión.

**Decisión.** Esos textos pasan al diccionario (`scanner.credentialQr`, `viewfinder`, `viewfinderHint`, `signInSubtitle`) y se quita `autoLocale="es"` de la app: «Automático» vuelve a seguir el idioma del teléfono, como en la app de pasajeros, y quien eligió uno en «Más → Idioma» lo conserva. La propiedad `autoLocale` de `I18nProvider` se queda por si otra app se traduce por partes. Sin cambios en el API.

**Consecuencias.** Un conductor con el teléfono en inglés o portugués verá la app en ese idioma al actualizar; si prefiere español lo elige en «Más». Traducciones en/pt-BR sin revisión de hablantes nativos; los textos que escribe el equipo (motivos de rechazo, notas) y los nombres de niveles siguen como se redactaron.

## ADR-404 — Auditoría del portal web antes del lanzamiento

**Contexto.** Antes de abrir la web al público se revisó `apps/web` sobre la compilación de producción (ver [la auditoría](../analisis/auditoria-portal-web-2027-01.md)). No había fallos de seguridad nuevos ni avisos de dependencias en la web o la API, pero sí huecos de presentación y posicionamiento: sin `robots.txt` ni `sitemap.xml`, un `hreflang` que apuntaba a la portada desde todas las páginas, sin vista previa al compartir enlaces, una 404 en inglés y sin marca, páginas sin `h1`, enlaces del pie demasiado pequeños y un correo y un teléfono inventados que aparecían si la administración no los llenaba.

**Decisión.**

- `PUBLIC_WEB_URL` (solo servidor, se lee **en cada petición** con `connection()`, no al compilar: la misma imagen sirve cualquier dominio). Compose la toma de `VTP_WEB_DOMAIN`. Alimenta `metadataBase`, `robots.ts` y `sitemap.ts`. Sin ella el sitemap sale vacío y `robots.txt` no lleva `Sitemap:` (no se inventa un dominio).
- El sitemap lleva las páginas públicas fijas en los tres idiomas con sus `alternates`; rutas, destinos y empresas se descubren por enlaces. Se quitó el `hreflang` del layout, que era incorrecto para todo salvo la portada.
- Open Graph y Twitter en el layout público, e imagen 1200×630 por idioma (`opengraph-image.tsx`, con `params`: las _root params_ no existen aún en los _route handlers_).
- `global-not-found.tsx` (experimental en Next.js 16: hay dos layouts raíz) trilingüe y `[lang]/not-found.tsx` en el idioma de la página.
- Contacto del pie y de la ayuda de la portada: solo lo que escribió la administración.

**Consecuencias.** La bandera `experimental.globalNotFound` puede cambiar en una versión de Next.js; si se rompe, la 404 vuelve a la de Next.js sin perder funciones. Las páginas siguen con `Cache-Control: no-store` (I6 de la auditoría). Quedan, con dueño y pasos, los bloqueantes de la auditoría (textos legales, dominio, correo, captcha, copias) y las fotos de Pexels y las teselas de OpenStreetMap, que conviene alojar antes de tener tráfico.

## ADR-405 — Las fotos de la web se alojan en el propio sitio

**Contexto.** La portada, «Destinos» y la banda de taxi cargaban 10 fotos desde `images.pexels.com` (hallazgo I1 de la [auditoría del portal web](../analisis/auditoria-portal-web-2027-01.md)): cada visita entregaba su IP a un tercero, la página dependía de un servidor ajeno y la política de privacidad no lo decía.

**Decisión.** Las 10 fotos (8 ciudades, taxi y ayuda; la de Mérida sirve también de fondo de la portada) se descargaron una vez a `apps/web/public/fotos/*.jpg` (940×650, ~1,2 MB en total, sin datos de ubicación) y `lib/site-photos.ts` las nombra y apunta a la fuente (id de Pexels; licencia Pexels: uso comercial sin atribución). `city-photos.ts`, la portada y la banda de taxi usan esas rutas. La administración sigue pudiendo reemplazar cada foto con una dirección https propia. Una prueba comprueba que cada foto existe y es un JPEG razonable, que no sobra ninguna y que ningún archivo vuelve a enlazar a Pexels.

**Consecuencias.** El repositorio crece 1,2 MB. Una foto nueva se agrega a `public/fotos` y a `SITE_PHOTOS` (la prueba lo exige). Las teselas de OpenStreetMap siguen siendo de un tercero (I2).

## ADR-406 — Proveedor de mapas configurable y variables públicas en la imagen web

**Contexto.** Hallazgo I2 de la [auditoría del portal web](../analisis/auditoria-portal-web-2027-01.md): el mapa pedía las teselas a `tile.openstreetmap.org`, cuya política de uso no admite tráfico fuerte, y cambiar de proveedor exigía tocar código. Al revisarlo apareció otro hueco: la imagen de producción solo recibía `NEXT_PUBLIC_API_BASE_URL` al compilar, así que la clave pública del captcha (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`) nunca llegaba a la imagen publicada y el captcha no se dibujaba aunque la API lo exigiera.

**Decisión.** `NEXT_PUBLIC_MAP_TILE_URL` (https, con `{z}`, `{x}`, `{y}`; si no cumple, se usa OpenStreetMap) y `NEXT_PUBLIC_MAP_TILE_CREDIT` (nombre del proveedor, escapado, junto al crédito de OpenStreetMap, que siempre se muestra porque los datos lo son). Lógica en `lib/map-tiles.ts`, con pruebas. El Dockerfile de la web y el flujo `publish-images` reciben estas dos y la clave del captcha como argumentos de compilación desde variables de Actions (`VTP_MAP_TILE_URL`, `VTP_MAP_TILE_CREDIT`, `VTP_TURNSTILE_SITE_KEY`): públicas, opcionales y vacías por defecto.

**Consecuencias.** Cambiar de proveedor de mapas o de clave de captcha es cambiar una variable y volver a publicar la imagen, sin código. Una clave de proveedor de mapas va en la URL y es visible en el navegador: usar una limitada por dominio. Los enlaces «Ver en OpenStreetMap» y el mapa incrustado de taxis siguen apuntando a openstreetmap.org (son enlaces o páginas de ellos, no teselas).

## ADR-408 — App de pasajeros: inicio más simple, boleto primero y calificación a la vista

**Contexto.** La revisión de la app de pasajeros encontró tres fricciones: el inicio mostraba hasta siete atajos, el QR del boleto quedaba debajo de banners, recibo y política, y la calificación de la línea estaba al final de la reserva, dentro de «Más», donde casi nadie la ve.

**Decisión.** (1) Atajos visibles: estado de las vías y ayuda, más las novedades (boletos guardados sin sesión, lista de espera); «Consultar una reserva» e «Invitar amigos» pasan a «Más opciones». (2) En una reserva pagada y no cancelada por la empresa, el boleto va justo bajo el encabezado. (3) Si la API dice que el viaje se puede calificar (`review.canReview`), la tarjeta sube arriba del boleto; si no, queda en «Más» como antes. Solo cambia el orden y la visibilidad: no hay rutas, tablas ni permisos nuevos.

**Consecuencias.** El texto nuevo está en los tres idiomas. No se probó en un teléfono real; requiere reconstruir la app con EAS para verse.

## ADR-407 — App de pasajeros: últimos textos sueltos y avisos de permisos en inglés y portugués

**Contexto.** La app de pasajeros ya tenía diccionario para todas sus pantallas; una revisión de textos fijos encontró solo los avisos de estado de una salida (unidad no disponible, pendiente de confirmación del transportista y el estado de cada tramo de un viaje combinado), que seguían en español. Además los avisos de permisos de iOS (Face ID, ubicación, fotos) de las dos apps estaban solo en español.

**Decisión.** Los avisos de `results` pasan al diccionario (es, en, pt-BR). Los textos de permisos de iOS se traducen con `locales` de Expo (`apps/passenger-mobile/locales` y `apps/transport-mobile/locales`, en y pt-BR; el español queda en `app.json` como base). No cambia el API.

**Consecuencias.** Sin probar en un teléfono real: los textos de permisos solo se ven en una compilación nativa, no en Expo Go. Traducciones en/pt-BR sin revisión de hablantes nativos.

## ADR-409 — Caché de la web pública: medir antes de cachear

**Contexto.** Hallazgo I6 de la [auditoría del portal web](../analisis/auditoria-portal-web-2027-01.md): las páginas públicas salen con `Cache-Control: private, no-cache, no-store`.

**Medición** (compilación de producción, local). Las páginas públicas ya son _Partial Prerender_: el armazón es HTML estático y solo los huecos dentro de `<Suspense>` se calculan por petición (`x-nextjs-prerender: 1`, `x-nextjs-postponed: 1`); primer byte en 15–20 ms, respuesta completa en 30–60 ms (la portada, 0,35 s la primera vez). El `no-store` es propio de ese modelo: los huecos leen la sesión (el menú muestra «Iniciar sesión» o la cuenta), así que una CDN no puede guardar el HTML sin mezclar personas. Tampoco conviene: el ahorro sería de milisegundos y el riesgo, servir a alguien la página de otro. `/_next/static` ya es `immutable` y Caddy comprime con zstd y gzip.

**Decisión.** No se cachea el HTML. Sí se corrige lo que costaba de verdad: Next.js sirve `public/` con `max-age=0`, así que cada visita revalidaba los 1,2 MB de fotos propias (ADR-405). Ahora `/fotos/*` lleva `public, max-age=86400, stale-while-revalidate=604800` (un día; una semana más mostrando la anterior mientras se baja la nueva). Una foto cambiada se sube con otro nombre o espera ese día.

**Consecuencias.** Si algún día hay tráfico que lo pida, el camino es separar la parte personal (menú, sesión) en un hueco dinámico y cachear el resto por idioma y ruta con una CDN; hoy no hace falta. La medición fue local y sin carga: no sustituye una prueba con tráfico real.

## ADR-410 — Seguir mi viaje en vivo: enlace privado para un familiar

**Contexto.** La app ya mostraba al pasajero el mapa del carro (ADR-062), pero no había forma de que un familiar viera el viaje sin tener cuenta; `buscar-reserva` pide código y cédula y no muestra el mapa. La revisión de la app de pasajeros lo puso entre lo más útil para las familias.

**Decisión.** El pasajero (con reserva pagada y viaje sin llegar) enciende un enlace con `POST /me/bookings/:id/follow-link` (el mismo mientras esté encendido) y lo apaga con `DELETE`; apagarlo y volver a encenderlo da un token nuevo (`booking_follow_links`, un token de 144 bits por reserva). `GET /follow/:token` es público y devuelve `PublicFollow`: ruta, línea, hora de salida, estado, posición y llegada estimada con las mismas reglas del mapa del pasajero (si la línea no tiene mapa, solo estado y horas), placa y nombre de pila del conductor (elegido por el dueño del producto); nada del pasajero. Responde 404 sin pistas si el token no existe, está apagado, la reserva ya no está pagada, el viaje se canceló o llegó. La página web `/<lang>/seguir/<token>` se refresca cada 15 s, es `noindex` y está en `robots`; la app agrega el botón y el mensaje para compartir en los tres idiomas.

**Consecuencias.** Cualquiera con el enlace ve la posición del carro (la del viaje, no la del pasajero) mientras el viaje está en curso: el pasajero decide a quién lo envía. No hay caducidad por tiempo propia: la da la llegada del viaje o el apagado. La migración `0200_enlace_para_seguir_el_viaje` corre al desplegar. Requiere reconstruir la app con EAS; no se probó en un teléfono real.

## ADR-411 — Portal: «Para hoy» en el resumen de la organización y buscador Ctrl+K

**Contexto.** Una revisión del portal encontró que el Resumen de una organización mezcla cifras y avisos, que los pendientes reales (pagos por verificar, devoluciones, incidencias, salidas sin asignar) estaban repartidos en varias pantallas, y que con unas 25 pantallas por organización faltaba una forma rápida de llegar a ellas. El componente `command` (cmdk) existía sin usarse.

**Decisión.** `OrgTodo` («Para hoy»): cuatro contadores con enlace a la pantalla donde se resuelve cada cosa, cada uno según los permisos del rol (`finance.manage`, `bookings.view`) y sin romper el resumen si una consulta falla; «Todo al día» cuando no hay nada. `CommandPalette`: buscador en la barra superior de todo el portal (`DashboardShell`), abre con Ctrl/⌘+K, busca entre las pantallas del menú sin distinguir tildes (`foldText`) y muestra dónde vive cada una. Sin cambios en el API (usa los endpoints que ya leían las pantallas de pagos, incidencias y viajes).

**Consecuencias.** El resumen hace hasta cuatro consultas más por carga; fallan sin avisar (el bloque no aparece) y el resto de la página no depende de ellas. Aún no se buscan reservas, pasajeros ni vehículos desde el buscador: sería un endpoint de búsqueda nuevo. Sin probar en el navegador con datos reales.

## ADR-412 — App de pasajeros: agregar al calendario y rutas favoritas

**Contexto.** La revisión de la app de pasajeros propuso dos mejoras chicas: recordar el viaje en el calendario (menos «no show») y guardar rutas favoritas en vez de solo las recientes.

**Decisión.** (1) `expo-calendar` con `createEventInCalendarAsync` (API `expo-calendar/legacy`): abre el formulario del sistema ya lleno, con alarmas a -24 h y -2 h; no se pide permiso de lectura ni se lee nada. El plugin va con `writeOnlyAccess` y sin recordatorios (iOS necesita la descripción de uso; en Android el plugin declara los permisos del calendario aunque no se pidan). Construcción del evento en `lib/trip-calendar.ts` con prueba. (2) Favoritas: `lib/favorite-routes.ts` (puro, con pruebas) y un almacén en archivo como el de recientes; hasta 6, la más nueva primero, una ruta y su inversa son distintas, las recientes ya estrelladas no se repiten, y se borran al cerrar sesión o cambiar de cuenta junto con las demás cosas locales. Nada de esto toca la API, las tablas ni los permisos del servidor.

**Consecuencias.** Añade un módulo nativo: requiere una compilación nueva con EAS (no basta recargar Expo Go). No se probó en un teléfono real.

## ADR-413 — App de transportistas: inicio más corto, lo urgente y el próximo viaje primero

**Contexto.** En la revisión de la app (pantallas leídas, no vistas en un teléfono) el inicio apilaba unas nueve tarjetas: la foto de perfil iba antes que el próximo viaje, las organizaciones repetían las herramientas de «Trabajo», y el aviso de documentos vencidos —que detiene los viajes— quedaba al final.

**Decisión.** Orden nuevo: avisos de conexión y envíos pendientes, **documentos vencidos o por vencer** (tarjeta propia con acceso a la solicitud), invitaciones, **próximo viaje** (botón grande) y **otros viajes** en una sección plegable (abierta si son dos o menos), **«Trabajas con»** (una sola tarjeta con las empresas y un botón a Trabajo), recordatorio de foto solo mientras no hay foto de perfil, **«Mi actividad»** plegable (resumen, nivel y adelantos; no se cargan hasta abrirla) y, al final, «Conduce con VTP». La foto de perfil pasa a **Más**, que es donde se cambia. Lógica de orden en `lib/home-layout.ts` (con pruebas) y `CollapsibleSection` reutilizable. Textos en es, en y pt-BR.

**Consecuencias.** Quien no conduce sigue viendo nivel y adelanto sin plegar. Falta verlo en teléfonos reales y medir si conviene también una barra de «viaje en curso» visible desde cualquier pantalla (siguiente paso de la revisión).

## ADR-414 — Portal: menú de la organización más claro

**Contexto.** El menú de una organización sumaba unas 25 pantallas y varios nombres se confundían: «Cierres de caja» y «Cierre del día por carro» (una es el efectivo por viaje, la otra el estado de cuenta de cada vehículo), y «Saldo» en el menú frente a «Liquidaciones» en el título de la pantalla.

**Decisión.** La pantalla de liquidaciones se llama igual en el menú y en su título («Liquidaciones»); «Cierres de caja» pasa a «Caja por viaje» y se mueve a **Finanzas**, junto a «Caja por carro y día» (antes «Cierre del día por carro»). Lo que se toca de vez en cuando (Documentos, Identidad comercial, Terminales, Teléfonos de conductores y Tasas de cambio) va en un submenú **Configuración** bajo **Organización**; el número de documentos pendientes se suma en ese submenú. Mismas rutas y permisos; solo cambian nombres y agrupación. Pruebas del menú actualizadas.

**Consecuencias.** Quien ya conocía el menú tiene que encontrar cinco pantallas en «Configuración» y una en «Finanzas»; el buscador Ctrl+K (ADR-410) las encuentra por nombre. Los títulos de las pantallas renombradas y la guía de empresas se actualizaron. Sin probar en el navegador con datos reales.

## ADR-415 — App de transportistas: franja «Viaje en curso» en todas las pantallas

**Contexto.** Revisión de la app (pantallas leídas, no vistas en teléfono): quien sale de un viaje para ver un cobro, un aviso o el taxi debía volver al inicio y buscar la tarjeta del viaje para retomar paradas, pasajeros o «Llegué».

**Decisión.** Una franja sobre la barra inferior, `TripInCourseBar`, con «Viaje en curso · Origen → Destino» que abre el viaje. Hay viaje en curso si salió (`departedAt`), no ha llegado (`arrivedAt`) y no está cancelado (`lib/trip-in-course.ts`, con pruebas). Se oculta dentro del viaje, en inicio de sesión, registro y escáner (`showsTripBar`). Los datos vienen de `GET /me/driving` en el layout raíz, solo para quien tiene `trips.drive`, y se vuelven a pedir en cada cambio de pantalla para que salir o llegar la muestre u oculte sin recargar a mano. Textos en es, en y pt-BR. Sin cambios en la API.

**Consecuencias.** Una petición extra (ligera) por cambio de pantalla de un conductor, y una doble al abrir la app; sin señal se usa lo guardado. No cubre aún las carreras de taxi en curso (siguiente paso posible). Falta verla en un teléfono: el espacio inferior cuando también hay franja de conexión puede sobrar unos píxeles.
