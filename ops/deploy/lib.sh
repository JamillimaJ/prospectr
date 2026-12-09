# shellcheck shell=bash
# Shared by switch.sh and rollback.sh. Source it, do not run it.
#
# Environment that shapes a run (all optional):
#   PROSPECTR_PROJECT        compose project name                (default: prospectr)
#   PROSPECTR_STATE_DIR      where the live colour is recorded   (default: ops/deploy/state)
#   PROSPECTR_ENV_FILE       env file with settings and secrets, kept outside the repository
#   PROSPECTR_COMPOSE_FILES  extra compose files, colon separated (the rehearsal uses one)
#   DEPLOY_TIMEOUT           seconds to wait for a colour to become ready (default: 180)

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PROJECT="${PROSPECTR_PROJECT:-prospectr}"
STATE_DIR="${PROSPECTR_STATE_DIR:-$ROOT/ops/deploy/state}"
DEPLOY_TIMEOUT="${DEPLOY_TIMEOUT:-180}"

mkdir -p "$STATE_DIR"
STATE_DIR="$(cd "$STATE_DIR" && pwd)"
# docker-compose.prod.yml mounts this directory into Caddy.
export PROSPECTR_STATE_DIR="$STATE_DIR"
# Every colour is always in scope, so ps, stop and logs see both.
export COMPOSE_PROFILES="blue,green,tools"

log() { printf '%s  %s\n' "$(date -u +%H:%M:%S)" "$*"; }
die() { printf '%s  ERROR: %s\n' "$(date -u +%H:%M:%S)" "$*" >&2; exit 1; }
record() { printf '%s  %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >>"$STATE_DIR/history.log"; }

compose() {
  local args=(-p "$PROJECT" -f "$ROOT/docker-compose.prod.yml") extra
  if [ -n "${PROSPECTR_COMPOSE_FILES:-}" ]; then
    IFS=':' read -r -a extra <<<"$PROSPECTR_COMPOSE_FILES"
    for f in "${extra[@]}"; do args+=(-f "$f"); done
  fi
  [ -f "$STATE_DIR/colours.env" ] && args+=(--env-file "$STATE_DIR/colours.env")
  [ -n "${PROSPECTR_ENV_FILE:-}" ] && args+=(--env-file "$PROSPECTR_ENV_FILE")
  docker compose "${args[@]}" "$@"
}

# One deploy at a time.
take_lock() {
  exec 9>"$STATE_DIR/lock"
  flock -n 9 || die "another switch or rollback is running (lock: $STATE_DIR/lock)"
}

active_colour() { [ -f "$STATE_DIR/active" ] && cat "$STATE_DIR/active" || echo none; }

other_colour() {
  case "$1" in
    blue) echo green ;;
    green) echo blue ;;
    *) die "unknown colour: $1" ;;
  esac
}

# Record which images a colour runs, so compose can recreate it identically later.
set_colour_images() { # colour backend admin site
  local upper tmp
  upper="$(printf '%s' "$1" | tr '[:lower:]' '[:upper:]')"
  tmp="$(mktemp "$STATE_DIR/colours.env.XXXXXX")"
  [ -f "$STATE_DIR/colours.env" ] && grep -v "^${upper}_" "$STATE_DIR/colours.env" >"$tmp" || true
  {
    echo "${upper}_BACKEND_IMAGE=$2"
    echo "${upper}_ADMIN_IMAGE=$3"
    echo "${upper}_SITE_IMAGE=$4"
  } >>"$tmp"
  chmod 644 "$tmp"
  mv "$tmp" "$STATE_DIR/colours.env"
}

# The one file that decides where traffic goes. Written whole, then renamed into place.
write_upstreams() { # colour
  local tmp
  tmp="$(mktemp "$STATE_DIR/active.caddy.XXXXXX")"
  cat >"$tmp" <<EOF
# Written by ops/deploy. Do not edit: run switch.sh or rollback.sh.
(api_upstream) {
	to api-$1:8000
}
(site_upstream) {
	to site-$1:3000
}
(admin_upstream) {
	to admin-$1:8080
}
(colour_header) {
	header X-Prospectr-Colour $1
}
EOF
  chmod 644 "$tmp"
  mv "$tmp" "$STATE_DIR/active.caddy"
}

# ---- readiness probes, run inside each container ---------------------------

# Prints "ready" or "health" (which endpoint answered 200) and returns 0, or returns 1.
# /api/ready means: database reachable and migrations at head. An image that predates
# that route answers 404, and only then does /api/health stand in for it.
probe_api() { # colour
  compose exec -T "api-$1" python -c '
import sys, urllib.request, urllib.error
def get(path):
    try:
        return urllib.request.urlopen("http://127.0.0.1:8000" + path, timeout=4).status
    except urllib.error.HTTPError as exc:
        return exc.code
    except Exception:
        return 0
code = get("/api/ready")
if code == 200:
    print("ready"); sys.exit(0)
if code == 404 and get("/api/health") == 200:
    print("health"); sys.exit(0)
sys.exit(1)
' 2>/dev/null
}

probe_site() { # colour
  compose exec -T "site-$1" node -e \
    'fetch("http://127.0.0.1:3000/").then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))' \
    >/dev/null 2>&1
}

probe_admin() { # colour
  compose exec -T "admin-$1" wget -q -O /dev/null http://127.0.0.1:8080/healthz >/dev/null 2>&1
}

# Wait until all three answer, three times in a row, so a process that is still
# flapping through its start-up does not pass on one lucky probe.
wait_ready() { # colour
  local colour="$1" deadline streak=0 api_via=""
  deadline=$(( $(date +%s) + DEPLOY_TIMEOUT ))
  while [ "$(date +%s)" -lt "$deadline" ]; do
    if api_via="$(probe_api "$colour")" && probe_site "$colour" && probe_admin "$colour"; then
      streak=$((streak + 1))
      if [ "$streak" -ge 3 ]; then
        log "$colour is ready: api via /api/$api_via, site /, admin /healthz (3 consecutive passes)"
        return 0
      fi
    else
      streak=0
    fi
    sleep 1
  done
  return 1
}

# Point the front door at a colour. Caddy validates the new configuration before it
# adopts it and keeps the old one if it is rejected, so a bad file never drops traffic.
point_traffic_at() { # colour
  local colour="$1" previous_file=""
  if [ -f "$STATE_DIR/active.caddy" ]; then
    previous_file="$(mktemp "$STATE_DIR/active.caddy.prev.XXXXXX")"
    cp "$STATE_DIR/active.caddy" "$previous_file"
  fi
  write_upstreams "$colour"

  if [ -z "$(compose ps -q --status running caddy 2>/dev/null)" ]; then
    log "starting the front door"
    if ! compose up -d --no-deps --wait caddy >/dev/null 2>&1; then
      compose logs --tail 20 caddy >&2 2>&1 || true
      log "ERROR: the front door did not start"
      return 1
    fi
  elif ! compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1; then
    [ -n "$previous_file" ] && mv "$previous_file" "$STATE_DIR/active.caddy"
    log "ERROR: Caddy refused the new configuration, traffic is unchanged"
    return 1
  fi
  [ -n "$previous_file" ] && rm -f "$previous_file"

  # Confirm from Caddy's own running configuration, not from the file we wrote.
  local live
  live="$(compose exec -T caddy wget -q -O - http://127.0.0.1:2019/config/ 2>/dev/null || true)"
  case "$live" in
    *"api-$colour:8000"*"site-$colour:3000"* | *"site-$colour:3000"*"api-$colour:8000"*) ;;
    *)
      log "ERROR: the front door does not report $colour as its upstream after the reload"
      return 1
      ;;
  esac

  printf '%s\n' "$colour" >"$STATE_DIR/active.tmp" && mv "$STATE_DIR/active.tmp" "$STATE_DIR/active"
}

# ---- workers ----------------------------------------------------------------
# A worker has no port, so "ready" means: it started, and it is still the same
# process a few seconds later. A worker that cannot import its code or reach the
# database exits at once and Docker restarts it, which this catches.
WORKER_SETTLE="${WORKER_SETTLE:-10}"

start_worker() { # colour
  local colour="$1" id restarts state deadline
  compose up -d --no-deps "worker-$colour" >/dev/null 2>&1 || return 1
  id="$(compose ps -aq "worker-$colour")"
  [ -n "$id" ] || return 1
  restarts="$(docker inspect --format '{{.RestartCount}}' "$id")"
  deadline=$(( $(date +%s) + WORKER_SETTLE ))
  while [ "$(date +%s)" -lt "$deadline" ]; do
    state="$(docker inspect --format '{{.State.Running}} {{.State.Restarting}} {{.RestartCount}}' "$id" 2>/dev/null)"
    [ "$state" = "true false $restarts" ] || return 1
    sleep 1
  done
  log "worker-$colour is up and has stayed up for ${WORKER_SETTLE}s"
}

# SIGTERM, then wait: the worker finishes the job in hand, removes its heartbeat row and exits.
stop_worker() { # colour
  local colour="$1"
  [ -n "$(compose ps -q --status running "worker-$colour" 2>/dev/null)" ] || return 0
  log "stopping worker-$colour with SIGTERM (it finishes the job in hand first)"
  compose stop "worker-$colour" >/dev/null 2>&1 || log "worker-$colour did not stop cleanly: check it"
  log "worker-$colour stopped, exit code $(docker inspect --format '{{.State.ExitCode}}' "$(compose ps -aq "worker-$colour")" 2>/dev/null || echo unknown)"
}
