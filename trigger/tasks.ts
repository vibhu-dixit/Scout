import { idempotencyKeys, task, wait } from "@trigger.dev/sdk"
import { postgres } from "../packages/db/postgres"
import { prepare, assess, processResponse, tick, recalculate, pause, failAssessment } from "../packages/db/campaign"
import { execute, fail } from "../packages/db/benchmark"
const db = postgres(process.env.DATABASE_URL!)

export const runBenchmark = task({
  id: "run-benchmark",
  queue: { concurrencyLimit: 2 },
  run: async ({ id }: { id: string }) => execute(db, id),
  onFailure: async ({ payload }) => fail(db, payload.id),
})
type Run = { id: string; generation: number }

// Parent retries and independent replays share these keys within each task and environment.
async function once(key: string) {
  return { idempotencyKey: await idempotencyKeys.create(key, { scope: "global" }), idempotencyKeyTTL: "7d" }
}

export const estimateFeasibility = task({
  id: "estimate-feasibility",
  queue: { concurrencyLimit: 4 },
  onFailure: async ({ payload }) => failAssessment(db, payload.id),
  run: async ({ id }: { id: string }) => assess(db, id),
})
export const discoverExperts = task({
  id: "discover-experts",
  queue: { concurrencyLimit: 4 },
  run: async ({ id }: { id: string }) => prepare(db, id),
})
export const processCandidate = task({
  id: "process-response",
  queue: { concurrencyLimit: 20 },
  run: async ({ id, expertId, generation }: Run & { expertId: number }) => processResponse(db, id, expertId, generation),
})
export const recalculateFeasibility = task({
  id: "recalculate-feasibility",
  queue: { concurrencyLimit: 4 },
  run: async ({ id, hour }: { id: string; hour: number }) => recalculate(db, id, hour),
})
export const optimizeStrategy = task({
  id: "optimize-strategy",
  queue: { concurrencyLimit: 8 },
  run: async ({ id, generation, hour }: Run & { hour: number }) => tick(db, id, generation, hour, true),
})
export const runCampaign = task({
  id: "run-campaign",
  run: async ({ id, generation }: Run) => {
    const key = id + "-" + generation
    const result = await discoverExperts.triggerAndWait({ id }, await once(key))
    if (!result.ok) throw result.error
    while (true) {
      const [c] = await db.query<{ hour: number; status: string; generation: number }>(
        `SELECT c.hour,c.generation,p.status FROM campaigns c JOIN projects p ON p.id=c.project_id WHERE p.id=$1`,
        [id],
      )
      if (c.generation !== generation || c.status === "cancelled" || c.status === "paused") return
      if (c.hour >= 0) {
        const queue = await db.query<{ expert_id: number }>(
          "SELECT expert_id FROM outreach_jobs WHERE project_id=$1 AND status='queued' ORDER BY expert_id",
          [id],
        )
        if (queue.length) {
          const batch = await processCandidate.batchTriggerAndWait(
            await Promise.all(queue.map(async ({ expert_id }) => ({
              payload: { id, generation, expertId: expert_id },
              options: await once(key + "-" + expert_id),
            }))),
          )
          for (const run of batch.runs) if (!run.ok) throw run.error
        }
        const settled = await db.query(
          "SELECT 1 FROM outreach_jobs WHERE project_id=$1 AND due=$2 AND status<>'pending' LIMIT 1", [id, c.hour],
        )
        if (settled.length) {
          const snapshot = await recalculateFeasibility.triggerAndWait({ id, hour: c.hour }, await once(key + "-" + c.hour))
          if (!snapshot.ok) throw snapshot.error
        }
      }
      if (c.status !== "running") return
      if (c.hour >= 0) await wait.for({ seconds: 2 })
      const step = await optimizeStrategy.triggerAndWait({ id, generation, hour: c.hour }, await once(key + "-" + c.hour))
      if (!step.ok) throw step.error
    }
  },
  onFailure: async ({ payload, error }) => pause(db, payload.id, payload.generation, error),
})
