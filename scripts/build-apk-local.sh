#!/usr/bin/env bash
# Build APK ACA.AI di komputer sendiri (Linux/macOS/WSL).
# Syarat: JDK 17, Android SDK (platforms;android-36, build-tools;36.0.0), Gradle 8.11.1+
set -euo pipefail
cd "$(dirname "$0")/.."

export ACA_API_BASE_URL="${ACA_API_BASE_URL:-https://restless-wind-ba5aaca-ai-proxy.ltfcreativeproduction.workers.dev}"
export ACA_VERSION_NAME="${ACA_VERSION_NAME:-2.3.1}"
export ACA_VERSION_CODE="${ACA_VERSION_CODE:-231}"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
[[ -d "$SDK" ]] || { echo "Set ANDROID_HOME ke folder Android SDK." >&2; exit 1; }

KS_DIR="$HOME/.aca-ai-keystore"; mkdir -p "$KS_DIR"
KS="$KS_DIR/release.keystore"
if [[ ! -f "$KS" ]]; then
  PASS="acaai-$(openssl rand -hex 8)"
  keytool -genkeypair -keystore "$KS" -alias aca -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$PASS" -keypass "$PASS" -dname "CN=ACA.AI, OU=LTF GROUP, O=LTF GROUP, C=ID"
  printf '%s' "$PASS" > "$KS_DIR/password.txt"; chmod 600 "$KS_DIR/password.txt"
  echo "Keystore dibuat di $KS_DIR (SIMPAN & BACKUP, dipakai untuk semua update)."
fi
PASS="$(cat "$KS_DIR/password.txt")"
export ACA_KEYSTORE_PATH="$KS" ACA_KEYSTORE_PASSWORD="$PASS" ACA_KEY_ALIAS=aca ACA_KEY_PASSWORD="$PASS"

( cd android-app && gradle assembleRelease )
mkdir -p dist-android
APK=$(find android-app/app/build/outputs/apk/release -name '*universal*.apk' -print -quit)
cp "$APK" "dist-android/ACA.AI-v${ACA_VERSION_NAME}-universal.apk"
"$SDK/build-tools/36.0.0/apksigner" verify --print-certs "dist-android/ACA.AI-v${ACA_VERSION_NAME}-universal.apk"
( cd dist-android && sha256sum *.apk > SHA256SUMS.txt )
echo "Selesai: dist-android/ACA.AI-v${ACA_VERSION_NAME}-universal.apk"
