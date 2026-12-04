#!/usr/bin/env bash
# Packs the extension into dist/better-ada-<version>.zip.
# The same zip loads in Chrome (Web Store / unpacked) and Firefox (AMO / about:debugging).
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(python3 -c 'import json;print(json.load(open("extension/manifest.json"))["version"])')
mkdir -p dist
rm -f "dist/better-ada-$version.zip"
(cd extension && zip -qr "../dist/better-ada-$version.zip" . -x '.*')
echo "dist/better-ada-$version.zip"
