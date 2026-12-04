#!/usr/bin/env bash
# Renders the Chrome Web Store images from store/src/*.html with headless Chrome, at exact sizes:
#   store/images/screenshot-1..5.png (1280x800), promo-small-440x280.png, promo-marquee-1400x560.png
set -euo pipefail
cd "$(dirname "$0")"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
PROFILE="$(mktemp -d)"
trap 'rm -rf "$PROFILE"' EXIT
mkdir -p images
src="file://$PWD/src"

shot() { # url width height out
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --no-first-run --no-default-browser-check \
    --user-data-dir="$PROFILE" --force-device-scale-factor=1 --virtual-time-budget=1500 \
    --window-size="$2,$3" --screenshot="$PWD/images/$4" "$1" >/dev/null 2>&1
  echo "images/$4"
}

for n in 1 2 3 4 5; do shot "$src/screenshot.html?n=$n" 1280 800 "screenshot-$n.png"; done
shot "$src/promo.html?size=small" 440 280 "promo-small-440x280.png"
shot "$src/promo.html?size=marquee" 1400 560 "promo-marquee-1400x560.png"

# Extension icons (transparent), written straight into the extension.
icon() { # size
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --no-first-run --no-default-browser-check \
    --user-data-dir="$PROFILE" --force-device-scale-factor=1 --default-background-color=00000000 \
    --window-size="$1,$1" --screenshot="$PWD/../extension/icons/icon$1.png" "$src/icon.html?s=$1" >/dev/null 2>&1
  echo "extension/icons/icon$1.png"
}
for s in 16 32 48 128; do icon "$s"; done
