import { z } from "zod"
import { project, presets } from "../shared"
import { discover } from "../recruitment"
import { network, search, type Store } from "../db/store"
import { create, list, detail, approve, cancel, resume, projectRow } from "../db/campaign"

import { config } from "../simulator/benchmark"
import { history, type Job } from "../db/benchmark"
import { mutate } from "../db/dispatch"

export type Context = { db: Store; requestKey?: string; dispatchBenchmark?: (id: string) => Promise<void> }
const id = z.object({ id: z.uuid() })
const procedure = <T extends z.ZodType, R>(
  input: T,
  run: (ctx: Context, input: z.infer<T>) => Promise<R>,
  mutation = false,
) => ({ input, run, mutation })

export const procedures = {
  benchmarks: procedure(z.object({ id: z.uuid().optional() }), async ({ db }, input) => {
    const jobs = await db.query<Omit<Job, "result">>(
      "SELECT id,config,error FROM benchmarks ORDER BY created_at DESC,id LIMIT 50",
    )
    const selected = input.id ?? jobs[0]?.id
    const [job] = selected ? await db.query<Job>("SELECT id,config,error,result FROM benchmarks WHERE id=$1", [selected]) : []
    return { jobs, job: job ?? null, history: await history(db) }
  }),
  startBenchmark: procedure(config, async ({ db, requestKey, dispatchBenchmark }, options) => {
    if (!dispatchBenchmark) throw Error("Benchmark worker unavailable")
    if (options.mode === "empirical" && !(await history(db)).length) throw Error("Run bun run benchmark:ingest first")
    const job = await mutate(db, requestKey, { benchmark: options }, async q => {
      const id = crypto.randomUUID()
      await q("INSERT INTO benchmarks(id,config) VALUES ($1,$2)", [id, JSON.stringify(options)])
      return { id }
    })
    try {
      await dispatchBenchmark(job.id)
    } catch {
      await db.query("UPDATE benchmarks SET error='Worker dispatch failed' WHERE id=$1 AND result IS NULL", [job.id])
      throw Error("Worker dispatch failed")
    }
    return job
  }, true),
  catalog: procedure(z.object({}), async ({ db }) => {
    const skills = await db.query<{ name: string }>("SELECT name FROM skills ORDER BY name")
    const domains = await db.query<{ domain: string }>("SELECT DISTINCT domain FROM experts ORDER BY domain")
    return { skills: skills.map((s) => s.name), domains: domains.map((d) => d.domain) }
  }),
  directory: procedure(
    z.object({
      search: z.string().max(100),
      domain: z.string().max(50),
      skill: z.string().max(64),
      page: z.number().int().min(0).max(1000),
      experience: z.number().int().min(0).max(60),
      quality: z.number().int().min(0).max(100),
    }),
    async ({ db }, input) => search(db.query, input),
  ),
  projects: procedure(z.object({}), async ({ db }) => list(db.query)),
  detail: procedure(id, async ({ db }, input) => db.transaction((q) => detail(q, input.id))),
  create: procedure(
    project,
    async ({ db, requestKey }, input) => {
      const id = await create(db, input, requestKey)
      return { id }
    },
    true,
  ),
  approve: procedure(
    id.extend({ preset: z.enum(presets) }),
    async ({ db, requestKey }, input) => {
      await approve(db, input.id, input.preset, requestKey)
      return { id: input.id }
    },
    true,
  ),
  cancel: procedure(id, async ({ db, requestKey }, input) => cancel(db, input.id, requestKey), true),
  resume: procedure(
    id,
    async ({ db, requestKey }, input) => {
      await resume(db, input.id, requestKey)
      return { id: input.id }
    },
    true,
  ),
  graph: procedure(
    id.extend({ root: z.number().int().min(1).max(10000).optional(), mode: z.enum(["best", "bfs"]) }),
    async ({ db }, input) => {
      const row = await projectRow(db.query, input.id)
      const n = await network(db.query)
      if (input.root && !n.edges.has(input.root)) throw Error("Expert not found")
      const roots = input.root ? [input.root] : undefined
      const result = discover(n, row.requirements, input.mode, 100, 3, roots)
      const comparison = discover(n, row.requirements, input.mode === "best" ? "bfs" : "best", 100, 3, roots)
      const index = new Map(n.experts.map((e) => [e.id, e.name]))
      const paths = Array.from(result.paths, ([id, path]) => ({ id, path, name: index.get(id)! }))
      return {
        paths,
        ranked: result.ranked,
        expanded: result.expanded,
        found: result.found,
        comparison: { expanded: comparison.expanded, found: comparison.found },
      }
    },
  ),
}
export type Routes = typeof procedures
export type Output<K extends keyof Routes> = Awaited<ReturnType<Routes[K]["run"]>>
