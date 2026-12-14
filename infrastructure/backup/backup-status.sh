#!/usr/bin/env bash
# Is the latest backup recent and sane? Run it from cron/monitoring on the VPS (exit code 0 = OK,
# 1 = problem, message on stderr), e.g. every morning after the backup:
#
#   VTP_BACKUP_DIR=/var/backups/vtp ./backup-status.sh
#
# Checks the newest daily database copy: younger than VTP_BACKUP_MAX_AGE_HOURS (default 26),
# its checksum matches, and it is not suspiciously smaller than the one before it
# (VTP_BACKUP_MIN_RATIO percent, default 50: a dump that shrinks by half is a failed dump).
set -euo pipefail

DIR=${VTP_BACKUP_DIR:-/var/backups/vtp}
MAX_AGE_HOURS=${VTP_BACKUP_MAX_AGE_HOURS:-26}
MIN_RATIO=${VTP_BACKUP_MIN_RATIO:-50}
fail() { echo "BACKUP PROBLEM: $*" >&2; exit 1; }

mapfile -t dumps < <(ls -1t "$DIR"/daily/vtp-db-*.dump.age 2>/dev/null || true)
[ "${#dumps[@]}" -gt 0 ] || fail "no database backup in $DIR/daily"
latest=${dumps[0]}

age_hours=$(($(date +%s) - $(stat -c %Y "$latest")))
age_hours=$((age_hours / 3600))
[ "$age_hours" -le "$MAX_AGE_HOURS" ] ||
  fail "the latest backup ($(basename "$latest")) is $age_hours h old (limit $MAX_AGE_HOURS h)"

size=$(stat -c %s "$latest")
[ "$size" -gt 0 ] || fail "$(basename "$latest") is empty"

if [ -f "$latest.sha256" ]; then
  (cd "$(dirname "$latest")" && sha256sum --status -c "$(basename "$latest").sha256") ||
    fail "checksum mismatch on $(basename "$latest")"
else
  fail "no checksum for $(basename "$latest")"
fi

if [ "${#dumps[@]}" -gt 1 ]; then
  previous=$(stat -c %s "${dumps[1]}")
  [ $((size * 100)) -ge $((previous * MIN_RATIO)) ] ||
    fail "$(basename "$latest") ($size bytes) is much smaller than the previous one ($previous bytes)"
fi

echo "Backup OK: $(basename "$latest"), $age_hours h old, $size bytes."
