#!/bin/bash

set -e

cd "$(dirname "$0")/.."
VPX_APP=${VPX_APP:-/Applications/VPinballX_BGFX.app}
PLUGINS=${PLUGINS:-$HOME/Library/Application Support/VPinballX/10.9/plugins}

cmake --build build/macos-arm64
./js/build.sh
rm -rf "$PLUGINS/jsmedia"
mkdir -p "$PLUGINS/jsmedia"
cp build/macos-arm64/jsmedia/* "$PLUGINS/jsmedia/"
"$VPX_APP/Contents/MacOS/$(basename "$VPX_APP" .app)" -Play "$PWD/examples/whitewood/table"
