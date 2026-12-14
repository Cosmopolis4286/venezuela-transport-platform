#!/usr/bin/env bash
# Restores the production database (and KYC files) from an encrypted backup. This REPLACES the
# data in the target database: it asks for confirmation, takes a safety dump of what is there
# first, and checks the result before bringing the API back.
#
# Run it from a machine that holds the age PRIVATE key and can reach the stack; to restore on
# the server through SSH, point VTP_COMPOSE at it (the key never has to be copied there):
#
#   VTP_COMPOSE='ssh deploy@vps docker compose -f /opt/vtp/compose.yml --env-file /etc/vtp/compose.env' \
#     ./restore.sh vtp-db-20261108T030000Z.dump.age ~/vtp-backup-key.txt [vtp-uploads-....tar.age]
#
# Rehearse it first with restore-check.sh (throwaway container). Procedure and drill log:
# docs/deployment/backups.md and docs/deployment/restore-drills.md.
set -euo pipefail
umask 077

usage='Usage: restore.sh <db.dump.age> <age-identity-file> [uploads.tar.age]'
BACKUP=${1:?$usage}
IDENTITY=${2:?$usage}
UPLOADS=${3:-}
COMPOSE=${VTP_COMPOSE:-docker compose -f /opt/vtp/compose.yml --env-file /etc/vtp/compose.env}
SAFETY_DIR=${VTP_RESTORE_SAFETY_DIR:-$HOME}
APP_SERVICES=${VTP_RESTORE_APP_SERVICES:-api web}

[ -r "$BACKUP" ] || { echo "Cannot read $BACKUP" >&2; exit 1; }
if [ -f "$BACKUP.sha256" ]; then
  (cd "$(dirname "$BACKUP")" && sha256sum --status -c "$(basename "$BACKUP").sha256") ||
    { echo "Checksum mismatch: $BACKUP is corrupted." >&2; exit 1; }
fi
# A wrong key fails here, before anything is stopped.
magic=$(age -d -i "$IDENTITY" "$BACKUP" 2>/dev/null | head -c 5 || true)
[ "$magic" = PGDMP ] ||
  { echo 'Cannot decrypt the backup with that key (or it is not a pg_dump).' >&2; exit 1; }

echo "About to REPLACE the database with $(basename "$BACKUP")."
echo "Services stopped meanwhile: $APP_SERVICES."
read -r -p 'Type RESTORE to continue: ' answer
[ "$answer" = RESTORE ] || { echo 'Cancelled.'; exit 1; }

safety="$SAFETY_DIR/vtp-before-restore-$(date -u +%Y%m%dT%H%M%SZ).dump"
echo "Safety copy of the current database: $safety"
# shellcheck disable=SC2016 # expanded inside the container
$COMPOSE exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' >"$safety"

# shellcheck disable=SC2086 # APP_SERVICES is a list of names
$COMPOSE stop $APP_SERVICES
restarted=0
restart() {
  [ "$restarted" = 1 ] && return
  restarted=1
  # shellcheck disable=SC2086
  $COMPOSE start $APP_SERVICES
}
trap restart EXIT

# shellcheck disable=SC2016
age -d -i "$IDENTITY" "$BACKUP" |
  $COMPOSE exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner --exit-on-error'

# shellcheck disable=SC2016
migrations=$($COMPOSE exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "select count(*) from drizzle.__drizzle_migrations"')
[ "${migrations//[[:space:]]/}" -gt 0 ] || {
  echo "The restored database has no migrations. The previous data is in $safety." >&2
  exit 1
}

if [ -n "$UPLOADS" ]; then
  age -d -i "$IDENTITY" "$UPLOADS" | $COMPOSE exec -T api tar -C /app/var/uploads -xf -
  echo 'KYC files restored.'
fi

restart
echo "Restore OK ($migrations migrations). Check /api/v1/health/ready. Safety copy kept at $safety (delete it when you no longer need it)."
