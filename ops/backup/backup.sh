#!/usr/bin/env bash
# Back up Prospectr: the database and the evidence directory, as one timestamped set.
#
#   PGHOST=... PGPORT=... PGUSER=... PGPASSWORD=... PGDATABASE=prospectr \
#   BACKUP_DIR=/var/backups/prospectr EVIDENCE_DIR=/srv/prospectr/evidence \
#   ops/backup/backup.sh
#
# The connection is the standard libpq environment (PGHOST, PGPORT, PGUSER, PGDATABASE,
# and PGPASSWORD or a PGPASSFILE), so no credential appears in this file or on a
# command line. The role must see every row: a superuser or a role with BYPASSRLS.
# This script only ever reads the database.
#
# Settings:
#   BACKUP_DIR              required. One sub-directory per backup is created inside it.
#   EVIDENCE_DIR            the evidence directory to archive. Unset means database only.
#   BACKUP_AGE_RECIPIENT    encrypt with age to this recipient (age1... or an SSH public key).
#   BACKUP_GPG_RECIPIENT    or encrypt with gpg to this key id or email. age wins if both are set.
#   BACKUP_RETENTION_DAYS   prune complete backups older than this (default 14, 0 disables).
#   BACKUP_RETENTION_MIN    but always keep at least this many (default 3).
#
# A backup set:
#   db.dump[.age|.gpg]           pg_dump custom format
#   evidence.tar.gz[.age|.gpg]   the evidence directory, when EVIDENCE_DIR is set
#   table-counts.tsv             rows per table, read in the same snapshot as the dump
#   audit-heads.tsv              per tenant: audit log entries and the head hash of the chain
#   MANIFEST                     what was taken, when, from which schema version
#   SHA256SUMS                   checksums of everything above
#
# The dump, the row counts and the audit chain heads all come from ONE exported
# snapshot, so restore.sh can demand exact equality, even on a busy database.
set -euo pipefail
umask 077

: "${PGDATABASE:?set PGDATABASE (and PGHOST, PGPORT, PGUSER, PGPASSWORD or PGPASSFILE)}"
: "${BACKUP_DIR:?set BACKUP_DIR to the directory that holds backups}"
EVIDENCE_DIR="${EVIDENCE_DIR:-}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
RETENTION_MIN="${BACKUP_RETENTION_MIN:-3}"

log() { printf '%s  %s\n' "$(date -u +%H:%M:%S)" "$*"; }
die() { printf '%s  ERROR: %s\n' "$(date -u +%H:%M:%S)" "$*" >&2; exit 1; }

for tool in psql pg_dump sha256sum tar; do
  command -v "$tool" >/dev/null || die "$tool is not installed"
done

# ---- encryption -------------------------------------------------------------
if [ -n "${BACKUP_AGE_RECIPIENT:-}" ]; then
  command -v age >/dev/null || die "BACKUP_AGE_RECIPIENT is set but age is not installed"
  ENCRYPTION=age; SUFFIX=.age
  encrypt() { age --recipient "$BACKUP_AGE_RECIPIENT" --output "$1"; }
elif [ -n "${BACKUP_GPG_RECIPIENT:-}" ]; then
  command -v gpg >/dev/null || die "BACKUP_GPG_RECIPIENT is set but gpg is not installed"
  ENCRYPTION=gpg; SUFFIX=.gpg
  encrypt() { gpg --batch --yes --quiet --trust-model always --encrypt --recipient "$BACKUP_GPG_RECIPIENT" --output "$1"; }
else
  ENCRYPTION=none; SUFFIX=""
  encrypt() { cat >"$1"; }
fi

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"
BACKUP_DIR="$(cd "$BACKUP_DIR" && pwd)"
FINAL="$BACKUP_DIR/prospectr-$STAMP"
WORK="$BACKUP_DIR/.incomplete-$STAMP"
[ ! -e "$FINAL" ] || die "$FINAL already exists"
mkdir "$WORK"

started=$(date +%s.%N)
cleanup() {
  [ -n "${SNAP_PID:-}" ] && kill "$SNAP_PID" 2>/dev/null || true
  rm -rf "$WORK"
}
trap cleanup EXIT

# ---- one snapshot for everything -------------------------------------------
# A psql session holds a read-only repeatable-read transaction open and exports its
# snapshot. pg_dump attaches to it, and the counts below are read inside it.
coproc SNAP { psql -X -q -At -v ON_ERROR_STOP=1; }
snap_send() { printf '%s\n' "$1" >&"${SNAP[1]}"; }
snap_line() { local line; IFS= read -r -t 120 -u "${SNAP[0]}" line || die "the database session ended unexpectedly"; printf '%s' "$line"; }
snap_rows() { # run a query, print its rows
  snap_send "$1"
  snap_send "SELECT '__END__';"
  local line
  while IFS= read -r -t 600 -u "${SNAP[0]}" line; do
    [ "$line" = "__END__" ] && return 0
    printf '%s\n' "$line"
  done
  die "the database session ended unexpectedly"
}

snap_send "BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;"
snap_send "SELECT pg_export_snapshot();"
SNAPSHOT="$(snap_line)"
[ -n "$SNAPSHOT" ] || die "could not export a snapshot"

sees_all="$(snap_rows "SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = current_user;")"
[ "$sees_all" = t ] || die "this role is subject to row-level security and would back up a partial database: use a superuser or a BYPASSRLS role"

log "backing up database '$PGDATABASE' (snapshot $SNAPSHOT, encryption: $ENCRYPTION)"
t0=$(date +%s.%N)
pg_dump --format=custom --snapshot="$SNAPSHOT" --no-password | encrypt "$WORK/db.dump$SUFFIX"
t1=$(date +%s.%N)

snap_rows "SELECT tablename || E'\t' || (xpath('/row/c/text()',
             query_to_xml(format('SELECT count(*) AS c FROM %I.%I', schemaname, tablename), false, true, '')))[1]::text
           FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;" >"$WORK/table-counts.tsv"

snap_rows "SELECT tenant_id::text || E'\t' || count(*) || E'\t' || (array_agg(hash ORDER BY seq DESC))[1]
           FROM audit_log GROUP BY tenant_id ORDER BY tenant_id;" >"$WORK/audit-heads.tsv"

# The same check the API runs in GET /audit-log/verify, across every tenant at once.
broken_links="$(snap_rows "SELECT count(*) FROM (
    SELECT hash, prev_hash,
      lag(hash) OVER (PARTITION BY tenant_id ORDER BY seq) AS expected_prev,
      audit_log_row_hash(prev_hash, tenant_id, seq, actor_user_id, actor_label,
        action, entity_type, entity_id, ip, ts, diff) AS expected_hash
    FROM audit_log) t
  WHERE hash <> expected_hash OR prev_hash <> coalesce(expected_prev, repeat('0', 64));")"

alembic_version="$(snap_rows "SELECT version_num FROM alembic_version;")"
server_version="$(snap_rows "SHOW server_version;")"
policies="$(snap_rows "SELECT count(*) FROM pg_policies WHERE schemaname = 'public';")"
forced_rls="$(snap_rows "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                         WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relforcerowsecurity;")"
app_grants="$(snap_rows "SELECT count(*) FROM information_schema.role_table_grants
                         WHERE table_schema = 'public' AND grantee IN ('prospectr_app', 'prospectr_public');")"
snap_send "COMMIT;"
snap_send '\q'
wait "$SNAP_PID" 2>/dev/null || true
SNAP_PID=""

# ---- evidence ---------------------------------------------------------------
# Archived after the snapshot, so every evidence row in the dump has its file here.
evidence_file=none
evidence_count=0
if [ -n "$EVIDENCE_DIR" ]; then
  [ -d "$EVIDENCE_DIR" ] || die "EVIDENCE_DIR '$EVIDENCE_DIR' is not a directory"
  evidence_file="evidence.tar.gz$SUFFIX"
  evidence_count="$(find "$EVIDENCE_DIR" -type f | wc -l)"
  log "archiving $evidence_count evidence files from $EVIDENCE_DIR"
  tar -C "$EVIDENCE_DIR" -czf - . | encrypt "$WORK/$evidence_file"
else
  log "EVIDENCE_DIR is not set: this backup holds the database only"
fi
t2=$(date +%s.%N)

# ---- manifest and checksums -------------------------------------------------
cat >"$WORK/MANIFEST" <<EOF
format=1
created_utc=$(date -u +%Y-%m-%dT%H:%M:%SZ)
database=$PGDATABASE
server_version=$server_version
alembic_version=$alembic_version
encryption=$ENCRYPTION
db_file=db.dump$SUFFIX
evidence_file=$evidence_file
evidence_files=$evidence_count
tables=$(wc -l <"$WORK/table-counts.tsv")
rows=$(awk -F'\t' '{s += $2} END {print s + 0}' "$WORK/table-counts.tsv")
audit_log_broken_links=$broken_links
rls_policies=$policies
rls_forced_tables=$forced_rls
app_role_grants=$app_grants
EOF

(cd "$WORK" && sha256sum -- * >SHA256SUMS)
mv "$WORK" "$FINAL"
finished=$(date +%s.%N)

log "wrote $FINAL ($(du -sh "$FINAL" | cut -f1))"
log "schema $alembic_version, $(grep '^tables=' "$FINAL/MANIFEST" | cut -d= -f2) tables, $(grep '^rows=' "$FINAL/MANIFEST" | cut -d= -f2) rows, $evidence_count evidence files"
printf '%s  timings: dump %.2fs, evidence %.2fs, total %.2fs\n' "$(date -u +%H:%M:%S)" \
  "$(echo "$t1 - $t0" | bc)" "$(echo "$t2 - $t1" | bc)" "$(echo "$finished - $started" | bc)"
if [ "$broken_links" != 0 ]; then
  log "WARNING: the audit log chain already has $broken_links broken link(s) in the live database. Investigate before trusting any copy of it."
fi

# ---- retention --------------------------------------------------------------
# Age is read from the directory name, not the file system, so a copied or
# touched backup is still judged by when it was taken.
if [ "$RETENTION_DAYS" -gt 0 ]; then
  cutoff="$(date -u -d "-$RETENTION_DAYS days" +%Y%m%dT%H%M%SZ)"
  mapfile -t sets < <(find "$BACKUP_DIR" -maxdepth 1 -type d -name 'prospectr-????????T??????Z' -printf '%f\n' | sort -r)
  kept=0
  for name in "${sets[@]}"; do
    kept=$((kept + 1))
    if [ "$kept" -gt "$RETENTION_MIN" ] && [[ "${name#prospectr-}" < "$cutoff" ]]; then
      rm -rf "${BACKUP_DIR:?}/$name"
      log "pruned $name (older than $RETENTION_DAYS days)"
    fi
  done
fi
# Sets abandoned by a crashed run, once they are a day old.
find "$BACKUP_DIR" -maxdepth 1 -type d -name '.incomplete-*' -mmin +1440 -exec rm -rf {} + 2>/dev/null || true

# The path of the new set, for callers that want it.
printf '%s\n' "$FINAL" >"$BACKUP_DIR/LATEST"
