# Auditoría previa al piloto de Casacoima (2026-12)

Revisión de fugas de datos y mejoras antes de abrir la primera versión estable. Es una revisión
de código y configuración hecha por el asistente: **no** es un pentest ni una revisión línea por
línea de cada ruta. Complementa la [revisión de seguridad](../deployment/security-review.md) y la
[auditoría de Casacoima](casacoima-2026-11.md).

## Corregido en este cambio

| Hallazgo                                                                                                                                                                                                                                                                                          | Riesgo | Arreglo                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Las apps Android permitían la copia de seguridad automática de Google. La app de transportistas guarda en su carpeta privada los boletos, PIN y nombres de los pasajeros de la salida (uso sin señal, ADR-049/051) y esa carpeta podía subirse a la nube de Google y restaurarse en otro teléfono | Medio  | `android.allowBackup: false` en las dos apps                                                                                                                                       |
| Los límites de peticiones cuentan por IP. En redes móviles muchas personas comparten una IP: con 120 peticiones por minuto (y 10 para iniciar sesión) los usuarios de una misma operadora se bloquean entre sí, y con `API_TRUST_PROXY_HOPS=0` detrás de Caddy **todos** cuentan como uno         | Medio  | Valores recomendados para el piloto en la [guía de lanzamiento](../deployment/launch-guide.md#paso-5-copias-de-seguridad-y-monitoreo-técnico) (no cambian los valores por defecto) |

## Revisado y correcto

- Ningún secreto, llave ni `.env` real en el repositorio; los `.env.example` solo traen marcadores.
- Todas las rutas son privadas salvo las marcadas `@Public()`: inicio de sesión, búsqueda de
  salidas y paradas, disponibilidad de puestos, seguimiento de un taxi por enlace con token largo,
  tasas, soporte, salud y los webhooks.
- El webhook de WhatsApp exige la firma de Meta (comparación en tiempo constante) y se rechaza si
  falta el secreto.
- Los registros redactan `authorization` y cookies y no guardan cuerpos ni consultas.
- CORS con lista explícita, `helmet`, Swagger apagado en producción, y la configuración de
  producción rechaza secretos de ejemplo, el pago simulado y `CORS_ORIGINS=*`.
- Sesiones de las apps en el almacén seguro del teléfono (Keychain/Keystore, solo ese dispositivo).
- Códigos de acceso (ADR-061): solo el hash en la base, un solo uso, vencen y se pueden anular.
- Datos personales con plazo de borrado y borrado de cuenta que los anonimiza.

## Hallazgos abiertos

| Hallazgo                                                                                                                                                                                                                                               | Riesgo        | Qué hacer                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- | --------------------------------------------------------------------------------------------------------------------- |
| Los archivos sin señal de la app de transportistas (`saved-screens.json`, `offline-tickets-*.json`, `outbox.json`) están **sin cifrar** en la carpeta privada de la app. Con el teléfono bloqueado y sin acceso de administrador no se pueden leer     | Bajo a medio  | Antes de abrir a muchas líneas: cifrarlos con una llave del almacén seguro, o guardar solo la salida del día          |
| `pnpm audit --prod`: 33 avisos (1 crítico, 12 altos). **Todos** están en dependencias de `@expo/cli` (herramienta de compilación de `passenger-mobile`: `cross-spawn`, `node-forge`, `ws`, `glob`…); ninguno llega al servidor, a la web ni a las apps | Bajo          | Se resuelven al actualizar Expo; repetir `pnpm audit --prod` antes de cada versión                                    |
| No hay proveedor de pagos real: el piloto usa verificación manual (ADR-027). El comprobante lo revisa una persona                                                                                                                                      | Operativo     | Definir quién revisa y en cuánto tiempo; el apartado dura 30 minutos (`BOOKING_HOLD_MINUTES`)                         |
| Sin señal no se puede comprar ni pagar; la lista de recogida depende del orden de paradas de la ruta                                                                                                                                                   | Operativo     | Cargar bien las paradas reales (trabajo de campo)                                                                     |
| Nada se probó en teléfonos reales ni en un servidor desplegado                                                                                                                                                                                         | Alto (piloto) | Compilar el APK de prueba, ensayar el [guion del piloto](../guides/piloto-suburbano.md) con una línea y dos teléfonos |
| Textos legales son borradores; el abogado no los revisó                                                                                                                                                                                                | Alto (legal)  | Revisión antes de abrir al público; la versión legal sigue sin publicar                                               |
| Límite de peticiones en memoria                                                                                                                                                                                                                        | Bajo          | Correcto con una sola instancia de la API                                                                             |
| No hay pentest ni copia de seguridad restaurada en un servidor real                                                                                                                                                                                    | Medio         | Ensayar `restore-check.sh` antes de abrir ([copias de seguridad](../deployment/backups.md))                           |

## Mejoras para el piloto (lo esencial)

1. ✅ **Mapa en tiempo real de los carros** (hecho, ADR-062): la línea decide si es público,
   solo para quien tiene boleto o apagado, y cómo comparte su posición el conductor.
   ✅ Disponibilidad de taxis y motos con límites de privacidad (ADR-063).
2. Datos reales: paradas, sectores, horarios y tarifas de la línea piloto.
3. Una persona de la empresa y otra de la plataforma que respondan en el horario del piloto.
4. Dominio, servidor, correo y proyecto de Expo (guía de lanzamiento, pasos 1 a 7).
