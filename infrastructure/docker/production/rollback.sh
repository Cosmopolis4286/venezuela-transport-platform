#!/usr/bin/env bash
# Puts an earlier version back WITHOUT running migrations (they are backward compatible, so the
# old code works on the newer schema; restoring a backup is the last resort, not this script).
#
#   sudo bash rollback.sh previous          # the images running before the last deploy
#   sudo bash rollback.sh <git-sha>         # a specific published version (40 hex characters)
set -Eeuo pipefail

# shellcheck source=lib.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib.sh"
load_compose_env

target="${1:-}"
[[ -n "$target" ]] || die "Uso: rollback.sh previous | <git-sha>"

if [[ "$target" == previous ]]; then
  [[ -f "$PREVIOUS_FILE" ]] || die "No hay una versión anterior guardada ($PREVIOUS_FILE)."
  set -a
  # shellcheck disable=SC1090
  source "$PREVIOUS_FILE"
  set +a
else
  [[ "$target" =~ ^[0-9a-f]{40}$ ]] || die "El SHA debe tener 40 caracteres hexadecimales."
  VTP_API_IMAGE="${VTP_API_IMAGE%:*}:$target"
  VTP_WEB_IMAGE="${VTP_WEB_IMAGE%:*}:$target"
  export VTP_API_IMAGE VTP_WEB_IMAGE
fi

echo "==> Volviendo a $VTP_API_IMAGE / $VTP_WEB_IMAGE"
compose pull api web
compose up -d --remove-orphans --wait --wait-timeout 180 postgres api web caddy
check_public_endpoints
echo "Listo. Para que compose.env quede igual, cambia VTP_API_IMAGE y VTP_WEB_IMAGE a esas etiquetas."
