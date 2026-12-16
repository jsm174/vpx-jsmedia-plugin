#!/bin/bash

set -e

cd "$(dirname "$0")/.."
RUN=${RUN:-./build/macos-arm64/jsrt_run}
FRAMES=$(mktemp -d)
trap 'rm -rf "$FRAMES"' EXIT

./js/build.sh
SHOTS=()
for i in $(seq 0 239); do SHOTS+=(--shot "$i:$FRAMES/$(printf %04d "$i").png"); done
"$RUN" --root out/content --script three.js --size 640x360 --fps 30 --frames 240 "${SHOTS[@]}" > /dev/null
ffmpeg -loglevel error -y -framerate 30 -i "$FRAMES/%04d.png" -c:v libx264 -crf 28 -preset slow -pix_fmt yuv420p -movflags +faststart examples/whitewood/media/attract.mp4
ffmpeg -loglevel error -y \
   -f lavfi -i "aevalsrc=0.45*sin(2*PI*(150*t+500*t*t))*(1-exp(-30*t))*(1-t/0.75):s=48000:d=0.75" \
   -f lavfi -i "aevalsrc=0.22*(sin(2*PI*523.25*t)+sin(2*PI*659.25*t)+sin(2*PI*783.99*t)+0.5*sin(2*PI*1046.5*t))*exp(-2.5*t):s=48000:d=1.3" \
   -filter_complex "[0][1]concat=n=2:v=0:a=1,aformat=channel_layouts=stereo,afade=t=out:st=1.85:d=0.2" \
   -c:a aac -b:a 128k examples/whitewood/media/jackpot.m4a
ffmpeg -loglevel error -y \
   -f lavfi -i "aevalsrc=0.25*(sin(2*PI*2400*t)+0.6*sin(2*PI*3900*t))*exp(-90*t):s=48000:d=0.06" \
   -af aformat=channel_layouts=stereo -c:a pcm_s16le examples/whitewood/media/spinner.wav
ffmpeg -loglevel error -y \
   -f lavfi -i "aevalsrc=0.3*(sin(2*PI*988*t)+0.5*sin(2*PI*1976*t))*exp(-9*t):s=48000:d=0.12" \
   -f lavfi -i "aevalsrc=0.3*(sin(2*PI*1319*t)+0.5*sin(2*PI*2637*t))*exp(-6*t):s=48000:d=0.5" \
   -filter_complex "[0][1]concat=n=2:v=0:a=1,aformat=channel_layouts=stereo" \
   -c:a aac -b:a 128k examples/whitewood/media/sling.m4a
ls -l examples/whitewood/media
