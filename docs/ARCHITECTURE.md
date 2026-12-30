# Architecture

The Next.js client uses the tRPC HTTP protocol through a same-origin rewrite. A loopback Bun server validates the operator session and request origin before routing procedures. The full adapter uses tRPC and Drizzle. The local test adapter runs the same Zod contracts and procedure bodies over PGlite. Both use the same parameterized PostgreSQL statements and migration.

## Data and execution

- `packages/shared` defines the project contract, candidate types and deterministic random stream. Matching, recruitment, optimization, simulation and feasibility run independently of storage.
- `packages/db` owns the schema, migration, directory and campaign transitions. `db:setup` records the migration version and seeds an empty directory once. Expert IDs and skill names are stable.
- `projects` stores the submitted requirements. Assessment writes an initial snapshot and three alternatives. Approval creates one campaign and schedules discovery. A shortlist is persisted for replay.
- `run-campaign` coordinates discovery, concurrent response jobs, recalculation and optimization. Each step commits an hour before triggering more work. The local runner executes the same transition in-process.
- The campaign locks its project row and candidate rows in ID order. It rechecks hours held by other campaigns, dispatches at most 20 simultaneous jobs and records the fee, compensation hold and hours atomically. A unique application key prevents repeat outreach.
- A final event key guards settlement. Compensation holds are released once. A successful response also records compensation and books the hours. The ledger sum is checked against committed spending plus pending holds before commit.
- The worker resumes from the persisted hour and queued jobs. A generation change invalidates stale ticks. Retry or resume after a stalled dispatch. Cancellation serializes with ticks and closes outstanding jobs. The operator sees the last 50 events.

## Operational boundaries

Run the API, database and worker on the same machine. Only synthetic IDs and orchestration coordinates go to Trigger.dev. The operator secret and database connection string stay server-side. The local runner is for a single process. The Trigger.dev worker needs a reachable PostgreSQL instance and a configured development project.
