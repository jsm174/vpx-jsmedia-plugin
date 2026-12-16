#!/bin/bash

set -e

cd "$(dirname "$0")/../.."
RUN=${RUN:-./build/macos-arm64/jsrt_run}
APP=${APP:-examples/whitewood/media-controller}
OUT=${OUT:-out}
B() { printf -- '--post\n%s:bcp:%s\n' "$1" "$2"; }
SLIDE() { B "$1" "trigger?json={\"name\": \"slides_play\", \"settings\": {\"$2\": {\"action\": \"play\", \"expire\": $3}}}"; }
SOUND() { B "$1" "trigger?json={\"name\": \"sounds_play\", \"settings\": {\"$2\": {\"action\": \"play\"}}}"; }
VAR() { B "$1" "player_variable?name=$2&player_num=int:1&value=int:$3"; }
ARGS=()
while IFS= read -r line; do ARGS+=("$line"); done < <(
   printf -- '--post\n5:connect\n'
   SLIDE 8 attract 0
   SOUND 8 music
   B 300 'player_added?player_num=int:1'
   B 301 'ball_start?player_num=int:1&ball=int:1'
   VAR 302 score 0
   VAR 302 spins 0
   SLIDE 302 game 0
   SOUND 302 start
   for i in $(seq 1 24); do
      VAR $((400 + i * 8)) score $((i * 100))
      VAR $((400 + i * 8)) spins $i
      SOUND $((400 + i * 8)) spinner
   done
   VAR 600 score 7500
   VAR 600 spins 0
   SLIDE 600 jackpot 3
   SOUND 600 jackpot
   VAR 820 score 7510
   SLIDE 820 sling 1
   SOUND 820 sling
   SLIDE 900 attract 0
)
"$RUN" --root "$APP" --script app.js --size 1280x720 --screen DefaultDisplay:1280x720 --screen mini:480x800 \
   --frames 1260 --realtime --wav "$OUT/whitewood.wav" "${ARGS[@]}" \
   --shot 120:"$OUT/whitewood-boot.png" --shot 260:"$OUT/whitewood-attract.png" --shot 560:"$OUT/whitewood-game.png" --shot 640:"$OUT/whitewood-jackpot.png" --shot 850:"$OUT/whitewood-sling.png" --shot 960:"$OUT/whitewood-game-over.png" \
   --shot 120:mini="$OUT/whitewood-mini-boot.png" --shot 260:mini="$OUT/whitewood-mini-attract.png" --shot 560:mini="$OUT/whitewood-mini-game.png" --shot 620:mini="$OUT/whitewood-mini-jackpot.png" --shot 960:mini="$OUT/whitewood-mini-game-over.png" "$@"
