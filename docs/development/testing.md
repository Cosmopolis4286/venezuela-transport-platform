# Pruebas

Qué se prueba, dónde y cómo correrlo. La CI (GitHub Actions, `.github/workflows/ci.yml`) corre todo
esto en cada pull request; ver [flujo del repositorio](repository-workflow.md).

## Resumen

| Tipo                       | Dónde                                               | Herramienta        | Comando                                                                               |
| -------------------------- | --------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------- |
| Unitarias de la API        | `apps/api/src/**/*.spec.ts`                         | Vitest             | `pnpm --filter @vtp/api test`                                                         |
| e2e de la API              | `apps/api/test/*.e2e-spec.ts` (con PostgreSQL real) | Vitest + supertest | `E2E_EXPECT_DATABASE=true pnpm test:e2e`                                              |
| Contratos compartidos      | `packages/shared-types/src/**/*.test.ts`            | Vitest             | `pnpm --filter @vtp/shared-types test`                                                |
| Núcleo móvil               | `packages/mobile-core/src/**/*.test.ts`             | Vitest             | `pnpm --filter @vtp/mobile-core test`                                                 |
| Web                        | `apps/web/src/**/*.test.ts`                         | Vitest             | `pnpm --filter @vtp/web test`                                                         |
| Apps móviles               | `apps/*-mobile/src/**/*.test.ts`                    | Jest (jest-expo)   | `pnpm --filter @vtp/passenger-mobile test`                                            |
| Navegador (web)            | `apps/web/e2e/*.pw.ts`                              | Playwright         | `pnpm --filter @vtp/web test:browser` (con la API y la web en marcha)                 |
| Todo lo anterior salvo e2e | —                                                   | Turborepo          | `pnpm check` (lint + tipos + pruebas)                                                 |
| Bundles móviles            | —                                                   | `expo export`      | `pnpm turbo run export --filter=@vtp/passenger-mobile --filter=@vtp/transport-mobile` |

## Pruebas e2e de la API

Cada archivo levanta la aplicación NestJS completa contra la base de datos local:

```bash
pnpm infra:up
pnpm db:migrate
E2E_EXPECT_DATABASE=true pnpm test:e2e          # todas
cd apps/api && E2E_EXPECT_DATABASE=true pnpm exec vitest run --config ./vitest.config.e2e.ts test/settlements.e2e-spec.ts
```

- Sin `E2E_EXPECT_DATABASE=true` se saltan (para que `pnpm check` funcione sin Docker).
- Cada prueba crea sus propios usuarios, empresas y paradas con nombres aleatorios, así que pueden
  correr sobre una base con datos y en cualquier orden. No borres datos de otras pruebas ni cambies
  la política general sin volver a dejarla como estaba.
- Los envíos externos se reemplazan por dobles que capturan lo enviado: `OTP_SENDER` (códigos),
  `PUSH_SENDER` y `MAILER` (notificaciones). Ver `test/notifications.e2e-spec.ts`.
- `access.e2e-spec.ts` recorre todas las rutas: cada una debe ser pública, de staff, de empresa o
  estar en `test/support/signed-in-routes.ts` (datos propios). Al agregar una ruta que solo pide
  sesión, revisa que no toque datos ajenos y agrégala a esa lista. Los usuarios de las pruebas que
  administran o usan rutas de empresa inician sesión con `client: 'web'`.
- Las cuentas de pago de la plataforma son compartidas: solo `manual-payments.e2e-spec.ts` las
  cambia (y comprueba la lista exacta); otras pruebas que las necesiten van en ese archivo. Los
  barridos periódicos (`DocumentExpiryService.sweep()`, `IndependentPayoutsService.run()`) se
  llaman a mano, y los pagos semanales se prueban con `PAYOUT_PROVIDER=manual`.
- `periods.e2e-spec.ts` recorre todos los filtros de fechas, meses y páginas de las listas: una
  entrada inválida debe dar 400, nunca 500. Agrega ahí cada filtro nuevo.
- Para mover el tiempo (un apartado vencido, un viaje a 10 horas), las pruebas actualizan la fila
  con SQL (`departs_at = now() + interval '10 hours'`), nunca esperan.
- `NotificationsService.settled()` espera a que terminen los avisos en segundo plano;
  `TripRemindersService.sweep()` corre el barrido de recordatorios a mano.

| Archivo                             | Cubre                                                                   |
| ----------------------------------- | ----------------------------------------------------------------------- |
| `auth`, `rate-limit`                | Registro, contraseña, códigos, renovación, límites                      |
| `organizations`, `onboarding`       | Organizaciones, roles, invitaciones, revisión KYC con documentos        |
| `network`, `fleet`                  | Paradas, rutas, tarifas, horarios, búsqueda; mapas de puestos           |
| `bookings`, `payments`              | Apartados, puestos, pagos con el proveedor simulado, boletos y abordaje |
| `settlements`, `cancellations`      | Libro, comisión, políticas, pagos a empresas, reembolsos, cancelaciones |
| `dispatch`, `taxi`                  | Vehículos y conductores por salida; taxis de punta a punta              |
| `notifications`                     | Dispositivos, push y correo, recordatorios                              |
| `health`                            | Sondas de vida y disponibilidad                                         |
| `guests`, `suburban`, `zones`       | Compra como invitado; servicio por frecuencia; zonas y su cargo         |
| `moto-lines`, `on-demand`           | Mototaxis; taxis y motos por tramo, tasa de cancelación                 |
| `trip-packs`, `payees`              | Paquetes y abono; quién cobra, la línea o el conductor                  |
| `manual-payments`, `bcv-rates`      | Pagos manuales y pago de la deuda de un conductor; tasa del BCV         |
| `fiscal`, `reports`                 | Facturas y libros; reportes de ventas y ocupación                       |
| `whatsapp`, `taxi-whatsapp`         | El bot y los pedidos asistidos con su enlace de seguimiento             |
| `independents`, `nearby`            | Línea de independientes; conductores en línea, cercanía y llegada       |
| `document-expiry`, `driver-quality` | Vencimientos y renovación; calificación, aviso y suspensión             |
| `safety`, `independent-payouts`     | Compartir el viaje y Emergencia; comisión, deuda y pagos semanales      |
| `platform-roles`                    | Qué ruta abre cada rol de la plataforma                                 |
| `offline-boarding`                  | Validar boletos y trabajar sin señal                                    |
| `retention`, `support`              | Purga y borrado de datos; datos públicos de soporte                     |

## Pruebas en el navegador

**Batería automática (CI).** `apps/web/e2e/*.pw.ts` prueba en Chromium, en escritorio y en un
teléfono, la portada en dos idiomas, las cinco páginas legales (sin marcadores `{{…}}` sin
completar), las cabeceras de seguridad, el registro con contraseña, cerrar sesión y volver a
entrar, el seguimiento de un taxi pedido por WhatsApp, y el flujo de compra: `e2e/support/seed.ts` crea por la API una empresa aprobada con
una salida diaria y una reserva pagada (proveedor simulado), y las pruebas comprueban que la
búsqueda pública muestra la salida con su precio y puestos libres y que la empresa ve al
pasajero en su lista. El trabajo
«Web browser tests» de la CI levanta PostgreSQL, la API y la web y la ejecuta; si falla, sube el
informe de Playwright como artefacto. En local: `pnpm build`, arranca la API y la web, y
`pnpm --filter @vtp/web test:browser` (`WEB_BASE_URL` cambia la dirección). Agrega aquí los flujos
que no deben romperse.

**Guiones manuales.** Los flujos más largos de la web y de las apps (en su vista previa web) se
prueban con guiones de Playwright contra una compilación de producción antes de cada pull request
grande:

1. `pnpm build`, luego la API (`node dist/main.js` en `apps/api`), la web (`pnpm start` en
   `apps/web`) y, si hace falta, la app con `npx expo start --web` en `apps/passenger-mobile`.
2. Datos: un guion que llama a la API para crear usuarios, una empresa, una ruta y reservas.
3. Playwright ya está instalado en el entorno de desarrollo en la nube (`chromium.launch()`); en tu
   computadora, `npx playwright install chromium`.

La vista previa web de las apps guarda la sesión en memoria: navega dentro de la app en vez de
recargar la página.

## Qué probar al agregar algo

- Una regla de negocio nueva → un caso en la e2e del módulo, incluidos los rechazos (403, 404,
  409 con su `reason`).
- Cálculos de dinero, fechas o textos → pruebas unitarias puras (`ledger.spec.ts`,
  `money.spec.ts`, `settlements.test.ts`).
- Textos nuevos de una app → el compilador exige las tres traducciones; `messages.test.ts`
  comprueba que no queden vacías.
- Una variable de entorno nueva → un caso en `env.schema.spec.ts`.

## Prueba de carga

`pnpm load:test` (`infrastructure/scripts/load-test.mjs`) simula la hora pico contra una **copia local**
de la API: curiosos que buscan salidas y compradores que apartan puestos, y mide latencias y errores.
Solo corre contra tu máquina o una red privada. Cómo prepararla, leerla y registrar el resultado:
[Prueba de carga y ensayo de recuperación](../deployment/load-and-recovery.md). Su parte pura
(percentiles, clasificación, protección contra producción) se prueba con `pnpm test:scripts`.
