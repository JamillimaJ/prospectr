#!/usr/bin/env bash
# Scan locked dependencies for known vulnerabilities.
#
#   ops/supply-chain/deps-scan.sh
#
# Gate (exit 1):
#   - any known vulnerability in the backend's locked runtime dependencies
#     (the PyPI advisory data carries no severity, so every finding counts);
#   - a high or critical advisory in the runtime dependencies of either npm app.
# Reported, not gating, unless DEPS_SCAN_STRICT=1:
#   - the backend's development group;
#   - the full npm trees including devDependencies.
#
# Nothing is installed into the apps and no manifest or lockfile is written.
# A finding is fixed by an engineer upgrading the dependency, never by this script.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PIP_AUDIT_VERSION="${PIP_AUDIT_VERSION:-2.10.1}"
STRICT="${DEPS_SCAN_STRICT:-0}"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

gate_failures=()
advisories=()
errors=()

heading() { printf '\n==> %s\n' "$1"; }

# ---- Python -----------------------------------------------------------------
pip_audit() { # name, gating(1|0), extra uv export flags...
  local name="$1" gating="$2"; shift 2
  heading "pip-audit: backend $name"
  if ! (cd "$ROOT/apps/prospectr-backend" && uv export --frozen --no-emit-project \
        --format requirements.txt --quiet "$@" --output-file "$WORK/$name.txt"); then
    errors+=("backend $name: could not export uv.lock")
    return
  fi
  # Hashed requirements plus --disable-pip: audit exactly what the lockfile pins,
  # without resolving or installing anything.
  uvx "pip-audit@$PIP_AUDIT_VERSION" --requirement "$WORK/$name.txt" \
    --require-hashes --disable-pip --progress-spinner off
  local rc=$?
  if [ "$rc" -eq 0 ]; then return; fi
  if [ "$rc" -eq 1 ]; then
    if [ "$gating" = 1 ] || [ "$STRICT" = 1 ]; then gate_failures+=("backend $name: known vulnerabilities")
    else advisories+=("backend $name: known vulnerabilities (not gating)"); fi
  else
    errors+=("backend $name: pip-audit could not complete (exit $rc)")
  fi
}

pip_audit "runtime" 1 --no-dev
pip_audit "dev-group" 0 --only-dev

# ---- npm --------------------------------------------------------------------
npm_audit() { # app, label, gating(1|0), extra npm audit flags...
  local app="$1" label="$2" gating="$3"; shift 3
  heading "npm audit: $app $label"
  local json="$WORK/$app-$label.json"
  (cd "$ROOT/apps/prospectr-$app" && npm audit --json "$@" >"$json" 2>"$WORK/npm.err")
  if ! jq -e '.metadata.vulnerabilities' "$json" >/dev/null 2>&1; then
    cat "$WORK/npm.err" "$json" 2>/dev/null | head -20
    errors+=("$app $label: npm audit could not complete")
    return
  fi
  jq -r '.metadata.vulnerabilities
         | "  critical \(.critical)  high \(.high)  moderate \(.moderate)  low \(.low)  info \(.info)  (total \(.total))"' "$json"
  jq -r '.vulnerabilities | to_entries[]
         | "  - \(.value.severity | ascii_upcase)  \(.key)  range \(.value.range)  direct=\(.value.isDirect)  fix=\(if (.value.fixAvailable|type)=="object" then "\(.value.fixAvailable.name)@\(.value.fixAvailable.version)" else .value.fixAvailable end)\n      \([.value.via[] | if type=="object" then "\(.title) \(.url)" else "via \(.)" end] | unique | join("\n      "))"' "$json"
  local serious
  serious="$(jq '.metadata.vulnerabilities | .high + .critical' "$json")"
  if [ "$serious" -gt 0 ]; then
    if [ "$gating" = 1 ] || [ "$STRICT" = 1 ]; then gate_failures+=("$app $label: $serious high or critical")
    else advisories+=("$app $label: $serious high or critical (not gating)"); fi
  fi
}

for app in admin site; do
  npm_audit "$app" "runtime" 1 --omit=dev
  npm_audit "$app" "full" 0
done

# ---- verdict ----------------------------------------------------------------
heading "summary"
for line in "${advisories[@]:-}"; do [ -n "$line" ] && echo "  NOTE  $line"; done
for line in "${errors[@]:-}"; do [ -n "$line" ] && echo "  ERROR $line"; done
for line in "${gate_failures[@]:-}"; do [ -n "$line" ] && echo "  FAIL  $line"; done

if [ "${#errors[@]}" -gt 0 ]; then
  echo "  A scan did not complete, so the result cannot be trusted."
  exit 2
fi
if [ "${#gate_failures[@]}" -gt 0 ]; then
  echo "  Report these to the owning engineer. Do not edit a manifest or lockfile from here."
  exit 1
fi
echo "  PASS  no gating vulnerability in runtime dependencies"
