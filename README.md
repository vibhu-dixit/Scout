# Scout · Real-data recruitment benchmark

How many high-quality survey responses can a researcher get for $100? Scout compares seven ways to divide that budget across four paid recruitment platforms. The benchmark uses historical survey records to simulate each purchase and its outcome.

## The dataset

In 2023, Benjamin D. Douglas, Patrick J. Ewell, and Markus Brauer published a study comparing survey response quality across five recruitment platforms. They recruited 2,729 adults in the United States. The public CSV contains **2,076 completed surveys** from MTurk, CloudResearch, Prolific, and Qualtrics. The remaining 653 participants came through SONA, where students received course credit. Scout uses the four paid platforms so every channel has a monetary cost. [Published study and Table 2](https://doi.org/10.1371/journal.pone.0279720)

The [de-identified CSV](https://osf.io/ern4u/files/z2s9a) contains one row per paid submission. It includes the recruitment platform, completion status, survey timestamps, duration in seconds, attention checks, and the researchers’ quality indicators. The file also contains survey answers, personality measures, and demographics. Scout stores only the row number, platform, completion status, quality label, timestamps, and duration. The [OSF research repository](https://osf.io/ern4u/overview) includes the researchers’ R Markdown files for cleaning and analysis.

### What counts as a high-quality response?

The researchers required participants to pass at least four of five attention checks. They also required unique worker, IP address, and location indicators, a passing timing check, a meaningful or blank optional response, and a positive self-assessment of data quality.

Scout reproduced the archived quality labels for all 2,076 submissions. **1,088 met the criteria.** The study’s timing check used a three-minute cutoff, but the archived timing flag and the exported durations disagree. Applying the cutoff directly to those durations would change 178 labels. Scout uses the archived flag for scoring and the recorded duration for simulated task time.

### From survey records to simulated campaigns

Each completed survey costs money, and each high-quality response earns one point. For example, the researchers spent $640 on 496 Prolific submissions. That works out to **$1.29 per completion**. Of those submissions, 337 passed the quality criteria, bringing the historical cost to **$1.90 per high-quality response**.

Scout reserves roughly 80% of each platform’s records for calibration and draws simulated outcomes from the remaining 20% with replacement. Each strategy encounters the same sequence of quality outcomes and durations for each platform within a run. The strategies learn about those outcomes only as they buy responses.

## Benchmark dashboard

The three comparisons below each use **1,000 simulated campaigns per strategy**, a **$100 budget** per campaign, and **seed 2023**. Reward is the average number of high-quality responses. The ± values show 95% confidence intervals for the simulated averages. Regret measures the average shortfall against an oracle that knows the held-out quality rates and faces the same budget.

### Historical platform data

![Scout’s benchmark settings and observed completion counts, quality rates, costs, and median durations for the four paid platforms](docs/benchmarks/dataset.png)

*MTurk had the lowest cost per completion at $1.15. Prolific had the highest quality rate at 67.94%, with 337 high-quality responses out of 496 submissions.*

### Cold start

![Cold-start comparison of seven allocation strategies with a $100 budget](docs/benchmarks/cold-start.png)

*With prices known and no prior quality estimates, cost-aware Thompson led with 48.88 high-quality responses at $2.05 each. Ordinary Thompson averaged 33.62, and epsilon-greedy averaged 38.47.*

### Warm start

![Warm-start results showing Best single and UCB1 tied with the oracle](docs/benchmarks/warm-start.png)

*With historical quality estimates available, Best single chose Prolific and stayed there. It tied UCB1 and the oracle at 52.48 high-quality responses. Cost-aware Thompson averaged 52.22.*

### Midpoint price shift

![Results before and after Prolific’s simulated price increase, including adaptation counts and budget violations](docs/benchmarks/price-shift.png)

*Scout triples Prolific’s price from $1.29 to $3.87 for the second $50 of the campaign. In all 1,000 runs, cost-aware Thompson chose CloudResearch for its first five purchases after the change. It averaged 50.82 high-quality responses, just 0.21 below the oracle. Every strategy stayed within budget.*
