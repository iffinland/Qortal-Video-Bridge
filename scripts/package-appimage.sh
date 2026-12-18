#!/usr/bin/env bash
# Builds Qortal-Video-Bridge-x86_64.AppImage from the files that
# package-linux.sh staged. Runs appimagetool, so it is meant for the CI
# machine; set APPIMAGETOOL to use a copy you already checked.
set -euo pipefail
umask 022

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
APPIMAGETOOL_VERSION=1.9.1
APPIMAGETOOL_SHA256=ed4ce84f0d9caff66f50bcca6ff6f35aae54ce8135408b3fa33abfc3cb384eb0
CACHE="$ROOT_DIR/release/cache"
OUT="$ROOT_DIR/release/output"
STAGE="$ROOT_DIR/release/build/linux"
PKG=packaging/linux

[[ -d "$STAGE/app" ]] || { echo "Run scripts/package-linux.sh first."; exit 1; }

TOOL="${APPIMAGETOOL:-$CACHE/appimagetool-$APPIMAGETOOL_VERSION-x86_64.AppImage}"
if [[ -z "${APPIMAGETOOL:-}" ]]; then
  [[ -f "$TOOL" ]] || curl -fsSL -o "$TOOL" \
    "https://github.com/AppImage/appimagetool/releases/download/$APPIMAGETOOL_VERSION/appimagetool-x86_64.AppImage"
  echo "$APPIMAGETOOL_SHA256  $TOOL" | sha256sum -c --quiet -
  chmod +x "$TOOL"
fi

APPDIR="$STAGE/AppDir"
rm -rf "$APPDIR"
mkdir -p "$APPDIR"
cp -a "$STAGE/app" "$APPDIR/app"
cp "$PKG/install.sh" "$PKG/uninstall.sh" "$PKG/qortal-video-bridge.service" \
  "$PKG/qortal-video-bridge.desktop" "$APPDIR/app/"
cp website/assets/favicon.svg "$APPDIR/app/qortal-video-bridge.svg"
cp "$PKG/AppRun" "$APPDIR/AppRun"
cp website/assets/favicon.svg "$APPDIR/qortal-video-bridge.svg"
cp website/assets/favicon.svg "$APPDIR/.DirIcon"
cat > "$APPDIR/qortal-video-bridge.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Qortal Video Bridge
Comment=Install the helper that prepares videos for Qortal
Exec=qortal-video-bridge
Icon=qortal-video-bridge
Terminal=false
Categories=AudioVideo;Video;Network;
DESKTOP
chmod -R u=rwX,go=rX "$APPDIR"

APPIMAGE="$OUT/Qortal-Video-Bridge-x86_64.AppImage"
rm -f "$APPIMAGE"
ARCH=x86_64 APPIMAGE_EXTRACT_AND_RUN=1 "$TOOL" --no-appstream "$APPDIR" "$APPIMAGE"
(cd "$OUT" && sha256sum "$(basename "$APPIMAGE")")
