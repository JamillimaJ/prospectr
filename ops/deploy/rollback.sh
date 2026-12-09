#!/usr/bin/env bash
# Move traffic back to the colour that was live before the last switch.
#
#   ops/deploy/rollback.sh
#
# The previous colour was left running by switch.sh, so this is a readiness check,
# one Caddy reload, and a worker hand-over. No image is pulled and no migration runs.
#
# The schema is NOT rolled back. That is safe because migrations only expand:
# the previous release still works against the newer schema (docs/OPERATIONS.md).
# Running this twice returns to where you started.
set -euo pipefail
# shellcheck source=ops/deploy/lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

take_lock
started=$(date +%s)

live="$(active_colour)"
[ "$live" != none ] || die "nothing has been deployed, so there is nothing to roll back to"
target="$(other_colour "$live")"
grep -q "^$(printf '%s' "$target" | tr '[:lower:]' '[:upper:]')_BACKEND_IMAGE=" "$STATE_DIR/colours.env" 2>/dev/null \
  || die "$target has never been deployed, so there is nothing to roll back to"
log "live colour: $live, rolling back to: $target"

# Normally a no-op: the containers are already up. If someone stopped them, this
# starts them again from the images recorded for that colour.
compose up -d --no-deps "api-$target" "site-$target" "admin-$target" >/dev/null 2>&1 \
  || die "could not start the $target containers, traffic is unchanged"
wait_ready "$target" || die "$target is not ready, traffic is unchanged (live colour is still $live)"

give_up() { # reason
  compose stop "worker-$target" >/dev/null 2>&1 || true
  record "rollback to $target FAILED: $1, live stays $live"
  die "$1, traffic is unchanged (live colour is still $live)"
}
start_worker "$target" || give_up "worker-$target did not start and stay up"

point_traffic_at "$target" || give_up "the front door could not be pointed at $target"
log "traffic now goes to $target"

stop_worker "$live"

record "rollback $live -> $target"
log "done in $(( $(date +%s) - started ))s. Live: $target. $live is still running and idle."
