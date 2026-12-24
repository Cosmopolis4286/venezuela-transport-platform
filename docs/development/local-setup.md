# Instalación local

Probado en Linux (Ubuntu 24.04, Node 24.22.0, pnpm 10.34.7, Docker 29.8 / Compose 5.6). Los pasos
de macOS y Windows siguen los instaladores oficiales; no se corren en la CI.

## El camino corto: el menú

Solo hace falta haber clonado el repositorio. En **Windows**, doble clic en `menu.cmd` (o
`.\menu.cmd` en PowerShell); en **macOS o Linux**, `./menu.sh`. Si ya tienes cualquier Node:

```bash
node infrastructure/scripts/menu.mjs
```

Las opciones que dejan un servidor corriendo (API y web, apps en el teléfono, túnel, todo junto)
se abren en **una ventana nueva**, así el menú queda libre para elegir otra; cierra esa ventana (o
Ctrl+C) para detenerla. `VTP_MENU_INLINE=1` las ejecuta en la misma ventana. Abrir la API a tu red local (`dev` en red, `phone`, `all`) pide confirmación, porque con los datos de ejemplo cualquiera en esa red podría entrar con las cuentas de prueba; `VTP_LAN_OK=1` responde que sí en scripts. Las funciones puras del menú se prueban con `pnpm test:scripts`. Antes de `restore` y `reset` el menú guarda solo una copia en `backups/` (`antes-de-restaurar-…`, `antes-de-borrar-…`). Las copias se escriben en flujo (sin cargar la base en memoria), con permisos solo para su dueño, y quedan las últimas 10 de cada tipo (`VTP_BACKUPS_KEEP` lo cambia). `pnpm menu network remove` quita las reglas del firewall que creó el menú.

El menú instala lo que falte:

- **Node 24**: si no tienes Node, el lanzador lo instala (winget, Homebrew o fnm). Si usas **fnm**,
  el menú le pide Node 24 y lo usa solo para sí (tu Node por defecto no cambia). Si no, y tienes otra
  versión (por ejemplo 22 o 25), el menú descarga el Node 24 oficial **solo para el proyecto** en
  `.tools/`, comprueba su suma SHA-256 y lo usa para todo, sin tocar tu instalación ni pedir
  permisos de administrador.
- **pnpm**: lo activa con corepack sobre ese Node 24 (la versión de `packageManager`).
- **Docker**: si no está instalado, ofrece instalarlo (winget en Windows, Homebrew en macOS, el
  script oficial en Linux); Windows puede pedir reiniciar y abrir Docker Desktop una vez. Si está
  instalado pero apagado, el menú lo abre y espera hasta 3 minutos.

| Opción                            | Qué hace                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Empezar (todo en uno)**         | La primera vez: prepara todo, carga los datos de ejemplo, arranca la API y la web y abre el navegador cuando la web responde                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Preparar todo                     | Asegura Node 24, pnpm y Docker; instala dependencias, crea los `.env`, arranca PostgreSQL y aplica las migraciones, con reintentos                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Actualizar                        | `git pull --ff-only`, reinstala solo si cambió el lockfile y aplica las migraciones nuevas                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Arrancar API y web, una app, todo | Asegura la base de datos (reinstala si hace falta), avisa si un puerto está ocupado, arranca los servidores y abre el navegador; **Ctrl+C** vuelve al menú                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Datos de ejemplo (cargar)         | Todo inventado y **solo para tu computadora**; cuentas `*@vtp.test` con contraseña `vtp-demo-2026`. Si la API está apagada la arranca solo para esto; se puede repetir sin duplicar nada. Carga: el suburbano Casacoima – San Félix – Puerto Ordaz (zona, buses cada 15 min, mototaxis y taxis por tramo, taxis en terminales, paquetes); **una cuenta por cada nivel de acceso** (administración, revisión, finanzas y soporte de la plataforma; dueños de empresa de buses, línea de taxis, línea de mototaxis y terminal; administradora, despachador, taquillera, conductor, inspectora, contador y supervisora de una empresa; conductores de taxi y moto; las dos líneas de independientes de VTP (taxis y motos), un mototaxista independiente aprobado y un taxista independiente con su solicitud en revisión; pasajeros); dos empresas interurbanas con mapas de puestos, buses, 6 rutas con paradas intermedias y salidas diarias; y actividad: boletos pagados para mañana y pasado, uno apartado, un Pago Móvil, uno cancelado con reembolso, salidas de mañana con bus y conductor, ventas en efectivo, viajes en moto y taxi (uno calificado, uno por WhatsApp), un paquete comprado y una empresa esperando aprobación; y la etapa 3 de los independientes: comisión del 10 % con una subida al 12 % anunciada, viajes calificados, el pago semanal del independiente, su licencia por vencer, un mototaxista suspendido por calificación (`suspendido@vtp.test`) con un pago de deuda por verificar, y dos alertas de emergencia (una abierta) |
| Datos de ejemplo (de cero)        | Los boletos de ejemplo son para mañana y pasado y se vuelven viejos: borra lo local (pide confirmación) y vuelve a cargar los ejemplos con fechas nuevas                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Datos de ejemplo (cuentas)        | Lista cada cuenta, qué es (administración, revisión, empresas, personal, pasajeros) y la contraseña                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Hacer administradora una cuenta   | `pnpm platform:grant --email … --role admin`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Detener la base de datos          | Apaga los contenedores de Docker; los datos se conservan                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Borrar los datos locales          | Pide confirmación, borra la base de datos local y la vuelve a crear vacía                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Ver el estado                     | Node, pnpm, Docker, base de datos y qué servidores están arriba (no instala nada)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Apps por túnel                    | Arranca una app Expo con `--tunnel` (ngrok) para un teléfono que no ve tu red; avisa que Expo Go no trae las notificaciones push                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Compilar las apps para Android    | Un APK de prueba en la nube de Expo (EAS Build); pide haber iniciado sesión y vinculado la app ([guía](android-testing.md)). **Revisar las versiones de Expo** muestra los paquetes desfasados                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Verificar el código, pruebas e2e  | `pnpm check` y las e2e de la API contra la base local                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Reparar                           | Borra cachés (`.turbo`, `.next`, `.expo`, `dist`), reinstala y recompila los tipos compartidos                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

El menú agrupa lo parecido en una sola opción que pregunta lo que falta: **Una app en el teléfono** (pasajeros o transportistas, por Wi-Fi o por túnel), **Datos de ejemplo** (cargar, empezar de cero o ver cuentas), **Compilar una app para Android** (nube de Expo o este PC), **Versiones de Expo** (revisar o alinear), **Verificar el código** (`pnpm check`, e2e o ambos) y **Ver el estado** (con la opción de seguirlo en vivo). También se pueden dar las respuestas como argumentos: `pnpm menu phone passenger wifi`, `pnpm menu data fresh`, `pnpm menu build transport cloud`, `pnpm menu expo fix`, `pnpm menu verify e2e`, `pnpm menu status live`. Los nombres anteriores (`seed`, `demo`, `passenger-tunnel`, `build-passenger`, `expo-check`, `check`, `e2e`, `monitor`…) siguen funcionando aunque no se listen.

Cada opción corre también sin menú: `pnpm menu start`, `pnpm menu update`, `pnpm menu dev`,
`pnpm menu seed`, `pnpm menu demo`, `pnpm menu passenger-tunnel`, `pnpm menu build-passenger`, `pnpm menu expo-check`, `pnpm menu accounts`, `pnpm menu admin correo@ejemplo.com`, `pnpm menu stop`, `pnpm menu status`, etc.

### Datos de ejemplo

`pnpm seed:demo` carga por la API (con las mismas validaciones que la app real) empresas, rutas, boletos, taxis, independientes y las cuentas de cada rol; no toca producción y puede repetirse: solo agrega lo que falta. Además de la red de transporte carga lo que muestran la web y las apps recientes: textos de las ciudades en los tres idiomas (Destinos), estrellas de las líneas (Empresas), direcciones de las terminales, avisos de las vías verificados y sin verificar (Estado de las vías), una ruta sin servicio con un pasajero en la lista de espera, y un boleto de María con su hijo de 14 años con la autorización del menor. Las cuentas y las contraseñas salen con `pnpm seed:demo --accounts`.

Para correrlo sin Docker (una sesión en la nube, CI) la base se alcanza con `psql` directo: `VTP_SEED_PSQL="psql -h localhost -p 5432 -U vtp vtp_dev" PGPASSWORD=… pnpm seed:demo`. Con la API en desarrollo conviene subir los límites de solicitudes (`RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_MAX`, hasta 10000) para que la carga no espere.
`pnpm menu list` (o `./menu.sh list`, `menu.cmd list`) muestra todas con su nombre; si te equivocas de nombre, sugiere el más parecido.

En el menú, arriba ves qué está encendido (base, API, web y las dos apps). Además del número, puedes escribir el nombre (`status`) o una palabra para buscar («copia»): si solo una opción la contiene, se ejecuta; si hay varias, las lista. Nuevas opciones: **backup** guarda la base local en `backups/vtp-<fecha>.dump` (carpeta fuera de git) y comprueba que se pueda leer; **restore** la restaura (pide escribir `vtp`); **open** abre la web, el admin o la documentación de la API (`pnpm menu open admin`).

Para que no abra el navegador: `VTP_NO_BROWSER=1`. El resto de esta guía explica lo
mismo paso a paso.

## 1. Instalar las herramientas

### macOS

```bash
# Node con un gestor de versiones (lee .nvmrc)
brew install fnm && fnm install 24 && fnm use 24
corepack enable
# Docker Desktop (u OrbStack / Colima)
brew install --cask docker
# Simulador de iOS: instala Xcode desde la App Store y luego
xcode-select --install
```

### Linux (Ubuntu/Debian)

```bash
curl -fsSL https://fnm.vercel.app/install | bash   # o nvm
fnm install 24 && fnm use 24
corepack enable
# Docker Engine + plugin de Compose: https://docs.docker.com/engine/install/ubuntu/
sudo usermod -aG docker "$USER"   # cierra sesión y vuelve a entrar después
```

### Windows

Usa **WSL 2 (Ubuntu)** para el repositorio y todos los comandos; evita problemas de rutas, finales
de línea y detección de cambios en Metro y Next.js.

1. `wsl --install -d Ubuntu` (PowerShell como administrador) y reinicia.
2. Instala **Docker Desktop** con el backend de WSL 2 y activa la integración con Ubuntu.
3. Dentro de Ubuntu, sigue los pasos de Linux de arriba. Clona el repositorio en el sistema de
   archivos de Linux (`~/code/...`), **no** en `/mnt/c/`.
4. El emulador de Android corre en Windows (Android Studio). Ver _Apps móviles_ más abajo para la
   red.

`.gitattributes` fuerza finales de línea LF, así que la configuración de Git en Windows no
importa.

## 2. Clonar, instalar y configurar

```bash
git clone https://github.com/Cosmopolis4286/venezuela-transport-platform.git
cd venezuela-transport-platform
corepack enable
pnpm install          # usa pnpm-lock.yaml; falla con versiones incorrectas de Node/pnpm (engine-strict)
pnpm env:init         # crea .env, apps/api/.env, apps/web/.env.local, apps/*-mobile/.env
```

Los archivos generados tienen valores de ejemplo que funcionan juntos sin tocar nada. Si cambias
la contraseña de la base de datos, cámbiala en **los dos**: `.env` (`POSTGRES_PASSWORD`) y
`apps/api/.env` (`DATABASE_PASSWORD`). Ver [environment-variables.md](environment-variables.md).

## 3. Base de datos

```bash
pnpm infra:up         # arranca postgis/postgis:18-3.6 y espera el chequeo de salud
pnpm db:check         # OK: PostgreSQL 18.x, PostGIS 3.6.x at 127.0.0.1:5432/vtp_dev
pnpm db:migrate       # aplica apps/api/drizzle/*.sql
pnpm db:psql          # psql interactivo dentro del contenedor
```

**Inicialización.** En el _primer_ arranque con el volumen vacío, la imagen crea la base de datos
y el usuario con los datos de `.env` y ejecuta `infrastructure/docker/postgres/init/*.sql`, que
activa `postgis`, `pgcrypto`, `citext` y `pg_trgm`. Los arranques siguientes reutilizan el volumen
y se saltan la inicialización. Las tablas vienen de las migraciones — aplícalas después de que
arranque la base de datos:

```bash
pnpm db:migrate       # idempotente; se puede correr en cualquier momento
```

Ver las [decisiones](../architecture/decisions.md#adr-007-drizzle-orm-con-migraciones-sql-versionadas)
para generar migraciones nuevas.

**Duración de los datos.** Los datos viven en el volumen `vtp_postgres-data`. `pnpm infra:down`
los conserva. `pnpm infra:reset` **los borra para siempre** (te pide escribir `vtp`). Si hace
falta, haz antes una copia:

```bash
docker compose exec postgres sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > backup.dump
# restaurar en una base de datos nueva:
docker compose exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists' < backup.dump
```

Los puertos están enlazados a `127.0.0.1`, así que no se puede llegar a la base de datos desde
otras máquinas.

Redis opcional: `pnpm infra:up:redis` (agrega `redis:8.10-alpine` en `127.0.0.1:6379`).

Correo opcional: `pnpm infra:up:mail` arranca [Mailpit](https://mailpit.axllent.org/), que recibe
los correos sin enviarlos a nadie. Ponlo en `apps/api/.env` con `MAIL_DELIVERY=smtp`,
`SMTP_HOST=localhost`, `SMTP_PORT=1025` (y `OTP_DELIVERY=email` para recibir los códigos por
correo) y lee los mensajes en http://localhost:8025. Sin Mailpit, los correos y las
notificaciones push se escriben en el log de la API.

## 4. Correr las apps

```bash
pnpm dev              # web http://localhost:3000 + API http://localhost:4000/api/v1
pnpm dev:api          # solo la API (se recarga al editar) — Swagger en http://localhost:4000/api/docs
pnpm dev:web          # solo la web
pnpm dev:passenger    # Metro para la app de pasajeros en :8081
pnpm dev:transport    # Metro para la app de transportistas en :8082
pnpm dev:all          # todo lo anterior en una sola interfaz de Turborepo
```

La API arranca aunque la base de datos esté caída; en ese caso `/api/v1/health/ready` devuelve 503.

En desarrollo, los códigos de acceso de un solo uso **se imprimen en la consola de la API**
(`OTP_DELIVERY=console`); busca `[DEV ONLY] login code for +58 *** ***4567 via sms: 123456`. Los
correos y las notificaciones push también van al log (`[DEV ONLY] e-mail to …`,
`[DEV ONLY] push to …`), salvo que uses Mailpit (ver arriba). No hay proveedor de SMS ni de WhatsApp para
los códigos de acceso (el bot de WhatsApp de los taxis, ADR-038, es aparte): con
`OTP_DELIVERY=email` solo funcionan los códigos por correo.

Para correr la API (y la web) en Docker, ver [docker.md](docker.md).

## Apps móviles

Probar paso a paso en un teléfono, un emulador o como APK:
[android-testing.md](android-testing.md).

Docker **no** se usa para el desarrollo móvil. Cada app corre su propio Metro; ábrela con una de
estas opciones:

| Destino             | Cómo                                                                        | Requisitos                                  |
| ------------------- | --------------------------------------------------------------------------- | ------------------------------------------- |
| Teléfono físico     | Instala **Expo Go** y escanea el código QR que muestra `pnpm dev:passenger` | La misma red Wi-Fi que la computadora       |
| Emulador de Android | Pulsa `a` en la terminal de Metro                                           | Android Studio + un AVD (cualquier sistema) |
| Simulador de iOS    | Pulsa `i` en la terminal de Metro                                           | **Solo macOS con Xcode**                    |

**Llegar a la API desde un dispositivo.** Dentro de un teléfono o emulador, `localhost` es el
propio dispositivo. Define `EXPO_PUBLIC_API_BASE_URL` en el `.env` de la app:

- Emulador de Android → `http://10.0.2.2:4000/api/v1`
- Dispositivo físico → `http://<tu-IP-de-red>:4000/api/v1`, y pon `API_HOST=0.0.0.0` en
  `apps/api/.env` para que la API escuche en la red (solo en redes de confianza).
- WSL 2 + dispositivo físico → usa `npx expo start --tunnel` para Metro y expón la API con la IP
  de Windows y un reenvío de puertos, o activa el modo de red "mirrored" de WSL.

Luego reinicia Metro limpiando la caché:
`pnpm --filter @vtp/passenger-mobile exec expo start --clear --port 8081`.

**Vista previa en el navegador.** `pnpm --filter @vtp/transport-mobile dev --web` (o
`passenger-mobile`) abre la app en un navegador en http://localhost:8082 (8081), útil para revisar
pantallas sin emulador. Ahí la sesión vive en memoria, así que recargar la página la cierra
([detalles](../architecture/mobile-apps.md#vista-previa-en-el-navegador)). Si creaste
`apps/api/.env` antes de que existiera esto, agrega `http://localhost:8081,http://localhost:8082` a
su `CORS_ORIGINS`.

**Limitaciones.**

- Expo Go solo trae los módulos nativos incluidos por Expo. Agregar una biblioteca con código
  nativo propio requiere una development build (`npx expo run:android|ios` o EAS Build).
- Las versiones para las tiendas y su firma necesitan cuentas de Apple/Google y credenciales de
  EAS; no hay ninguna configurada. La CI solo produce bundles de JS (`expo export`), que no
  necesitan credenciales.
- `pnpm --filter @vtp/passenger-mobile doctor` ejecuta `expo-doctor`, que necesita acceso a
  internet a la API de Expo.

## Administrador de la plataforma (la primera vez)

Regístrate una vez (por ejemplo, con un código a tu teléfono) y luego date el rol de
administrador desde la raíz del repositorio:

```bash
pnpm platform:grant --phone 0414-1234567 --role admin
```

Los administradores y revisores aprueban las organizaciones recién registradas. Ver
[organizations.md](../architecture/organizations.md).

## 5. Verificar todo

```bash
pnpm check                              # lint + tipos + pruebas unitarias
pnpm build                              # compilación de producción de la web y la API
E2E_EXPECT_DATABASE=true pnpm test:e2e  # pruebas e2e de la API contra la base de datos local
pnpm turbo run export                   # bundles de Metro de las dos apps móviles
curl -s localhost:4000/api/v1/health    # {"status":"ok",...} mientras corre pnpm dev:api
```
