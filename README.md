# Scout

Scout estimates whether a research team can recruit enough qualified professionals within a budget and deadline. It uses synthetic expert profiles, referral networks and simulated responses. No real candidates are contacted.

## Example

A research team needs 40 penetration testers with at least five years of experience and an assessment score of 80% or higher. Each expert must be available for 10 hours. The team has $50,000 and 72 hours to confirm the group.

With the default directory and seed 42, Scout finds **135 eligible experts**. A 10,000-trial forecast estimates **85.43% fulfillment**, 39.84 expected confirmations and $39,278 in projected spending. These figures describe the synthetic model.

## What is available

This repository publishes the existing implementation in stages. **Phases 1–6 are available.** You can run the forecast, simulate campaigns and compare allocation strategies in memory. The Trigger.dev task definitions depend on the database operations in phase 7. The web interface and end-to-end tests arrive in phase 8.

| Phase | Contents |
| --- | --- |
| 1 | Bun workspaces, TypeScript, Next.js and local PostgreSQL configuration |
| 2 | [Seeded directory](packages/simulator/directory.ts), [database schema](packages/db/schema.ts) and [migration](packages/db/migrations/0000_scout.sql) |
| 3 | [Eligibility and ranking](packages/matching/index.ts), [referral search](packages/recruitment/index.ts) |
| 4 | [Monte Carlo feasibility model](packages/feasibility/index.ts) |
| 5 | [Campaign steps](packages/recruitment/campaign.ts), [simulated responses](packages/simulator/index.ts) and [Trigger.dev tasks](trigger/tasks.ts) |
| 6 | [Adaptive channel allocation](packages/optimization/index.ts) and [engine tests](tests/engine.test.ts) |
| 7–9 | Transactional recovery, authenticated API, operator interface, tests and benchmarks |

## Try matching and discovery

Install Bun 1.4.2 and run `bun install` from the repository root. This example runs in memory without a database or a Trigger.dev account.

```sh
bun -e "import { directory } from './packages/simulator/directory'; import { discover } from './packages/recruitment'; import { example } from './packages/shared'; const result = discover(directory(), example); console.log({ eligible: result.ranked.length, referrals: result.found, expanded: result.expanded }); console.table(result.ranked.slice(0, 5).map(e => ({ id: e.id, score: e.score, channel: e.channel })))"
```

The [example requirements](packages/shared/index.ts) use integer cents for money and hours for time. The default seed creates 2,000 profiles across six domains. Each profile has skills from one domain, so requiring skills from different domains can yield an empty shortlist.

Scout checks every required skill, experience, available hours, quality, individual affordability and any hourly ceiling. Eligible experts are ranked by skill proficiency (40%), quality (25%), reliability (20%) and availability (15%). Each result includes the contribution of each factor.

Referral discovery starts from up to five highly ranked pool members. Both search modes stop at three hops or 100 expansions and retain the first path to each expert. For the example, best-first finds 50 qualified referrals in 85 expansions. Passing `"bfs"` as the third argument finds 52 in 90 expansions.

## Run a forecast and campaign

After `bun install`, run these commands from the repository root. Both use the same seeded directory and work without PostgreSQL or Trigger.dev credentials.

```sh
bun -e "import { directory } from './packages/simulator/directory'; import { discover } from './packages/recruitment'; import { example } from './packages/shared'; import { forecast } from './packages/feasibility'; console.log(forecast(example, discover(directory(), example).ranked))"
bun test tests/engine.test.ts
```

To compare campaigns, save the following as `compare.ts` in the repository root and run `bun compare.ts`.

```ts
import { directory } from "./packages/simulator/directory"
import { discover } from "./packages/recruitment"
import { advance, totals } from "./packages/recruitment/campaign"
import { example, presets, strategies, type State } from "./packages/shared"

const { ranked } = discover(directory(), example)
for (const preset of presets) {
  for (const strategy of strategies) {
    let state: State = { hour: 0, attempts: [] }
    while (true) {
      const next = advance(example, ranked, state, preset, strategy)
      if (next.status !== "running") {
        const result = totals(next.attempts)
        console.log(preset, strategy, next.status, next.hour, result.confirmed, result.committed / 100)
        break
      }
      state = next
    }
  }
}
```

Each line shows the preset, strategy, final status, elapsed hours, confirmed experts and committed spending in dollars. With seed 42, Thompson sampling confirms all 40 experts in 39 hours under Normal. Under Failure stress, it confirms 37 by the 72-hour deadline. A single seed illustrates the behavior of a strategy. The full benchmark arrives in phase 9.

### How allocation adapts

Scout can have up to 20 outstanding jobs. It reserves compensation for each pending candidate and charges the outreach fee. A confirmation commits the compensation. A failed attempt releases the hold. Responses due at the deadline count toward fulfillment.

- **Thompson sampling** starts each channel with a Beta(1,1) prior. Each confirmation increases alpha. Declines, timeouts, withdrawals and screening failures increase beta. Provider failures and cancellations are excluded. Scout weighs each sampled conversion rate against the time remaining and the candidate's cost.
- **Fixed allocation** favors the viable channel with the fewest attempts.
- **Epsilon-greedy** uses the estimated conversion rate and explores a random viable channel 10% of the time.

The simulator keeps its response probabilities separate from the optimizer. **Conversion shift** halves the pool response probability halfway through the deadline. **Failure stress** increases delays, retries, withdrawals and duplicate events.

## Set up PostgreSQL

Copy [the environment template](.env.example) to `.env` and keep the database URL pointed at your local instance. Start Docker Desktop, then run these commands from the repository root.

```sh
docker compose up -d --wait
bun run db:setup
```

The setup applies the migration and seeds an empty directory. Repeating it preserves existing profiles and campaign records. Keep local credentials in `.env`.

## How feasibility works

The forecast runs 10,000 seeded trials by default. Each trial models response times, acceptance, screening and availability while tracking outreach fees, compensation and outstanding holds. A trial succeeds only when enough experts confirm by the deadline within budget.

A paired run relaxes the budget and deadline to estimate the spending and time needed to reach the target. When the available supply still falls short, Scout records supply exhaustion. A low probability can therefore reflect a shortage of qualified people even when the project has money and time left.
