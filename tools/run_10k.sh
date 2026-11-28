#!/usr/bin/env bash
# Mass generation of 10 000 XI-style slide variants.
# Usage: COOL_PREZA_ENGINE=/path/to/cool-preza/engine \
#        ROOT=/path/to/shards ./tools/run_10k.sh
# Renders 20 shards x 500 slides in waves of 4, then aggregates index.json
# and gallery.html into backend/static/variants/ for GET /api/variants.
set -u
cd "$(dirname "$0")/.."
ROOT="${ROOT:-$PWD/.variant-shards-10k}"
ENGINE="${COOL_PREZA_ENGINE:-$HOME/.claude/skills/cool-preza/engine}"
C="$ENGINE/concepts"
mkdir -p "$ROOT"

concept_for() {
  case "$1" in
    1|2) echo "" ;;
    3|4) echo "$C/cosmos.py" ;;
    5|6) echo "$C/photoart.py" ;;
    7|8) echo "$C/typography.py" ;;
    9|10) echo "$C/schematics.py" ;;
    11|12) echo "$C/data.py" ;;
    13|14|15) echo "$C/surreal.py" ;;
    16|17) echo "$C/maps.py" ;;
    18|19|20) echo "$C/poster.py" ;;
  esac
}

run_shard() {
  local n="$1" c extra=()
  c=$(concept_for "$n")
  [ -n "$c" ] && extra=(--concept "$c")
  python3 tools/generate_variants.py \
    --shard "$n" --total 20 --count-per-shard 500 \
    --seeds-dir backend/static/assets/_sources \
    --art-dir backend/static/assets/gen \
    --engine "$ENGINE" \
    --out "$ROOT/shard_$(printf '%02d' "$n")" "${extra[@]}" \
    > "$ROOT/shard_$(printf '%02d' "$n").log" 2>&1
  echo "$n:$?"
}

for wave in "1 2 3 4" "5 6 7 8" "9 10 11 12" "13 14 15 16" "17 18 19 20"; do
  echo "=== wave $wave $(date -u +%H:%M:%S) ==="
  pids=()
  for n in $wave; do run_shard "$n" & pids+=($!); done
  for p in "${pids[@]}"; do wait "$p"; done
done

echo "=== aggregate $(date -u +%H:%M:%S) ==="
python3 tools/aggregate_variants.py --root "$ROOT" --expect 10000
echo "=== DONE $(date -u +%H:%M:%S) ==="
