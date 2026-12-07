# The value network V and the line smoother (v2.0.41)

The question: can a value network V(state, seat), distilled from the review's estimator W (src/sim/mc/w.js), make the review's
win-chance line more accurate than W with the control variate (cv) alone, at the same compute?

Short answer: **V on its own does not** (its error, about 12 points of win chance against W, is four times W's own noise, so it
adds almost nothing pointwise). What does is reading **the whole line** at once: W's noise at neighbouring positions is weakly
correlated, so a state-space smoother of the stored W values (src/review/line-smooth.js, shipped) cuts the line's error from
3.90 to 2.82 points at no worker cost; with known events (rolls, the robber, discards, cards played) kept as change points, so key
moments keep a roll's effect on its step, 3.02 (shipped, see "Steps, key moments and jumps"). V is kept here as a measurement tool only; it is not shipped.

## Files

| file | what |
|---|---|
| gen.mjs | the dataset: positions of seeded games of every variant (and review fixtures), each labelled with W at 256 futures (label seed 4242) and its se |
| run.sh | the data plan used (`tests/vnet/run.sh <out dir> [lanes]`, ~2900 positions, ~3 CPU hours) |
| feats.mjs | features (`DV=1` for the decider-view columns) |
| vnet.js | V's features (107 per seat: the leaf model's + Seafarers + what W's futures depend on), the softmax over seats, phase / group |
| lib.mjs | plain-JS histogram GBM (second order, soft-label cross-entropy over seats) and a small MLP (Adam) |
| train.mjs | cross-validation holding out whole games, reports, `--oof`, `--write` (model to tests/vnet/vnet-model.js, not committed) |
| tune-smooth.mjs | fits the smoother's step sizes without a reference (two seeds of the same games) |
| ../smooth2041.mjs | the smoother's unit checks |

Reproduce:

    tests/vnet/run.sh /tmp/vdata 3
    DV=1 node tests/vnet/feats.mjs /tmp/ftdv.json /tmp/vdata/*.jsonl
    node tests/vnet/train.mjs /tmp/ftdv.json --model gbm --depth 3 --trees 1200 [--oof oof.json] [--write]
    node tests/vnet/train.mjs /tmp/ftdv.json --model leaf          # the shipped leaf model as V
    node tests/vnet/train.mjs /tmp/ftdv.json --model mlp           # MLP 32,16
    node tests/vnet/tune-smooth.mjs <dir of two-seed W lines> --grid

## Dataset

2916 positions from 315 games: c4 720, c3 240, c5/c6 288, lake 144, isthmus 144, random shape 192, Seafarers 288, random Seafarers 240
(seeds 20001.., 8 random host steps a game, a person seat with chance 0.6, 1 in 6 classic games to 8 or 12 points) and 660 positions of
33 calib199 review fixtures (20 each; the 4 line-noise games excluded). Every phase: set-up 150, early 1194, mid 966, late 606.
Label: W at F = 256 futures (c2 clock + cv1), mean label se 1.89 points. Real winners are kept for calibration checks.

## V: held-out results (5 folds by whole game; RMSE in points of win chance per seat, net of label noise)

| model | RMSE net | r |
|---|---|---|
| shipped leaf model (as V); on decider-view features | 14.97; 14.65 | .834; .841 |
| GBM, leaf features | 15.34 | |
| GBM, all features | 12.72 | .883 |
| **GBM, all + decider view (best)** | **12.44** | **.888** |
| MLP 32,16 | 15.32 | (overfits) |

Best model by group: land 12.09, c5/c6 9.71, Seafarers 15.51, fixtures 11.40; by phase: set-up 12.78, early 12.71, mid 11.55,
late 13.18. Learning curve: ~13.5 at 1648 positions, 12.4 at 2916 (flattening). Model: 969 trees depth 3, 204 KB.

## The line: error against a 1024-future reference

5 line-noise games (ui191, calib199 s1 / s103 / s108 / s122), every 2nd distinct position (616 positions, 2464 seat-positions)
measured with W at 1024 futures (seed 5151, its own noise taken out); each estimator run with 3 seeds (131, 7, 99).
error² = bias² + variance (variance: across seeds).

| line | error | sd across seeds | variance | bias² |
|---|---|---|---|---|
| v2.0.39 (7 turn ends + leaf) | 15.50 | 1.37 | 3.9 | 236.3 |
| v2.0.40 (W) | 4.36 | 3.32 | 19.4 | ~0 |
| c2 | 4.37 | 3.23 | 18.6 | 0.5 |
| cv (current) | 3.90 | 2.98 | 14.4 | 0.8 |
| V alone | 15.53 | 0 | 0 | 241 |
| cv + V, inverse-variance blend per position | 4.14 | 2.72 | 11.7 | 5.4 |
| cv, smoothed, one tau (ls1) | 2.82 | 1.97 | 6.0 | 2.0 |
| **cv, smoothed, events adaptive (ls2, shipped)** | **3.02** | **2.26** | **8.0** | **1.2** |
| cv, smoothed with V steps (kV 0.25 / 0.5 / 1) | 2.77 / 2.76 / 2.91 | | | |

ls1 by phase: set-up 3.91, early 2.97, mid ~2.7, late 2.3-2.6.
Target (error ≤ v2.0.39 and < cv): met by the smoother (ls2 3.02, ls1 2.82 < 3.90 < 15.50; ls2 measured with the full reference, where cv reads 3.89); its variance is below every W line; its bias² (2.0)
is above cv's (0.8) but far below v2.0.39's.

Change of the line over a gap (what a step or a turn reads), same reference:

| gap | v2.0.39 | cv | smoothed | true change rms |
|---|---|---|---|---|
| ~2 positions | 4.55 | 4.85 | 2.44 | 3.15 |
| ~8 positions (about a turn) | 6.02 | 5.14 | 3.26 | 6.06 |
| ~24 positions | 8.35 | 5.33 | 3.66 | 9.98 |

The line's own look (sd of a position across seeds / sd of roll steps / sd of round-to-round change, points), cv -> smoothed:
ui191 3.33/4.68/5.69 -> 1.99/1.12/2.96; s1 2.42/3.73/3.02 -> 1.58/0.90/1.89; s103 3.28/3.46/4.97 -> 2.25/1.06/2.76;
s108 2.25/3.42/2.78 -> 1.52/0.84/1.79; s122 3.45/4.69/4.40 -> 2.37/1.29/2.90.

Reference-free check on 6 training games (two seeds): raw 4.03 -> smoothed 2.97 (the fit of tau / c; not the evaluation games).

## Steps, key moments and jumps (v2.0.41 final: events)

`led.v` feeds more than the drawn line: the round deltas, `rounds`, the key-moment decomposition (src/review-ledger.js: before the
roll b, after it a, the turn's end e: dice a-b, the rest e-a) and `W.get` / `W.seat`. A smoother with one tau for every step spreads a
real jump (a 7, a big roll) over the positions around it. Measured against the 1024-future reference, now also at the position before and
after EVERY roll (367 more positions, seed 5151), 5 games x 3 seeds; error in points, the reference's noise taken out:

| | raw cv (= led.vRaw) | one tau (ls1, first commit) | events adaptive (ls2, shipped) | events free (tau 1) |
|---|---|---|---|---|
| the line | 3.89 | 2.82 | 3.02 | 3.45 |
| line variance / bias² / sd across seeds | 14.4 / 0.7 / 3.01 | 6.0 / 2.0 / 1.98 | 8.0 / 1.2 / 2.26 | 10.8 / 1.1 / 2.61 |
| dice (a-b), all seats | 4.86 | 2.17 | 2.83 | 4.36 |
| dice, true change >= 5 points (n 306) | 6.18 | 5.94 | 4.77 | 5.41 |
| share of a big dice change shown on the roll's step | 78% | 27% | 56% | 79% |
| the rest of the turn (e-a) | 3.99 | 1.97 | 1.99 | 2.52 |
| the turn (e-b) | 5.09 | 2.60 | 3.27 | 4.53 |
| a round | 5.41 | 3.42 | 3.95 | 4.54 |
| the 20 largest one-step jumps: share shown 1 / 2 / 4 positions before | -1 / 4 / 6% | 36 / 21 / 12% | 12 / 6 / 9% | 9 / 1 / 7% |
| ... still missing right after the jump | -1% | 26% | 9% | 2% |
| the person's biggest key moment = the reference's (15 game-seeds) | 1 | 4 | 3 | 2 |
| ... changes against raw cv | - | 9 / 15 | 9 / 15 | 6 / 15 |
| top 3 key moments in the reference's top 3 | 0.67 | 1.47 | 1.00 | 0.53 |
| roll-or-rest label of the top 10 as the reference's | 71% | 65% | 73% | 78% |

(The anticipation shares carry a selection effect: the jumps are picked on the reference's own noise. Raw cv, which cannot anticipate,
reads -1 / 4 / 6%, so that row is the baseline; ls2 anticipates ~13% of a big jump one position early, ls1 ~37%.)

So one tau was worse for attribution: big rolls were moved off their step (27% shown on it), the line anticipated them (36%), and the
roll / rest label of the top key moments got worse than raw (65% vs 71%). Shipped instead (ls2, `LS.ad 2, adW 3`): known events (roll,
turn, robber, discard, card played) are change points whose tau grows with the change the raw line shows across them. Every delta and the
line stay better than raw cv (above), big rolls are better than raw (4.77 vs 6.18), the label is no worse (73% vs 71%), and all of
`led.v` / steps / rounds / key moments read the same line, so steps still add up to their round. Reading the deltas from `led.vRaw`
instead would keep raw's 4.86 / 3.99 / 5.41 errors and break that sum; not done. Reference-free check on the 6 training games: raw 4.03 ->
ls2 3.19 (ls1 2.97). Calibration on real winners, ls2 vs cv, 38 games: Brier -0.0037 [-0.0048, -0.0027], log loss -0.0083
[-0.0091, -0.0074] (ls1: -0.0059 / -0.0121). Page cost: smoothLine 0.34 ms, a full ledger read ~2 ms (318 positions).

## Calibration on real winners (paired, 95% interval of the difference)

* Smoothed vs cv, 38 games (calib199 + ui191, 9252 positions): Brier 0.4854 -> 0.4794, diff -0.0059 [-0.0075, -0.0045];
  log loss diff -0.0121 [-0.0134, -0.0108]. Better, not worse.
* calib-real (749 games, 4107 positions; 5 positions a game, so no line to smooth): V alone Brier +0.0665 (worse);
  cv + V blend -0.0006 [-0.0024, 0.0011] (not worse, not better).

## Where V could be used, and why it is not

* Review line: the pointwise blend (4.14) loses to cv (3.90) once V's bias is counted; as the smoother's drift (kV) it gains 0.05 points.
* wb / wd (the best / chosen move's value, key-moment pins): V's change over a decision step has error 3.27 points against a true
  step of ~3.0 rms (paired se 4.0): it does not tell moves apart. Not used; grades untouched.
* So V would cost a model file (~200 KB precached) and a feature pass per position for no measured gain. Not shipped.

## Speed

The smoother runs on the page from the stored W entries: ~0.15 ms for a 300-position line, ~2 ms per new ledger including it.
The worker (W's futures) is unchanged, so the bench's CPU time is v2.0.40's by construction.
