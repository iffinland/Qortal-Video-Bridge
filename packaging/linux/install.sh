#!/bin/sh
# Installs Qortal Video Bridge for this user only (no administrator needed).
set -e
SOURCE=$(dirname "$(readlink -f "$0")")
APP_DIR="$HOME/.local/opt/qortal-video-bridge"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
CONFIG_HOME="${XDG_CONFIG_HOME:-$HOME/.config}"

echo "Installing Qortal Video Bridge to $APP_DIR"
mkdir -p "$APP_DIR"
for file in node qvb-helper.mjs qvb-helper.mjs.LEGAL.txt qortal-video-bridge VERSION NODE-LICENSE uninstall.sh; do
  cp "$SOURCE/$file" "$APP_DIR/$file"
done
chmod +x "$APP_DIR/node" "$APP_DIR/qortal-video-bridge" "$APP_DIR/uninstall.sh"

mkdir -p "$DATA_HOME/applications" "$DATA_HOME/icons/hicolor/scalable/apps"
cp "$SOURCE/qortal-video-bridge.svg" "$DATA_HOME/icons/hicolor/scalable/apps/"
sed "s|@APP_DIR@|$APP_DIR|g" "$SOURCE/qortal-video-bridge.desktop" \
  > "$DATA_HOME/applications/qortal-video-bridge.desktop"

if command -v systemctl >/dev/null 2>&1 && systemctl --user show-environment >/dev/null 2>&1; then
  mkdir -p "$CONFIG_HOME/systemd/user"
  sed "s|@APP_DIR@|$APP_DIR|g" "$SOURCE/qortal-video-bridge.service" \
    > "$CONFIG_HOME/systemd/user/qortal-video-bridge.service"
  systemctl --user daemon-reload
  systemctl --user enable qortal-video-bridge.service >/dev/null 2>&1
  systemctl --user restart qortal-video-bridge.service
else
  # No systemd: start the helper at login through the desktop's autostart.
  mkdir -p "$CONFIG_HOME/autostart"
  {
    echo "[Desktop Entry]"
    echo "Type=Application"
    echo "Name=Qortal Video Bridge helper"
    echo "Exec=$APP_DIR/node $APP_DIR/qvb-helper.mjs"
    echo "NoDisplay=true"
    echo "X-GNOME-Autostart-enabled=true"
  } > "$CONFIG_HOME/autostart/qortal-video-bridge.desktop"
fi

echo "Done. Opening the helper page..."
# Detached, so the helper keeps running after an AppImage closes.
nohup setsid "$APP_DIR/qortal-video-bridge" >/dev/null 2>&1 &
sleep 1
