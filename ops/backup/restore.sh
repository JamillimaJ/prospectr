#!/usr/bin/env bash
# Restore a Prospectr backup set into a NEW database, then prove the copy is whole.
#
#   PGHOST=... PGPORT=... PGUSER=... PGPASSWORD=... PGDATABASE=postgres \
#   ops/backup/restore.sh /var/backups/prospectr/prospectr-20261205T031500Z prospectr_restored
#
# The connection is the standard libpq environment. PGDATABASE names a maintenance
# database to connect to first (usually "postgres"); the role must be allowed to
# create a database. The target database must not exist: this script never drops
# or overwrites anything, and it refuses to restore over a live database.
#
# Before it restores, the roles prospectr_app and prospectr_public must exist on the
# server, because the dump carries grants and row-level-security policies that name
# them. On a brand-new server set RESTORE_CREATE_ROLES=1 and APP_DB_PASSWORD, and the
# script creates both exactly as the first migration does.
#
# Settings:
#   RESTORE_EVIDENCE_DIR   extract the evidence archive here (must be empty or absent).
#                          Unset: the archive is unpacked to a temporary directory,
#                          verified, and removed.
#   BACKUP_AGE_IDENTITY    age identity file, for a set encrypted with age.
#                          A gpg set is decrypted with the keys in your gpg keyring.
#   RESTORE_CREATE_ROLES   1 to create the two application roles when they are missing.
#
# Verification (any failure exits 1, and the database is left in place for inspection):
#   1. every file matches SHA256SUMS;
#   2. the migration version equals the one recorded at backup time;
#   3. every table holds exactly the recorded number of rows;
#   4. the audit log hash chain is recomputed with audit_log_row_hash and is unbroken,
#      and each tenant's entry count and head hash equal the recorded ones;
#   5. the append-only triggers, the forced row-level security, the policies and the
#      application roles' grants are all present;
#   6. every evidence row has its file, and the file's SHA-256 matches the database.
set -euo pipefail
umask 077

SET_DIR="${1:?usage: restore.sh <backup-set-directory> <new-database-name>}"
TARGET="${2:?usage: restore.sh <backup-set-directory> <new-database-name>}"
: "${PGDATABASE:?set PGDATABASE to a maintenance database such as postgres (plus PGHOST, PGPORT, PGUSER, PGPASSWORD)}"

log() { printf '%s  %s\n' "$(date -u +%H:%M:%S)" "$*"; }
die() { printf '%s  ERROR: %s\n' "$(date -u +%H:%M:%S)" "$*" >&2; exit 1; }
sql() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }

[[ "$TARGET" =~ ^[a-z_][a-z0-9_]{0,62}$ ]] || die "'$TARGET' is not a plain lower-case database name"
[ -f "$SET_DIR/MANIFEST" ] && [ -f "$SET_DIR/SHA256SUMS" ] || die "$SET_DIR is not a backup set (no MANIFEST or SHA256SUMS)"
SET_DIR="$(cd "$SET_DIR" && pwd)"
manifest() { grep "^$1=" "$SET_DIR/MANIFEST" | head -1 | cut -d= -f2-; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
started=$(date +%s.%N)
failures=0
check() { # description, expected, actual
  if [ "$2" = "$3" ]; then printf '  ok    %-46s %s\n' "$1" "$3"
  else printf '  FAIL  %-46s expected %s, got %s\n' "$1" "$2" "$3"; failures=$((failures + 1)); fi
}

# ---- 1. integrity of the set ------------------------------------------------
log "checking checksums in $SET_DIR"
(cd "$SET_DIR" && sha256sum --check --quiet --strict SHA256SUMS) || die "the backup set fails its checksums: do not use it"

ENCRYPTION="$(manifest encryption)"
case "$ENCRYPTION" in
  none) decrypt() { cat "$1"; } ;;
  age)
    command -v age >/dev/null || die "this set is encrypted with age, which is not installed"
    : "${BACKUP_AGE_IDENTITY:?set BACKUP_AGE_IDENTITY to the age identity file}"
    decrypt() { age --decrypt --identity "$BACKUP_AGE_IDENTITY" "$1"; } ;;
  gpg)
    command -v gpg >/dev/null || die "this set is encrypted with gpg, which is not installed"
    decrypt() { gpg --batch --quiet --decrypt "$1"; } ;;
  *) die "unknown encryption '$ENCRYPTION' in MANIFEST" ;;
esac

# ---- 2. preconditions on the server ----------------------------------------
[ "$(sql -c "SELECT count(*) FROM pg_database WHERE datname = '$TARGET'")" = 0 ] \
  || die "database '$TARGET' already exists. Restores only ever go into a new database."

missing_roles="$(sql -c "SELECT string_agg(r, ', ') FROM unnest(ARRAY['prospectr_app','prospectr_public']) r
                         WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r)")"
if [ -n "$missing_roles" ]; then
  if [ "${RESTORE_CREATE_ROLES:-0}" = 1 ]; then
    : "${APP_DB_PASSWORD:?set APP_DB_PASSWORD so prospectr_app can be created}"
    export APP_DB_PASSWORD
    log "creating missing role(s): $missing_roles"
    # \getenv keeps the password out of the process list and out of this script.
    sql <<'SQL'
\getenv app_password APP_DB_PASSWORD
SELECT NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'prospectr_public') AS need_public,
       NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'prospectr_app') AS need_app \gset
\if :need_public
CREATE ROLE prospectr_public NOLOGIN;
\endif
\if :need_app
CREATE ROLE prospectr_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD :'app_password';
\endif
GRANT prospectr_public TO prospectr_app;
SQL
  else
    die "role(s) missing on this server: $missing_roles. The dump's grants and policies need them. Create them, or rerun with RESTORE_CREATE_ROLES=1 and APP_DB_PASSWORD set."
  fi
fi

# ---- 3. restore -------------------------------------------------------------
log "creating database '$TARGET' and restoring $(manifest db_file) (taken $(manifest created_utc), schema $(manifest alembic_version))"
t0=$(date +%s.%N)
sql -c "CREATE DATABASE \"$TARGET\" TEMPLATE template0"
decrypt "$SET_DIR/$(manifest db_file)" | pg_restore --exit-on-error --no-password --dbname="$TARGET" \
  || die "pg_restore failed. Database '$TARGET' is incomplete: inspect it, then drop it."
t1=$(date +%s.%N)

# ---- 4. verify the database -------------------------------------------------
log "verifying"
tsql() { sql --dbname="$TARGET" "$@"; }

check "migration version" "$(manifest alembic_version)" "$(tsql -c 'SELECT version_num FROM alembic_version')"

tsql -c "SELECT tablename || E'\t' || (xpath('/row/c/text()',
           query_to_xml(format('SELECT count(*) AS c FROM %I.%I', schemaname, tablename), false, true, '')))[1]::text
         FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename" >"$TMP/table-counts.tsv"
if diff -q "$SET_DIR/table-counts.tsv" "$TMP/table-counts.tsv" >/dev/null; then
  check "row counts, all $(manifest tables) tables" "$(manifest rows) rows" "$(awk -F'\t' '{s += $2} END {print s + 0}' "$TMP/table-counts.tsv") rows"
else
  failures=$((failures + 1))
  echo "  FAIL  row counts differ (table, expected, restored):"
  join -t $'\t' -a1 -a2 -e MISSING -o 0,1.2,2.2 "$SET_DIR/table-counts.tsv" "$TMP/table-counts.tsv" | awk -F'\t' '$2 != $3 {print "          " $0}'
fi
for table in tenants users lead_audits evidence inbound_inquiries consent_log suppressions jobs audit_log; do
  count="$(awk -F'\t' -v t="$table" '$1 == t {print $2}' "$TMP/table-counts.tsv")"
  printf '        %-22s %s rows\n' "$table" "${count:-absent}"
done

# The verification query from app/modules/audit_log/services.py, widened to every
# tenant: recompute each row's hash and check each link to the row before it.
broken="$(tsql -c "SELECT count(*) FROM (
    SELECT hash, prev_hash,
      lag(hash) OVER (PARTITION BY tenant_id ORDER BY seq) AS expected_prev,
      audit_log_row_hash(prev_hash, tenant_id, seq, actor_user_id, actor_label,
        action, entity_type, entity_id, ip, ts, diff) AS expected_hash
    FROM audit_log) t
  WHERE hash <> expected_hash OR prev_hash <> coalesce(expected_prev, repeat('0', 64))")"
# Zero is the only acceptable answer, whatever the source looked like at backup time.
check "audit log chain, broken links" "0" "$broken"
if [ "$(manifest audit_log_broken_links)" != 0 ]; then
  echo "        the chain was already broken in the source when this backup was taken"
fi

tsql -c "SELECT tenant_id::text || E'\t' || count(*) || E'\t' || (array_agg(hash ORDER BY seq DESC))[1]
         FROM audit_log GROUP BY tenant_id ORDER BY tenant_id" >"$TMP/audit-heads.tsv"
if diff -q "$SET_DIR/audit-heads.tsv" "$TMP/audit-heads.tsv" >/dev/null; then
  check "audit log head hash per tenant" "$(wc -l <"$SET_DIR/audit-heads.tsv") tenant(s) match" "$(wc -l <"$TMP/audit-heads.tsv") tenant(s) match"
else
  failures=$((failures + 1))
  echo "  FAIL  audit log heads differ from the ones recorded at backup time"
fi

check "audit log append-only triggers" "3" "$(tsql -c "SELECT count(*) FROM pg_trigger
    WHERE tgrelid = 'audit_log'::regclass AND NOT tgisinternal AND tgenabled <> 'D'
      AND tgname IN ('audit_log_chain_trg', 'audit_log_no_change', 'audit_log_no_truncate')")"
check "tables with forced row-level security" "$(manifest rls_forced_tables)" "$(tsql -c "SELECT count(*) FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relforcerowsecurity")"
check "row-level security policies" "$(manifest rls_policies)" "$(tsql -c "SELECT count(*) FROM pg_policies WHERE schemaname = 'public'")"
check "grants to the application roles" "$(manifest app_role_grants)" "$(tsql -c "SELECT count(*) FROM information_schema.role_table_grants
    WHERE table_schema = 'public' AND grantee IN ('prospectr_app', 'prospectr_public')")"

# ---- 5. evidence ------------------------------------------------------------
evidence_file="$(manifest evidence_file)"
if [ "$evidence_file" = none ]; then
  echo "  note  this set holds no evidence archive, so evidence files were not checked"
else
  if [ -n "${RESTORE_EVIDENCE_DIR:-}" ]; then
    if [ -e "$RESTORE_EVIDENCE_DIR" ] && [ -n "$(ls -A "$RESTORE_EVIDENCE_DIR" 2>/dev/null)" ]; then
      die "RESTORE_EVIDENCE_DIR '$RESTORE_EVIDENCE_DIR' is not empty"
    fi
    evidence_out="$RESTORE_EVIDENCE_DIR"
  else
    evidence_out="$TMP/evidence"
  fi
  mkdir -p "$evidence_out"
  decrypt "$SET_DIR/$evidence_file" | tar -C "$evidence_out" -xzf - || die "the evidence archive could not be unpacked"
  check "evidence files in the archive" "$(manifest evidence_files)" "$(find "$evidence_out" -type f | wc -l)"

  # Every evidence row must have its file, and the bytes must hash to the stored value.
  tsql -c "SELECT DISTINCT sha256 || '  ' || storage_key FROM evidence ORDER BY 1" >"$TMP/evidence.sha256"
  expected_files="$(wc -l <"$TMP/evidence.sha256")"
  if [ "$expected_files" -eq 0 ]; then
    echo "  note  the evidence table is empty, nothing to match against the archive"
  else
    good="$(cd "$evidence_out" && sha256sum --check "$TMP/evidence.sha256" 2>/dev/null | grep -c ': OK$' || true)"
    check "evidence rows whose file matches its SHA-256" "$expected_files" "$good"
  fi
fi
finished=$(date +%s.%N)

printf '%s  timings: restore %.2fs, verify %.2fs, total %.2fs\n' "$(date -u +%H:%M:%S)" \
  "$(echo "$t1 - $t0" | bc)" "$(echo "$finished - $t1" | bc)" "$(echo "$finished - $started" | bc)"

if [ "$failures" -ne 0 ]; then
  die "$failures verification check(s) failed. Database '$TARGET' was left in place for inspection."
fi
log "restore verified: database '$TARGET' matches the backup taken $(manifest created_utc)"
