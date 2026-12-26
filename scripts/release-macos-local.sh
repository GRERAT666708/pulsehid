#!/usr/bin/env bash
set -euo pipefail

# PulseHID local macOS Universal DMG release script
# Performs: Universal build (arm64 + x86_64) -> Developer ID signing -> Apple notarytool
# notarization -> stapler stapling -> codesign/spctl/stapler verification + SHA-256 output.

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

export PATH="$HOME/.cargo/bin:$HOME/.local/bin:$PATH"

NOTARY_PROFILE="${NOTARY_PROFILE:-pulsehid-notary}"
SIGNING_IDENTITY="${APPLE_SIGNING_IDENTITY:-}"

echo "==> [1/6] Checking Rust targets (aarch64 + x86_64)..."
INSTALLED_TARGETS="$(rustup target list --installed)"
for target in aarch64-apple-darwin x86_64-apple-darwin; do
  if ! grep -qx "$target" <<<"$INSTALLED_TARGETS"; then
    echo "Installing missing Rust target: $target"
    rustup target add "$target"
  fi
done

echo "==> [2/6] Detecting Developer ID Application signing identity..."
if [[ -z "$SIGNING_IDENTITY" ]]; then
  SIGNING_IDENTITY="$(security find-identity -v -p codesigning | sed -n 's/.*"\(Developer ID Application: [^"]*\)".*/\1/p' | head -n 1)"
fi
if [[ -z "$SIGNING_IDENTITY" ]]; then
  echo "ERROR: No 'Developer ID Application' certificate found in Keychain." >&2
  echo "Create one in Xcode -> Settings -> Accounts -> Manage Certificates -> '+' -> Developer ID Application," >&2
  echo "or via Apple Developer Portal + 'security import developerID_application.cer -k ~/Library/Keychains/login.keychain-db'." >&2
  exit 1
fi
echo "Using identity: $SIGNING_IDENTITY"

echo "==> [3/6] Verifying xcrun notarytool Keychain profile ($NOTARY_PROFILE)..."
if ! xcrun notarytool history --keychain-profile "$NOTARY_PROFILE" >/dev/null 2>&1; then
  echo "ERROR: Keychain profile '$NOTARY_PROFILE' not found or invalid." >&2
  echo "Run: xcrun notarytool store-credentials $NOTARY_PROFILE --team-id <YOUR_TEAM_ID>" >&2
  exit 1
fi

echo "==> [4/6] Building & signing Universal macOS App + DMG..."
APP_VERSION="$(node -p "require('./apps/desktop/src-tauri/tauri.conf.json').version")"
if [[ -z "$APP_VERSION" ]]; then
  echo "ERROR: Could not read version from apps/desktop/src-tauri/tauri.conf.json" >&2
  exit 1
fi
echo "Target release version: $APP_VERSION"

BUNDLE_DIR="apps/desktop/src-tauri/target/universal-apple-darwin/release/bundle"
APP_PATH="$BUNDLE_DIR/macos/PulseHID.app"
DMG_PATH="$BUNDLE_DIR/dmg/PulseHID_${APP_VERSION}_universal.dmg"
rm -f "$DMG_PATH"

export APPLE_SIGNING_IDENTITY="$SIGNING_IDENTITY"
pnpm --filter @pulsehid/desktop tauri build --target universal-apple-darwin --bundles app,dmg

if [[ ! -d "$APP_PATH" || ! -f "$DMG_PATH" ]]; then
  echo "ERROR: Expected Universal App or DMG not found: $DMG_PATH" >&2
  exit 1
fi

echo "==> [5/6] Submitting DMG to Apple Notarization service (waiting for approval)..."
xcrun notarytool submit "$DMG_PATH" --keychain-profile "$NOTARY_PROFILE" --wait

echo "==> Stapling notarization ticket to DMG and App..."
xcrun stapler staple "$DMG_PATH"
xcrun stapler staple "$APP_PATH"

echo "==> [6/6] Running Gatekeeper, codesign, lipo, and SHA-256 verification..."
lipo -info "$APP_PATH/Contents/MacOS/pulsehid"
codesign --verify --deep --strict --verbose=2 "$APP_PATH"
spctl --assess --type execute --verbose=4 "$APP_PATH"
xcrun stapler validate "$DMG_PATH"
xcrun stapler validate "$APP_PATH"

echo ""
echo "==================== RELEASE READY ===================="
echo "App: $APP_PATH"
echo "DMG: $DMG_PATH"
shasum -a 256 "$DMG_PATH"
echo "======================================================="
