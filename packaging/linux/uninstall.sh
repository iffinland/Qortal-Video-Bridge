#!/bin/sh
# Removes a Qortal Video Bridge that install.sh put in your home folder.
APP_DIR="$HOME/.local/opt/qortal-video-bridge"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
CONFIG_HOME="${XDG_CONFIG_HOME:-$HOME/.config}"

if command -v systemctl >/dev/null 2>&1; then
  systemctl --user disable --now qortal-video-bridge.service >/dev/null 2>&1 || true
  rm -f "$CONFIG_HOME/systemd/user/qortal-video-bridge.service"
  systemctl --user daemon-reload >/dev/null 2>&1 || true
fi
# Stop a helper that runs without systemd, and wait until it is gone.
pkill -f "$APP_DIR/qvb-helper.mjs" 2>/dev/null || true
i=0
while pgrep -f "$APP_DIR/qvb-helper.mjs" >/dev/null 2>&1 && [ $i -lt 10 ]; do
  sleep 0.5
  i=$((i + 1))
done
pkill -9 -f "$APP_DIR/qvb-helper.mjs" 2>/dev/null || true
rm -f "$CONFIG_HOME/autostart/qortal-video-bridge.desktop" \
  "$DATA_HOME/applications/qortal-video-bridge.desktop" \
  "$DATA_HOME/icons/hicolor/scalable/apps/qortal-video-bridge.svg"
rm -rf "$APP_DIR"
# The downloaded tools (yt-dlp, ffmpeg) and settings:
rm -rf "$DATA_HOME/qortal-video-bridge"
echo "Qortal Video Bridge was removed."
