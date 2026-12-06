#!/usr/bin/env bash
# Build Simba.ipa for iPhone sideload (iMazing / Sideloadly).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

DERIVED="${ROOT}/build/DerivedData"
DIST="${ROOT}/dist"
IPA_OUT="${DIST}/Simba.ipa"

rm -rf "${ROOT}/build" "$DIST"
mkdir -p "$DIST" "${ROOT}/build/Payload"

echo "==> xcodebuild Release iphoneos (unsigned for sideload)"
set +e
xcodebuild \
  -project SimbaApp.xcodeproj \
  -scheme SimbaApp \
  -configuration Release \
  -sdk iphoneos \
  -derivedDataPath "$DERIVED" \
  -destination 'generic/platform=iOS' \
  CODE_SIGN_IDENTITY="-" \
  CODE_SIGNING_REQUIRED=NO \
  CODE_SIGNING_ALLOWED=NO \
  DEVELOPMENT_TEAM="" \
  ONLY_ACTIVE_ARCH=NO \
  build | tee "${ROOT}/build/xcodebuild.log"
BUILD_STATUS=${PIPESTATUS[0]}
set -e

if [[ "$BUILD_STATUS" -ne 0 ]]; then
  echo "ERROR: xcodebuild failed ($BUILD_STATUS)"
  tail -n 80 "${ROOT}/build/xcodebuild.log" || true
  exit "$BUILD_STATUS"
fi

APP_PATH="$(find "$DERIVED" -type d -name 'SimbaApp.app' | head -1 || true)"
if [[ -z "$APP_PATH" || ! -d "$APP_PATH" ]]; then
  echo "ERROR: SimbaApp.app not found"
  find "$DERIVED" -name '*.app' | head -20 || true
  exit 1
fi

echo "==> Packaging $APP_PATH"
rm -rf "${ROOT}/build/Payload"
mkdir -p "${ROOT}/build/Payload"
cp -R "$APP_PATH" "${ROOT}/build/Payload/"

# Ensure executable bit
chmod +x "${ROOT}/build/Payload/SimbaApp.app/SimbaApp" || true

(
  cd "${ROOT}/build"
  zip -r -9 "$IPA_OUT" Payload >/dev/null
)
cp "$IPA_OUT" "${DIST}/SimbaApp.ipa"

echo "==> IPA ready"
ls -lh "$DIST"
unzip -l "$IPA_OUT" | head -25
