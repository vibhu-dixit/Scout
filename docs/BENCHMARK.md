# Scout benchmark

Run with `bun tests/benchmark.ts 100`. Directory seed 42, campaign seeds 1–100, 128 forecast trials per checkpoint. The UI uses 10,000 trials initially and 1,000 for updates. These experiments measure synthetic behavior.

The example requests 40 penetration testers with five years of experience, 80% quality, ten hours each, $50,000 and 72 hours. Scarce requests ten fusion specialists. Budget reduces the example to $30,000. Deadline reduces it to 24 hours.

Ranked uses weighted matching, best-first traversal and Thompson sampling. Each other arm changes one component. Random shuffles the eligible order, BFS changes traversal, Fixed balances attempts, and Epsilon uses 10% random exploration. All share candidate-level random draws. The network is fixed, so discovery counts are deterministic.

**Budget violations across 6000 campaigns** — 0.

## Discovery

Qualified non-pool experts per expanded node, using the same roots and limits.

| Case | BFS | Best-first |
|---|---:|---:|
| Example | 52/90 | 50/85 |
| Scarce | 1/21 | 1/20 |
| Budget | 52/90 | 50/85 |
| Deadline | 52/90 | 50/85 |

## Campaign outcomes

Spend includes unsuccessful campaigns. Hours average successes only. Recovery counts retried jobs that produced a response, including declines and screening failures.

| Case | Preset | Arm | Fulfilled | Mean USD | Mean hours | Failed jobs | Recovered / retried |
|---|---|---|---:|---:|---:|---:|---:|
| Example | Normal | Ranked | 98.00% | 39530.85 | 44.51 | 0 | 238/300 |
| Example | Normal | Random | 89.00% | 39713.90 | 42.43 | 0 | 236/301 |
| Example | Normal | BFS | 99.00% | 39511.75 | 44.24 | 0 | 239/300 |
| Example | Normal | Fixed | 97.00% | 39692.15 | 46.02 | 0 | 248/331 |
| Example | Normal | Epsilon | 96.00% | 39426.85 | 43.79 | 0 | 237/295 |
| Example | Conversion shift | Ranked | 99.00% | 39542.50 | 45.11 | 0 | 237/300 |
| Example | Conversion shift | Random | 89.00% | 39713.80 | 42.65 | 0 | 236/301 |
| Example | Conversion shift | BFS | 99.00% | 39507.10 | 44.63 | 0 | 238/300 |
| Example | Conversion shift | Fixed | 90.00% | 39661.90 | 46.34 | 0 | 247/332 |
| Example | Conversion shift | Epsilon | 96.00% | 39429.30 | 43.91 | 0 | 237/295 |
| Example | Failure stress | Ranked | 9.00% | 37387.45 | 64.00 | 391 | 2293/3199 |
| Example | Failure stress | Random | 0.00% | 37407.90 | — | 399 | 2352/3293 |
| Example | Failure stress | BFS | 9.00% | 37286.10 | 62.89 | 390 | 2296/3203 |
| Example | Failure stress | Fixed | 9.00% | 37281.15 | 66.33 | 410 | 2313/3365 |
| Example | Failure stress | Epsilon | 12.00% | 37514.80 | 65.00 | 379 | 2306/3202 |
| Scarce | Normal | Ranked | 0.00% | 775.10 | — | 0 | 4/4 |
| Scarce | Normal | Random | 0.00% | 775.10 | — | 0 | 4/4 |
| Scarce | Normal | BFS | 0.00% | 775.10 | — | 0 | 4/4 |
| Scarce | Normal | Fixed | 0.00% | 775.10 | — | 0 | 4/4 |
| Scarce | Normal | Epsilon | 0.00% | 775.10 | — | 0 | 4/4 |
| Scarce | Conversion shift | Ranked | 0.00% | 775.10 | — | 0 | 4/4 |
| Scarce | Conversion shift | Random | 0.00% | 775.10 | — | 0 | 4/4 |
| Scarce | Conversion shift | BFS | 0.00% | 775.10 | — | 0 | 4/4 |
| Scarce | Conversion shift | Fixed | 0.00% | 775.10 | — | 0 | 4/4 |
| Scarce | Conversion shift | Epsilon | 0.00% | 775.10 | — | 0 | 4/4 |
| Scarce | Failure stress | Ranked | 0.00% | 617.40 | — | 9 | 52/66 |
| Scarce | Failure stress | Random | 0.00% | 617.40 | — | 9 | 52/66 |
| Scarce | Failure stress | BFS | 0.00% | 617.40 | — | 9 | 52/66 |
| Scarce | Failure stress | Fixed | 0.00% | 617.40 | — | 9 | 52/66 |
| Scarce | Failure stress | Epsilon | 0.00% | 617.40 | — | 9 | 52/66 |
| Budget | Normal | Ranked | 0.00% | 29781.50 | — | 0 | 189/235 |
| Budget | Normal | Random | 0.00% | 29790.55 | — | 0 | 184/237 |
| Budget | Normal | BFS | 0.00% | 29781.90 | — | 0 | 189/235 |
| Budget | Normal | Fixed | 0.00% | 29775.05 | — | 0 | 196/259 |
| Budget | Normal | Epsilon | 0.00% | 29791.70 | — | 0 | 180/227 |
| Budget | Conversion shift | Ranked | 0.00% | 29785.35 | — | 0 | 190/236 |
| Budget | Conversion shift | Random | 0.00% | 29785.45 | — | 0 | 185/238 |
| Budget | Conversion shift | BFS | 0.00% | 29774.85 | — | 0 | 190/236 |
| Budget | Conversion shift | Fixed | 0.00% | 29772.00 | — | 0 | 195/259 |
| Budget | Conversion shift | Epsilon | 0.00% | 29786.20 | — | 0 | 180/227 |
| Budget | Failure stress | Ranked | 0.00% | 28602.35 | — | 323 | 1789/2498 |
| Budget | Failure stress | Random | 0.00% | 28635.05 | — | 320 | 1860/2558 |
| Budget | Failure stress | BFS | 0.00% | 28543.05 | — | 321 | 1786/2497 |
| Budget | Failure stress | Fixed | 0.00% | 28411.05 | — | 340 | 1815/2648 |
| Budget | Failure stress | Epsilon | 0.00% | 28462.65 | — | 301 | 1771/2430 |
| Deadline | Normal | Ranked | 3.00% | 35510.35 | 24.00 | 0 | 213/286 |
| Deadline | Normal | Random | 2.00% | 35481.45 | 22.00 | 0 | 206/276 |
| Deadline | Normal | BFS | 3.00% | 35517.75 | 24.00 | 0 | 213/286 |
| Deadline | Normal | Fixed | 1.00% | 34777.45 | 23.00 | 0 | 212/306 |
| Deadline | Normal | Epsilon | 2.00% | 35288.10 | 24.00 | 0 | 202/276 |
| Deadline | Conversion shift | Ranked | 3.00% | 34896.75 | 24.00 | 0 | 210/292 |
| Deadline | Conversion shift | Random | 1.00% | 34869.10 | 22.00 | 0 | 207/281 |
| Deadline | Conversion shift | BFS | 3.00% | 34920.00 | 24.00 | 0 | 210/292 |
| Deadline | Conversion shift | Fixed | 0.00% | 34084.05 | — | 0 | 207/312 |
| Deadline | Conversion shift | Epsilon | 1.00% | 34931.25 | 24.00 | 0 | 203/278 |
| Deadline | Failure stress | Ranked | 0.00% | 21237.40 | — | 212 | 1205/2142 |
| Deadline | Failure stress | Random | 0.00% | 20276.35 | — | 217 | 1203/2161 |
| Deadline | Failure stress | BFS | 0.00% | 21269.55 | — | 212 | 1205/2142 |
| Deadline | Failure stress | Fixed | 0.00% | 20494.05 | — | 223 | 1200/2205 |
| Deadline | Failure stress | Epsilon | 0.00% | 21633.65 | — | 213 | 1218/2116 |

## Paired differences

Ranked minus comparator. Brackets give approximate 95% intervals from paired standard errors. Time uses pairs where both fulfilled. Zero observed variation produces a zero-width interval. These intervals describe seed variation on this directory only.

| Case | Preset | Comparator | Fulfillment points | USD | Hours |
|---|---|---|---:|---:|---:|
| Example | Normal | Random | 9.00 [2.12, 15.88] | -183.05 [-448.42, 82.32] | 2.47 [-0.37, 5.31] |
| Example | Normal | BFS | -1.00 [-2.96, 0.96] | 19.10 [-18.82, 57.02] | 0.49 [-0.78, 1.76] |
| Example | Normal | Fixed | 1.00 [-2.41, 4.41] | -161.30 [-316.21, -6.39] | -1.70 [-4.54, 1.15] |
| Example | Normal | Epsilon | 2.00 [-1.92, 5.92] | 104.00 [-0.92, 208.92] | 0.44 [-1.84, 2.73] |
| Example | Conversion shift | Random | 10.00 [3.47, 16.53] | -171.30 [-433.21, 90.61] | 2.72 [-0.33, 5.76] |
| Example | Conversion shift | BFS | 0.00 [0.00, 0.00] | 35.40 [2.73, 68.07] | 0.48 [-0.81, 1.78] |
| Example | Conversion shift | Fixed | 9.00 [3.36, 14.64] | -119.40 [-266.22, 27.42] | -1.72 [-4.91, 1.47] |
| Example | Conversion shift | Epsilon | 3.00 [-0.36, 6.36] | 113.20 [15.10, 211.30] | 0.96 [-1.53, 3.45] |
| Example | Failure stress | Random | 9.00 [3.36, 14.64] | -20.45 [-344.08, 303.18] | — |
| Example | Failure stress | BFS | 0.00 [-4.83, 4.83] | 101.35 [-63.95, 266.65] | -0.33 [-1.91, 1.24] |
| Example | Failure stress | Fixed | 0.00 [-7.37, 7.37] | 106.30 [-185.42, 398.02] | -4.50 [-7.44, -1.56] |
| Example | Failure stress | Epsilon | -3.00 [-10.61, 4.61] | -127.35 [-337.26, 82.56] | 1.67 [-5.70, 9.03] |
| Scarce | Normal | Random | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] | — |
| Scarce | Normal | BFS | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] | — |
| Scarce | Normal | Fixed | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] | — |
| Scarce | Normal | Epsilon | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] | — |
| Scarce | Conversion shift | Random | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] | — |
| Scarce | Conversion shift | BFS | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] | — |
| Scarce | Conversion shift | Fixed | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] | — |
| Scarce | Conversion shift | Epsilon | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] | — |
| Scarce | Failure stress | Random | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] | — |
| Scarce | Failure stress | BFS | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] | — |
| Scarce | Failure stress | Fixed | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] | — |
| Scarce | Failure stress | Epsilon | 0.00 [0.00, 0.00] | 0.00 [0.00, 0.00] | — |
| Budget | Normal | Random | 0.00 [0.00, 0.00] | -9.05 [-55.44, 37.34] | — |
| Budget | Normal | BFS | 0.00 [0.00, 0.00] | -0.40 [-15.56, 14.76] | — |
| Budget | Normal | Fixed | 0.00 [0.00, 0.00] | 6.45 [-58.63, 71.53] | — |
| Budget | Normal | Epsilon | 0.00 [0.00, 0.00] | -10.20 [-59.46, 39.06] | — |
| Budget | Conversion shift | Random | 0.00 [0.00, 0.00] | -0.10 [-48.53, 48.33] | — |
| Budget | Conversion shift | BFS | 0.00 [0.00, 0.00] | 10.50 [-7.65, 28.65] | — |
| Budget | Conversion shift | Fixed | 0.00 [0.00, 0.00] | 13.35 [-56.50, 83.20] | — |
| Budget | Conversion shift | Epsilon | 0.00 [0.00, 0.00] | -0.85 [-51.66, 49.96] | — |
| Budget | Failure stress | Random | 0.00 [0.00, 0.00] | -32.70 [-239.41, 174.01] | — |
| Budget | Failure stress | BFS | 0.00 [0.00, 0.00] | 59.30 [-21.16, 139.76] | — |
| Budget | Failure stress | Fixed | 0.00 [0.00, 0.00] | 191.30 [-44.66, 427.26] | — |
| Budget | Failure stress | Epsilon | 0.00 [0.00, 0.00] | 139.70 [-66.87, 346.27] | — |
| Deadline | Normal | Random | 1.00 [-3.40, 5.40] | 28.90 [-403.34, 461.14] | — |
| Deadline | Normal | BFS | 0.00 [0.00, 0.00] | -7.40 [-31.09, 16.29] | 0.00 [0.00, 0.00] |
| Deadline | Normal | Fixed | 2.00 [-1.92, 5.92] | 732.90 [381.95, 1083.85] | — |
| Deadline | Normal | Epsilon | 1.00 [-2.41, 4.41] | 222.25 [-73.16, 517.66] | 0.00 [—, —] |
| Deadline | Conversion shift | Random | 2.00 [-1.92, 5.92] | 27.65 [-467.99, 523.29] | — |
| Deadline | Conversion shift | BFS | 0.00 [0.00, 0.00] | -23.25 [-68.55, 22.05] | 0.00 [0.00, 0.00] |
| Deadline | Conversion shift | Fixed | 3.00 [-0.36, 6.36] | 812.70 [466.17, 1159.23] | — |
| Deadline | Conversion shift | Epsilon | 2.00 [-0.76, 4.76] | -34.50 [-339.65, 270.65] | 0.00 [—, —] |
| Deadline | Failure stress | Random | 0.00 [0.00, 0.00] | 961.05 [116.67, 1805.43] | — |
| Deadline | Failure stress | BFS | 0.00 [0.00, 0.00] | -32.15 [-70.94, 6.64] | — |
| Deadline | Failure stress | Fixed | 0.00 [0.00, 0.00] | 743.35 [222.86, 1263.84] | — |
| Deadline | Failure stress | Epsilon | 0.00 [0.00, 0.00] | -396.25 [-886.43, 93.93] | — |

## Forecast accuracy

Mean Brier score at 25%, 50% and 75% of the deadline while the campaign is still observable. Each campaign contributes its mean across available checkpoints. Lower is better. The initial forecast uses the same seeds and campaigns as the adaptive comparison.

| Case | Preset | Campaigns | Initial | Adaptive | Adaptive minus initial |
|---|---|---:|---:|---:|---:|
| Example | Normal | 100 | 0.04 | 0.03 | -0.00 [-0.01, 0.01] |
| Example | Conversion shift | 100 | 0.03 | 0.02 | -0.00 [-0.02, 0.01] |
| Example | Failure stress | 100 | 0.66 | 0.17 | -0.49 [-0.55, -0.44] |
| Scarce | Normal | 2 | 0.00 | 0.00 | 0.00 [0.00, 0.00] |
| Scarce | Conversion shift | 2 | 0.00 | 0.00 | 0.00 [0.00, 0.00] |
| Scarce | Failure stress | 29 | 0.00 | 0.00 | 0.00 [0.00, 0.00] |
| Budget | Normal | 99 | 0.00 | 0.00 | 0.00 [0.00, 0.00] |
| Budget | Conversion shift | 99 | 0.00 | 0.00 | 0.00 [0.00, 0.00] |
| Budget | Failure stress | 100 | 0.00 | 0.00 | 0.00 [0.00, 0.00] |
| Deadline | Normal | 100 | 0.03 | 0.04 | 0.01 [-0.00, 0.03] |
| Deadline | Conversion shift | 100 | 0.03 | 0.04 | 0.01 [-0.00, 0.03] |
| Deadline | Failure stress | 100 | 0.00 | 0.00 | 0.00 [0.00, 0.00] |
