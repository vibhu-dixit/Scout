import { local } from "../db/local"
import { migrate, seedDirectory } from "../db/store"
import { assess, tick, prepare, recoverable, pause, recalculate, failAssessment } from "../db/campaign"
import { startRelay, type Job } from "../db/dispatch"
import { handler } from "./server"
import { execute, fail } from "../db/benchmark"

const db = local(process.env.SCOUT_DATA ?? ".scout/data")
await migrate(db)
await seedDirectory(db)
const pace = Number(process.env.SCOUT_PACE_MS ?? 2000)
const fetch = handler({
  db,
  dispatchBenchmark: async id => {
    setTimeout(() => void execute(db, id).catch(() => fail(db, id)), 0)
  },
}, process.env.SCOUT_SECRET ?? "")
Bun.serve({ port: 3001, hostname: "127.0.0.1", fetch, idleTimeout: 120 })
console.log("Scout API ready on port 3001")

async function run({ task, id, generation }: Pick<Job, "task" | "id" | "generation">) {
  try {
    if (task === "assess") return await assess(db, id)
    await prepare(db, id)
    const [c] = await db.query<{ hour: number }>("SELECT hour FROM campaigns WHERE project_id=$1", [id])
    let hour = c.hour
    while (true) {
      const running = await tick(db, id, generation, hour++)
      await recalculate(db, id, hour)
      if (!running) break
      await new Promise((resolve) => setTimeout(resolve, pace))
    }
  } catch (error) {
    console.error(error)
    if (task === "assess") await failAssessment(db, id)
    else await pause(db, id, generation, error)
  }
}

// Local timers disappear on restart. Recover acknowledged jobs before polling for new ones.
for (const row of await recoverable(db.query)) void run(row)
startRelay(db, async (job) => {
  setTimeout(() => void run(job), 0)
  return "local-" + job.id + "-" + job.generation
})
