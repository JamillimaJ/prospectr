#!/usr/bin/env bash
# Write a CycloneDX JSON software bill of materials for each deployable part.
#
#   ops/supply-chain/sbom.sh            # into ops/sbom/
#   SBOM_DIR=/some/dir ops/supply-chain/sbom.sh
#
# Runtime dependencies only: what ships in the images, not the test and build tools.
# The tools run on demand (uv itself, npx) and add nothing to any app's manifest.
# Nothing here writes to a lockfile: uv runs with --frozen and npm only reads.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
OUT="${SBOM_DIR:-$ROOT/ops/sbom}"
CYCLONEDX_NPM_VERSION="${CYCLONEDX_NPM_VERSION:-7.0.1}"

mkdir -p "$OUT"

echo "==> backend (uv.lock, runtime dependencies)"
(
  cd "$ROOT/apps/prospectr-backend"
  uv export --frozen --no-dev --format cyclonedx1.5 --quiet \
    --output-file "$OUT/prospectr-backend.cdx.json"
)

for app in admin site; do
  echo "==> $app (package-lock.json, runtime dependencies)"
  (
    cd "$ROOT/apps/prospectr-$app"
    # --package-lock-only reads the lockfile alone, so the result does not depend on
    # what happens to be installed in node_modules on this machine.
    npx --yes "@cyclonedx/cyclonedx-npm@$CYCLONEDX_NPM_VERSION" \
      --package-lock-only --omit dev \
      --output-format JSON --output-reproducible \
      --output-file "$OUT/prospectr-$app.cdx.json"
  )
done

echo
echo "SBOMs written to $OUT:"
for f in "$OUT"/prospectr-*.cdx.json; do
  printf '  %-28s %5s components  CycloneDX %s\n' \
    "$(basename "$f")" "$(jq '.components | length' "$f")" "$(jq -r '.specVersion' "$f")"
done
