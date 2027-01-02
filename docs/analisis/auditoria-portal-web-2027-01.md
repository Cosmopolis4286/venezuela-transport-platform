# Auditoría del portal web antes del lanzamiento (2027-01-02)

Revisión de `apps/web` (sitio público, inicio de sesión, portal y administración) sobre la
**compilación de producción** (`next build` + `next start`), contra la API de demostración. Lo
que se corrigió está en ADR-404; lo demás queda aquí con su prioridad.

## Cómo se revisó

- `next build`, `tsc`, ESLint y las 263 pruebas de la web: sin errores.
- `pnpm audit --prod`: sin avisos en la web ni en la API; los 25 que quedan son de `expo`/`@expo/cli`
  (herramienta de compilación de la app de pasajeros, no viaja en el servidor).
- Cabeceras, cookies, redirecciones y `proxy.ts` leídos; 14 páginas públicas y de acceso recorridas con
  Chromium en móvil (390 px) y escritorio: desbordes, imágenes sin texto alternativo, botones, enlaces y
  campos sin nombre, `id` repetidos, títulos `h1`, errores de consola y tamaño de los objetivos táctiles.
- **No se hizo**: Lighthouse ni pruebas de contraste (no hay herramienta aquí), pruebas con lector de
  pantalla, carga real, las pruebas de navegador de Playwright en local (las corre el CI), ni probar con
  el dominio, el correo y el captcha reales (no existen todavía).

## Bloqueantes: sin esto no se abre al público

| #   | Qué                                                                                                                                                                                                                                                                                       | Quién   | Cómo                                                                                                                        |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------- |
| B1  | **Textos legales con marcadores** (`docs/legal/empresa.json`: razón social, RIF, domicilio, registro mercantil, correos, teléfono, tribunales, responsable de datos, hospedaje) y `revisado_por_abogado: false`                                                                           | Dueño   | Completar `empresa.json`, que un abogado venezolano revise los documentos, `pnpm --filter @vtp/web legal:build` y desplegar |
| B2  | **Dominio y HTTPS** (`VTP_WEB_DOMAIN`, `VTP_API_DOMAIN`, DNS, Caddy) y la variable de Actions `VTP_API_DOMAIN`: sin ella no se publican las imágenes                                                                                                                                      | Dueño   | [Guía de lanzamiento](../deployment/launch-guide.md), pasos 1 a 3                                                           |
| B3  | **Correo real** (SMTP, SPF, DKIM): sin él nadie recibe el código de acceso ni los avisos                                                                                                                                                                                                  | Dueño   | Guía de lanzamiento, paso 4                                                                                                 |
| B4  | **Contenido del sitio** en `/admin`: correo y teléfono de contacto, ciudades, paradas, rutas, cuentas de cobro. Antes la web mostraba un correo y un teléfono inventados si no se llenaban (corregido: ahora no muestra nada)                                                             | Dueño   | Guía de lanzamiento, paso 6                                                                                                 |
| B5  | **Captcha** (Turnstile): `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (variable de Actions `VTP_TURNSTILE_SITE_KEY`; desde ADR-406 la imagen publicada la recibe, antes no) y `TURNSTILE_SECRET_KEY` en la API, o el inicio de sesión queda sin protección contra intentos masivos tras varios fallos | Técnico | Cuenta gratuita de Cloudflare; la clave pública es un argumento de compilación de la imagen web                             |
| B6  | **Copias de seguridad y restauración de prueba** antes de abrir                                                                                                                                                                                                                           | Técnico | Guía de lanzamiento, paso 5                                                                                                 |

## Importantes: corregir en las primeras semanas

| #   | Qué                                                                                                                                   | Detalle y recomendación                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I1  | ~~Fotos de ciudades enlazadas desde `images.pexels.com`~~ **Resuelto (ADR-405)**: las 10 fotos están en `public/fotos`                | Cada visita ya no entrega su IP a un tercero ni depende de Pexels. La administración aún puede poner su propia dirección por ciudad                                                                                                                                                                                                                                                                                                                                                                                       |
| I2  | **Mapas en `tile.openstreetmap.org`**: la política de uso de OpenStreetMap no admite tráfico fuerte. **Ya es configurable (ADR-406)** | Para el piloto sirve tal cual. Con volumen, contratar teselas (MapTiler, Stadia…) y crear las variables de Actions `VTP_MAP_TILE_URL` y `VTP_MAP_TILE_CREDIT`; no hace falta tocar código                                                                                                                                                                                                                                                                                                                                 |
| I3  | **La política de privacidad no menciona a Cloudflare (captcha) ni OpenStreetMap**, que reciben datos del visitante                    | Pedirle al abogado que los incluya (B1)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| I4  | **CSP sin `script-src`**: solo impide el _clickjacking_ y el envío de formularios a otros sitios                                      | Una CSP completa con _nonces_ obliga a renderizar todo dinámicamente (ya anotado en la [revisión de seguridad](../deployment/security-review.md)). Aceptable para el piloto; revisar antes de mover dinero en volumen                                                                                                                                                                                                                                                                                                     |
| I5  | **Segundo factor para `admin` y `finance`** (ya hay un interruptor para exigirlo, ADR-369, apagado en el piloto)                      | Encenderlo en cuanto esas cuentas lo hayan activado                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| I6  | ~~Las páginas públicas se sirven con `Cache-Control: no-store`~~ **Medido y resuelto en lo que importa (ADR-407)**                    | Las páginas ya son un armazón estático (_Partial Prerender_) con huecos dinámicos; la respuesta lleva `no-store` porque esos huecos leen la sesión, y el servidor responde el primer byte en ~15 ms en local. Cachear el HTML en una CDN no es viable sin separar la sesión de cada página (el menú cambia con ella) y ganaría poco. Lo que sí pesaba: las fotos se revalidaban en cada visita (`max-age=0`); ahora se guardan un día. Los archivos de `/_next/static` ya eran inmutables y Caddy ya comprime (zstd/gzip) |
| I7  | **Límites de peticiones en memoria** (ya anotado) y `API_TRUST_PROXY_HOPS=1`                                                          | Con una sola instancia de la API está bien; para varias, Redis                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| I8  | **Pentest profesional** antes de mover volúmenes grandes de dinero (ya anotado)                                                       | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

## Corregido en esta revisión (ADR-404)

- `robots.txt` y `sitemap.xml` no existían (404). Ahora: robots bloquea `/admin`, `/portal`, `/login`,
  `/register`, reservas y seguimiento de taxis; el sitemap lista las páginas públicas en los tres
  idiomas con sus traducciones (`hreflang`). Usan `PUBLIC_WEB_URL`, que Compose ya pone desde `VTP_WEB_DOMAIN`.
- El `hreflang` de todas las páginas apuntaba a la portada (`/es`, `/en`, `/pt-br`), también en «Rutas» o
  «Destinos»: se quitó de las páginas (un `hreflang` equivocado es peor que ninguno) y quedó bien en el sitemap.
- Sin vista previa al compartir un enlace (WhatsApp, Facebook): ahora hay `og:title`, `og:description`,
  `og:locale` (`es_VE`, `en_US`, `pt_BR`), tarjeta de Twitter e imagen 1200×630 en cada idioma; los enlaces son
  absolutos gracias a `metadataBase`.
- La página 404 era la de Next.js, en inglés y sin marca. Ahora hay una en el idioma de la página (`/es/...`) y
  una trilingüe para direcciones que no existen en absoluto (`globalNotFound`, experimental en Next.js 16).
- «Buscar viajes» (sin origen y destino), «Iniciar sesión» y «Crear cuenta» no tenían `h1`.
- Los enlaces del pie de página medían 17 px de alto (mínimo recomendado de WCAG 2.2: 24 px): ahora 25 px.
- El pie y la sección de ayuda de la portada inventaban el correo `soporte@venruta.com` y el teléfono
  `+58 212-555-0100` cuando la administración no los había llenado (B4): ya no muestran nada.

## Revisado y correcto

- Cookies de sesión `httpOnly`, `Secure`, `SameSite=Lax` con prefijo `__Host-`; la del buscador de reservas `SameSite=Strict`.
- `?next=` del inicio de sesión rechaza direcciones absolutas, `//` y `/\`; rutas privadas redirigen a `/login` (307).
- Cabeceras: CSP (`frame-ancestors 'none'`…), `X-Frame-Options`, `nosniff`, `Referrer-Policy`, HSTS y
  `Permissions-Policy` en Caddy; `X-Powered-By` apagado; la búsqueda de reservas sin caché y sin _referrer_.
- `noindex` en `/admin`, `/portal`, búsqueda de reserva, taxis compartidos y reservas.
- Service worker mínimo: solo guarda archivos estáticos y los boletos que la persona eligió guardar.
- Imagen de Docker en varias etapas, sin root, con `HEALTHCHECK`; Compose de solo lectura con límites de memoria.
- Sin desbordes horizontales, imágenes sin texto alternativo, botones o enlaces sin nombre, campos sin etiqueta ni
  `id` repetidos en las 14 páginas y los dos tamaños de pantalla.
- Variables `NEXT_PUBLIC_*`: solo la dirección de la API y la clave pública del captcha.

## Antes de abrir: lista corta

1. B1 a B6 hechos y comprobados.
2. `curl -sI https://<web>/es` muestra las cabeceras; `https://<web>/robots.txt` y `/sitemap.xml` responden con el dominio real.
3. Compartir `https://<web>/es` por WhatsApp y ver la tarjeta con imagen.
4. Registrarse con un correo real, recibir el código y cerrar sesión; repetir con una contraseña mala 5 veces y ver el captcha.
5. Una búsqueda, una reserva y un pago de prueba de punta a punta desde un teléfono (datos de ejemplo, no reales).
6. Mirar `/admin/fiscal` y `/admin/settlements` sin campos pendientes.
7. Un monitor externo contra `/api/v1/health/ready` ([monitoreo](../deployment/monitoring.md)).
