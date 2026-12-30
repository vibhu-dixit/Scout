import { test, beforeAll, afterAll, expect } from "bun:test"
import { local } from "../packages/db/local"
import { migrate, seedDirectory, network, type Store } from "../packages/db/store"
import { approve, assess, cancel, create, detail, tick, prepare, processResponse, resume } from "../packages/db/campaign"
import { example } from "../packages/shared"
import { handler } from "../packages/api/server"

let db: Store & { close: () => Promise<void> }
beforeAll(async () => {
  db = process.env.TEST_DATABASE_URL
    ? (await import("../packages/db/postgres")).postgres(process.env.TEST_DATABASE_URL)
    : local()
  await migrate(db)
  await seedDirectory(db)
  await seedDirectory(db)
}, 30000)
afterAll(async () => db.close())

test("directory seed and authenticated API", async () => {
  expect((await network(db.query)).experts.length).toBe(2000)
  const api = handler({ db, dispatch: async () => {} }, "operator-test-secret")
  const origin = "http://127.0.0.1:3000"
  const url = origin + "/api/"
  expect((await api(new Request(url + "trpc/projects"))).status).toBe(401)
  const login = await api(new Request(url + "login", {
    method: "POST", headers: { origin }, body: JSON.stringify({ secret: "operator-test-secret" }),
  }))
  const cookie = login.headers.get("set-cookie")!.split(";")[0]
  expect((await api(new Request(url + "trpc/projects", { headers: { cookie } }))).status).toBe(200)
  expect((await api(new Request(url + "trpc/create", {
    method: "POST", headers: { cookie, origin: "https://example.org" },
  }))).status).toBe(403)
  expect((await api(new Request(url + "trpc/create", {
    method: "POST", headers: { cookie, origin }, body: JSON.stringify({ ...example, skills: ["missing"] }),
  }))).status).toBe(400)
})

test("concurrent campaigns and replayed jobs preserve reservations and ledger", async () => {
  const p = { ...example, hours: 20, target: 6, budget: 2_000_000, deadline: 8 }
  const ids = await Promise.all([create(db, p), create(db, p)])
  for (const id of ids) {
    await assess(db, id)
    await approve(db, id, "Failure stress")
    await prepare(db, id)
  }
  await Promise.all(ids.flatMap((id) => [tick(db, id, 0, -1, true), tick(db, id, 0, -1, true)]))
  for (const id of ids) {
    const d = await detail(db.query, id)
    expect(d.jobs.length).toBe(6)
    await Promise.all(d.jobs.flatMap((a) => [processResponse(db, id, a.id), processResponse(db, id, a.id)]))
    expect(await db.query("SELECT * FROM outreach_jobs WHERE status='queued' AND project_id=$1", [id])).toHaveLength(0)
  }
  expect(await db.query("SELECT e.id FROM experts e JOIN expert_reservations r ON e.id=r.expert_id WHERE r.status<>'released' GROUP BY e.id HAVING sum(r.hours)>e.hours")).toHaveLength(0)
  const [a, b] = ids
  await cancel(db, a)
  expect((await detail(db.query, a)).progress.reserved).toBe(0)
  expect(await tick(db, a, 0, 0)).toBe(false)
  const generation = await resume(db, b)
  expect(await tick(db, b, 0, 0)).toBe(false)
  for (let h = 0; h < p.deadline; h++) if (!await tick(db, b, generation, h)) break
  const d = await detail(db.query, b)
  expect(d.progress.reserved).toBe(0)
  expect(d.progress.committed).toBeLessThanOrEqual(p.budget)
  expect(d.history.some((s) => s.scenario === "adaptive")).toBe(true)
  expect(d.jobs.every((a) => a.status !== "pending")).toBe(true)
  expect(d.channels.reduce((n, s) => n + s.alpha - 1, 0)).toBe(d.progress.confirmed)
}, 60000)
