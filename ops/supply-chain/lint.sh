#!/usr/bin/env bash
# Static checks for everything under ops/ and .github/. Nothing here starts a service.
#
#   ops/supply-chain/lint.sh
#
#   yamllint      YAML syntax and style of the workflows, dependabot and compose files
#   actionlint    GitHub Actions semantics: contexts, expressions, embedded shell
#   pin check     every third-party action is pinned to a 40-character commit SHA
#   compose       docker-compose.prod.yml (and the rehearsal overlay) resolve
#   caddy         ops/deploy/Caddyfile is valid with a generated upstream file
#   shell check   every shell script under ops/ (ShellCheck)
#
# The tools run on demand from pinned versions: uvx for yamllint, containers for the rest.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT" || exit 2

YAMLLINT_VERSION="${YAMLLINT_VERSION:-1.38.0}"
# actionlint 1.7.12
ACTIONLINT_IMAGE="${ACTIONLINT_IMAGE:-rhysd/actionlint:1.7.12@sha256:b1934ee5f1c509618f2508e6eb47ee0d3520686341fec936f3b79331f9315667}"
# ShellCheck 0.11.0
SHELLCHECK_IMAGE="${SHELLCHECK_IMAGE:-koalaman/shellcheck:v0.11.0@sha256:61862eba1fcf09a484ebcc6feea46f1782532571a34ed51fedf90dd25f925a8d}"
# Caddy 2.11.9, the same image the front door runs
CADDY_IMAGE="${CADDY_IMAGE:-caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0}"

failures=0
step() { # name, command...
  local name="$1"; shift
  printf '==> %s\n' "$name"
  if "$@"; then printf '    ok\n'; else printf '    FAILED\n'; failures=$((failures + 1)); fi
}

yaml_files=(.github/workflows/*.yml .github/actions/*/action.yml .github/dependabot.yml
  docker-compose.prod.yml ops/deploy/docker-compose.rehearsal.yml ops/supply-chain/yamllint.yml)

pins() {
  # A `uses:` that is neither a local path nor pinned to a full SHA is a finding.
  local loose
  loose="$(grep -rnE '^\s*(- )?uses:' .github | grep -vE 'uses: \./' | grep -vE '@[0-9a-f]{40} # v[0-9]' || true)"
  [ -z "$loose" ] || { echo "$loose"; return 1; }
  echo "    $(grep -rhoE 'uses: [^ ]+@[0-9a-f]{40}' .github | sort -u | wc -l) distinct actions, all pinned by commit SHA"
}

compose_config() {
  # Placeholder values only: this checks that the files parse and interpolate.
  DATABASE_URL=x DATA_ENCRYPTION_KEY=x RP_ID=x ADMIN_ORIGIN=x SITE_ORIGIN=x \
  SITE_ADDRESS=x ADMIN_ADDRESS=x REHEARSAL_OWNER_PASSWORD=x COMPOSE_PROFILES=blue,green,tools \
    docker compose -f docker-compose.prod.yml "$@" config --quiet
}

caddy_validate() {
  local dir status=0
  dir="$(mktemp -d)"; chmod 755 "$dir"
  printf '(api_upstream) {\n\tto api-blue:8000\n}\n(site_upstream) {\n\tto site-blue:3000\n}\n(admin_upstream) {\n\tto admin-blue:8080\n}\n(colour_header) {\n\theader X-Prospectr-Colour blue\n}\n' >"$dir/active.caddy"
  chmod 644 "$dir/active.caddy"
  docker run --rm -e SITE_ADDRESS=:8080 -e ADMIN_ADDRESS=:8081 \
    -v "$ROOT/ops/deploy/Caddyfile:/etc/caddy/Caddyfile:ro" -v "$dir:/etc/caddy/state:ro" \
    "$CADDY_IMAGE" caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1 | tail -1 || status=1
  docker run --rm -v "$ROOT/ops/deploy/Caddyfile:/etc/caddy/Caddyfile:ro" -v "$dir:/etc/caddy/state:ro" \
    "$CADDY_IMAGE" caddy fmt --diff /etc/caddy/Caddyfile >/dev/null 2>&1 || { echo "    Caddyfile is not caddy-fmt clean"; status=1; }
  rm -rf "$dir"
  return "$status"
}

mapfile -t scripts < <(find ops -name '*.sh' | sort)

step "yamllint $YAMLLINT_VERSION (${#yaml_files[@]} files)" \
  uvx "yamllint@$YAMLLINT_VERSION" --strict -c ops/supply-chain/yamllint.yml "${yaml_files[@]}"
step "actionlint (workflows)" \
  docker run --rm -v "$ROOT:/repo:ro" -w /repo "$ACTIONLINT_IMAGE" -color .github/workflows/*.yml
step "actions pinned by commit SHA" pins
step "docker compose config: production" compose_config
step "docker compose config: production + rehearsal overlay" compose_config -f ops/deploy/docker-compose.rehearsal.yml
step "caddy validate and fmt: ops/deploy/Caddyfile" caddy_validate
step "shellcheck (${#scripts[@]} scripts)" \
  docker run --rm -v "$ROOT:/repo:ro" -w /repo "$SHELLCHECK_IMAGE" -x --severity=style "${scripts[@]}"

echo
if [ "$failures" -ne 0 ]; then echo "ops lint FAILED: $failures check(s)"; exit 1; fi
echo "ops lint PASSED"
