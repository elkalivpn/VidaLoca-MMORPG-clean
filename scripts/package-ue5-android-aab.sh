#!/usr/bin/env bash
set -euo pipefail

# Package signed Google Play Android App Bundle (.aab) for VidaLoca UE 5.5
# Required environment variables before running on macOS/Windows/Linux build machine:
#   UE5_ROOT           - Path to Unreal Engine 5.5 install (e.g. "/Users/Shared/Epic Games/UE_5.5")
#   ANDROID_KEYSTORE   - Path to upload-keystore.jks (NOT committed to git)
#   ANDROID_KEY_ALIAS  - Key alias (e.g. "vidaloca-upload")
#   ANDROID_STORE_PASS - Keystore password
#   ANDROID_KEY_PASS   - Key password
# Optional:
#   DISTRIBUTION=1     - Require distribution signing variables and fail if unset

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
UPROJECT="${REPO_ROOT}/ue5-client/VidaLoca.uproject"
ARCHIVE_DIR="${REPO_ROOT}/dist/android-aab"
SIGNING_DIR="${REPO_ROOT}/ue5-client/Build/Android"
SIGNING_XML="${SIGNING_DIR}/SigningConfig.xml"

cleanup() {
  if [[ -f "${SIGNING_XML}" ]]; then
    rm -f "${SIGNING_XML}"
  fi
}
trap cleanup EXIT INT TERM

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
IS_DISTRIBUTION=0
if [[ -n "${ANDROID_KEYSTORE:-}" || "${DISTRIBUTION:-0}" == "1" || "${DISTRIBUTION:-false}" == "true" ]]; then
  IS_DISTRIBUTION=1
fi

if [[ "${IS_DISTRIBUTION}" -eq 1 ]]; then
  if [[ -z "${ANDROID_KEYSTORE:-}" ]]; then
    echo "ERROR: ANDROID_KEYSTORE must be set for distribution builds." >&2
    exit 1
  fi
  if [[ ! -f "${ANDROID_KEYSTORE}" ]]; then
    echo "ERROR: ANDROID_KEYSTORE file does not exist: ${ANDROID_KEYSTORE}" >&2
    exit 1
  fi
  if [[ -z "${ANDROID_KEY_ALIAS:-}" ]]; then
    echo "ERROR: ANDROID_KEY_ALIAS must be set for distribution builds." >&2
    exit 1
  fi
  if [[ -z "${ANDROID_STORE_PASS:-}" ]]; then
    echo "ERROR: ANDROID_STORE_PASS must be set for distribution builds." >&2
    exit 1
  fi
  if [[ -z "${ANDROID_KEY_PASS:-}" ]]; then
    echo "ERROR: ANDROID_KEY_PASS must be set for distribution builds." >&2
    exit 1
  fi

  KEYSTORE_ABS="$(cd "$(dirname "${ANDROID_KEYSTORE}")" && pwd)/$(basename "${ANDROID_KEYSTORE}")"
  mkdir -p "${SIGNING_DIR}"

  python3 - "${SIGNING_XML}" "${KEYSTORE_ABS}" "${ANDROID_KEY_ALIAS}" "${ANDROID_STORE_PASS}" "${ANDROID_KEY_PASS}" <<'PYEOF'
import os
import sys
from xml.sax.saxutils import escape

out_path, keystore, alias, store_pass, key_pass = sys.argv[1:6]
xml_body = f"""<?xml version="1.0" encoding="utf-8"?>
<SigningConfig xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">
  <KeyStore>{escape(keystore)}</KeyStore>
  <KeyAlias>{escape(alias)}</KeyAlias>
  <KeyStorePassword>{escape(store_pass)}</KeyStorePassword>
  <KeyPassword>{escape(key_pass)}</KeyPassword>
</SigningConfig>
"""
fd = os.open(out_path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
with os.fdopen(fd, "w", encoding="utf-8") as fh:
    fh.write(xml_body)
PYEOF

  EXTRA_SIGNING_ARGS+=("-distribution")
  echo "Using distribution signing keystore: ${KEYSTORE_ABS} (alias=${ANDROID_KEY_ALIAS})"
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
