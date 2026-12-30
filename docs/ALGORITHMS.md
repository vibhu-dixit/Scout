# Algorithms

## Matching and discovery

A candidate must satisfy every required skill, the experience and quality cutoffs, free hours, the optional rate ceiling and individual affordability. The default score is 0.4 times mean required proficiency, 0.25 times quality, 0.2 times reliability and 0.15 times availability. All inputs are normalized to 0–1. Availability saturates at twice the requested hours. The API accepts alternative weights summing to one. Equal scores use ascending expert IDs.

BFS expands in queue order. Best-first expands the most relevant queued expert first. Both use up to five highly ranked pool roots, three hops and 100 expansions. The first discovered path wins. Pool members have priority over referrals, then outbound covers remaining eligible experts.

## Simulation and allocation

The three channels have independent Beta(1,1) priors. A screened confirmation increments alpha. A decline, timeout, screening failure or withdrawal increments beta. Failed infrastructure jobs and cancellations do not update the posterior. Each slot draws from each viable channel using ratios of gamma samples. The score multiplies the draw by an estimated on-time factor and divides by compensation plus fee. Fees are $5 for pool, $15 for referral and $30 for outbound.

The simulator draws separate candidate outcomes from the run seed, expert ID and channel. The conversion shift halves pool response probability halfway through the deadline. Failure stress increases delay, retry, duplicate and withdrawal rates. Samples are repeatable across retries. The optimizer reads only observed outcomes.

## Forecast

Each initial forecast runs 10,000 trials. Updates run 1,000 trials after batches of completed responses. Pending jobs retain their holds but their future outcomes and due times are hidden. Trial dispatch uses the same concurrency cap, budget checks and channel priority as live dispatch.

The forecast uses a response assumption of 85%, candidate quality and reliability for screening and availability, and a conditional acceptance rate calibrated to observed conversion. Delays follow a discretized exponential distribution with a six-hour prior mean. Each trial updates its channel samples from simulated outcomes. Candidate draws are shared across alternatives.

The main distribution counts confirmations up to the target by deadline. A second run relaxes budget and time limits to estimate required spending and time. Budget and deadline risks can overlap. Trials that cannot reach the target with the available supply contribute to supply exhaustion. Completion averages use successful trials only.

The forecasting model deliberately has imperfect information. Its assumptions can be wrong after a conversion shift or under stress. See the [experiments](BENCHMARK.md) for measured error.

## Findings

- In the normal example, weighted selection fulfilled 98 of 100 requests, compared with 89 for random selection. The paired gain was 9 percentage points, with an approximate interval of 2.12 to 15.88.
- Thompson sampling fulfilled 99% under the conversion shift compared with 90% for fixed allocation. Both fulfilled 9% under failure stress. The one-point difference in normal conditions was within sampling uncertainty.
- Best-first found 50 referrals in 85 expansions. BFS found 52 in 90. Best-first had a slightly better discovery rate, while BFS fulfilled one more normal example campaign.
- Under failure stress, the adaptive forecast reduced the example's Brier score from 0.66 to 0.17. Under the 24-hour deadline it rose from 0.03 to 0.04 in normal conditions.
- Neither the scarce-supply case nor the $30,000 case reached its target. These results describe one synthetic directory and the specified simulator assumptions.
