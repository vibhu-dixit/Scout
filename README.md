# Scout

Scout estimates whether a research team can recruit enough qualified professionals within a budget and deadline. It uses synthetic expert profiles, referral networks and simulated responses. No real candidates are contacted.

## Example

A research team needs 40 penetration testers with at least five years of experience and an assessment score of 80% or higher. Each expert must be available for 10 hours. The team has $50,000 and 72 hours to confirm the group.

With the default directory and seed 42, Scout finds **135 eligible experts**. A 10,000-trial forecast using the campaign and allocation helpers estimates **85.43% fulfillment**, 39.84 expected confirmations and $39,278 in projected spending. These figures describe the synthetic model.

## What is available

This repository publishes the existing implementation in stages. **Phases 1–4 are available.** You can run the directory, matching and referral search now. The forecast source is included and needs the campaign and optimization helpers from phases 5 and 6. The web interface and end-to-end tests arrive in phase 8.

| Phase | Contents |
| --- | --- |
| 1 | Bun workspaces, TypeScript, Next.js and local PostgreSQL configuration |
| 2 | [Seeded directory](packages/simulator/directory.ts), [database schema](packages/db/schema.ts) and [migration](packages/db/migrations/0000_scout.sql) |
| 3 | [Eligibility and ranking](packages/matching/index.ts), [referral search](packages/recruitment/index.ts) |
| 4 | [Monte Carlo feasibility model](packages/feasibility/index.ts) |
| 5–6 | Campaign execution, simulated responses and adaptive channel allocation |
| 7–9 | Transactional recovery, authenticated API, operator interface, tests and benchmarks |

## Try matching and discovery

Install Bun 1.4.2 and run `bun install` from the repository root. This example runs in memory without a database or a Trigger.dev account.

```sh
bun -e "import { directory } from './packages/simulator/directory'; import { discover } from './packages/recruitment'; import { example } from './packages/shared'; const result = discover(directory(), example); console.log({ eligible: result.ranked.length, referrals: result.found, expanded: result.expanded }); console.table(result.ranked.slice(0, 5).map(e => ({ id: e.id, score: e.score, channel: e.channel })))"
```

The [example requirements](packages/shared/index.ts) use integer cents for money and hours for time. The default seed creates 2,000 profiles across six domains. Each profile has skills from one domain, so requiring skills from different domains can yield an empty shortlist.

Scout checks every required skill, experience, available hours, quality, individual affordability and any hourly ceiling. Eligible experts are ranked by skill proficiency (40%), quality (25%), reliability (20%) and availability (15%). Each result includes the contribution of each factor.

Referral discovery starts from up to five highly ranked pool members. Both search modes stop at three hops or 100 expansions and retain the first path to each expert. For the example, best-first finds 50 qualified referrals in 85 expansions. Passing `"bfs"` as the third argument finds 52 in 90 expansions.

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
