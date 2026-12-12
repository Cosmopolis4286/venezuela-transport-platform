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

## Conectar un teléfono físico

Para iniciar solo la API escuchando en la red local, ejecuta `pnpm dev:api:lan`. El comando
establece `API_HOST=0.0.0.0` y `API_PORT=4000` solo para ese proceso; no modifica los archivos
`.env` ni deja el servidor expuesto después de detenerlo. Para iniciar Metro y la API juntos,
usa las opciones de pasajeros/transportistas del menú.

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
