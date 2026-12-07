# Revisión de las apps móviles: fugas posibles y qué falta comprobar (2026-12)

Revisión de código de la app de pasajeros, la de transportistas y `@vtp/mobile-core`, hecha por el
asistente. **No** se instaló ninguna app en un teléfono, no se desarmó un APK y no es un pentest.
Complementa la [auditoría previa al piloto](auditoria-piloto-2026-12.md).

## Corregido en este cambio

| Hallazgo                                                                                                                                                                                                                                                                                              | Riesgo | Arreglo                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Cerrar sesión en la app de transportistas no borraba** las listas de abordaje sin señal (`offline-tickets-*.json`: PIN de 4 dígitos, nombre del pasajero, cédula parcial) ni la cola de envíos (`outbox.json`). En un teléfono compartido o que cambia de manos, el siguiente usuario podía leerlos | Medio  | Al cerrar sesión (o borrar la cuenta) se borran ambos archivos. Si hay trabajo sin enviar, la app avisa y deja esperar. Una sesión que solo venció conserva lo pendiente |
| El token de avisos (push) solo se recordaba en memoria: tras reiniciar la app y cerrar sesión, el servidor seguía enviando los avisos de esa persona (reservas, carrera, conductor) a ese teléfono. El servidor no los quita al cerrar sesión                                                         | Medio  | El token se guarda en el almacén seguro y se retira al cerrar sesión aunque la app se haya reiniciado                                                                    |
| El permiso de ubicación de la app de pasajeros decía que solo se usaba «para que el conductor te busque». Desde «Usar mi ubicación» (ADR-064) también se usa para sugerir la parada más cercana; el texto del permiso (y la ficha de datos de Google Play) debe decir lo mismo                        | Bajo   | Texto corregido en `app.json`                                                                                                                                            |
| Las apps aceptaban una URL de API con `http://` también en las compilaciones de producción: una variable mal puesta mandaría sesiones y cédulas sin cifrar                                                                                                                                            | Bajo   | Las compilaciones de producción exigen `https://`; en desarrollo sigue valiendo `http://`                                                                                |

## Revisado y correcto

- Ningún `console.log` en las apps: no hay datos personales en los registros del teléfono.
- Las sesiones están en el almacén seguro (Keychain/Keystore, solo ese dispositivo) y no en archivos
  ni en `localStorage` (la vista web solo guarda el idioma).
- Los boletos guardados de la app de pasajeros se borran al cerrar sesión, al borrar la cuenta y al
  entrar otra cuenta; los viajes pasados se descartan a los 2 días.
- Los archivos sin señal de la app de transportistas se descartan a los 3 días sin trabajo pendiente.
- Las únicas variables públicas son la URL de la API y de la web; ninguna llave de servidor entra
  en las apps. La llave de Google Maps de Android va en el APK por diseño (ver abajo).
- Los enlaces externos son `tel:` al 911 y WhatsApp de soporte (sin datos bancarios).
- La ubicación se pide solo con la app abierta; no hay permiso de ubicación en segundo plano.
- Copia de seguridad de Android desactivada (auditoría anterior).

## Falta comprobar o sigue abierto

| Pendiente                                                                                                                                                                                                                                       | Riesgo        | Qué hacer                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------------- |
| Nada se probó en un teléfono real: permisos, avisos con la app cerrada, el mapa, la ubicación, el escáner, el modo sin señal y la compilación firmada                                                                                           | Alto (piloto) | Compilar el APK de prueba y ensayar el guion de piloto en 2 o 3 teléfonos Android baratos            |
| Los archivos sin señal (boletos de pasajeros, listas de abordaje, cola de envíos) siguen **sin cifrar** en la carpeta privada de la app. Sin acceso de administrador del teléfono no se leen, pero un teléfono con root o un respaldo manual sí | Bajo a medio  | Cifrarlos con una llave del almacén seguro, o guardar solo lo del día                                |
| Una sesión vencida conserva los archivos sin señal a propósito (hay trabajo por enviar); en un teléfono compartido, hasta 3 días                                                                                                                | Bajo          | Aceptable para el piloto; documentar a los conductores que usen «Cerrar sesión» al terminar el turno |
| La llave de Google Maps de Android viaja dentro del APK (es normal) y cualquiera que la extraiga puede usarla                                                                                                                                   | Bajo (costo)  | Restringirla en Google Cloud al paquete y a la huella SHA-1 de la app, y poner un tope de cuota      |
| Las pantallas del boleto (QR y PIN) se pueden capturar o grabar                                                                                                                                                                                 | Bajo          | Es útil para mostrar el boleto sin señal; no se bloquea. Decidir si se quiere bloquear la captura    |
| No hay bloqueo propio de la app (PIN o huella) al abrirla; depende del bloqueo del teléfono                                                                                                                                                     | Bajo          | Decidir después del piloto según lo que pidan los conductores                                        |
| No se revisó cómo se comportan las apps en iPhone (Keychain, permisos); el piloto es solo Android                                                                                                                                               | Bajo          | Revisar antes de publicar en iPhone                                                                  |
| `pnpm audit --prod`: avisos solo en la herramienta de compilación de Expo (ver auditoría anterior)                                                                                                                                              | Bajo          | Se resuelven al actualizar Expo                                                                      |
| El servidor no quita los dispositivos de avisos al cerrar sesión: depende de que la app lo pida                                                                                                                                                 | Bajo          | Si se quiere más firmeza, ligar cada dispositivo a su sesión y borrarlo al revocarla                 |
