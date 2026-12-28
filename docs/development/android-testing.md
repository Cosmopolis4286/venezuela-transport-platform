# Probar las apps en Android

Tres formas, de la más rápida a la más parecida a lo que instalarán los usuarios. Todas necesitan
la API corriendo y accesible desde el teléfono o el emulador.

| Forma                   | Qué se instala en el teléfono | Necesita                                           | Ideal para                                 |
| ----------------------- | ----------------------------- | -------------------------------------------------- | ------------------------------------------ |
| **Expo Go**             | Expo Go (Play Store)          | Teléfono y computadora en la misma red Wi-Fi       | Pruebas diarias, recarga en vivo           |
| **Emulador de Android** | Nada                          | Android Studio con un emulador (AVD)               | Probar sin teléfono                        |
| **APK** (EAS o local)   | El archivo APK                | Una cuenta de Expo (EAS) o Android Studio + JDK 17 | Compartir una versión, probar como usuario |

Expo Go no trae todos los módulos nativos: **las notificaciones push no funcionan en él** (en
Android salieron de Expo Go). Las apps lo toleran: `expo-notifications` se carga solo cuando hace
falta y, si falta el módulo nativo (`Cannot find native module 'ExpoApplication'`), simplemente no
hay push y el correo sigue funcionando. Para probar push, el mapa de Android y lo que venga, usa
una compilación propia (la sección 4).

## 1. Hacer accesible la API

En un teléfono, `localhost` es el propio teléfono, así que la app necesita la dirección de tu
computadora.

1. Busca la IP de tu computadora en la red Wi-Fi. En Windows: `ipconfig` →
   _Adaptador de LAN inalámbrica Wi-Fi_ → _Dirección IPv4_ (por ejemplo `192.168.1.50`).
2. Publica la API en la red:
   - API en Docker ([docker.md](docker.md)): pon `VTP_API_PUBLISH_ADDRESS=0.0.0.0` en el `.env` de
     la raíz y corre `pnpm stack:api`.
   - API en tu computadora: pon `API_HOST=0.0.0.0` en `apps/api/.env` y reiníciala.
3. Permite el puerto en el firewall de Windows (PowerShell como administrador, solo redes
   privadas):

   ```powershell
   New-NetFirewallRule -DisplayName "VTP API" -Direction Inbound -Protocol TCP -LocalPort 4000 -Action Allow -Profile Private
   ```

4. Compruébalo desde el navegador del teléfono: `http://192.168.1.50:4000/api/v1/health` muestra
   `"status":"ok"`.

Hazlo solo en una red de confianza: cualquiera en esa red puede llegar a la API.

## 2. Expo Go (recomendado para empezar)

1. En `apps/passenger-mobile/.env` (y en `apps/transport-mobile/.env`):
   `EXPO_PUBLIC_API_BASE_URL=http://192.168.1.50:4000/api/v1`.
2. `pnpm dev:passenger` (o `pnpm dev:transport`): compila los tipos compartidos y arranca Metro
   directo en esa terminal (sin el panel de Turbo, que escondía el QR y las preguntas de Expo; solo
   `pnpm dev:all` lo usa). Windows puede pedir permiso para que Node.js use
   las redes privadas: permítelo, porque Metro también tiene que ser accesible.
3. Abre **Expo Go** en el teléfono y escanea el código QR que aparece en la terminal. Las apps
   arrancan con `--go` (Expo Go) aunque tengan `expo-dev-client` instalado; sin eso, Expo apunta al
   cliente de desarrollo y Expo Go no la muestra ni abre el QR. Para el cliente de desarrollo usa
   `pnpm --filter @vtp/passenger-mobile dev:client`.
4. Después de editar un `.env`, reinicia Metro limpiando la caché:
   `pnpm --filter @vtp/passenger-mobile exec expo start --clear --port 8081`.

Si Expo Go dice que el proyecto necesita otro SDK, actualiza Expo Go desde la Play Store (las apps
usan el SDK 58). Si el teléfono no llega a Metro (Wi-Fi corporativa, WSL), inicia Metro con
`--tunnel`: en el menú, **Una app en el teléfono** y elige «Otra red, por túnel»
(`pnpm tunnel:passenger`, `pnpm tunnel:transport`). El túnel necesita una cuenta gratis de Expo: el
menú lo comprueba, ofrece iniciar sesión (`npx expo login`) y, si no quieres cuenta, te manda a la
opción sin túnel (teléfono y computador en la misma red WiFi). Si lo arrancas a mano sin sesión,
Expo se detiene con «You're not logged in».

Para saber qué paquetes de Expo están desfasados, en el menú: **Revisar las versiones de Expo de las
apps** (`pnpm menu expo-check`; pregunta antes de arreglar y hay que subir el cambio).

La API imprime los códigos de acceso (`docker compose logs api | grep "login code"` en Docker);
los pagos usan el proveedor simulado.

## 3. Emulador de Android

Inicia un emulador desde Android Studio (_Device Manager_), pon
`EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:4000/api/v1` (así llama el emulador a tu computadora) y
pulsa `a` en la terminal de Metro. No hace falta tocar el firewall.

## 4. Un APK instalable

> **Antes de compilar con EAS:** un APK de release rechaza una API `http` y un teléfono no llega a
> `localhost`. El entorno `preview` de EAS debe tener `EXPO_PUBLIC_API_BASE_URL` con una URL
> `https` pública. El menú lo revisa antes de compilar y avisa si falta o es local.

Un APK es una **versión de release**: lleva el JavaScript empaquetado y la URL de la API, y no se
conecta a Metro. Antes hay que decidir dos cosas:

- **El nombre del paquete Android** de cada app. Quedaron `ve.vtp.pasajeros` y
  `ve.vtp.transportistas` en cada `app.json` (también como `bundleIdentifier` de iOS). Es
  permanente una vez publicada en Google Play: cámbialo antes si no te gusta.
- **Una URL HTTPS para la API.** Las versiones de release de Android rechazan `http://` por
  defecto. Para pruebas, un túnel temporal le da una dirección HTTPS a tu API local:
  `cloudflared tunnel --url http://localhost:4000` muestra `https://<aleatorio>.trycloudflare.com`
  (usa `https://<aleatorio>.trycloudflare.com/api/v1`). Más adelante, la API desplegada.

### Con EAS Build (en la nube, sin herramientas de Android)

Necesita una cuenta gratuita de [Expo](https://expo.dev) (el plan gratuito tiene un cupo mensual
de compilaciones).

```bash
cd apps/passenger-mobile
npx eas-cli@latest login
npx eas-cli@latest init                 # vincula la app con tu cuenta de Expo
npx eas-cli@latest env:create --environment preview   # una vez por variable (abajo)
npx eas-cli@latest build -p android --profile preview
```

Desde el menú: **Compilar la app de pasajeros (o de transportistas) para Android** (`pnpm menu
build-passenger`, `pnpm menu build-transport`). Revisa que la app esté vinculada (`init`) y que
hayas iniciado sesión, y corre la compilación del perfil `preview`.

Cada app trae su `eas.json` con tres perfiles; cada uno usa el **entorno de EAS** del mismo nombre,
porque EAS no sube el `.env` (está ignorado por git):

| Perfil        | Qué genera                                                          | Para qué                                  |
| ------------- | ------------------------------------------------------------------- | ----------------------------------------- |
| `development` | APK con el cliente de desarrollo (`expo-dev-client`), que usa Metro | Probar push y módulos nativos con recarga |
| `preview`     | APK de release con el JavaScript empaquetado                        | Pasárselo a otras personas para probar    |
| `production`  | Compilación para las tiendas (`autoIncrement` sube el número)       | Publicar                                  |

Crea las variables de cada entorno con `env:create` (pregunta el nombre, el valor y el entorno;
las claves, como `sensitive`):

| Variable                      | App                        | Valor                                                   |
| ----------------------------- | -------------------------- | ------------------------------------------------------- |
| `EXPO_PUBLIC_API_BASE_URL`    | las dos                    | URL **HTTPS** de la API, terminada en `/api/v1`         |
| `EXPO_PUBLIC_WEB_URL`         | las dos                    | El sitio web público                                    |
| `GOOGLE_MAPS_ANDROID_API_KEY` | pasajeros y transportistas | Clave de Google Maps restringida al paquete de cada app |

Para usar el cliente de desarrollo: `npx eas-cli@latest build -p android --profile development`,
instala el APK y arranca Metro con `pnpm --filter @vtp/passenger-mobile exec expo start --dev-client`
(o `pnpm tunnel:passenger` si el teléfono no ve tu red).

Cuando termina, EAS muestra un enlace y un código QR: ábrelo en el teléfono, descarga el APK y
permite instalar desde ese origen.

`eas init` también escribe el id del proyecto en `app.json` (`extra.eas.projectId`). Sin él, la
app **no** se registra para las notificaciones push; con él, lo hace al iniciar sesión (en una
compilación propia, no en Expo Go). Si `eas init` dice que no puede modificar la configuración, copia
el id a `app.json` a mano. Para que las notificaciones lleguen, la API debe usar
`PUSH_DELIVERY=expo` ([notifications.md](../architecture/notifications.md)); en Android, las
compilaciones propias necesitan además las credenciales de Firebase (FCM) cargadas en EAS.

> Estos perfiles y el menú se probaron hasta donde se puede sin cuenta de Expo: la validación del
> proyecto y de la sesión, y que el paquete JavaScript se arma. La primera compilación real en EAS
> puede pedir ajustes (por ejemplo, la versión de Node de la imagen de compilación).

### En tu computadora (sin cuenta, más preparación)

Necesita Android Studio (Android SDK) y JDK 17 en la computadora.

```bash
cd apps/passenger-mobile
npx expo prebuild -p android            # genera android/ (no se sube al repositorio)
cd android && ./gradlew assembleRelease # en Windows: gradlew.bat assembleRelease
```

El APK queda en `android/app/build/outputs/apk/release/`. Cópialo al teléfono e instálalo. Esta
versión va firmada con una clave de desarrollo: sirve para probar, no para Google Play.
