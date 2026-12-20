#!/usr/bin/env bash
set -euo pipefail

ACA_API_BASE_URL="${ACA_API_BASE_URL:-${ACA_BASE_URL:-}}"
export ACA_API_BASE_URL

if [[ -z "${ACA_API_BASE_URL:-}" || ! "${ACA_API_BASE_URL}" =~ ^https://[^/]+ || "${ACA_API_BASE_URL}" == *example.com* || "${ACA_API_BASE_URL}" == *.example* || "${ACA_API_BASE_URL}" == *your-aca* || "${ACA_API_BASE_URL}" == *domain-backend* ]]; then
  echo "ACA_API_BASE_URL wajib berisi domain backend cloud HTTPS yang nyata, bukan placeholder." >&2
  exit 1
fi
cd "$(dirname "$0")/../android-app"
gradle clean testDebugUnitTest assembleRelease

OUT_DIR="../dist-android"
mkdir -p "$OUT_DIR"
UNIVERSAL_APK=$(find app/build/outputs/apk/release -maxdepth 1 -type f -name "*universal*.apk" -print -quit)
if [[ -z "$UNIVERSAL_APK" ]]; then echo "APK universal tidak ditemukan." >&2; exit 1; fi
cp "$UNIVERSAL_APK" "$OUT_DIR/ACA.AI-v2.3.0-universal.apk"

SDK_ROOT="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
APKSIGNER="${SDK_ROOT}/build-tools/36.0.0/apksigner"
AAPT="${SDK_ROOT}/build-tools/36.0.0/aapt"
[[ -x "$APKSIGNER" ]] || APKSIGNER="$(command -v apksigner || true)"
[[ -x "$AAPT" ]] || AAPT="$(command -v aapt || true)"
if [[ -z "$APKSIGNER" || ! -x "$APKSIGNER" || -z "$AAPT" || ! -x "$AAPT" ]]; then
  echo "Android Build Tools apksigner dan aapt wajib tersedia untuk verifikasi rilis." >&2
  exit 1
fi
"$APKSIGNER" verify --verbose --print-certs "$OUT_DIR/ACA.AI-v2.3.0-universal.apk"
"$AAPT" dump badging "$OUT_DIR/ACA.AI-v2.3.0-universal.apk" | grep -q "package: name='com.ltfgroup.acaai'" || {
  echo "Package ID APK tidak sesuai." >&2
  exit 1
}

cd "$OUT_DIR"
sha256sum *.apk > SHA256SUMS.txt
echo "Rilis Android v2.3.0 selesai. Cek $OUT_DIR/SHA256SUMS.txt"
