import { tasks } from "@trigger.dev/sdk"
import { postgres } from "../db/postgres"
import { handler } from "./server"
import { transport } from "./trpc"
import type { Context } from "./procedures"
import type { estimateFeasibility, runCampaign } from "../../trigger/tasks"
import { recoverable, pause } from "../db/campaign"

const db = postgres(process.env.DATABASE_URL!)
const ctx: Context = {
  db,
  dispatch: async (task, id, generation) => {
    const options = { idempotencyKey: task + "-" + id + "-" + generation }
    try {
      if (task === "assess") await tasks.trigger<typeof estimateFeasibility>("estimate-feasibility", { id }, options)
      else await tasks.trigger<typeof runCampaign>("run-campaign", { id, generation }, options)
    } catch (e) {
      if (task === "campaign") await pause(db, id, generation, e)
      throw e
    }
  },
}
Bun.serve({ port: 3001, hostname: "127.0.0.1", fetch: handler(ctx, process.env.SCOUT_SECRET ?? "", transport(ctx)) })
for (const row of await recoverable(db.query)) {
  await ctx.dispatch(row.status === "assessing" ? "assess" : "campaign", row.id, row.generation).catch(console.error)
}
