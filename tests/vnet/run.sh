#!/bin/bash
# The value network's training data (tests/vnet/README.md). Usage: tests/vnet/run.sh <out dir> [lanes]
# Seeded games of every board and seat count (seeds 20001.., 8 positions a game) and the calib199 games that are not line-noise games
# (20 positions each), every position labelled with W at 256 futures (gen.mjs). ~2900 positions; ~3 CPU hours.
set -e
R=$(cd "$(dirname "$0")/../.." && pwd); O=${1:?out dir}; L=${2:-3}; mkdir -p "$O"
{
  for vn in c4:90 c3:30 c56:36 lake:18 isthmus:18 shape:24 sea:36 rsea:30; do v=${vn%%:*}; n=${vn##*:}
    for ((a = 0; a < n; a += 6)); do s=$((20001 + a)); m=$((n - a < 6 ? n - a : 6)); echo "--variant $v --from $s --n $m --k 8 --F 256 --out $O/$v-$s.jsonl"; done; done
  for f in "$R"/tests/evals/calib199/*.json.gz; do b=$(basename "$f" | cut -d- -f1)
    case $b in s1|s103|s108|s122) ;; *) echo "--fixture $f --k 20 --F 256 --out $O/fx-$b.jsonl";; esac; done
} | xargs -P "$L" -L 1 node --no-warnings "$R/tests/vnet/gen.mjs"
