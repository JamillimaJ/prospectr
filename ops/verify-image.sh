#!/usr/bin/env bash
# Verify a Prospectr image before it is deployed: signature first, then the SBOM attestation.
#
# Keyless (what .github/workflows/release.yml produces):
#   COSIGN_REPO=<owner>/<repo> ops/verify-image.sh ghcr.io/<owner>/prospectr-backend:v1.4.0
#
#   Proves that the image was signed by this repository's release workflow, running on
#   GitHub Actions from a v* tag, and that the signature is in the public Rekor log.
#   Nobody holds a signing key: the certificate is issued for the workflow's OIDC identity.
#
# With a public key (air-gapped registries, and the local rehearsal in docs/OPERATIONS.md):
#   ops/verify-image.sh --key cosign.pub 127.0.0.1:15000/prospectr-admin:rehearsal
#
# On success the last line printed is the digest reference. Deploy THAT, never the tag:
#   BACKEND_IMAGE="$(COSIGN_REPO=... ops/verify-image.sh ghcr.io/.../prospectr-backend:v1.4.0 | tail -1)"
#
# cosign is used from PATH when installed. Otherwise it runs from the pinned container
# image below. A private registry then needs your registry login mounted in:
#   COSIGN_DOCKER_ARGS="-v $HOME/.docker/config.json:/.docker/config.json:ro -e DOCKER_CONFIG=/.docker"
#
# Settings:
#   COSIGN_REPO              <owner>/<repo> whose release workflow must have signed (keyless mode)
#   COSIGN_WORKFLOW          workflow file name (default: release.yml)
#   COSIGN_REF_PATTERN       git ref the workflow must have run from (default: refs/tags/v.*)
#   COSIGN_EXTRA_ARGS        extra flags for cosign, for example --allow-insecure-registry
#   SKIP_SBOM_ATTESTATION=1  verify the signature only
set -euo pipefail

# cosign v3.1.6
COSIGN_IMAGE="${COSIGN_IMAGE:-ghcr.io/sigstore/cosign/cosign:v3.1.6@sha256:7d08ec40d6f6fd9ced81a498c367ee6d4dd90d73218f58a791f78661bdbef769}"

KEY=""
if [ "${1:-}" = "--key" ]; then
  KEY="${2:?--key needs the path of a public key}"
  shift 2
fi
IMAGE="${1:?usage: verify-image.sh [--key cosign.pub] <image reference>}"

die() { echo "ERROR: $*" >&2; exit 1; }

if command -v cosign >/dev/null 2>&1; then
  cosign_run() { cosign "$@"; }
  key_arg="$KEY"
else
  command -v docker >/dev/null 2>&1 || die "neither cosign nor docker is installed"
  mounts=()
  key_arg=""
  if [ -n "$KEY" ]; then
    [ -f "$KEY" ] || die "public key $KEY not found"
    mounts=(-v "$(cd "$(dirname "$KEY")" && pwd)/$(basename "$KEY"):/verify/cosign.pub:ro")
    key_arg="/verify/cosign.pub"
  fi
  # Host networking so a registry on this machine's loopback is reachable.
  # shellcheck disable=SC2086
  cosign_run() { docker run --rm --network host "${mounts[@]}" ${COSIGN_DOCKER_ARGS:-} "$COSIGN_IMAGE" "$@"; }
fi

# shellcheck disable=SC2206
extra=(${COSIGN_EXTRA_ARGS:-})

if [ -n "$KEY" ]; then
  # Key mode: there is no transparency-log entry to check when signing happened offline.
  identity=(--key "$key_arg" --insecure-ignore-tlog=true)
  echo "==> verifying $IMAGE against public key $KEY"
else
  : "${COSIGN_REPO:?set COSIGN_REPO to <owner>/<repo>, the repository whose release workflow signs the images}"
  workflow="${COSIGN_WORKFLOW:-release.yml}"
  ref="${COSIGN_REF_PATTERN:-refs/tags/v.*}"
  identity=(
    --certificate-oidc-issuer "https://token.actions.githubusercontent.com"
    --certificate-identity-regexp "^https://github\.com/${COSIGN_REPO}/\.github/workflows/${workflow//./\\.}@${ref}\$"
  )
  echo "==> verifying $IMAGE was signed by ${COSIGN_REPO} (${workflow} at ${ref})"
fi

# 1. The signature. cosign resolves the tag to a digest and verifies that digest.
#    cosign narrates on stderr: keep that quiet on success and show it on failure.
errors="$(mktemp)"
trap 'rm -f "$errors"' EXIT
result="$(cosign_run verify "${identity[@]}" "${extra[@]}" --output json "$IMAGE" 2>"$errors")" \
  || { cat "$errors" >&2; die "signature verification FAILED for $IMAGE. Do not deploy it."; }
digest="$(printf '%s' "$result" | grep -o 'sha256:[0-9a-f]\{64\}' | head -1)"
[ -n "$digest" ] || die "the signature verified but no digest could be read from cosign's answer"
echo "    signature ok: $digest"

# 2. The CycloneDX SBOM attestation attached by the release workflow, pinned to the digest.
name="${IMAGE%@*}"
last="${name##*/}"
[ "$last" != "${last%:*}" ] && name="${name%:*}"
pinned="$name@$digest"
if [ "${SKIP_SBOM_ATTESTATION:-0}" = 1 ]; then
  echo "    SBOM attestation: skipped (SKIP_SBOM_ATTESTATION=1)"
else
  cosign_run verify-attestation --type cyclonedx "${identity[@]}" "${extra[@]}" "$pinned" >/dev/null 2>"$errors" \
    || { cat "$errors" >&2; die "SBOM attestation verification FAILED for $pinned. Do not deploy it."; }
  echo "    SBOM attestation ok (CycloneDX)"
fi

echo "==> verified. Deploy by digest:"
echo "$pinned"
