#!/usr/bin/env bash
# Deploys the images named in compose.env: checks everything it can BEFORE touching the running
# system, takes a backup, migrates, updates, verifies over HTTPS and, if the new version does not
# come up healthy, puts the previous images back by itself.
#
#   sudo bash infrastructure/docker/production/deploy.sh
#
# Knobs (all optional): VTP_SKIP_BACKUP=1, VTP_SKIP_DNS_CHECK=1, VTP_AUTO_ROLLBACK=0,
# VTP_BACKUP_CMD (default /usr/local/bin/vtp-backup), VTP_STATE_DIR (default /var/lib/vtp).
set -Eeuo pipefail

# shellcheck source=lib.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib.sh"
load_compose_env

BACKUP_CMD="${VTP_BACKUP_CMD:-/usr/local/bin/vtp-backup}"
AUTO_ROLLBACK="${VTP_AUTO_ROLLBACK:-1}"
warnings=0
warn() {
  echo "AVISO: $*" >&2
  warnings=$((warnings + 1))
}

echo "==> Comprobaciones previas (no se toca nada todavía)"
command -v docker >/dev/null || die "Docker no está instalado."
docker compose version >/dev/null 2>&1 || die "Falta el plugin Docker Compose v2."
command -v curl >/dev/null || die "Falta curl."
docker info >/dev/null 2>&1 || die "No se puede hablar con el demonio de Docker (¿sudo?)."

for f in "$COMPOSE_ENV_FILE" /etc/vtp/postgres.env /etc/vtp/migrate.env /etc/vtp/api.env; do
  [[ -f "$f" ]] || die "Falta $f (init-env.sh lo crea)."
  mode="$(stat -c '%a' "$f")"
  [[ "$mode" == "600" || "$mode" == "400" ]] || die "$f debe ser chmod 600 (ahora $mode)."
done
if grep -qE '^[^#]*REPLACE_' "$COMPOSE_ENV_FILE" /etc/vtp/postgres.env /etc/vtp/migrate.env; then
  die "Quedan valores REPLACE_… sin completar en $COMPOSE_ENV_FILE, postgres.env o migrate.env."
fi
owner_password="$(grep -E '^POSTGRES_PASSWORD=' /etc/vtp/postgres.env | cut -d= -f2-)"
[[ "$owner_password" == "$(grep -E '^DATABASE_PASSWORD=' /etc/vtp/migrate.env | cut -d= -f2-)" ]] ||
  die "La contraseña del dueño difiere entre postgres.env y migrate.env."
app_password="$(grep -E '^VTP_APP_DB_PASSWORD=' /etc/vtp/postgres.env | cut -d= -f2-)"
[[ "$app_password" == "$(grep -E '^DATABASE_PASSWORD=' /etc/vtp/api.env | cut -d= -f2-)" ]] ||
  die "La contraseña de la app difiere entre postgres.env y api.env."
[[ "$app_password" != "$owner_password" ]] || die "La app y el dueño no pueden compartir contraseña."

free_gb="$(df -BG --output=avail /var/lib/docker 2>/dev/null | tail -n1 | tr -dc '0-9' || echo 0)"
[[ "${free_gb:-0}" -ge 5 ]] || die "Menos de 5 GB libres en /var/lib/docker (hay ${free_gb:-0} GB)."
mem_mb="$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)"
[[ "$mem_mb" -ge 3500 ]] || warn "El servidor tiene ${mem_mb} MB de RAM; los límites del Compose suponen 4 GB."

if [[ "${VTP_SKIP_DNS_CHECK:-0}" != 1 ]]; then
  for domain in "$VTP_WEB_DOMAIN" "$VTP_API_DOMAIN"; do
    getent hosts "$domain" >/dev/null || die "$domain no resuelve en el DNS: Caddy no podrá obtener su certificado."
  done
fi
if [[ -z "$(running_image caddy)" ]] && command -v ss >/dev/null; then
  if [[ -n "$(ss -ltnH '( sport = :80 or sport = :443 )')" ]]; then
    die "El puerto 80 o 443 ya está ocupado por otro programa."
  fi
fi

echo "==> Validando configuración de producción"
compose --profile migrate config --quiet

echo "==> Descargando imágenes (el sistema sigue funcionando)"
compose pull

echo "==> Validando el entorno de la API con la imagen nueva"
compose run --rm --no-deps -T api node dist/cli/check-env.js

previous_api="$(running_image api)"
previous_web="$(running_image web)"

if [[ "${VTP_SKIP_BACKUP:-0}" != 1 && -n "$previous_api" ]]; then
  # Only when something is already running: the first deploy has no data to protect.
  [[ -x "$BACKUP_CMD" ]] || die "No existe $BACKUP_CMD: instala las copias de seguridad (docs/deployment/backups.md) o usa VTP_SKIP_BACKUP=1 a sabiendas."
  echo "==> Copia de seguridad antes de migrar"
  "$BACKUP_CMD"
fi

echo "==> Ejecutando migraciones con el usuario propietario"
compose --profile migrate run --rm migrate

rollback() {
  echo "" >&2
  echo "==> El despliegue falló." >&2
  compose ps >&2 || true
  compose logs --no-color --tail 40 api web >&2 || true
  if [[ "$AUTO_ROLLBACK" == 1 && -n "$previous_api" && -n "$previous_web" ]]; then
    echo "==> Volviendo a la versión anterior: $previous_api / $previous_web" >&2
    # Migrations are backward compatible (expand → deploy → contract), so the old code runs on the new schema.
    VTP_API_IMAGE="$previous_api" VTP_WEB_IMAGE="$previous_web" \
      compose up -d --remove-orphans --wait --wait-timeout 180 postgres api web caddy || true
    VTP_API_IMAGE="$previous_api" VTP_WEB_IMAGE="$previous_web" check_public_endpoints &&
      echo "Versión anterior restaurada. Revisa los logs de arriba antes de reintentar." >&2 ||
      echo "La versión anterior tampoco responde: revisa 'docker compose ps' y los logs." >&2
  else
    echo "No hay versión anterior que restaurar (o VTP_AUTO_ROLLBACK=0). Revisa los logs de arriba." >&2
  fi
  exit 1
}
trap rollback ERR

echo "==> Actualizando servicios"
compose up -d --remove-orphans --wait --wait-timeout 180 postgres api web caddy

echo "==> Comprobando endpoints HTTPS"
check_public_endpoints
trap - ERR

if [[ -n "$previous_api" ]]; then
  mkdir -p "$STATE_DIR"
  umask 077
  printf 'VTP_API_IMAGE=%s\nVTP_WEB_IMAGE=%s\n' "$previous_api" "$previous_web" >"$PREVIOUS_FILE"
fi

echo "Despliegue completado. Imágenes: $VTP_API_IMAGE / $VTP_WEB_IMAGE"
[[ "$warnings" -eq 0 ]] || echo "($warnings avisos arriba)"
echo "Para volver atrás: sudo bash $ROOT_DIR/rollback.sh previous"
