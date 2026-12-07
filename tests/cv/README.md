# W's control variate: training data and fit

`src/sim/odds/cv-luck-model.js` holds the coefficients (`beta`, 78 per variant group `c3`, `c4`, `c56`, `sea`) of W's control variate
(`src/sim/mc/cv.js`, used by `src/sim/mc/w.js`). The variate is unbiased whatever the coefficients are; they only decide how much of a
future's variance goes. To rebuild the file:

```sh
tests/cv/run.sh /tmp/cvdata 3          # generate the data (lanes = parallel node processes)
node tests/cv/fit.mjs /tmp/cvdata      # fit and print the variance ratios (training, leave-one-file-out, evaluation files)
node tests/cv/fit.mjs /tmp/cvdata --write   # also write src/sim/odds/cv-luck-model.js
```

Data (`gen.mjs`): positions of games, each run through W's futures (32 a position, W's own seeds and policy) with the raw luck features
`X` of every seat (the model's columns) and the winner of every future, one JSON line per position.

- Training (`T_*`): the calib199 games (`tests/evals/calib199`) that are not evaluation games, every 8th position; fresh seeded games
  (seeds 9001 / 9013, 12 games each) of 3 players, 5-6 players, Seafarers and random sea boards, and seed 9001 of classic 4, lake and Random
  shape boards, a position every 2nd round.
- Evaluation (`E_*`, not fitted): the line-noise games (`tests/fixtures/ui191-game.json`, calib199 s1 / s103 / s122), every 6th position.

Fit (`fit.mjs`): per group, ridge least squares (lambda = 1e-3 x rows) of the centred score of a seat on the centred difference between its
features and the mean of the other seats' features. Measured for cv1 (variance ratio var(y - z) / var(y), leave one file out): c3 0.81,
c4 0.78, c56 0.81, sea 0.84; evaluation games s1 0.85, s103 0.78, s122 0.75, ui191 0.75.

The data are deterministic (seeded); no external data, no secrets. The unit tests are `tests/cv2041.mjs`.
