# Operación de producción

Estos archivos son para un VPS Linux y **no** sustituyen el Compose local de la raíz.

## Archivos

- `compose.yml`: Caddy, Next.js, NestJS, PostgreSQL/PostGIS, migración separada y Redis opcional
  (perfil `redis`). Contenedores sin privilegios y de solo lectura, red de datos sin internet,
  límites de memoria, healthchecks.
- `api.Dockerfile` y `web.Dockerfile`: imágenes multi-stage, proceso sin root.
- `Caddyfile`: HTTPS automático, proxy con reintentos, mensaje de mantenimiento, cabeceras de
  seguridad y límite de carga (11 MB en la API, para los documentos KYC).
- `init-env.sh`: crea los cuatro archivos de entorno con **todos los secretos generados al azar**.
- `deploy.sh`: comprobaciones previas, copia de seguridad, migración, actualización, verificación
  por HTTPS y vuelta atrás automática si falla.
- `rollback.sh`: vuelve a la versión anterior (o a un SHA) sin migrar.
- `lib.sh`: funciones compartidas por los dos scripts.
- `postgres/init-app-role.sh`: crea el rol de runtime con privilegios DML limitados y privilegios
  por defecto para tablas futuras.
- `env.example`: referencia de todas las variables.
- Copias de seguridad: `infrastructure/backup/` (ver [copias de seguridad](../../../docs/deployment/backups.md)).

## Primer despliegue: solo hay que poner credenciales de terceros

1. Instala Docker Engine + Compose v2, `curl` y `age`. Abre solo SSH, TCP 80 y TCP 443, y apunta
   los DNS de los dos dominios (A/AAAA) al servidor.
2. Genera los archivos de entorno (los secretos del servidor se crean al azar y no se imprimen;
   no sobrescribe archivos que ya existen):

   ```bash
   sudo bash infrastructure/docker/production/init-env.sh \
     --web-domain app.tudominio.com --api-domain api.tudominio.com \
     --acme-email tu@correo.com --owner tu-usuario-github --sha <sha-completo-del-commit>
   ```

3. Completa en `/etc/vtp/api.env` solo los bloques `TO FILL IN` de los canales que quieras
   encender (SMTP, Expo, WhatsApp, Telegram): son credenciales que solo esos proveedores emiten.
   Todo lo demás ya está listo.
4. `sudo bash infrastructure/docker/production/deploy.sh`.

`deploy.sh` no toca nada hasta que pasan las comprobaciones: permisos de los archivos,
contraseñas coherentes entre archivos, espacio y memoria, DNS, puertos, validación del entorno de
la API con la imagen nueva (`check-env`: errores detienen el despliegue, los avisos solo informan)
y, si ya hay datos, una copia de seguridad.

**Importante:** `postgres/init-app-role.sh` solo se ejecuta cuando PostgreSQL inicializa un volumen
vacío. En una base ya existente, crea el rol y sus grants manualmente antes de cambiar la API a
`vtp_app`.

## Publicar imágenes

El workflow `.github/workflows/publish-images.yml` publica imágenes inmutables en GHCR (gratis
para repositorios públicos) solo después de que el workflow **CI** de `main` termina
correctamente. Usa el SHA completo del commit como etiqueta. Mientras no exista la variable de
Actions `VTP_API_DOMAIN` (hostname de la API, sin protocolo ni ruta; Settings → Secrets and
variables → Actions → Variables) el trabajo se omite: la imagen web lleva esa URL dentro.

Para actualizar, cambia `VTP_API_IMAGE` y `VTP_WEB_IMAGE` en `/etc/vtp/compose.env` al mismo SHA y
vuelve a correr `deploy.sh`.

## Volver atrás

```bash
sudo bash infrastructure/docker/production/rollback.sh previous   # lo que corría antes del último despliegue
sudo bash infrastructure/docker/production/rollback.sh <sha>      # una versión publicada concreta
```

No ejecuta migraciones: son compatibles hacia atrás (expandir → desplegar → contraer), así que el
código anterior funciona con el esquema nuevo. Restaurar una copia es el último recurso.

## Copias de seguridad y restauración

Ver [docs/deployment/backups.md](../../../docs/deployment/backups.md): `infrastructure/backup/backup.sh`
cada noche (base de datos y documentos KYC cifrados con age, retención 7/4/6, copia opcional a otro
proveedor) y `restore-check.sh` para ensayar la restauración cada mes. Las copias usan el rol
propietario (`POSTGRES_USER`). `deploy.sh` espera encontrar `/usr/local/bin/vtp-backup`.

## Resistencia

Qué pasa si falla cada pieza, límites y pruebas de fallo para hacer antes de abrir:
[docs/deployment/resilience.md](../../../docs/deployment/resilience.md).

## Limitaciones antes de abrir al público

- No existe integración de pagos automáticos: `PAYMENT_PROVIDER=manual` requiere cuentas
  verificadas y revisión humana. Nunca habilites el proveedor simulado en producción.
- Mantén una sola instancia de API: más de una necesita Redis **y** almacenamiento compartido para
  los documentos (hoy solo `local`).
- Configura SMTP y EAS antes de activar OTP por email y push.
- Prueba restauración y acceso a documentos KYC antes de almacenar datos reales.
- Un monitor externo (fuera del servidor) sobre `/api/v1/health/ready` y la web.
