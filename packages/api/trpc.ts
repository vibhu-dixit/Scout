import { initTRPC, TRPCError } from "@trpc/server"
import { fetchRequestHandler } from "@trpc/server/adapters/fetch"
import { RequestConflict } from "../db/dispatch"
import { procedures as p, type Context } from "./procedures"

const t = initTRPC.context<Context>().create()
const action = t.procedure.use(async ({ next }) => {
  const result = await next()
  if (!result.ok && result.error.cause instanceof RequestConflict)
    throw new TRPCError({ code: "CONFLICT", message: result.error.message })
  if (!result.ok && result.error.code === "INTERNAL_SERVER_ERROR")
    throw new TRPCError({ code: "BAD_REQUEST", message: result.error.message })
  return result
})
export const router = t.router({
  benchmarks: action.input(p.benchmarks.input).query(({ ctx, input }) => p.benchmarks.run(ctx, input)),
  startBenchmark: action.input(p.startBenchmark.input).mutation(({ ctx, input }) => p.startBenchmark.run(ctx, input)),
  catalog: action.input(p.catalog.input).query(({ ctx, input }) => p.catalog.run(ctx, input)),
  directory: action.input(p.directory.input).query(({ ctx, input }) => p.directory.run(ctx, input)),
  projects: action.input(p.projects.input).query(({ ctx, input }) => p.projects.run(ctx, input)),
  detail: action.input(p.detail.input).query(({ ctx, input }) => p.detail.run(ctx, input)),
  graph: action.input(p.graph.input).query(({ ctx, input }) => p.graph.run(ctx, input)),
  create: action.input(p.create.input).mutation(({ ctx, input }) => p.create.run(ctx, input)),
  approve: action.input(p.approve.input).mutation(({ ctx, input }) => p.approve.run(ctx, input)),
  cancel: action.input(p.cancel.input).mutation(({ ctx, input }) => p.cancel.run(ctx, input)),
  resume: action.input(p.resume.input).mutation(({ ctx, input }) => p.resume.run(ctx, input)),
})
export const transport = (req: Request, ctx: Context) =>
  fetchRequestHandler({ endpoint: "/api/trpc", req, router, createContext: () => ctx })
