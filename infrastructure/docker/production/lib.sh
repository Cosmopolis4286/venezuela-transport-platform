# Shared by deploy.sh and rollback.sh (sourced, not executed).
# shellcheck shell=bash
# shellcheck disable=SC2034 # variables are used by the scripts that source this file

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_FILE="${VTP_COMPOSE_FILE:-$ROOT_DIR/compose.yml}"
COMPOSE_ENV_FILE="${VTP_COMPOSE_ENV_FILE:-/etc/vtp/compose.env}"
# Where deploy.sh remembers which images were running before the last deploy.
STATE_DIR="${VTP_STATE_DIR:-/var/lib/vtp}"
PREVIOUS_FILE="$STATE_DIR/previous-images.env"

die() {
  echo "ERROR: $*" >&2
  exit 1
}

load_compose_env() {
  [[ -f "$COMPOSE_FILE" ]] || die "No existe el Compose de producción: $COMPOSE_FILE"
  [[ -f "$COMPOSE_ENV_FILE" ]] || die "No existe $COMPOSE_ENV_FILE (créalo con init-env.sh)"
  # The env file is root-owned and chmod 600 on the production host.
  set -a
  # shellcheck disable=SC1090
  source "$COMPOSE_ENV_FILE"
  set +a
  : "${VTP_WEB_DOMAIN:?Define VTP_WEB_DOMAIN en $COMPOSE_ENV_FILE}"
  : "${VTP_API_DOMAIN:?Define VTP_API_DOMAIN en $COMPOSE_ENV_FILE}"
  : "${VTP_API_IMAGE:?Define VTP_API_IMAGE en $COMPOSE_ENV_FILE}"
  : "${VTP_WEB_IMAGE:?Define VTP_WEB_IMAGE en $COMPOSE_ENV_FILE}"
}

compose() {
  docker compose --env-file "$COMPOSE_ENV_FILE" -f "$COMPOSE_FILE" "$@"
}

# The image a service is running right now ("" when it is not running).
running_image() {
  local id
  id="$(compose ps -q "$1" 2>/dev/null | head -n1 || true)"
  [[ -n "$id" ]] || return 0
  docker inspect --format '{{.Config.Image}}' "$id" 2>/dev/null || true
}

wait_for_url() {
  local url="$1" description="$2"
  for _ in $(seq 1 30); do
    if curl --fail --silent --show-error --max-time 10 "$url" >/dev/null 2>&1; then
      echo "OK: $description"
      return 0
    fi
    sleep 5
  done
  echo "No respondió $description: $url" >&2
  return 1
}

# Both public endpoints must answer over HTTPS (this also proves the certificate works).
check_public_endpoints() {
  wait_for_url "https://$VTP_API_DOMAIN/api/v1/health/ready" "API (y base de datos)" &&
    wait_for_url "https://$VTP_WEB_DOMAIN/es" "web"
}
