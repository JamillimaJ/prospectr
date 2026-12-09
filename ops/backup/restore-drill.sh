#!/usr/bin/env bash
# Disaster-recovery drill: back up the live database, restore the backup into a
# scratch database, verify it, time the whole thing, and drop the scratch database.
#
#   PGHOST=... PGPORT=... PGUSER=... PGPASSWORD=... PGDATABASE=prospectr \
#   EVIDENCE_DIR=... ops/backup/restore-drill.sh
#
# The live database is only read (pg_dump). The scratch database is named
# prospectr_drill_<timestamp>, and nothing without that prefix is ever dropped.
# The backup taken for the drill goes to a temporary directory and is removed,
# unless DRILL_KEEP_BACKUP_DIR names a directory to keep it in.
#
# Encryption settings (BACKUP_AGE_RECIPIENT with BACKUP_AGE_IDENTITY, or
# BACKUP_GPG_RECIPIENT) are honoured, so the drill exercises the same path as production.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
: "${PGDATABASE:?set PGDATABASE to the live database (plus PGHOST, PGPORT, PGUSER, PGPASSWORD)}"
LIVE_DB="$PGDATABASE"
MAINTENANCE_DB="${DRILL_MAINTENANCE_DB:-postgres}"
SCRATCH="prospectr_drill_$(date -u +%Y%m%d_%H%M%S)"

log() { printf '%s  %s\n' "$(date -u +%H:%M:%S)" "$*"; }

if [ -n "${DRILL_KEEP_BACKUP_DIR:-}" ]; then
  DRILL_DIR="$DRILL_KEEP_BACKUP_DIR"; keep=1
else
  DRILL_DIR="$(mktemp -d)"; keep=0
fi

cleanup() {
  status=$?
  # Drop the scratch database, and only a database carrying the drill prefix.
  case "$SCRATCH" in
    prospectr_drill_*)
      if [ "$(PGDATABASE="$MAINTENANCE_DB" psql -X -q -At -c "SELECT count(*) FROM pg_database WHERE datname = '$SCRATCH'" 2>/dev/null)" = 1 ]; then
        PGDATABASE="$MAINTENANCE_DB" psql -X -q -c "DROP DATABASE \"$SCRATCH\"" && log "dropped scratch database $SCRATCH"
      fi ;;
  esac
  [ "$keep" = 1 ] || rm -rf "$DRILL_DIR"
  exit "$status"
}
trap cleanup EXIT

log "=== DR drill: live database '$LIVE_DB' -> scratch database '$SCRATCH'"
t0=$(date +%s.%N)

log "--- backup"
BACKUP_DIR="$DRILL_DIR" BACKUP_RETENTION_DAYS=0 "$HERE/backup.sh"
SET_DIR="$(cat "$DRILL_DIR/LATEST")"
t1=$(date +%s.%N)

log "--- restore and verify"
PGDATABASE="$MAINTENANCE_DB" "$HERE/restore.sh" "$SET_DIR" "$SCRATCH"
t2=$(date +%s.%N)

echo
printf '  backup set size            %s\n' "$(du -sh "$SET_DIR" | cut -f1)"
printf '  backup time                %.2f s\n' "$(echo "$t1 - $t0" | bc)"
printf '  restore and verify time    %.2f s   (the measured recovery time for the data)\n' "$(echo "$t2 - $t1" | bc)"
printf '  whole drill                %.2f s\n' "$(echo "$t2 - $t0" | bc)"
echo
log "=== DR drill PASSED"
