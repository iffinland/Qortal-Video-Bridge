#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUTPUT_DIR="$ROOT_DIR/release/output"
VERSION="$(node -p "require('./package.json').version")"
KIT_DIR="$OUTPUT_DIR/starter-kit"
ZIP_PATH="$OUTPUT_DIR/qortal-video-bridge-starter-kit-v$VERSION.zip"
APP_ZIP_NAME="qortal-video-bridge-app-v$VERSION.zip"
APP_ZIP_PATH="$OUTPUT_DIR/$APP_ZIP_NAME"

if [[ ! -d "$ROOT_DIR/dist" ]]; then
  echo "Missing dist/. Run 'npm run build' first."
  exit 1
fi

mkdir -p "$OUTPUT_DIR"
rm -rf "$KIT_DIR"
rm -rf "$OUTPUT_DIR/tester-kit"
rm -f "$OUTPUT_DIR/videobox-bridge-tester-kit.zip"
mkdir -p \
  "$KIT_DIR/helper" \
  "$KIT_DIR/helper/src/types"

rm -f "$APP_ZIP_PATH"
(
  cd "$ROOT_DIR/dist"
  zip -qr "$APP_ZIP_PATH" . -x '*.zip'
)

cp "$APP_ZIP_PATH" "$KIT_DIR/$APP_ZIP_NAME"

cp "$ROOT_DIR/package.json" "$KIT_DIR/helper/package.json"
cp "$ROOT_DIR/package-lock.json" "$KIT_DIR/helper/package-lock.json"
cp "$ROOT_DIR/tsconfig.json" "$KIT_DIR/helper/tsconfig.json"
cp "$ROOT_DIR/tsconfig.server.json" "$KIT_DIR/helper/tsconfig.server.json"
cp "$ROOT_DIR/.env.example" "$KIT_DIR/helper/.env.example"
cp -R "$ROOT_DIR/server" "$KIT_DIR/helper/server"
cp "$ROOT_DIR/src/types/video.ts" "$KIT_DIR/helper/src/types/video.ts"
cp "$ROOT_DIR/src/types/helper.ts" "$KIT_DIR/helper/src/types/helper.ts"

rm -f "$KIT_DIR/helper/server/.env"

cp "$ROOT_DIR/release/tester-kit/QUICK-START.md" "$KIT_DIR/QUICK-START.md"

cat > "$KIT_DIR/helper/start-helper.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"
npm install
npm run server
EOF
chmod +x "$KIT_DIR/helper/start-helper.sh"

cat > "$KIT_DIR/start-helper.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/helper"
./start-helper.sh
EOF
chmod +x "$KIT_DIR/start-helper.sh"

cat > "$KIT_DIR/README.txt" <<EOF
Qortal Video Bridge Starter Kit v$VERSION

Contents:
- $APP_ZIP_NAME
- helper
- QUICK-START.md

Start here:
- QUICK-START.md
EOF

rm -f "$ZIP_PATH"
(
  cd "$OUTPUT_DIR"
  zip -qr "$(basename "$ZIP_PATH")" starter-kit
)

echo "Starter kit created:"
echo "  Folder: $KIT_DIR"
echo "  Zip:    $ZIP_PATH"
echo "  App:    $APP_ZIP_PATH"
