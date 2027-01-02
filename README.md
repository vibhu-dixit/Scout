# Scout

Scout helps a research team decide whether it can recruit enough specialists by a deadline and within budget. It ranks qualified experts, estimates the chance of success, then runs a simulated campaign that changes its outreach strategy as responses arrive.

The directory, professional relationships and responses are synthetic. Scout sends no messages to real people. The forecasts describe the simulation and should be interpreted within that model.

## Real-data recruitment benchmark

The experimental branch compares seven allocation strategies using 2,076 paid survey responses from MTurk, CloudResearch, Prolific, and Qualtrics. Its Benchmarks dashboard shows how many high-quality responses each strategy can obtain under a fixed budget, with and without historical quality estimates and after a simulated price increase.

[Explore the dataset, dashboard screenshots, and results on `experiment/real-data-benchmark`](https://github.com/vibhu-dixit/Scout/tree/experiment/real-data-benchmark#readme)

## What you can do

Suppose a lab needs **40 penetration testers** with five years of experience, an assessment score of at least 80% and ten available hours each. It has **$50,000 and 72 hours** to confirm the group.

The default directory contains 2,000 experts across six domains. With seed 42, Scout identifies 135 eligible experts. Across 10,000 trials it estimates an **85.43% chance of fulfillment**, 39.84 expected confirmations and $39,277 in projected spending. You can compare a higher budget, a longer deadline or a smaller target before launching a campaign.
## Platform snapshots

This walkthrough follows a simulated recruitment campaign for **20 experts** with a **$50,000 budget**. Scout projected spending of about **$26,000**. The campaign ended up spending about **$28,000**, leaving roughly **$22,000** of the budget unused.

### 1. Start a project

The dashboard shows each project's status, feasibility estimate and budget usage. Select **New project** to create a recruitment request.

<img src="https://github.com/user-attachments/assets/10acea71-fc2f-4e2a-af34-b332ce5e59a1" alt="Scout dashboard with the New project button and project overview" width="100%" />

Set the required skills, experience, quality threshold, headcount, hours per expert, budget and deadline. Select **Estimate feasibility** to see how likely the project is to meet those constraints.

<img src="https://github.com/user-attachments/assets/a1ecdcbb-497d-4c50-ac7b-620248ff549f" alt="Project creation form with fields for skills, expert count, hours, budget and deadline" width="100%" />

### 2. Review the feasibility forecast

Scout runs thousands of simulations to estimate the probability of confirming enough experts on time and within budget. For this project, the estimated cost was **$26,000**, about **$24,000 below budget**.

<img src="https://github.com/user-attachments/assets/5e2f3be6-82d2-47c3-9876-f825e97057b8" alt="Feasibility report for 20 experts showing the forecast distribution and projected spending" width="100%" />

### 3. Explore the referral network

The **Network explorer** shows how Scout discovers qualified experts through professional connections. Select a candidate to trace the referral path and inspect the factors behind their ranking.

<img src="https://github.com/user-attachments/assets/6c056479-7bb4-4ded-a76a-a34f9a64baeb" alt="Network explorer showing a referral path and ranked experts" width="100%" />

### 4. Follow the campaign in Trigger.dev

After approval, `run-campaign` coordinates outreach. Each cycle processes responses and decides which candidates to contact next. When a batch of responses arrives, Scout updates the feasibility forecast.

<img src="https://github.com/user-attachments/assets/16b20f25-a70e-41cb-81a4-a599462d04ed" alt="Trigger.dev run trace showing a campaign and its child tasks" width="100%" />

The run history shows how `optimize-strategy` and `recalculate-feasibility` repeat as the campaign progresses.

<img src="https://github.com/user-attachments/assets/14afae06-785a-464b-ab4f-0e3834912d0a" alt="Trigger.dev task history showing repeated strategy and feasibility updates" width="100%" />

<details>
<summary>View the logs for an individual campaign job</summary>

Open a run in Trigger.dev to inspect its logs and follow the job through the campaign.

<img src="https://github.com/user-attachments/assets/5a8fe84d-b5ea-41d1-9cb8-60308e8af4aa" alt="Trigger.dev logs for an individual campaign job" width="100%" />

</details>

### 5. Compare the result with the forecast

The **Campaign monitor** tracks confirmations, pending jobs, committed spending and reserved funds. This simulation spent about **$28,000** — roughly **$2,000 above the forecast** and **$22,000 below budget**.

<img src="https://github.com/user-attachments/assets/5b291efb-34a8-4bcd-953c-1a661e9180f6" alt="Campaign monitor showing recruitment progress and approximately $28,000 in simulated spending" width="100%" />

## What each Page means

| View | What it shows |
| --- | --- |
| Dashboard | Project status, progress, forecast and budget usage across campaigns. |
| Create project | Required skills, experience, quality, headcount, hours, budget, deadline, optional rate ceiling and seed. |
| Expert directory | Searchable profiles with skills, rates, availability, reliability and project history. |
| Network explorer | Ranked candidates, score contributions and referral paths. Compare breadth-first and best-first search. |
| Feasibility report | Probability of meeting all constraints, confirmation distribution, estimated spending, timing and alternative scenarios. |
| Campaign monitor | Live confirmations, outstanding jobs, reserved funds, channel performance, forecast history and recent failures. |

Each expert must have **every required skill**. The default seed gives each profile skills from a single domain, so some cross-domain combinations have no matches. An existing database can contain a larger directory. Running setup again preserves its profiles and history.


## How the platform works

The [Next.js interface](apps/web/app/page.tsx) sends requests through a same-origin proxy to the Bun API. The [tRPC router](packages/api/trpc.ts) connects queries and mutations to [shared procedures](packages/api/procedures.ts). Zod validates project inputs, and the [HTTP handler](packages/api/server.ts) checks the operator session and the origin of writes.

Creating a project saves its requirements and queues the initial assessment. Approval starts a campaign. PostgreSQL keeps the state needed to resume work, and the dashboard polls for progress while jobs run.

### Drizzle and PostgreSQL

The [Drizzle schema](packages/db/schema.ts) defines 16 tables covering profiles, skills, referrals, projects, campaigns, applications, reservations, jobs, events, forecasts and the budget ledger. The [initial SQL migration](packages/db/migrations/0000_scout.sql) creates the tables, keys and indexes. The [dispatch migration](packages/db/migrations/0001_dispatch.sql) adds request receipts and a durable queue. The [store](packages/db/store.ts) records applied migrations and seeds an empty directory. The [PostgreSQL adapter](packages/db/postgres.ts) uses Drizzle to bind SQL parameters and run transactions through a connection pool.

The [campaign transaction](packages/db/campaign.ts) connects the hiring decision to the financial records. For example, a candidate asking $100 per hour for ten hours through a referral requires a **$1,000 compensation hold** and a **$15 outreach fee**.

1. Scout locks the project and only the selected batch of up to 20 experts in ID order. It rechecks hours after acquiring those locks and retries a conflicting selection up to three times.
2. It writes the application and outreach job, holds the expert's hours and compensation, and charges the fee in one transaction.
3. A confirmation books the hours and commits the compensation. A decline, timeout or cancellation releases the hold. The outreach fee stays charged.
4. Before committing, Scout checks that the ledger equals committed spending plus outstanding holds and stays within budget. A failed check rolls back the step.

Unique application and event keys prevent duplicate responses from charging the same expert twice. Forecast snapshots preserve the assumptions and results for each scenario and campaign hour.

### Retrying requests and dispatches

The web client sends a fresh UUID in `Idempotency-Key` for each mutation and reuses it on a transport retry. API callers can supply the same header for create, approve, cancel and resume. Replaying a key with the same validated input returns the recorded result. Reusing it for a different operation or input returns HTTP 409. Requests without a key retain the original behavior.

The [dispatch relay](packages/db/dispatch.ts) writes the receipt, project change and queue entry in one transaction. Multiple API processes can claim different jobs using `FOR UPDATE SKIP LOCKED`. A lost submission is eligible for another attempt when its 60-second lease expires. Failed submissions back off up to five minutes. The current attempt number prevents a late acknowledgement from replacing a newer one.

### Trigger.dev

[Trigger.dev tasks](trigger/tasks.ts) run the work outside the web request. In development, Trigger.dev Cloud coordinates runs and displays logs while the worker runs locally with access to PostgreSQL. [Worker configuration](trigger.config.ts) controls run duration and retry behavior.

| Task | Responsibility |
| --- | --- |
| `estimate-feasibility` | Computes the initial forecast and three alternatives, then marks the project ready. |
| `run-campaign` | Coordinates the campaign, reads persisted progress, waits between virtual hours and stops at a terminal state. |
| `discover-experts` | Builds and saves the ranked shortlist from current availability and referral links. |
| `optimize-strategy` | Advances the clock, processes due responses and chooses the next outreach batch. |
| `process-response` | Simulates a candidate's response and records its due hour. The worker can process up to 20 jobs concurrently. |
| `recalculate-feasibility` | Saves a new forecast after a batch of responses using current progress, spending and remaining supply. |

A simulated hour is paced at two seconds plus processing time. The API uses a stable dispatch key for each project, operation and generation. Child tasks use explicit global keys scoped to the task and environment, with a seven-day lifetime. Steps include the simulated hour and candidate jobs include the expert ID. PostgreSQL still checks job status, generation and expected hour when applying updates. If a run fails, Scout can pause the campaign. **Resume** starts a new generation from the saved state. Real task retries appear in Trigger.dev, while simulated provider failures appear in the campaign monitor.

### Decision engine

| Component | Role |
| --- | --- |
| [Directory](packages/simulator/directory.ts) | Creates repeatable profiles and a directed referral network from a seed. |
| [Matching](packages/matching/index.ts) | Filters by requirements and ranks eligible experts by proficiency, quality, reliability and availability. |
| [Discovery](packages/recruitment/index.ts) | Searches referrals with depth and expansion limits, tracks paths and removes duplicates. |
| [Forecasting](packages/feasibility/index.ts) | Runs Monte Carlo trials with budget and deadline limits, then relaxes those limits to estimate demand and identify supply shortages. |
| [Simulation](packages/simulator/index.ts) | Generates responses, delays, withdrawals, screening failures, retries and duplicate events. |
| [Allocation](packages/optimization/index.ts) | Uses Thompson sampling to balance observed conversion, time and cost across the expert pool, referrals and outbound outreach. Fixed and epsilon-greedy strategies provide comparisons. |
| [Campaign steps](packages/recruitment/campaign.ts) | Tracks pending, confirmed and failed attempts and enforces capacity, spending and deadline limits. |

The optimizer learns from completed outcomes. The simulator keeps its underlying probabilities separate so the strategy must adapt to what it observes.

## Run Scout

Use Bun 1.4.2 and Node 22. Run commands from the repository root.

### Local demo

```sh
bun install
bun run dev:local
```

Open [Scout](http://127.0.0.1:3000) and sign in with the temporary operator secret printed by the launcher. The local mode uses PGlite in `.scout/data`, a local HTTP adapter and a timer. It runs the same decision engine and database operations without Docker or a Trigger.dev account.

### PostgreSQL, Drizzle, tRPC and Trigger.dev

Copy [the environment template](.env.example) to `.env`. Keep the local database URL and origin, then set these values.

| Variable | Value |
| --- | --- |
| `SCOUT_SECRET` | A private operator password of at least 16 characters. |
| `TRIGGER_PROJECT_REF` | Your Trigger.dev project reference. |
| `TRIGGER_SECRET_KEY` | Your Trigger.dev Development API key. |

Start Docker Desktop. In the first terminal, run the following commands and sign in to Trigger.dev if prompted.

```sh
bun install
docker compose up -d --wait
bun run db:setup
bun run worker
```

Leave the worker running once it lists the six tasks. In a second terminal, run `bun run dev`. Sign in at [http://127.0.0.1:3000](http://127.0.0.1:3000) with `SCOUT_SECRET`.

For a first run, select **New project**, change the target to four and choose **Estimate feasibility**. Inspect `estimate-feasibility` in Trigger.dev. Once the report is ready, choose **Normal** and select **Approve & launch**. Follow `run-campaign` and its child jobs alongside the monitor.

## Operating a deployment

Run `bun run db:setup` before starting the updated API. The migration preserves existing profiles and campaigns. Use a separate PostgreSQL database for each environment. For a hosted Trigger.dev worker, configure its `DATABASE_URL` in the target environment with a reachable database endpoint. Keep the matching environment's `TRIGGER_SECRET_KEY` on the API server. The local Docker address only works for local workers.

Use `bun run worker:deploy` to deploy the tasks after validating the selected project and environment. The worker queues limit concurrent assessments, discovery and recalculations to four each, strategy updates to eight and candidate jobs to twenty. These are initial limits. Size the database connection budget for all API and worker processes, or use a connection pooler. Each process can open up to eight connections.

Check `dispatch_queue` for overdue entries with no run ID, repeated attempts or a last error. Correlate the recorded run ID with Trigger.dev logs. A paused campaign can be resumed from the monitor. A failed assessment is marked separately so the operator can retry with a new project. Keep the API behind a trusted HTTPS proxy with request limits if exposing it beyond localhost. This is a single-operator simulator.

## Tests and experiments

- `bun run test` checks the engine and database operations. Set `TEST_DATABASE_URL` to an isolated PostgreSQL database to test the Drizzle adapter instead of PGlite.
- `bun run check` checks TypeScript. `bun run build` builds the Next.js app.
- Run `bunx playwright install chromium` once, then `bun run e2e` with ports 3000 and 3001 free.
- `bun run benchmark` regenerates the [benchmark report](docs/BENCHMARK.md). The 6,000 simulated campaigns recorded zero budget violations. In the example's conversion-shift scenario, Thompson sampling achieved 99% fulfillment against 90% for fixed allocation. Both achieved 9% under failure stress.

[Package guide](packages/README.md) · [Product requirements](docs/PRD.md) · [Architecture](docs/ARCHITECTURE.md) · [Algorithms](docs/ALGORITHMS.md)
