#!/bin/bash
# The default training / evaluation data of W's control variate (tests/cv/README.md). Usage: tests/cv/run.sh <out dir> [lanes]
# Training: the calib199 games that are not evaluation games (stride 8, 32 futures a position) and fresh seeded games of every variant
# (seeds 9001.., positions every 2nd round). Evaluation (E_*): the line-noise games (ui191 + calib199 s1 / s103 / s122), stride 6.
set -e
R=$(cd "$(dirname "$0")/../.." && pwd); O=${1:?out dir}; L=${2:-3}; mkdir -p "$O"
{
  for f in "$R"/tests/evals/calib199/*.json.gz; do b=$(basename "$f" | cut -d- -f1)
    case $b in s1|s100|s103|s108|s113|s118|s122|s128) ;; *) echo "--fixture $f --stride 8 --out $O/T_$b.jsonl";; esac; done
  for v in c3 c56 sea rsea; do for s in 9001 9013; do echo "--variant $v --from $s --n 12 --out $O/T_${v}_$s.jsonl"; done; done
  for v in c4 lake shape; do echo "--variant $v --from 9001 --n 12 --out $O/T_${v}_9001.jsonl"; done
  for f in s1-beginner+simple+intermediate-learner-p10 s103-beginner+simple+intermediate-solid-p10 s122-expert+expert+expert-solid-p10; do
    echo "--fixture $R/tests/evals/calib199/$f.json.gz --stride 6 --out $O/E_${f%%-*}.jsonl"; done
  echo "--fixture $R/tests/fixtures/ui191-game.json --stride 6 --out $O/E_ui191.jsonl"
} | xargs -P "$L" -L 1 node --no-warnings "$R/tests/cv/gen.mjs"
