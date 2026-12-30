import { z } from "zod"
import { project, presets } from "../shared"
import { discover } from "../recruitment"
import { network, search, type Store } from "../db/store"
import { create, list, detail, approve, cancel, resume, projectRow } from "../db/campaign"

export type Dispatch = (task: "assess" | "campaign", id: string, generation: number) => Promise<void>
export type Context = { db: Store; dispatch: Dispatch }
const id = z.object({ id: z.uuid() })
const procedure = <T extends z.ZodType, R>(
  input: T,
  run: (ctx: Context, input: z.infer<T>) => Promise<R>,
  mutation = false,
) => ({ input, run, mutation })

export const procedures = {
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
    async ({ db, dispatch }, input) => {
      const id = await create(db, input)
      await dispatch("assess", id, 0)
      return { id }
    },
    true,
  ),
  approve: procedure(
    id.extend({ preset: z.enum(presets) }),
    async ({ db, dispatch }, input) => {
      await approve(db, input.id, input.preset)
      await dispatch("campaign", input.id, 0)
      return { id: input.id }
    },
    true,
  ),
  cancel: procedure(id, async ({ db }, input) => cancel(db, input.id), true),
  resume: procedure(
    id,
    async ({ db, dispatch }, input) => {
      const generation = await resume(db, input.id)
      await dispatch("campaign", input.id, generation)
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
