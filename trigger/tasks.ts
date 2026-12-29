import { task, wait } from "@trigger.dev/sdk"
import { postgres } from "../packages/db/postgres"
import { prepare, assess, processResponse, tick, recalculate, pause } from "../packages/db/campaign"
const db = postgres(process.env.DATABASE_URL!)
type Run = { id: string; generation: number }
export const estimateFeasibility = task({
  id: "estimate-feasibility",
  run: async ({ id }: { id: string }) => assess(db, id),
})
export const discoverExperts = task({
  id: "discover-experts",
  run: async ({ id }: { id: string }) => prepare(db, id),
})
export const processCandidate = task({
  id: "process-response",
  queue: { concurrencyLimit: 20 },
  run: async ({ id, expertId }: { id: string; expertId: number }) => processResponse(db, id, expertId),
})
export const recalculateFeasibility = task({
  id: "recalculate-feasibility",
  run: async ({ id, hour }: { id: string; hour: number }) => recalculate(db, id, hour),
})
export const optimizeStrategy = task({
  id: "optimize-strategy",
  run: async ({ id, generation, hour }: Run & { hour: number }) => tick(db, id, generation, hour, true),
})
export const runCampaign = task({
  id: "run-campaign",
  run: async ({ id, generation }: Run) => {
    const result = await discoverExperts.triggerAndWait({ id })
    if (!result.ok) throw result.error
    while (true) {
      const [c] = await db.query<{ hour: number; status: string; generation: number }>(
        `SELECT c.hour,c.generation,p.status FROM campaigns c JOIN projects p ON p.id=c.project_id WHERE p.id=$1`,
        [id],
      )
      if (c.generation !== generation) return
      if (c.hour >= 0) {
        const queue = await db.query<{ expert_id: number }>(
          "SELECT expert_id FROM outreach_jobs WHERE project_id=$1 AND status='queued' ORDER BY expert_id",
          [id],
        )
        if (queue.length) {
          const batch = await processCandidate.batchTriggerAndWait(
            queue.map(({ expert_id }) => ({
              payload: { id, expertId: expert_id },
              options: { idempotencyKey: id + "-" + generation + "-" + expert_id },
            })),
          )
          for (const run of batch.runs) if (!run.ok) throw run.error
        }
        const snapshot = await recalculateFeasibility.triggerAndWait({ id, hour: c.hour })
        if (!snapshot.ok) throw snapshot.error
      }
      if (c.status !== "running") return
      if (c.hour >= 0) await wait.for({ seconds: 2 })
      const step = await optimizeStrategy.triggerAndWait({ id, generation, hour: c.hour })
      if (!step.ok) throw step.error
    }
  },
  onFailure: async ({ payload, error }) => pause(db, payload.id, payload.generation, error),
})
