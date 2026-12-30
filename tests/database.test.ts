import { test, beforeAll, afterAll, expect } from "bun:test"
import { local } from "../packages/db/local"
import { migrate, seedDirectory, network, type Store } from "../packages/db/store"
import { approve, assess, cancel, create, detail, tick, prepare, processResponse, resume, recalculate } from "../packages/db/campaign"
import { example } from "../packages/shared"
import { deliver, RequestConflict } from "../packages/db/dispatch"
import { handler } from "../packages/api/server"
import { transport } from "../packages/api/trpc"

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
  const api = handler({ db }, "operator-test-secret", transport)
  const origin = "http://127.0.0.1:3000"
  const url = origin + "/api/"
  expect((await api(new Request(url + "trpc/projects"))).status).toBe(401)
  const login = await api(new Request(url + "login", {
    method: "POST", headers: { origin }, body: JSON.stringify({ secret: "operator-test-secret" }),
  }))
  const cookie = login.headers.get("set-cookie")!.split(";")[0]
  expect((await api(new Request(url + "trpc/projects?input=%7B%7D", { headers: { cookie } }))).status).toBe(200)
  expect((await api(new Request(url + "trpc/create", {
    method: "POST", headers: { cookie, origin: "https://example.org" },
  }))).status).toBe(403)
  expect((await api(new Request(url + "trpc/create", {
    method: "POST", headers: { cookie, origin, "content-type": "application/json" }, body: JSON.stringify({ ...example, skills: ["missing"] }),
  }))).status).toBe(400)
  const request = (key: string, target: number) => api(new Request(url + "trpc/create", {
    method: "POST",
    headers: { cookie, origin, "content-type": "application/json", "idempotency-key": key },
    body: JSON.stringify({ ...example, target }),
  }))
  expect((await request("bad-key", 4)).status).toBe(400)
  const key = crypto.randomUUID()
  const first = await request(key, 4)
  expect(first.status).toBe(200)
  const replay = await request(key, 4)
  expect(await replay.json()).toEqual(await first.json())
  expect((await request(key, 5)).status).toBe(409)
})

test("concurrent requests share a result and reject conflicting key reuse", async () => {
  const key = crypto.randomUUID()
  const ids = await Promise.all(Array.from({ length: 24 }, () => create(db, example, key)))
  expect(new Set(ids).size).toBe(1)
  const [id] = ids
  expect(await db.query("SELECT * FROM dispatch_queue WHERE project_id=$1", [id])).toHaveLength(1)
  await expect(create(db, { ...example, target: 1 }, key)).rejects.toBeInstanceOf(RequestConflict)
  const retryKey = crypto.randomUUID()
  await expect(create(db, { ...example, skills: ["missing"] }, retryKey)).rejects.toThrow("Unknown skill")
  expect(await create(db, example, retryKey)).toBeTruthy()
}, 30000)

test("competing relays claim once and recover a lost acknowledgement", async () => {
  const sent: string[] = []
  const send = async (job: { id: string }) => {
    sent.push(job.id)
    return "run-" + job.id
  }
  const ready = await db.query<{ project_id: string }>("SELECT project_id FROM dispatch_queue WHERE run_id IS NULL")
  await Promise.all(Array.from({ length: 12 }, () => deliver(db, send)))
  expect(sent.length).toBe(ready.length)
  expect(sent.sort()).toEqual(ready.map((job) => job.project_id).sort())
  const id = await create(db, example)
  await deliver(db, async () => { throw new Error("temporary outage") })
  const [pending] = await db.query<{ attempts: number; run_id: string | null; last_error: string }>(
    "SELECT * FROM dispatch_queue WHERE project_id=$1", [id],
  )
  expect(pending.attempts).toBe(1)
  expect(pending.run_id).toBeNull()
  expect(pending.last_error).toBe("Dispatch failed")
  await db.query("UPDATE dispatch_queue SET available_at=now() WHERE project_id=$1", [id])
  let release!: () => void
  const gate = new Promise<void>((resolve) => { release = resolve })
  let started!: () => void
  const claimed = new Promise<void>((resolve) => { started = resolve })
  const stale = deliver(db, async () => {
    started()
    await gate
    return "stale"
  })
  await claimed
  await db.query("UPDATE dispatch_queue SET available_at=now() WHERE project_id=$1", [id])
  await deliver(db, send)
  release()
  await stale
  const [ack] = await db.query<{ run_id: string; attempts: number }>("SELECT * FROM dispatch_queue WHERE project_id=$1", [id])
  expect(ack.run_id).toBe("run-" + id)
  expect(ack.attempts).toBe(3)
}, 30000)

test("concurrent campaigns and replayed jobs preserve reservations and ledger", async () => {
  const p = { ...example, hours: 20, target: 6, budget: 2_000_000, deadline: 8 }
  const ids = await Promise.all([create(db, p), create(db, p)])
  for (const id of ids) {
    await assess(db, id)
    const key = crypto.randomUUID()
    await Promise.all([approve(db, id, "Failure stress", key), approve(db, id, "Failure stress", key)])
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
  const cancelKey = crypto.randomUUID()
  await Promise.all([cancel(db, a, cancelKey), cancel(db, a, cancelKey)])
  expect((await detail(db.query, a)).progress.reserved).toBe(0)
  expect(await tick(db, a, 0, 0)).toBe(false)
  const resumeKey = crypto.randomUUID()
  const generation = await resume(db, b, resumeKey)
  expect(await resume(db, b, resumeKey)).toBe(generation)
  expect(await tick(db, b, 0, 0)).toBe(false)
  for (let h = 0; h < p.deadline; h++) {
    const running = await tick(db, b, generation, h)
    await recalculate(db, b, h + 1)
    if (!running) break
  }
  const d = await detail(db.query, b)
  expect(d.progress.reserved).toBe(0)
  expect(d.progress.committed).toBeLessThanOrEqual(p.budget)
  expect(d.history.some((s) => s.scenario === "adaptive")).toBe(true)
  expect(d.jobs.every((a) => a.status !== "pending")).toBe(true)
  expect(d.channels.reduce((n, s) => n + s.alpha - 1, 0)).toBe(d.progress.confirmed)
}, 60000)

test("overlapping campaigns cannot double-book an expert under contention", async () => {
  const p = { ...example, hours: 20, target: 3, budget: 2_000_000, deadline: 8 }
  const ids = await Promise.all(Array.from({ length: 8 }, () => create(db, p)))
  const shortlist = (await network(db.query)).experts.filter((e) => e.hours >= 20 && e.hours < 40 && e.quality >= 80 &&
    e.experience >= 5 && e.skills["Penetration testing"]).slice(0, 6)
  expect(shortlist).toHaveLength(6)
  await Promise.all(ids.map(async (id) => {
    await db.query("UPDATE projects SET status='ready' WHERE id=$1", [id])
    await approve(db, id, "Normal")
    await prepare(db, id)
    await db.query("UPDATE campaigns SET shortlist=(SELECT jsonb_agg(e) FROM jsonb_array_elements(shortlist) e WHERE (e->>'id')::int IN (SELECT jsonb_array_elements_text($2::jsonb)::int)) WHERE project_id=$1", [id, JSON.stringify(shortlist.map((e) => e.id))])
  }))
  await Promise.all(ids.map((id) => tick(db, id, 0, -1, true)))
  const reservations = await db.query<{ expert_id: number }>("SELECT expert_id FROM expert_reservations WHERE project_id IN (SELECT jsonb_array_elements_text($1::jsonb)::uuid)", [JSON.stringify(ids)])
  expect(reservations).toHaveLength(6)
  expect(new Set(reservations.map((r) => r.expert_id)).size).toBe(6)
  const [active] = await db.query<{ project_id: string; expert_id: number }>("SELECT project_id,expert_id FROM outreach_jobs WHERE project_id IN (SELECT jsonb_array_elements_text($1::jsonb)::uuid) LIMIT 1", [JSON.stringify(ids)])
  const generation = await resume(db, active.project_id)
  await processResponse(db, active.project_id, active.expert_id, 0)
  const [job] = await db.query<{ status: string }>("SELECT status FROM outreach_jobs WHERE project_id=$1 AND expert_id=$2", [active.project_id, active.expert_id])
  expect(job.status).toBe("queued")
  await processResponse(db, active.project_id, active.expert_id, generation)
  await Promise.all(ids.map(async (id) => {
    const row = await detail(db.query, id)
    if (row.status === "running") await cancel(db, id)
    expect((await detail(db.query, id)).progress.reserved).toBe(0)
  }))
}, 60000)
