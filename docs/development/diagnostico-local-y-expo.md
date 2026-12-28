# Diagnóstico y arranque local

## Entrada visible en el menú

El menú conecta readline con la salida de la terminal para que los caracteres escritos se
muestren mientras se responde. Si se ejecuta desde una tarea sin TTY, el modo no interactivo
sigue aceptando entrada canalizada.

## Métricas en tiempo real

Ejecuta el comando de menú monitor o elige **Métricas en tiempo real**.
Actualiza cada dos segundos:

- Respuesta HTTP y latencia del health check de la API.
- Estado de los puertos locales de web, pasajeros y transportistas.
- Memoria RAM usada y total del equipo.
- CPU y memoria por contenedor, cuando Docker está disponible.

Pulsa Ctrl+C para salir. Son métricas del entorno local, no métricas de negocio ni observabilidad
de producción.

## ExpoCrypto y módulos nativos

ExpoCrypto forma parte de expo-crypto. Instalar el paquete JavaScript no incorpora el módulo
a un APK/cliente de desarrollo que ya estaba compilado. Cuando aparece
**Cannot find native module 'ExpoCrypto'**:

1. Comprueba las versiones compatibles de Expo: opción **Revisar las versiones de Expo**.
2. Si hay paquetes desalineados, ejecuta **Alinear dependencias Expo**. Revisa el diff de
   package.json y pnpm-lock.yaml.
3. Reconstruye e instala el cliente Android de la app afectada con **Reconstruir cliente nativo**.
   También puedes ejecutar expo run:android filtrando por la app correspondiente.
4. Inicia Metro y abre la aplicación VTP instalada, no una copia antigua de Expo Go.

La compilación nativa necesita Android SDK/Android Studio y un dispositivo o emulador. No se debe
reemplazar la generación criptográfica segura por Math.random() ni guardar claves en texto plano
para ocultar este error.

Los avisos de rutas sin exportación por defecto que aparecen después del error de carga de
mobile-core deben volver a evaluarse una vez que el módulo nativo esté disponible: el fallo
inicial de importación puede impedir que Expo Router evalúe correctamente los módulos de ruta.

## Expo Go se queda «cargando» al escanear el QR

El QR solo dice «conéctate a `exp://<IP>:8081` (o `:8082`)». Si el teléfono no llega a ese puerto,
Expo Go se queda cargando sin mostrar error. En orden de probabilidad:

1. **Windows Firewall** bloquea Metro (8081 pasajeros, 8082 transportistas) o la API (4000).
   Corre `pnpm menu network check`: detecta las reglas que faltan y las crea (solo redes privadas y
   subred local) con un único permiso de administrador. Las opciones de teléfono y **Todo junto**
   hacen esta revisión solas antes de arrancar.
   Revisa también si Windows tiene una regla que **bloquea** `node.exe` (se crea sola al cerrar o
   rechazar el aviso del firewall la primera vez): un bloqueo gana a cualquier permiso. El menú la
   detecta y ofrece desactivarla (reversible). Para quitar después las reglas `VTP phone …` que creó el menú: `pnpm menu network remove`.
2. **La red está marcada como «Pública»** en Windows: aunque haya reglas, las bloquea. Cámbiala a
   «Privada» en Configuración → Red e Internet → tu Wi-Fi.
3. **PC y teléfono en redes distintas** (datos móviles activos, Wi-Fi de invitados, aislamiento de
   clientes del router). Apaga los datos móviles o usa el túnel de Expo.
4. **IP equivocada en el QR** por una VPN, WSL o un adaptador virtual: el menú fija la IP privada
   de la PC (`REACT_NATIVE_PACKAGER_HOSTNAME`); `VTP_LAN_IP` elige otra.
5. **Versiones de React / React Native distintas de las que trae Expo Go.** Las apps móviles usan
   el catálogo `expo` de `pnpm-workspace.yaml` (react 19.3.0, react-native 0.88.1…, lo que pide el
   SDK instalado); la web usa el catálogo normal. Al subir `expo`, sube ese catálogo con
   `expo/bundledNativeModules.json` y comprueba con `pnpm menu expo`.
6. **Primera carga lenta**: Metro empaqueta todo el monorepo la primera vez (uno o dos minutos).

**Todo junto** levanta las dos apps: cada una tiene su propio QR (pasajeros en `:8081`,
transportistas en `:8082`; el panel izquierdo cambia de tarea con ↑↓). Escanea solo uno; el menú
imprime los dos enlaces antes de abrir el panel.

Prueba rápida desde el navegador del teléfono: `http://<IP-de-la-PC>:8082` debe responder
`packager-status:running`, y `http://<IP-de-la-PC>:4000/api/v1/health` debe devolver el estado de
la API. Si el navegador no abre, el problema es la red o el firewall, no la app.

## «Todo junto» elige solo entre Wi-Fi y túnel

Al arrancar, **Todo junto** revisa si un teléfono de tu red podría llegar a Metro y a la API (reglas
del firewall, reglas que bloquean `node.exe`, red marcada como «Pública»):

1. **Todo en orden**: usa Wi-Fi, con la IP de la PC en el QR (como siempre).
2. **Algo lo impide** (o la PC no tiene IP privada): abre las dos apps móviles por el **túnel de
   Expo** (`pnpm dev:all:tunnel`). Pide la cuenta gratis de Expo y ofrece iniciar sesión; sin ella
   sigue por Wi-Fi y lo dice.
3. **El túnel no arranca** (cuenta, ngrok o sin Internet): vuelve solo a Wi-Fi.

Las opciones de una sola app con túnel hacen lo mismo: sin cuenta o con el túnel caído siguen por
Wi-Fi. **El túnel solo publica Metro**; la API sigue en la red local (o `10.0.2.2` en el emulador).
La línea `…/_expo/loading` que Expo imprime con `--go` es su página de aterrizaje (Expo Go o cliente
de desarrollo), no un error.

## Conectar un teléfono físico

Para iniciar solo la API escuchando en la red local, ejecuta `pnpm dev:api:lan`. El comando
establece `API_HOST=0.0.0.0` y `API_PORT=4000` solo para ese proceso; no modifica los archivos
`.env` ni deja el servidor expuesto después de detenerlo. Para iniciar Metro y la API juntos,
usa las opciones de pasajeros/transportistas del menú. **Todo junto** también deja la API y las
dos apps listas para el teléfono (IP de la red local en el QR y en la URL de la API).

Las opciones **App de pasajeros en el teléfono** y **App de transportistas en el teléfono** (Expo Go
en la misma red Wi-Fi, sin túnel ni cuenta de Expo) hacen lo mismo con Metro: arrancan la API en
`0.0.0.0:4000`, apuntan la app a ella por la IPv4 privada de la PC y ponen esa misma dirección en el
código QR (`REACT_NATIVE_PACKAGER_HOSTNAME`), de modo que una VPN o un adaptador virtual no la
cambien. `VTP_LAN_IP` elige otra dirección.

Las opciones **App de pasajeros (Metro por túnel + API por Wi-Fi)** y
**App de transportistas (Metro por túnel + API por Wi-Fi)** hacen dos cosas: Expo Tunnel publica
Metro para cargar el bundle JavaScript, mientras que la API se inicia escuchando en
`0.0.0.0:4000`. El menú detecta una IPv4 privada de la PC e inyecta esa dirección como
`EXPO_PUBLIC_API_BASE_URL` al iniciar Metro.

**Importante:** el túnel de Expo no publica la API. El teléfono y la PC deben estar conectados a
la misma red Wi-Fi/LAN para alcanzar la API. Permite Node.js en el Firewall de Windows para redes
privadas cuando se solicite. No abras el puerto 4000 a redes públicas.

Si la API ya estaba iniciada solo en `127.0.0.1`, detén ese proceso y vuelve a ejecutar la opción
del menú; una API ligada a loopback no acepta conexiones del teléfono. Si hay varias interfaces
de red (VPN, Ethernet y Wi-Fi), verifica que la IP mostrada por el menú corresponda a la red del
teléfono.

Para validar desde el teléfono, abre en su navegador
`http://<IP-LAN-DE-LA-PC>:4000/api/v1/health`. Debe responder con el estado de salud de la API.

Si el menú selecciona una interfaz equivocada, puedes indicar la dirección IPv4 privada correcta
antes de abrirlo:

```powershell
$env:VTP_LAN_IP = "192.168.1.25"
pnpm menu
```

Si Windows bloquea el acceso, abre PowerShell como administrador y permite el puerto solo en la
red privada local:

```powershell
New-NetFirewallRule -DisplayName "VTP API 4000" -Direction Inbound -Protocol TCP -LocalPort 4000 -Action Allow -Profile Private -RemoteAddress LocalSubnet
```
