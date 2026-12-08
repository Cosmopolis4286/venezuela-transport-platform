# Diagnóstico y arranque local

## Entrada visible en el menú

El menú conecta readline con la salida de la terminal para que los caracteres escritos se
muestren mientras se responde. Si se ejecuta desde una tarea sin TTY, el modo no interactivo
sigue aceptando entrada canalizada.

## Métricas en tiempo real

Ejecuta el comando de menú **monitor** o elige **Métricas en tiempo real**.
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
   También puedes ejecutar el comando expo run:android filtrando por la app correspondiente.
4. Inicia Metro y abre la aplicación VTP instalada, no una copia antigua de Expo Go.

La compilación nativa necesita Android SDK/Android Studio y un dispositivo o emulador. No se debe
reemplazar la generación criptográfica segura por Math.random() ni guardar claves en texto plano
para ocultar este error.

Los avisos de rutas sin exportación por defecto que aparecen después del error de carga de
mobile-core deben volver a evaluarse una vez que el módulo nativo esté disponible: el fallo
inicial de importación puede impedir que Expo Router evalúe correctamente los módulos de ruta.
