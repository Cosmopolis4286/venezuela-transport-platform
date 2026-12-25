# Resistencia y resiliencia (producción en un VPS)

Qué aguanta la plataforma, qué pasa cuando algo falla y qué queda por decidir. Es una evaluación
**por lectura del código y de la configuración**; todavía **no hay mediciones de carga ni pruebas
en un servidor real** (ver [lo que falta medir](#lo-que-falta-medir)).

## En una frase

Un solo servidor es **un punto único de falla**: si el VPS cae, la plataforma cae. Dentro del
servidor, cada pieza se reinicia sola y los fallos de proveedores externos (correo, push, BCV,
WhatsApp) **no tumban** reservas ni pagos. La pérdida máxima de datos hoy es de **24 horas** (una
copia por noche) y recuperar un servidor perdido toma entre **2 horas y medio día**
([copias de seguridad](backups.md)).

## Si falla una pieza

| Falla                              | Qué ve la gente                                                                         | Cómo se recupera                                                                                                                                                             |
| ---------------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| El proceso de la API se cae        | Unos segundos de «Servicio en mantenimiento» (503 con `Retry-After`), luego normal      | Docker lo reinicia (`restart: unless-stopped`); Caddy reintenta la conexión hasta 8 s antes de responder 503                                                                 |
| La web (Next.js) se cae            | Igual que arriba, solo en la web; las apps móviles siguen                               | Igual                                                                                                                                                                        |
| PostgreSQL se reinicia             | La API responde 503 en `/health/ready`; las peticiones fallan rápido (3 s) y no cuelgan | El pool reconecta solo; no hace falta reiniciar la API. Un cierre ordenado tiene 60 s para terminar                                                                          |
| Una consulta se atasca             | Esa petición falla; las demás siguen                                                    | PostgreSQL la cancela a los 30 s (`DATABASE_STATEMENT_TIMEOUT_MS`); una transacción abierta e inactiva se cierra a los 60 s, así no se agotan las 10 conexiones del pool     |
| Se acaba la memoria de un servicio | Ese contenedor se reinicia, los demás no                                                | Cada servicio tiene límite de memoria y el _heap_ de Node queda por debajo, para que haga limpieza antes de que Docker lo mate                                               |
| Redis (opcional) cae               | Nada: los límites de peticiones pasan a contar en memoria de cada instancia             | Reconecta solo cuando vuelve. Antes de este cambio, cada petición habría dado 500                                                                                            |
| SMTP (correo) no responde          | La acción (reserva, pago) se completa; el correo no sale                                | Tiempos de espera de 10–20 s; se registra el error. Los avisos se envían **después** de la acción, nunca dentro de su transacción                                            |
| Expo, WhatsApp o Telegram caen     | Sin avisos push o del bot; todo lo demás igual                                          | Tiempo de espera de 10 s por envío                                                                                                                                           |
| PTAX (reales) no responde          | Se usa la última tasa guardada (hasta 5 días), luego la escrita a mano                  | Reintenta a los 15 min, prueba Frankfurter y avisa por correo si ambas fallan dos veces                                                                                      |
| El BCV no responde                 | Se usa la última tasa guardada                                                          | Reintenta a los 15 min, prueba la fuente de respaldo (`ve.dolarapi.com`), avisa por correo si ambas fallan dos veces y un administrador puede escribir la tasa a mano        |
| Vence el certificado HTTPS         | —                                                                                       | Caddy lo renueva solo; el volumen `caddy-data` guarda los certificados                                                                                                       |
| Un despliegue sale mal             | Segundos de 503, luego la versión anterior                                              | `deploy.sh` vuelve solo a las imágenes anteriores si la nueva no responde por HTTPS (las migraciones son compatibles hacia atrás). A mano: `rollback.sh previous`            |
| Se llena el disco                  | La base o los logs dejan de escribir                                                    | Logs rotados (5 × 20 MB por servicio) y `deploy.sh` exige 5 GB libres. **Vigilar el disco** (ver [monitoreo](monitoring.md)); los documentos KYC y la base crecen con el uso |
| El servidor entero cae             | Todo cae                                                                                | Sin recuperación automática: hay que restaurar la copia en otro VPS. Un monitor **externo** (no en el mismo servidor) es obligatorio para enterarse                          |

## Abuso y ataques

Cubierto: límite de peticiones por IP (120 por minuto en general, 10 por minuto en inicio de
sesión, registro y códigos), bloqueos por correo tras contraseñas erróneas, tope de invitados por
IP, cuerpo máximo de 1 MB en la web y 11 MB en la API, contenedores sin privilegios y con sistema
de archivos de solo lectura, base de datos en una red sin salida a internet y sin puertos
publicados. Ver la [auditoría de seguridad](security-review.md).

**No cubierto:** un ataque volumétrico (DDoS) llena el enlace del VPS antes de llegar a Caddy.
La defensa gratuita habitual es poner Cloudflare delante; implica cambiar `API_TRUST_PROXY_HOPS`
y `WEB_TRUST_PROXY_HOPS` a 2 y está **sin hacer** (decisión del dueño).

## Qué se cambió para esto

- **Compose de producción** (`infrastructure/docker/production/compose.yml`): dos redes (la de
  datos es interna, sin internet), contenedores propios con `read_only`, `cap_drop: ALL`,
  `no-new-privileges` e `init`; límites de memoria que suman unos 3 GB de 4; healthchecks de
  _readiness_ en la API y en Caddy; tiempos de cierre largos para la base de datos; PostgreSQL
  ajustado al tamaño del servidor y con registro de consultas lentas; Redis opcional (perfil
  `redis`).
- **Caddy**: mensaje de mantenimiento en español en vez de un error pelado, reintentos mientras un
  servicio se reinicia, tiempos de espera hacia los servicios, `/api/docs` cerrado.
- **API**: tiempo máximo por consulta, cierre de transacciones abandonadas, `keepAlive` en las
  conexiones, tiempos de espera de SMTP, _keep-alive_ de Node mayor que el de Caddy (evita 502
  esporádicos), Redis con degradación a memoria y reconexión sin límite.
- **Despliegue**: `init-env.sh` (genera todos los secretos), `deploy.sh` con comprobaciones
  previas, copia de seguridad antes de migrar y vuelta atrás automática, `rollback.sh`, y la API
  trae `check-env` para validar el entorno con la imagen nueva antes de tocar nada.
- **CI**: ahora levanta el Compose de producción de verdad (base, migración, API y web con sistema
  de solo lectura), comprueba que la web no alcanza la base de datos, valida el Caddyfile y
  revisa los scripts con `shellcheck`.

## Lo que falta medir

Nada de lo siguiente se ha hecho; hasta entonces no hay cifras de capacidad.

1. **Carga**: con `infrastructure/scripts/load-test.mjs` (Node, sin instalar nada; guía y registro en
   [carga y recuperación](load-and-recovery.md)) contra una copia con datos de prueba, simular la
   hora pico: búsquedas de salidas, reservas con asientos retenidos y pagos reportados. Mirar
   latencia p95, errores 5xx y uso de las 10 conexiones del pool (`DATABASE_POOL_MAX`); si el pool
   se satura antes que la CPU, subirlo (la base admite 60).
2. **Pruebas de fallo en el servidor real** (30 minutos, antes de abrir al público):
   - `docker compose kill api`: en menos de un minuto `https://<api>/api/v1/health/ready` vuelve a
     dar 200 y mientras tanto se ve el mensaje de mantenimiento.
   - `docker compose stop postgres`, esperar 1 minuto, `docker compose start postgres`: la API
     vuelve a 200 **sin reiniciarla**.
   - Desplegar una imagen que no arranca (por ejemplo con un `AUTH_SECRET` inválido): `deploy.sh`
     debe volver solo a la versión anterior.
   - `rollback.sh previous` y `restore-check.sh` ([ensayo de restauración](restore-drills.md)).
3. **Monitor externo** con aviso por correo o Telegram sobre `/api/v1/health/ready` y la web.

## Decisiones que quedan al dueño

| Tema                                    | Qué cambia                                                                                               | Costo                                                  |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Cloudflare delante (DDoS, caché)        | Absorbe ataques y reduce carga; hay que ajustar los saltos de proxy                                      | Plan gratuito                                          |
| Más de una instancia de la API          | Hace falta Redis (perfil `redis`) **y** almacenamiento compartido para los documentos (hoy solo `local`) | Código nuevo para almacenamiento compartido            |
| Réplica de PostgreSQL / archivar el WAL | Baja la pérdida de datos de 24 h a minutos y permite volver a un minuto exacto                           | Segundo servidor o almacenamiento externo; más trabajo |
| Entorno de pruebas (_staging_)          | Probar migraciones y despliegues sin riesgo                                                              | Un segundo VPS pequeño                                 |
