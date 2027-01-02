import { tasks } from "@trigger.dev/sdk"
import { postgres } from "../db/postgres"
import { startRelay } from "../db/dispatch"
import { handler } from "./server"
import { transport } from "./trpc"
import type { estimateFeasibility, runCampaign, runBenchmark } from "../../trigger/tasks"

const db = postgres(process.env.DATABASE_URL!)
Bun.serve({ port: 3001, hostname: "127.0.0.1", fetch: handler({
  db,
  dispatchBenchmark: async id => {
    await tasks.trigger<typeof runBenchmark>("run-benchmark", { id }, { idempotencyKey: "benchmark-" + id })
  },
}, process.env.SCOUT_SECRET ?? "", transport) })

startRelay(db, async ({ task, id, generation }) => {
  const options = { idempotencyKey: task + "-" + id + "-" + generation, idempotencyKeyTTL: "7d" }
  const run = task === "assess"
    ? await tasks.trigger<typeof estimateFeasibility>("estimate-feasibility", { id }, options)
    : await tasks.trigger<typeof runCampaign>("run-campaign", { id, generation }, options)
  console.info(JSON.stringify({ event: "dispatched", task, id, generation, runId: run.id }))
  return run.id
})
