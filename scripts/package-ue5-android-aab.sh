#!/usr/bin/env bash
set -euo pipefail

# Package signed Google Play Android App Bundle (.aab) for VidaLoca UE 5.5
# Required environment variables before running on macOS/Windows/Linux build machine:
#   UE5_ROOT           - Path to Unreal Engine 5.5 install (e.g. "/Users/Shared/Epic Games/UE_5.5")
#   ANDROID_KEYSTORE   - Path to upload-keystore.jks (NOT committed to git)
#   ANDROID_KEY_ALIAS  - Key alias (e.g. "vidaloca-upload")
#   ANDROID_STORE_PASS - Keystore password
#   ANDROID_KEY_PASS   - Key password (defaults to ANDROID_STORE_PASS)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
UPROJECT="${REPO_ROOT}/ue5-client/VidaLoca.uproject"
ARCHIVE_DIR="${REPO_ROOT}/dist/android-aab"

if [[ -z "${UE5_ROOT:-}" ]]; then
  echo "ERROR: Set UE5_ROOT to your Unreal Engine 5.5 installation folder." >&2
  exit 1
fi

RUN_UAT="${UE5_ROOT}/Engine/Build/BatchFiles/RunUAT.sh"
if [[ ! -x "${RUN_UAT}" ]]; then
  echo "ERROR: RunUAT.sh not found at ${RUN_UAT}" >&2
  exit 1
fi

EXTRA_SIGNING_ARGS=()
if [[ -n "${ANDROID_KEYSTORE:-}" ]]; then
  EXTRA_SIGNING_ARGS+=("-distribution")
  echo "Using distribution signing keystore: ${ANDROID_KEYSTORE} (alias=${ANDROID_KEY_ALIAS:-vidaloca-upload})"
else
  echo "WARNING: ANDROID_KEYSTORE not set — building non-distribution test package."
fi

mkdir -p "${ARCHIVE_DIR}"

"${RUN_UAT}" BuildCookRun \
  -project="${UPROJECT}" \
  -noP4 \
  -platform=Android \
  -cookflavor=ASTC \
  -clientconfig=Shipping \
  -cook \
  -allmaps \
  -build \
  -stage \
  -pak \
  -package \
  -archive \
  -archivedirectory="${ARCHIVE_DIR}" \
  -utf8output \
  "${EXTRA_SIGNING_ARGS[@]}"

echo "Android package complete under: ${ARCHIVE_DIR}"
