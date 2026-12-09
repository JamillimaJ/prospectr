#!/usr/bin/env bash
# Rehearse a blue/green deploy end to end on this machine, under load.
#
#   ops/deploy/rehearse.sh
#
# What it does, with the real switch.sh and rollback.sh:
#   1. Starts a throwaway Postgres in its own compose project (prospectr-rehearsal).
#   2. Deploys blue, migrations included.
#   3. Starts request loops against the site, the admin app and the API.
#   4. Switches to green, rolls back to blue, then attempts a deliberately broken
#      release and checks that traffic never left blue.
#   5. Stops the loops and counts every response. Any non-200 fails the rehearsal.
#   6. Tears everything down: containers, network, volumes, state.
#
# It needs the three images (default: the :local tags built by `make images`).
# Every credential is generated here, lives only in this process's environment,
# and dies with the throwaway database. Ports: 127.0.0.1:18080 (site), :18081 (admin).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
HERE="$ROOT/ops/deploy"

export BACKEND_IMAGE="${BACKEND_IMAGE:-prospectr-backend:local}"
export ADMIN_IMAGE="${ADMIN_IMAGE:-prospectr-admin:local}"
export SITE_IMAGE="${SITE_IMAGE:-prospectr-site:local}"
LOOPS="${REHEARSAL_LOOPS:-4}"
SITE_PORT="${REHEARSAL_SITE_PORT:-18080}"
ADMIN_PORT="${REHEARSAL_ADMIN_PORT:-18081}"

for image in "$BACKEND_IMAGE" "$ADMIN_IMAGE" "$SITE_IMAGE"; do
  docker image inspect "$image" >/dev/null 2>&1 || { echo "missing image $image: run make images first" >&2; exit 2; }
done

WORK="$(mktemp -d)"
chmod 755 "$WORK"
export PROSPECTR_PROJECT="prospectr-rehearsal"
export PROSPECTR_STATE_DIR="$WORK/state"
export PROSPECTR_COMPOSE_FILES="$HERE/docker-compose.rehearsal.yml"
export REHEARSAL_SITE_PORT="$SITE_PORT" REHEARSAL_ADMIN_PORT="$ADMIN_PORT"
unset PROSPECTR_ENV_FILE PROSPECTR_EVIDENCE_DIR

random_hex() { head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n'; }
REHEARSAL_OWNER_PASSWORD="$(random_hex)"
APP_DB_PASSWORD="$(random_hex)"
DATA_ENCRYPTION_KEY="$(docker run --rm "$BACKEND_IMAGE" python -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())')"
export REHEARSAL_OWNER_PASSWORD APP_DB_PASSWORD DATA_ENCRYPTION_KEY
export DATABASE_URL="postgresql+asyncpg://prospectr_app:${APP_DB_PASSWORD}@postgres:5432/prospectr"
export MIGRATION_DATABASE_URL="postgresql+psycopg://prospectr_owner:${REHEARSAL_OWNER_PASSWORD}@postgres:5432/prospectr"
export RP_ID="localhost" ADMIN_ORIGIN="http://localhost:${ADMIN_PORT}" SITE_ORIGIN="http://localhost:${SITE_PORT}"
export SITE_ADDRESS=":8080" ADMIN_ADDRESS=":8081"

# shellcheck source=ops/deploy/lib.sh
source "$HERE/lib.sh"

loop_pids=()
cleanup() {
  touch "$WORK/stop"
  for pid in "${loop_pids[@]:-}"; do [ -n "$pid" ] && wait "$pid" 2>/dev/null || true; done
  log "tearing the rehearsal down"
  compose down -v --remove-orphans >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

URLS=(
  "http://127.0.0.1:${SITE_PORT}/"
  "http://127.0.0.1:${SITE_PORT}/api/health"
  "http://127.0.0.1:${ADMIN_PORT}/"
  "http://127.0.0.1:${ADMIN_PORT}/api/health"
)

request_loop() { # id
  while [ ! -e "$WORK/stop" ]; do
    for url in "${URLS[@]}"; do
      # One line per request: status, the colour that answered, the URL.
      curl -s -o /dev/null --max-time 10 -w "%{http_code} %header{x-prospectr-colour} $url\n" "$url" \
        >>"$WORK/requests-$1.log" 2>/dev/null || echo "000 none $url" >>"$WORK/requests-$1.log"
    done
  done
}

colour_now() { curl -s -o /dev/null -w '%header{x-prospectr-colour}' "http://127.0.0.1:${SITE_PORT}/api/health"; }
expect_colour() { # colour
  local got; got="$(colour_now)"
  [ "$got" = "$1" ] || die "expected the front door to answer from $1, got '$got'"
  log "front door answers from: $got"
}
mark() { for i in $(seq 1 "$LOOPS"); do echo "MARK $1" >>"$WORK/requests-$i.log"; done; }

log "=== 1. throwaway Postgres (project $PROJECT)"
compose up -d --wait postgres >/dev/null 2>&1 || die "the rehearsal database did not start"

log "=== 2. first deploy (blue)"
"$HERE/switch.sh"
expect_colour blue

log "=== 3. start $LOOPS request loops over ${#URLS[@]} URLs"
for i in $(seq 1 "$LOOPS"); do request_loop "$i" & loop_pids+=("$!"); done
sleep 3

log "=== 4a. switch to green under load"
mark "switch-to-green"
"$HERE/switch.sh"
expect_colour green
sleep 3

log "=== 4b. roll back to blue under load"
mark "rollback-to-blue"
"$HERE/rollback.sh"
expect_colour blue
sleep 3

log "=== 4c. attempt a broken release under load (the admin image is wrong on purpose)"
mark "broken-release"
if ADMIN_IMAGE="$SITE_IMAGE" DEPLOY_TIMEOUT=20 "$HERE/switch.sh" >"$WORK/broken.log" 2>&1; then
  die "the broken release was switched in: the readiness gate did not hold"
fi
grep -E "ERROR|never became ready" "$WORK/broken.log" | tail -2
expect_colour blue
sleep 2

log "=== 5. stop the loops and count"
touch "$WORK/stop"
for pid in "${loop_pids[@]}"; do wait "$pid" 2>/dev/null || true; done
loop_pids=()

cat "$WORK"/requests-*.log | grep -v '^MARK' >"$WORK/all.log"
total="$(wc -l <"$WORK/all.log")"
failed="$(awk '$1 != 200' "$WORK/all.log" | wc -l)"
echo
echo "  requests sent          $total"
echo "  answered 200           $((total - failed))"
echo "  failed (not 200)       $failed"
echo "  by colour:"
awk '{print $2}' "$WORK/all.log" | sort | uniq -c | awk '{printf "    %-6s %s\n", $2, $1}'
echo "  by URL:"
awk '{print $3}' "$WORK/all.log" | sort | uniq -c | awk '{printf "    %-44s %s\n", $2, $1}'
echo "  colour sequence seen by loop 1 (phase markers in brackets):"
awk '$1 == "MARK" {printf " [%s]", $2; last=""; next} $2 != last {printf " %s", $2; last=$2}' "$WORK/requests-1.log" | sed 's/^/   /'
echo
echo "  worker containers:"
compose ps -a --format '{{.Service}} {{.State}} {{.Status}}' 2>/dev/null | awk '$1 ~ /^worker-/ {printf "    %s\n", $0}'
echo "  workers heartbeating in the database (host, pid, last heartbeat):"
compose exec -T postgres psql -U prospectr_owner -d prospectr -At -F ' ' \
  -c "SELECT hostname, pid, round(extract(epoch FROM now() - last_heartbeat_at)) || 's ago' FROM workers" 2>&1 | sed 's/^/    /'
live_workers="$(compose exec -T postgres psql -U prospectr_owner -d prospectr -At \
  -c "SELECT count(*) FROM workers WHERE last_heartbeat_at > now() - interval '30 seconds'" 2>/dev/null || echo 0)"
echo "  schema version: $(compose exec -T postgres psql -U prospectr_owner -d prospectr -At -c 'SELECT version_num FROM alembic_version' 2>/dev/null)"
echo "  deploy history:"
sed 's/^/    /' "$STATE_DIR/history.log"
echo

if [ "$failed" -ne 0 ]; then
  echo "  failing responses:"; awk '$1 != 200' "$WORK/all.log" | sort | uniq -c | head -20
  die "rehearsal FAILED: $failed of $total requests did not return 200"
fi
[ "$total" -gt 0 ] || die "rehearsal FAILED: no request was recorded"
[ "$live_workers" = 1 ] || die "rehearsal FAILED: expected exactly one live worker at the end, found $live_workers"
log "rehearsal PASSED: $total requests, 0 failures, one live worker, across a switch, a rollback and a refused release"
