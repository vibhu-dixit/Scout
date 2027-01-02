import { acceptance } from "../simulator"
import { channels, fees, random } from "../shared"
import { benchmark, split, type Config, type Response, type Result } from "../simulator/benchmark"
import { study } from "./douglas"
import type { Store } from "./store"

export async function history(db: Store) {
  return db.query<{ platform: string; count: number; high: number; median: number; cents: number }>(
    `SELECT platform, count(*)::int AS count, sum(high::int)::int AS high,
       percentile_disc(0.5) WITHIN GROUP (ORDER BY seconds) AS median, cost.cents
     FROM benchmark_responses JOIN jsonb_to_recordset($1::jsonb) AS cost(name text,cents int)
       ON platform=cost.name WHERE completed GROUP BY platform,cost.cents ORDER BY platform`,
    [JSON.stringify(study.map(p => ({ name: p.name, cents: Math.round(100 * p.dollars / p.count) })))],
  )
}

export async function environment(db: Store, mode: Config["mode"]) {
  if (mode === "synthetic") return channels.map(name => {
    const probability = acceptance[name]
    const rng = random(2023, name)
    const calibration = 400
    let successes = 0
    for (let n = 0; n < calibration; n++) successes += Number(rng() < probability)
    return { name, cents: fees[name], probability, calibration, successes, held: [] }
  })
  const rows = await db.query<Response & { platform: string }>(
    "SELECT platform,high,seconds FROM benchmark_responses WHERE completed ORDER BY id",
  )
  return study.map(p => {
    const responses = rows.filter(r => r.platform === p.name)
    if (responses.length !== p.count) throw Error("Import the Douglas dataset before running an empirical benchmark")
    return split(p.name, Math.round(100 * p.dollars / p.count), responses)
  })
}

export async function execute(db: Store, id: string) {
  const [job] = await db.query<{ config: Config }>("SELECT config FROM benchmarks WHERE id=$1 AND result IS NULL", [id])
  if (!job) return
  const result = benchmark(await environment(db, job.config.mode), job.config)
  await db.query("UPDATE benchmarks SET result=$2,error=NULL WHERE id=$1 AND result IS NULL", [id, JSON.stringify(result)])
}

export async function fail(db: Store, id: string) {
  await db.query("UPDATE benchmarks SET error='Benchmark failed. Check the worker and dataset.' WHERE id=$1 AND result IS NULL", [id])
}

export type Job = { id: string; config: Config; result: Result | null; error: string | null }
