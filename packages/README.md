# Scout packages

Start with [the example project](shared/index.ts) and [the synthetic directory](simulator/directory.ts). The [root README](../README.md) has commands for running the forecast and comparing strategies.

## How a project moves through Scout

1. **Build a network.** Generate profiles with `directory(42)` or load them with `network(query)` from the database. Both return experts and their directed referral links.
2. **Find candidates.** Call `discover(network, project)` to filter and rank experts, then trace referrals. Its `ranked` list includes candidates from the existing pool, referrals and outbound outreach.
3. **Estimate feasibility.** Pass the project and ranked list to `forecast`. It estimates the chance of meeting headcount, budget and deadline together. An optional campaign state lets it account for progress already made.
4. **Simulate recruitment.** Call `advance` with the project, ranked list, current state and preset. The first call dispatches outreach at hour zero. Each subsequent call processes due responses and allocates more jobs. Stop when the status leaves `running`.

Money is in **integer cents** and time is in **hours**. A candidate's `pay` covers all requested hours. Outreach fees are separate.

## Decision engine

| Folder | File | Responsibility |
| --- | --- | --- |
| `shared/` | [index.ts](shared/index.ts) | Defines Zod validation for projects, weights and seeds. Exports the example, channel fees, presets, strategies, shared types and seeded random streams. |
| `simulator/` | [directory.ts](simulator/directory.ts) | Generates 2,000 synthetic profiles across six domains and four outgoing connections per expert. Each profile draws skills from one domain. |
| `simulator/` | [index.ts](simulator/index.ts) | Simulates one candidate's response, timing, retries and duplicate events. The preset controls changes in conversion and failure rates. |
| `matching/` | [index.ts](matching/index.ts) | `match` checks every required skill, experience, quality, hours and affordability. `rank` sorts eligible candidates by weighted score and exposes each factor's contribution. |
| `recruitment/` | [index.ts](recruitment/index.ts) | `discover` searches referrals with best-first or breadth-first traversal. It tracks visited experts and first paths. `shuffle` provides a seeded random selection baseline. |
| `recruitment/` | [campaign.ts](recruitment/campaign.ts) | `advance` processes one virtual hour, starts outreach and checks stopping conditions. `totals` counts confirmations, pending jobs, committed spending and reserved compensation. |
| `optimization/` | [index.ts](optimization/index.ts) | `stats` summarizes observed channel outcomes. `pools` excludes previously contacted experts. `allocate` chooses affordable candidates using Thompson sampling, fixed allocation or epsilon-greedy exploration. |
| `feasibility/` | [index.ts](feasibility/index.ts) | `forecast` runs 10,000 trials by default. It returns a confirmation histogram, expected spending and timing, and risks from paired trials with budget and deadline limits relaxed. |

The simulator knows each pending candidate's eventual outcome. The forecast and allocator use observed results and outstanding commitments, so pending outcomes stay hidden from their decisions.

## Storage and API

| Folder | File | Responsibility |
| --- | --- | --- |
| `db/` | [schema.ts](db/schema.ts) | Declares the 16 Drizzle tables, relationships, constraints and indexes for the directory, projects, campaigns and spending. |
| `db/migrations/` | [0000_scout.sql](db/migrations/0000_scout.sql) | Creates the initial PostgreSQL tables and indexes. |
| `db/migrations/` | [0001_dispatch.sql](db/migrations/0001_dispatch.sql) | Adds mutation receipts and a durable queue. Enqueues existing active projects during upgrade. |
| `db/` | [dispatch.ts](db/dispatch.ts) | Deduplicates keyed writes, claims queued work with a lease and retries failed submissions. |
| `db/` | [store.ts](db/store.ts) | Defines the query and transaction interfaces, applies the migrations, seeds an empty directory and loads the network. Search returns 20 profiles per page and subtracts active reservations from available hours. |
| `db/` | [postgres.ts](db/postgres.ts) | Connects to PostgreSQL through a connection pool and runs parameterized queries and transactions with Drizzle. |
| `db/` | [local.ts](db/local.ts) | Implements the same store interface with embedded PGlite for local runs and tests. |
| `db/` | [setup.ts](db/setup.ts) | Entry point for `bun run db:setup`. Opens PostgreSQL using `DATABASE_URL`, migrates, seeds and closes the connection. |
| `db/` | [campaign.ts](db/campaign.ts) | Creates projects, saves forecast snapshots and processes campaign hours in transactions. Reserves hours and money, deduplicates events and handles cancellation and recovery. |
| `api/` | [procedures.ts](api/procedures.ts) | Defines the nine validated operations for directory search, projects, referral discovery and campaign control. |
| `api/` | [server.ts](api/server.ts) | Checks the operator session and request origin, handles login and logout, and routes local requests. |
| `api/` | [trpc.ts](api/trpc.ts) | Maps the shared operations to tRPC queries and mutations and exposes the HTTP transport. |
| `api/` | [main.ts](api/main.ts) | Starts the Bun API with PostgreSQL, tRPC and Trigger.dev dispatch. Relays queued jobs to Trigger.dev and records accepted run IDs. |
| `api/` | [local.ts](api/local.ts) | Starts the local API using PGlite and a timer that runs the same campaign transitions. |
| `api/` | [package.json](api/package.json) | Declares the API workspace. The entry points below share procedure definitions. |

Each workspace has a `package.json` declaring its `@scout/<folder>` name and TypeScript exports. The six engine packages expose `index.ts` as their main entry point. The database and API packages use named subpaths.

## Where to look next

- [Engine tests](../tests/engine.test.ts) cover eligibility, referral cycles, forecast replay, deadline boundaries and channel learning.
- [Trigger.dev tasks](../trigger/tasks.ts) coordinate background execution. They call the database operations in [campaign.ts](db/campaign.ts). The in-memory engine runs independently.
