# Real-data recruitment benchmark

This is an empirically calibrated simulation of paid survey submissions. It measures the study's quality indicator under a budget. It provides no evidence of live recruitment or hiring performance.

## Reproduce

Use Bun 1.4.2, a PostgreSQL database configured through `DATABASE_URL`, and Scout's usual environment settings. The importer applies Scout migrations, fetches the pinned CSV in memory, and replaces the response table in one transaction. A local copy can be supplied as the final argument to `benchmark:ingest`.

```sh
bun install --frozen-lockfile
bun run db:setup
bun run benchmark:ingest
bun run benchmark:real
bun run test
bun run check
```

The CLI stores six jobs in PostgreSQL and prints their IDs. For interactive runs, start `bun run worker` and `bun run dev` in separate terminals with the same database and Trigger.dev project. Sign in, open Benchmarks and select a saved run or submit a configuration. The authenticated tRPC mutation dispatches `run-benchmark` with a job ID. The worker saves the aggregate result and the UI polls for it. Local mode uses PGlite and an in-process worker with synthetic data by default.

## Observations and validation

Douglas, Ewell and Brauer (2023) recruited 2,729 US participants. The four paid platforms account for 2,076 submitted surveys. The remaining 653 were SONA participants compensated with course credit. Table 2 includes 555 of those students after exclusions. The linked CSV contains only the paid submissions. [Paper and Table 2](https://doi.org/10.1371/journal.pone.0279720) · [OSF repository](https://osf.io/ern4u/overview) · [CSV](https://osf.io/ern4u/files/z2s9a)

The source is `main_study_data_quality_cleaned_deidentified.csv`, SHA-256 `63d4d1d210473bffb98d94804464044dda5807ef8e6a5ec328566fec01e1df79`. The importer retains the row ordinal, platform, completion, high-quality flag, start, end and recorded timestamps in source wall time, and duration in seconds. It discards free text, IDs, demographics, personality and other survey answers. The raw download stays outside version control.

The cleaning R Markdown file defines success as passing at least four of five checks (`strongly_agree`, `arithmetic`, `consent_correct`, `text_box_fail`, `colorblindness_check`) and all of the following.

- Unique worker, IP and location flags (`id_repeat_r`, `ip_repeat_r`, `geo_repeat_r`).
- The study's timing flag `time_under = 1`.
- A meaningful or blank optional response (`meaningless_response = 1`).
- No self-reported low quality (`low_quality = 1`).

The analysis and High Quality notebooks explain that `suspicious_respondent = 1` denotes high quality. The derived labels agree with that column in all 2,076 rows. The importer checks every label and the four platform totals, rates and costs per high-quality response. [Cleaning notebook](https://files.osf.io/v1/resources/ern4u/providers/osfstorage/62c879ee588bb909fbb86e4b) · [Analysis notebook](https://files.osf.io/v1/resources/ern4u/providers/osfstorage/62c879e81bb7a50ab51f36d6) · [High Quality notebook](https://files.osf.io/v1/resources/ern4u/providers/osfstorage/62c879e4f66a940abd23018e)

The exported variables have two important discrepancies. The script sets the timing flag at 180 seconds. The CSV flags 313 as too fast, although only 11 exported durations fall below 180 seconds. Substituting the duration threshold would add 178 successes. The composite uses exact color recall, while the published color row matches the broader `consent_honest` measure among nonmissing answers, including respondents who said they noticed no color. The benchmark uses the archived timing flag and exact recall to reproduce the composite. It samples the exported seconds for simulated elapsed time.

| Platform | Paid | High | High (%) | Total spend | Per high | Per paid | Calibration high / n | Held out high / n |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| MTurk | 500 | 132 | 26.40 | $575 | $4.36 | $1.15 | 105/400 | 27/100 |
| CloudResearch | 505 | 313 | 61.98 | $625 | $2.00 | $1.24 | 250/404 | 63/101 |
| Prolific | 496 | 337 | 67.94 | $640 | $1.90 | $1.29 | 269/396 | 68/100 |
| Qualtrics | 575 | 306 | 53.22 | $2,500 | $8.17 | $4.35 | 244/460 | 62/115 |

With spend S, successes H and paid submissions N, the price per completion is (S/H)(H/N) = S/N. Using total spend avoids multiplying two rounded figures. The engine rounds to integer cents once. Each pull buys a completed response regardless of quality. The study provides no price for an invitation or abandoned attempt.

## Design

Scout shuffles each platform's source-ordered rows with seed 2023. The first floor(0.8N) rows calibrate the policy. The remaining rows supply joint quality and duration draws with replacement. Each run has a separate seeded stream per arm, shared across policies and the oracle. The kth pull of an arm therefore returns the same record for every strategy within that run. Policy randomness uses separate streams. Only the simulator and oracle access held-out rates. The policies see prices, prior counts and outcomes as they arrive.

Cold start uses Beta(1,1) for every arm. Warm start and the shift scenario add calibration successes and failures to those counts. After each completed response with quality y, update α ← α + y and β ← β + 1 − y. The shift splits the budget into two equal caps with no carryover. Prolific's price triples from $1.29 to $3.87 in the second half. All policies see current prices. The shift is hypothetical and preserves quality and duration.

Synthetic mode uses Scout's pool, referral and outbound acceptance probabilities (0.84, 0.78, 0.59) as Bernoulli quality rates, Scout channel fees ($5, $15, $30), 400 simulated calibration draws per arm and 300 seconds per pull. The synthetic shift triples outbound's price. These are simplified benchmark inputs distinct from the project campaign model.

### Policies

Each decision considers arms with price cᵢ at most the remaining phase budget. Ties are random. Let nᵢ = αᵢ + βᵢ − 2, mᵢ = αᵢ / (αᵢ + βᵢ), and T = Σ nᵢ.

- **Equal** chooses the fewest campaign pulls so far, balancing counts.
- **Random** samples uniformly among affordable arms.
- **Best single** fixes the initial argmax mᵢ/cᵢ for the campaign. With no historical counts it chooses the cheapest arm. It stops when that arm becomes unaffordable.
- **Epsilon-greedy** samples uniformly with probability 0.1 and otherwise maximizes mᵢ.
- **UCB1** prioritizes unseen arms, then maximizes (αᵢ − 1)/nᵢ + √(2 log T / nᵢ).
- **Thompson** draws independent qᵢ ~ Beta(αᵢ, βᵢ) and maximizes qᵢ.
- **Cost-aware Thompson** maximizes qᵢ/cᵢ using the same posterior model.

The oracle uses held-out success rates pᵢ and solves the integer budget recurrence V(b) = maxᵢ[pᵢ + V(b − cᵢ)] over affordable arms, with zero value if none fit. It samples realized outcomes from the same streams. Regret is paired oracle reward minus policy reward, so individual runs can have negative regret.

## Simulation results

Each scenario and budget uses 1,000 runs with master seed 2023 and run indices 0–999. All 42,000 policy campaigns stayed within budget. Values are means ± 95% Monte Carlo half-widths (1.96 times the sample standard error). Reward counts high-quality responses. Cost averages spend divided by reward across positive-reward runs. Used is spend as a percentage of budget. Before and after are phase rewards. Adapted counts runs with five consecutive pulls of the new best value arm, CloudResearch. Pulls is the mean number of post-shift pulls through that streak among adapted runs. A dash indicates no observed adaptation.

Best single led both warm budgets, tying UCB1 at $100. Epsilon-greedy beat ordinary Thompson at both cold budgets. Cost-aware Thompson led both cold and shift budgets. Its five-pull adaptation reflects an immediate response to the visible price change. A random streak can also meet this criterion.

### cold · $100 · oracle 52.48 ± 0.25

| Strategy | Reward | Cost ($) | Used (%) | Regret |
| --- | ---: | ---: | ---: | ---: |
| Equal | 26.61 ± 0.21 | 3.80 ± 0.03 | 99.59 ± 0.03 | 25.87 ± 0.29 |
| Random | 26.39 ± 0.26 | 3.87 ± 0.04 | 99.49 ± 0.02 | 26.09 ± 0.33 |
| Best single | 23.35 ± 0.26 | 4.38 ± 0.05 | 98.90 ± 0.00 | 29.13 ± 0.36 |
| Epsilon-greedy | 38.47 ± 0.80 | 3.14 ± 0.11 | 99.50 ± 0.02 | 14.02 ± 0.77 |
| UCB1 | 29.59 ± 0.31 | 3.47 ± 0.04 | 99.49 ± 0.02 | 22.90 ± 0.32 |
| Thompson | 33.62 ± 0.56 | 3.22 ± 0.06 | 99.49 ± 0.02 | 18.86 ± 0.54 |
| Cost-aware Thompson | 48.88 ± 0.29 | 2.05 ± 0.01 | 99.47 ± 0.02 | 3.61 ± 0.25 |

### warm · $100 · oracle 52.48 ± 0.25

| Strategy | Reward | Cost ($) | Used (%) | Regret |
| --- | ---: | ---: | ---: | ---: |
| Equal | 26.61 ± 0.21 | 3.80 ± 0.03 | 99.59 ± 0.03 | 25.87 ± 0.29 |
| Random | 26.39 ± 0.26 | 3.87 ± 0.04 | 99.49 ± 0.02 | 26.09 ± 0.33 |
| Best single | 52.48 ± 0.25 | 1.90 ± 0.01 | 99.33 ± 0.00 | 0.00 ± 0.00 |
| Epsilon-greedy | 48.78 ± 0.28 | 2.06 ± 0.01 | 99.46 ± 0.02 | 3.70 ± 0.17 |
| UCB1 | 52.48 ± 0.25 | 1.90 ± 0.01 | 99.33 ± 0.00 | 0.00 ± 0.00 |
| Thompson | 52.31 ± 0.26 | 1.91 ± 0.01 | 99.20 ± 0.01 | 0.17 ± 0.07 |
| Cost-aware Thompson | 52.22 ± 0.25 | 1.92 ± 0.01 | 99.57 ± 0.03 | 0.26 ± 0.14 |

### shift · $100 · oracle 51.04 ± 0.26

| Strategy | Reward | Cost ($) | Used (%) | Regret | Before | After | Adapted | Pulls |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Equal | 23.07 ± 0.19 | 4.37 ± 0.04 | 98.80 ± 0.02 | 27.97 ± 0.26 | 13.17 ± 0.14 | 9.90 ± 0.13 | 0 | — |
| Random | 23.44 ± 0.24 | 4.34 ± 0.05 | 98.97 ± 0.03 | 27.59 ± 0.29 | 13.34 ± 0.18 | 10.10 ± 0.15 | 16 | 12.81 ± 2.67 |
| Best single | 34.12 ± 0.21 | 2.83 ± 0.02 | 95.46 ± 0.00 | 16.92 ± 0.24 | 25.96 ± 0.18 | 8.15 ± 0.10 | 0 | — |
| Epsilon-greedy | 33.58 ± 0.23 | 2.98 ± 0.02 | 98.77 ± 0.03 | 17.45 ± 0.25 | 24.26 ± 0.20 | 9.32 ± 0.11 | 0 | — |
| UCB1 | 35.34 ± 0.21 | 2.80 ± 0.02 | 97.94 ± 0.00 | 15.69 ± 0.24 | 25.96 ± 0.18 | 9.38 ± 0.11 | 0 | — |
| Thompson | 35.28 ± 0.21 | 2.80 ± 0.02 | 97.95 ± 0.02 | 15.76 ± 0.23 | 25.92 ± 0.18 | 9.36 ± 0.11 | 0 | — |
| Cost-aware Thompson | 50.82 ± 0.26 | 1.97 ± 0.01 | 99.35 ± 0.02 | 0.21 ± 0.06 | 25.97 ± 0.18 | 24.85 ± 0.20 | 1000 | 5.00 ± 0.00 |

### cold · $500 · oracle 263.36 ± 0.59

| Strategy | Reward | Cost ($) | Used (%) | Regret |
| --- | ---: | ---: | ---: | ---: |
| Equal | 131.59 ± 0.47 | 3.81 ± 0.01 | 99.82 ± 0.00 | 131.77 ± 0.65 |
| Random | 131.89 ± 0.60 | 3.81 ± 0.02 | 99.90 ± 0.00 | 131.47 ± 0.75 |
| Best single | 116.99 ± 0.58 | 4.29 ± 0.02 | 99.82 ± 0.00 | 146.37 ± 0.83 |
| Epsilon-greedy | 210.78 ± 3.28 | 2.73 ± 0.09 | 99.90 ± 0.00 | 52.58 ± 3.22 |
| UCB1 | 161.84 ± 1.13 | 3.13 ± 0.02 | 99.90 ± 0.00 | 101.52 ± 1.07 |
| Thompson | 200.59 ± 2.37 | 2.61 ± 0.04 | 99.90 ± 0.00 | 62.77 ± 2.28 |
| Cost-aware Thompson | 254.51 ± 0.64 | 1.97 ± 0.00 | 99.90 ± 0.00 | 8.86 ± 0.49 |

### warm · $500 · oracle 263.36 ± 0.59

| Strategy | Reward | Cost ($) | Used (%) | Regret |
| --- | ---: | ---: | ---: | ---: |
| Equal | 131.59 ± 0.47 | 3.81 ± 0.01 | 99.82 ± 0.00 | 131.77 ± 0.65 |
| Random | 131.89 ± 0.60 | 3.81 ± 0.02 | 99.90 ± 0.00 | 131.47 ± 0.75 |
| Best single | 263.36 ± 0.58 | 1.90 ± 0.00 | 99.85 ± 0.00 | 0.01 ± 0.13 |
| Epsilon-greedy | 244.00 ± 0.66 | 2.05 ± 0.01 | 99.90 ± 0.00 | 19.36 ± 0.38 |
| UCB1 | 263.06 ± 0.60 | 1.90 ± 0.00 | 99.86 ± 0.00 | 0.30 ± 0.14 |
| Thompson | 262.98 ± 0.59 | 1.90 ± 0.00 | 99.90 ± 0.01 | 0.39 ± 0.10 |
| Cost-aware Thompson | 261.53 ± 0.61 | 1.91 ± 0.00 | 99.90 ± 0.00 | 1.84 ± 0.26 |

### shift · $500 · oracle 256.88 ± 0.58

| Strategy | Reward | Cost ($) | Used (%) | Regret | Before | After | Adapted | Pulls |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Equal | 115.35 ± 0.45 | 4.34 ± 0.02 | 99.67 ± 0.00 | 141.53 ± 0.58 | 65.50 ± 0.33 | 49.85 ± 0.29 | 0 | — |
| Random | 115.87 ± 0.55 | 4.33 ± 0.02 | 99.79 ± 0.01 | 141.01 ± 0.66 | 65.84 ± 0.42 | 50.03 ± 0.33 | 58 | 50.98 ± 6.86 |
| Best single | 174.83 ± 0.47 | 2.85 ± 0.01 | 99.33 ± 0.00 | 82.05 ± 0.48 | 131.20 ± 0.41 | 43.63 ± 0.23 | 0 | — |
| Epsilon-greedy | 166.78 ± 0.53 | 3.00 ± 0.01 | 99.80 ± 0.01 | 90.09 ± 0.52 | 121.90 ± 0.46 | 44.88 ± 0.24 | 0 | — |
| UCB1 | 176.01 ± 0.47 | 2.83 ± 0.01 | 99.59 ± 0.00 | 80.87 ± 0.52 | 131.21 ± 0.41 | 44.80 ± 0.35 | 29 | 31.86 ± 7.83 |
| Thompson | 176.52 ± 0.43 | 2.83 ± 0.01 | 99.82 ± 0.01 | 80.36 ± 0.47 | 131.30 ± 0.41 | 45.22 ± 0.24 | 0 | — |
| Cost-aware Thompson | 255.86 ± 0.59 | 1.95 ± 0.00 | 99.74 ± 0.00 | 1.02 ± 0.20 | 130.59 ± 0.41 | 125.27 ± 0.42 | 1000 | 5.00 ± 0.00 |

## Limitations

The intervals describe repeated simulations conditional on one split. They exclude uncertainty in the study population, the historical prices, the quality rubric and future platform behavior. Sampling with replacement allows repeat draws and assumes independent responses and unlimited supply. The original platforms had different recruitment filters and self-selected participants. The duration data measure survey task time, excluding time to recruit. The dashboard plots mean cumulative reward against mean elapsed task minutes at 5% budget checkpoints, with serial tasks and immediate feedback. No waiting queues, parallel tasks, deadlines or changing participant pools are modeled. The synthetic and empirical arms represent different environments, so their absolute rewards are context dependent.
