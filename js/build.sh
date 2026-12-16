#!/bin/bash

set -e

cd "$(dirname "$0")"
OUT=${1:-../out/content}
export NODE_PATH="$PWD/node_modules"
ESBUILD="npx esbuild --bundle --format=iife --target=es2022 --log-level=warning"

mkdir -p "$OUT"
$ESBUILD demos/pixi-smoke.js --outfile="$OUT/demo.js"
$ESBUILD demos/screen-fx-demo.js --outfile="$OUT/screen-fx.js"
$ESBUILD demos/effects-demo.js --outfile="$OUT/effects.js"
$ESBUILD ../examples/whitewood/src/main.js --outfile=../examples/whitewood/media-controller/app.js
rsync -a ../examples/whitewood/media/ ../examples/whitewood/media-controller/media/
cp ../examples/whitewood/dev.html ../examples/whitewood/media-controller/index.html
$ESBUILD demos/three-demo.js --outfile="$OUT/three.js"
node dev.mjs --build
