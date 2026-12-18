#!/usr/bin/env bash
# Builds the Linux helper packages: a .deb (Debian, Ubuntu, Mint) and a
# portable .tar.gz with install.sh for other distributions.
set -euo pipefail
umask 022

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
VERSION="$(node -p "require('./package.json').version")"
NODE_VERSION="${NODE_VERSION:-26.15.1}"
ARCH="x64"
DEB_ARCH="amd64"
CACHE="$ROOT_DIR/release/cache"
OUT="$ROOT_DIR/release/output"
STAGE="$ROOT_DIR/release/build/linux"
PKG=packaging/linux

mkdir -p "$CACHE" "$OUT"
rm -rf "$STAGE"

# 1. Node runtime, checked against the official SHASUMS256.txt.
NODE_DIST="node-v$NODE_VERSION-linux-$ARCH"
NODE_TARBALL="$CACHE/$NODE_DIST.tar.xz"
SUMS="$CACHE/node-v$NODE_VERSION-SHASUMS256.txt"
[[ -f "$SUMS" ]] || curl -fsSL -o "$SUMS" "https://nodejs.org/dist/v$NODE_VERSION/SHASUMS256.txt"
[[ -f "$NODE_TARBALL" ]] || curl -fsSL -o "$NODE_TARBALL" "https://nodejs.org/dist/v$NODE_VERSION/$NODE_DIST.tar.xz"
(cd "$CACHE" && grep " $NODE_DIST.tar.xz\$" "$SUMS" | sha256sum -c --quiet -)
tar -xJf "$NODE_TARBALL" -C "$CACHE" "$NODE_DIST/bin/node" "$NODE_DIST/LICENSE"

# 2. The helper bundle.
node scripts/build-helper.mjs "$STAGE/app/qvb-helper.mjs" >/dev/null

APP="$STAGE/app"
cp "$CACHE/$NODE_DIST/bin/node" "$APP/node"
cp "$CACHE/$NODE_DIST/LICENSE" "$APP/NODE-LICENSE"
cp "$PKG/qortal-video-bridge" "$APP/"
echo "$VERSION" > "$APP/VERSION"
chmod 755 "$APP/node" "$APP/qortal-video-bridge"
chmod 644 "$APP/qvb-helper.mjs" "$APP/qvb-helper.mjs.LEGAL.txt" "$APP/NODE-LICENSE" "$APP/VERSION"

# 3. The .deb.
DEB="$STAGE/deb"
mkdir -p "$DEB/DEBIAN" "$DEB/opt" "$DEB/usr/bin" "$DEB/usr/lib/systemd/user" \
  "$DEB/usr/share/applications" "$DEB/usr/share/icons/hicolor/scalable/apps" \
  "$DEB/usr/share/icons/hicolor/256x256/apps" "$DEB/usr/share/doc/qortal-video-bridge"
cp -a "$APP" "$DEB/opt/qortal-video-bridge"
ln -s /opt/qortal-video-bridge/qortal-video-bridge "$DEB/usr/bin/qortal-video-bridge"
sed "s|@APP_DIR@|/opt/qortal-video-bridge|g" "$PKG/qortal-video-bridge.service" \
  > "$DEB/usr/lib/systemd/user/qortal-video-bridge.service"
sed "s|@APP_DIR@|/opt/qortal-video-bridge|g" "$PKG/qortal-video-bridge.desktop" \
  > "$DEB/usr/share/applications/qortal-video-bridge.desktop"
cp website/assets/favicon.svg "$DEB/usr/share/icons/hicolor/scalable/apps/qortal-video-bridge.svg"
rsvg-convert -w 256 -h 256 website/assets/favicon.svg \
  -o "$DEB/usr/share/icons/hicolor/256x256/apps/qortal-video-bridge.png"
cat > "$DEB/usr/share/doc/qortal-video-bridge/copyright" <<COPY
Qortal Video Bridge helper $VERSION
Source: https://github.com/iffinland/Qortal-Video-Bridge

Includes Node.js $NODE_VERSION (/opt/qortal-video-bridge/node), whose license
is in /opt/qortal-video-bridge/NODE-LICENSE. Licenses of the bundled
JavaScript packages are in /opt/qortal-video-bridge/qvb-helper.mjs.LEGAL.txt.
yt-dlp and, if needed, ffmpeg are downloaded by the helper at first start.
COPY
install -m 755 "$PKG/postinst" "$PKG/prerm" "$DEB/DEBIAN/"
chmod -R u=rwX,go=rX "$DEB" "$APP"
INSTALLED_KB=$(du -sk "$DEB" | cut -f1)
cat > "$DEB/DEBIAN/control" <<CONTROL
Package: qortal-video-bridge
Version: $VERSION
Section: video
Priority: optional
Architecture: $DEB_ARCH
Depends: libc6 (>= 2.28), ffmpeg, xdg-utils
Recommends: systemd
Installed-Size: $INSTALLED_KB
Maintainer: Qortal Video Bridge <noreply@qortal-video-bridge.invalid>
Homepage: https://github.com/iffinland/Qortal-Video-Bridge
Description: Helper that prepares videos for Qortal Video Bridge
 Runs in the background on this computer and prepares videos from YouTube,
 Rumble, Odysee, BitChute, PeerTube and other sites for the Qortal Video
 Bridge app in Qortal Hub. It starts by itself at login and keeps its video
 downloader up to date.
CONTROL
# Stable names: the app links to releases/latest/download/<name>.
DEB_FILE="$OUT/qortal-video-bridge_${DEB_ARCH}.deb"
fakeroot dpkg-deb --root-owner-group -Zxz --build "$DEB" "$DEB_FILE" >/dev/null

# 4. The portable archive.
PORTABLE_NAME="qortal-video-bridge-$VERSION-linux-$ARCH"
PORTABLE="$STAGE/$PORTABLE_NAME"
cp -a "$APP" "$PORTABLE"
cp "$PKG/install.sh" "$PKG/uninstall.sh" "$PKG/qortal-video-bridge.service" \
  "$PKG/qortal-video-bridge.desktop" "$PORTABLE/"
cp website/assets/favicon.svg "$PORTABLE/qortal-video-bridge.svg"
cat > "$PORTABLE/README.txt" <<README
Qortal Video Bridge helper $VERSION for Linux

Debian, Ubuntu or Linux Mint: use qortal-video-bridge_amd64.deb instead.

Other Linux: open a terminal in this folder and run
  ./install.sh
The helper then starts by itself at every login, and its page opens in the
browser. To remove it later: ~/.local/opt/qortal-video-bridge/uninstall.sh
README
TAR_FILE="$OUT/qortal-video-bridge-linux-$ARCH.tar.gz"
tar -czf "$TAR_FILE" -C "$STAGE" "$PORTABLE_NAME"

(cd "$OUT" && sha256sum "$(basename "$DEB_FILE")" "$(basename "$TAR_FILE")")
