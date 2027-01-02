import { postgres } from "../packages/db/postgres"
import { execute, type Job } from "../packages/db/benchmark"
import { config } from "../packages/simulator/benchmark"

const db = postgres(process.env.DATABASE_URL!)
try {
  for (const budget of [100, 500]) {
    for (const scenario of ["cold", "warm", "shift"]) {
      const options = config.parse({ mode: "empirical", budget, scenario, runs: 1000, seed: 2023 })
      const id = crypto.randomUUID()
      await db.query("INSERT INTO benchmarks(id,config) VALUES ($1,$2)", [id, JSON.stringify(options)])
      await execute(db, id)
      const [{ result }] = await db.query<Job>("SELECT result FROM benchmarks WHERE id=$1", [id])
      console.log(id, scenario, budget, result!.oracle)
      console.table(result!.results.map(r => ({
        policy: r.policy, reward: r.reward.mean, ci: r.reward.ci, cost: r.cost?.mean,
        utilization: r.utilization.mean, regret: r.regret.mean, violations: r.violations,
        before: r.before?.mean, after: r.after?.mean, adapted: r.adapted, speed: r.speed?.mean,
      })))
    }
  }
} finally {
  await db.close()
}
