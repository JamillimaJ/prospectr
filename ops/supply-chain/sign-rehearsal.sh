#!/usr/bin/env bash
# Prove the signing mechanics offline: no GitHub, no public registry, no Sigstore services.
#
#   ops/supply-chain/sign-rehearsal.sh
#
# It starts a throwaway registry on 127.0.0.1:15000, pushes a locally built image,
# signs it and attaches the CycloneDX SBOM as an attestation with a throwaway key pair,
# then runs ops/verify-image.sh three ways:
#   - the right key            must pass
#   - a different key          must fail
#   - an image nobody signed   must fail
# Finally it removes the registry, the keys and the temporary tags.
#
# This exercises cosign sign, attest, verify and verify-attestation, and the verify
# script. It does NOT exercise keyless signing: that needs GitHub's OIDC token and the
# public Fulcio and Rekor services, which only the release workflow can reach.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COSIGN_IMAGE="${COSIGN_IMAGE:-ghcr.io/sigstore/cosign/cosign:v3.1.6@sha256:7d08ec40d6f6fd9ced81a498c367ee6d4dd90d73218f58a791f78661bdbef769}"
REGISTRY_IMAGE="${REGISTRY_IMAGE:-registry:3@sha256:29172d09b5bc18e830ee72cb587f969766f6305b479daacab52575e1bbc27469}"
PORT="${SIGN_REHEARSAL_PORT:-15000}"
SIGNED="${SIGN_REHEARSAL_IMAGE:-prospectr-admin:local}"
UNSIGNED="${SIGN_REHEARSAL_UNSIGNED_IMAGE:-prospectr-backend:local}"
SBOM="${SIGN_REHEARSAL_SBOM:-$ROOT/ops/sbom/prospectr-admin.cdx.json}"
REGISTRY="127.0.0.1:$PORT"
CONTAINER="prospectr-sign-rehearsal-registry"

[ -f "$SBOM" ] || { echo "missing $SBOM: run make sbom first" >&2; exit 2; }
for image in "$SIGNED" "$UNSIGNED"; do
  docker image inspect "$image" >/dev/null 2>&1 || { echo "missing image $image: run make images first" >&2; exit 2; }
done

WORK="$(mktemp -d)"
mkdir "$WORK/signer" "$WORK/stranger"
cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  docker rmi "$REGISTRY/rehearsal-signed:test" "$REGISTRY/rehearsal-unsigned:test" >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

# The private keys are encrypted with a password that exists only in this process.
COSIGN_PASSWORD="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
export COSIGN_PASSWORD
cosign_in() { # directory, cosign arguments...
  local dir="$1"; shift
  docker run --rm --network host --user "$(id -u):$(id -g)" -e COSIGN_PASSWORD -e HOME=/tmp \
    -v "$dir:/work" -v "$SBOM:/sbom.cdx.json:ro" -w /work "$COSIGN_IMAGE" "$@"
}
export COSIGN_IMAGE COSIGN_EXTRA_ARGS="--allow-http-registry"

echo "==> registry on $REGISTRY"
docker run -d --name "$CONTAINER" -p "127.0.0.1:$PORT:5000" "$REGISTRY_IMAGE" >/dev/null
for _ in $(seq 1 30); do curl -sf "http://$REGISTRY/v2/" >/dev/null && break; sleep 0.5; done

docker tag "$SIGNED" "$REGISTRY/rehearsal-signed:test"
docker tag "$UNSIGNED" "$REGISTRY/rehearsal-unsigned:test"
docker push -q "$REGISTRY/rehearsal-signed:test" >/dev/null
docker push -q "$REGISTRY/rehearsal-unsigned:test" >/dev/null
digest="$(curl -sI -H 'Accept: application/vnd.oci.image.index.v1+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.docker.distribution.manifest.v2+json' \
  "http://$REGISTRY/v2/rehearsal-signed/manifests/test" | awk 'tolower($1) == "docker-content-digest:" {print $2}' | tr -d '\r')"
ref="$REGISTRY/rehearsal-signed@$digest"
echo "    pushed $SIGNED as $ref"

echo "==> two throwaway key pairs: the signer's and a stranger's"
cosign_in "$WORK/signer" generate-key-pair >/dev/null 2>&1
cosign_in "$WORK/stranger" generate-key-pair >/dev/null 2>&1

echo "==> sign, then attach the SBOM as a CycloneDX attestation (no transparency log: offline)"
offline=(--use-signing-config=false --tlog-upload=false --allow-http-registry)
cosign_in "$WORK/signer" sign --yes --key cosign.key "${offline[@]}" "$ref" >/dev/null 2>"$WORK/err" || { cat "$WORK/err" >&2; exit 1; }
cosign_in "$WORK/signer" attest --yes --key cosign.key "${offline[@]}" --type cyclonedx --predicate /sbom.cdx.json "$ref" >/dev/null 2>"$WORK/err" || { cat "$WORK/err" >&2; exit 1; }

failures=0
expect() { # description, expected exit (0 or 1), command...
  local description="$1" expected="$2" actual=0; shift 2
  "$@" >"$WORK/out" 2>&1 || actual=1
  if [ "$actual" = "$expected" ]; then
    printf '  ok    %-52s %s\n' "$description" "$(tail -1 "$WORK/out" | cut -c1-110)"
  else
    printf '  FAIL  %-52s\n' "$description"; sed 's/^/        /' "$WORK/out"; failures=$((failures + 1))
  fi
}

echo "==> ops/verify-image.sh"
expect "signed image, signer's key: accepted" 0 "$ROOT/ops/verify-image.sh" --key "$WORK/signer/cosign.pub" "$REGISTRY/rehearsal-signed:test"
expect "signed image, stranger's key: refused" 1 "$ROOT/ops/verify-image.sh" --key "$WORK/stranger/cosign.pub" "$REGISTRY/rehearsal-signed:test"
expect "unsigned image: refused" 1 "$ROOT/ops/verify-image.sh" --key "$WORK/signer/cosign.pub" "$REGISTRY/rehearsal-unsigned:test"

[ "$failures" -eq 0 ] || { echo "sign rehearsal FAILED"; exit 1; }
echo "sign rehearsal PASSED"
