#!/usr/bin/env bash
# Blue/green deploy: bring up the idle colour on a new release and move traffic to it.
#
#   BACKEND_IMAGE=... ADMIN_IMAGE=... SITE_IMAGE=... ops/deploy/switch.sh
#
# Steps, in order.
#   1. Work out the idle colour (the first deploy goes to blue).
#   2. Remove what is left of the idle colour from the release before last.
#   3. Run migrations with the new backend image (expand only, see docs/OPERATIONS.md).
#   4. Start the idle colour's API, site and admin, and wait for readiness.
#   5. Start the idle colour's worker and check that it stays up.
#   6. Rewrite the front door's upstream file and reload Caddy: one atomic switch.
#   7. Stop the old worker gracefully. Leave the old colour's API, site and admin
#      running for instant rollback.
#
# Traffic is untouched until step 6, and any failure before it leaves the live
# colour exactly as it was.
#
# Settings: see lib.sh. SKIP_MIGRATIONS=1 skips step 3.
# Secrets are read from the environment or PROSPECTR_ENV_FILE, never from this script.
set -euo pipefail
# shellcheck source=ops/deploy/lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

: "${BACKEND_IMAGE:?set BACKEND_IMAGE to the backend image to deploy}"
: "${ADMIN_IMAGE:?set ADMIN_IMAGE to the admin image to deploy}"
: "${SITE_IMAGE:?set SITE_IMAGE to the site image to deploy}"

take_lock
started=$(date +%s)

live="$(active_colour)"
if [ "$live" = none ]; then target=blue; else target="$(other_colour "$live")"; fi
log "live colour: $live, deploying to: $target"
log "images: $BACKEND_IMAGE  $ADMIN_IMAGE  $SITE_IMAGE"

# 2. The idle colour still holds the release before last. Its rollback window ends here.
compose rm -sf "worker-$target" "api-$target" "site-$target" "admin-$target" >/dev/null 2>&1 || true
set_colour_images "$target" "$BACKEND_IMAGE" "$ADMIN_IMAGE" "$SITE_IMAGE"

# 3. Schema first. The live colour keeps serving on the old code while this runs,
#    which is why a migration may only add (expand) and never remove or rename.
if [ "${SKIP_MIGRATIONS:-0}" = 1 ]; then
  log "migrations skipped (SKIP_MIGRATIONS=1)"
else
  log "running migrations with the new backend image"
  if ! migrate_output="$(MIGRATE_IMAGE="$BACKEND_IMAGE" compose run --rm --no-deps -T migrate 2>&1)"; then
    printf '%s\n' "$migrate_output" >&2
    record "switch to $target FAILED in migration, live stays $live"
    die "migration failed, nothing was switched (live colour is still $live)"
  fi
  log "schema is at: $(MIGRATE_IMAGE="$BACKEND_IMAGE" compose run --rm --no-deps -T migrate alembic current 2>/dev/null | tail -1)"
fi

# 4. Start the idle colour, without its worker, and gate on readiness.
compose up -d --no-deps "api-$target" "site-$target" "admin-$target" >/dev/null 2>&1 \
  || die "could not start the $target containers, nothing was switched"
log "started api-$target, site-$target, admin-$target, waiting for readiness (up to ${DEPLOY_TIMEOUT}s)"
if ! wait_ready "$target"; then
  compose logs --tail 30 "api-$target" "site-$target" "admin-$target" 2>&1 | tail -60 >&2
  compose stop "api-$target" "site-$target" "admin-$target" >/dev/null 2>&1 || true
  record "switch to $target FAILED readiness, live stays $live"
  die "$target never became ready, nothing was switched (live colour is still $live)"
fi

# 5. The new worker must start and stay up before any traffic moves. For a short
#    while both colours' workers take jobs, which is safe: they claim rows with
#    SKIP LOCKED, and the schema serves both versions (expand, then contract).
give_up() { # reason
  compose logs --tail 30 "worker-$target" 2>&1 | tail -30 >&2 || true
  compose stop "worker-$target" "api-$target" "site-$target" "admin-$target" >/dev/null 2>&1 || true
  record "switch to $target FAILED: $1, live stays $live"
  die "$1, nothing was switched (live colour is still $live)"
}
start_worker "$target" || give_up "worker-$target did not start and stay up"

# 6. The switch.
point_traffic_at "$target" || give_up "the front door could not be pointed at $target"
log "traffic now goes to $target"

# 7. The old worker finishes its job and leaves. Its API, site and admin stay.
[ "$live" = none ] || stop_worker "$live"

record "switch $live -> $target  backend=$BACKEND_IMAGE admin=$ADMIN_IMAGE site=$SITE_IMAGE"
log "done in $(( $(date +%s) - started ))s. Live: $target."
if [ "$live" != none ]; then
  log "$live is still running and idle. To go back: ops/deploy/rollback.sh"
fi
