#!/usr/bin/env bash
# Builds the Windows helper installer (QortalVideoBridge-Setup.exe)
# with NSIS. Set MAKENSIS (and NSISDIR) when makensis is not in PATH.
set -euo pipefail
umask 022

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
VERSION="$(node -p "require('./package.json').version")"
NODE_VERSION="${NODE_VERSION:-26.15.1}"
MAKENSIS="${MAKENSIS:-makensis}"
CACHE="$ROOT_DIR/release/cache"
OUT="$ROOT_DIR/release/output"
STAGE="$ROOT_DIR/release/build/windows"
APP="$STAGE/app"

mkdir -p "$CACHE" "$OUT"
rm -rf "$STAGE"
mkdir -p "$APP"

# 1. Node runtime, checked against the official SHASUMS256.txt.
NODE_DIST="node-v$NODE_VERSION-win-x64"
NODE_ZIP="$CACHE/$NODE_DIST.zip"
SUMS="$CACHE/node-v$NODE_VERSION-SHASUMS256.txt"
[[ -f "$SUMS" ]] || curl -fsSL -o "$SUMS" "https://nodejs.org/dist/v$NODE_VERSION/SHASUMS256.txt"
[[ -f "$NODE_ZIP" ]] || curl -fsSL -o "$NODE_ZIP" "https://nodejs.org/dist/v$NODE_VERSION/$NODE_DIST.zip"
(cd "$CACHE" && grep " $NODE_DIST.zip\$" "$SUMS" | sha256sum -c --quiet -)
unzip -q -o -j "$NODE_ZIP" "$NODE_DIST/node.exe" "$NODE_DIST/LICENSE" -d "$STAGE/node"
# Its own name, so the installer can stop this helper and no other Node program.
cp "$STAGE/node/node.exe" "$APP/qvb-node.exe"
cp "$STAGE/node/LICENSE" "$APP/NODE-LICENSE.txt"

# 2. The helper bundle and icon.
node scripts/build-helper.mjs "$APP/qvb-helper.mjs" >/dev/null
echo "$VERSION" > "$APP/VERSION"
for size in 16 32 48 256; do
  rsvg-convert -w $size -h $size website/assets/favicon.svg -o "$STAGE/icon-$size.png"
done
convert "$STAGE"/icon-{16,32,48,256}.png "$STAGE/qvb.ico"

# 3. Launcher, then installer.
VERSION_4="$(echo "$VERSION" | sed -E 's/^([0-9]+)\.([0-9]+)\.([0-9]+).*/\1.\2.\3.0/')"
DEFINES=(-DVERSION="$VERSION" -DVERSION_4="$VERSION_4" -DBUILD_DIR="$STAGE")
"$MAKENSIS" -V2 "${DEFINES[@]}" -DOUT_DIR="$STAGE" packaging/windows/launcher.nsi
"$MAKENSIS" -V2 "${DEFINES[@]}" -DOUT_DIR="$OUT" packaging/windows/installer.nsi

(cd "$OUT" && sha256sum QortalVideoBridge-Setup.exe)
