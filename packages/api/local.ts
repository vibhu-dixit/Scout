import { local } from "../db/local"
import { migrate, seedDirectory } from "../db/store"
import { assess, tick, prepare, recoverable, pause } from "../db/campaign"
import { handler } from "./server"
import type { Context } from "./procedures"

const db = local(process.env.SCOUT_DATA ?? ".scout/data")
await migrate(db)
await seedDirectory(db)
const pace = Number(process.env.SCOUT_PACE_MS ?? 2000)
const ctx: Context = {
  db,
  dispatch: async (task, id, generation) => {
    setTimeout(async () => {
      try {
        if (task === "assess") await assess(db, id)
        else {
          await prepare(db, id)
          const [c] = await db.query<{ hour: number }>("SELECT hour FROM campaigns WHERE project_id=$1", [id])
          let hour = c.hour
          while (await tick(db, id, generation, hour++))
            await new Promise((resolve) => setTimeout(resolve, pace))
        }
      } catch (e) {
        console.error(e)
        await pause(db, id, generation, e)
      }
    }, 0)
  },
}
const fetch = handler(ctx, process.env.SCOUT_SECRET ?? "")
Bun.serve({ port: 3001, hostname: "127.0.0.1", fetch, idleTimeout: 120 })
console.log("Scout API ready on port 3001")
for (const row of await recoverable(db.query)) {
  await ctx.dispatch(row.status === "assessing" ? "assess" : "campaign", row.id, row.generation)
}
