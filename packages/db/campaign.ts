import { discover } from "../recruitment"
import { advance, totals } from "../recruitment/campaign"
import { forecast, type Forecast } from "../feasibility"
import { stats } from "../optimization"
import { simulate } from "../simulator"
import { fees, type Application, type Candidate, type Preset, type Project } from "../shared"
import { network, type Store, type Query } from "./store"
import { enqueue, mutate } from "./dispatch"

export type RecordRow = { id: string; status: string; requirements: Project; created_at: string }
type Campaign = {
  hour: number
  generation: number
  shortlist: Candidate[]
  preset: Preset
  recommendations: ReturnType<typeof advance>["recommendations"]
  error: string | null
}
export type Snapshot = { hour: number; scenario: string; inputs: Project; report: Forecast }

export async function projectRow(q: Query, id: string, lock = false) {
  const [row] = await q<RecordRow>("SELECT * FROM projects WHERE id=$1" + (lock ? " FOR UPDATE" : ""), [id])
  if (!row) throw Error("Project not found")
  return row
}

export async function recoverable(q: Query) {
  return q<{ id: string; task: "assess" | "campaign"; generation: number }>(
    `SELECT p.id,d.task,d.generation FROM projects p JOIN dispatch_queue d ON d.project_id=p.id
    LEFT JOIN campaigns c ON c.project_id=p.id
    WHERE d.run_id IS NOT NULL AND (
      (p.status='assessing' AND d.task='assess') OR
      (p.status='running' AND d.task='campaign' AND c.generation=d.generation)
    )`,
  )
}

export async function pause(db: Store, id: string, generation: number, error: unknown) {
  await db.transaction(async (q) => {
    const updated = await q(
      "UPDATE projects SET status='paused' WHERE id=$1 AND status='running' AND EXISTS (SELECT 1 FROM campaigns WHERE project_id=$1 AND generation=$2) RETURNING id",
      [id, generation],
    )
    if (updated.length) {
      console.error(JSON.stringify({ event: "campaign_paused", id, generation, error: (error as Error)?.name }))
      await q("UPDATE campaigns SET error=$2 WHERE project_id=$1 AND generation=$3", [
        id, "Worker stopped. Resume to retry the campaign.", generation,
      ])
    }
  })
}

export async function applications(q: Query, id: string) {
  return q<Application>(
    `SELECT a.expert_id AS id,a.channel,a.pay,a.path,a.start_hour AS start,a.status,
    j.due,j.outcome,j.retries,j.duplicate FROM applications a JOIN outreach_jobs j USING(project_id,expert_id)
    WHERE a.project_id=$1 ORDER BY start_hour,expert_id`,
    [id],
  )
}

export async function create(db: Store, p: Project, key?: string) {
  return mutate(db, key, ["create", p], async (q) => {
    const id = crypto.randomUUID()
    const skills = await q("SELECT name FROM skills WHERE name IN (SELECT jsonb_array_elements_text($1::jsonb))", [
      JSON.stringify(p.skills),
    ])
    if (skills.length !== p.skills.length) throw Error("Unknown skill")
    await q("INSERT INTO projects(id,requirements,status) VALUES ($1,$2,'assessing')", [id, JSON.stringify(p)])
    await q("INSERT INTO project_skills SELECT $1,jsonb_array_elements_text($2::jsonb)", [id, JSON.stringify(p.skills)])
    await enqueue(q, id, "assess")
    return id
  })
}

async function save(q: Query, id: string, hour: number, scenario: string, p: Project, result: Forecast) {
  await q("INSERT INTO feasibility_snapshots VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING", [
    id, hour, scenario, JSON.stringify(p), JSON.stringify(result),
  ])
}

export async function failAssessment(db: Store, id: string) {
  await db.query("UPDATE projects SET status='assessment_failed' WHERE id=$1 AND status='assessing'", [id])
}

export async function assess(db: Store, id: string) {
  const row = await projectRow(db.query, id)
  if (row.status !== "assessing") return
  const p = row.requirements
  const n = await network(db.query)
  const scenarios = {
    base: p,
    budget: { ...p, budget: Math.min(1_000_000_000, Math.ceil(p.budget * 1.2)) },
    deadline: { ...p, deadline: Math.min(720, Math.ceil(p.deadline * 1.5)) },
    target: { ...p, target: Math.max(1, Math.floor(p.target * 0.8)) },
  }
  const reports = Object.entries(scenarios).map(([key, variant]) => ({
    key,
    variant,
    result: forecast(variant, discover(n, variant).ranked),
  }))
  await db.transaction(async (q) => {
    if ((await projectRow(q, id, true)).status !== "assessing") return
    for (const { key, variant, result } of reports) await save(q, id, 0, key, variant, result)
    await q("UPDATE projects SET status='ready' WHERE id=$1", [id])
  })
}

export async function approve(db: Store, id: string, preset: Preset, key?: string) {
  await mutate(db, key, ["approve", id, preset], async (q) => {
    const row = await projectRow(q, id, true)
    if (row.status !== "ready") throw Error("Only assessed projects can start")
    await q("INSERT INTO campaigns(project_id,preset,shortlist) VALUES ($1,$2,'[]')", [id, preset])
    await q("UPDATE projects SET status='running' WHERE id=$1", [id])
    await enqueue(q, id, "campaign")
  })
}

export async function prepare(db: Store, id: string) {
  await db.transaction(async (q) => {
    const row = await projectRow(q, id, true)
    if (row.status !== "running") return
    const [c] = await q<Campaign>("SELECT * FROM campaigns WHERE project_id=$1", [id])
    if (c.hour !== -1 || c.shortlist.length) return
    const shortlist = discover(await network(q), row.requirements).ranked
    await q("UPDATE campaigns SET shortlist=$2 WHERE project_id=$1", [id, JSON.stringify(shortlist)])
  })
}

async function event(q: Query, id: string, a: Application, key: string, kind: string, hour: number) {
  const rows = await q(
    "INSERT INTO recruitment_events VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING event_key",
    [id, key + ":" + a.id, hour, kind, a.id],
  )
  return rows.length > 0
}

async function settle(q: Query, id: string, a: Application, hour: number) {
  if (!await event(q, id, a, "final", a.status, hour)) return
  await q("UPDATE applications SET status=$3 WHERE project_id=$1 AND expert_id=$2", [id, a.id, a.status])
  await q("UPDATE outreach_jobs SET status=$3,due=$4 WHERE project_id=$1 AND expert_id=$2", [id, a.id, a.status, a.due])
  await q("UPDATE expert_reservations SET status=$3 WHERE project_id=$1 AND expert_id=$2", [
    id, a.id, a.status === "confirmed" ? "booked" : "released",
  ])
  await q("INSERT INTO budget_transactions VALUES ($1,$2,'release',$3)", [id, a.id, -a.pay])
  if (a.status === "confirmed")
    await q("INSERT INTO budget_transactions VALUES ($1,$2,'compensation',$3)", [id, a.id, a.pay])
  if (a.duplicate) {
    if (await event(q, id, a, "final", a.status, hour)) throw Error("Duplicate response accepted")
    await event(q, id, a, "duplicate", "Duplicate ignored", hour)
  }
}

async function dispatch(q: Query, id: string, a: Application, hours: number, queued: boolean) {
  await q("INSERT INTO applications VALUES ($1,$2,$3,$4,$5,$6,'pending')", [
    id, a.id, a.channel, a.pay, JSON.stringify(a.path), a.start,
  ])
  await q("INSERT INTO outreach_jobs VALUES ($1,$2,$3,$4,$5,$6,$7)", [
    id, a.id, queued ? -1 : a.due, queued ? "pending" : a.outcome,
    queued ? 0 : a.retries, queued ? false : a.duplicate, queued ? "queued" : "pending",
  ])
  await q("INSERT INTO expert_reservations VALUES ($1,$2,$3,'held')", [id, a.id, hours])
  await q("INSERT INTO budget_transactions VALUES ($1,$2,'hold',$3),($1,$2,'fee',$4)", [id, a.id, a.pay, fees[a.channel]])
  await event(q, id, a, "dispatch", "Outreach", a.start)
  if (!queued && a.retries) await event(q, id, a, "retry", "Provider retry ×" + a.retries, a.start)
}

export async function processResponse(db: Store, id: string, expertId: number, generation = 0) {
  await db.transaction(async (q) => {
    const [job] = await q<{ start_hour: number; requirements: Project; preset: Preset; expert: Candidate }>(
      `SELECT a.start_hour,p.requirements,c.preset,e AS expert
      FROM outreach_jobs j JOIN applications a USING(project_id,expert_id)
      JOIN projects p ON p.id=j.project_id JOIN campaigns c ON c.project_id=p.id
      CROSS JOIN LATERAL jsonb_array_elements(c.shortlist) e
      WHERE j.project_id=$1 AND j.expert_id=$2 AND j.status='queued' AND (e->>'id')::int=$2
        AND p.status='running' AND c.generation=$3 FOR UPDATE OF j`,
      [id, expertId, generation],
    )
    if (!job) return
    const a = simulate(job.expert, job.requirements, job.start_hour, job.preset)
    await q("UPDATE outreach_jobs SET status='pending',due=$3,outcome=$4,retries=$5,duplicate=$6 WHERE project_id=$1 AND expert_id=$2", [
      id, expertId, a.due, a.outcome, a.retries, a.duplicate,
    ])
    if (a.retries) await event(q, id, a, "retry", "Provider retry ×" + a.retries, a.start)
  })
}

async function unavailableExperts(q: Query, id: string, hours: number, ids: number[]) {
  const unavailable = await q<{ id: number }>(
    `SELECT e.id FROM experts e JOIN expert_reservations r ON r.expert_id=e.id
    WHERE r.status<>'released' AND r.project_id<>$1
    AND e.id IN (SELECT jsonb_array_elements_text($3::jsonb)::int)
    GROUP BY e.id HAVING e.hours-sum(r.hours)<$2`,
    [id, hours, JSON.stringify(ids)],
  )
  return new Set(unavailable.map((e) => e.id))
}

class ReservationConflict extends Error {}

export async function tick(db: Store, id: string, generation: number, expectedHour: number, queued = false) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await tickOnce(db, id, generation, expectedHour, queued)
    } catch (error) {
      if (!(error instanceof ReservationConflict) || attempt >= 3) throw error
    }
  }
}

async function tickOnce(db: Store, id: string, generation: number, expectedHour: number, queued: boolean) {
  return db.transaction(async (q) => {
    const row = await projectRow(q, id, true)
    if (row.status !== "running") return false
    const [c] = await q<Campaign>("SELECT * FROM campaigns WHERE project_id=$1", [id])
    if (c.generation !== generation || c.hour !== expectedHour) return false
    const p = row.requirements
    const attempts = await applications(q, id)
    if (attempts.some((a) => a.status === "pending" && a.due < 0)) throw Error("Outreach jobs still queued")
    const blocked = await unavailableExperts(q, id, p.hours, c.shortlist.map((e) => e.id))
    const candidates = c.shortlist.filter((e) => !blocked.has(e.id))
    const next = advance(p, candidates, { hour: Math.max(0, c.hour), attempts }, c.preset, "thompson", queued)
    const selected = next.started.map((e) => e.id)
    if (selected.length) {
      // Only lock the selected batch, then recheck after any competing transaction commits.
      await q("SELECT id FROM experts WHERE id IN (SELECT jsonb_array_elements_text($1::jsonb)::int) ORDER BY id FOR UPDATE", [
        JSON.stringify(selected),
      ])
      if ((await unavailableExperts(q, id, p.hours, selected)).size) throw new ReservationConflict()
    }
    for (const a of next.resolved) await settle(q, id, a, next.hour)
    for (const a of next.started) await dispatch(q, id, a, p.hours, queued)
    for (const s of stats(next.attempts))
      await q(`INSERT INTO recruitment_channels VALUES ($1,$2,$3,$4)
        ON CONFLICT(project_id,channel) DO UPDATE SET alpha=excluded.alpha,beta=excluded.beta`, [
        id, s.channel, s.alpha, s.beta,
      ])
    await q("UPDATE campaigns SET hour=$2,recommendations=$3,error=NULL WHERE project_id=$1", [
      id, next.hour, JSON.stringify(next.recommendations),
    ])
    await q("UPDATE projects SET status=$2 WHERE id=$1", [id, next.status])
    const progress = totals(next.attempts)
    const [ledger] = await q<{ total: number }>(
      "SELECT coalesce(sum(cents),0)::int AS total FROM budget_transactions WHERE project_id=$1", [id],
    )
    if (ledger.total !== progress.committed + progress.reserved || ledger.total > p.budget) throw Error("Ledger mismatch")
    console.info(JSON.stringify({ project: id, hour: next.hour, state: next.status, started: next.started.length, resolved: next.resolved.length }))
    return next.status === "running"
  })
}

export async function recalculate(db: Store, id: string, hour: number) {
  const [c] = await db.query<Campaign>("SELECT * FROM campaigns WHERE project_id=$1", [id])
  if (!c || c.hour !== hour || hour < 1) return
  const attempts = await applications(db.query, id)
  if (!attempts.some((a) => a.due === hour && a.status !== "pending")) return
  const { requirements: p } = await projectRow(db.query, id)
  const blocked = await unavailableExperts(db.query, id, p.hours, c.shortlist.map((e) => e.id))
  const ranked = c.shortlist.filter((e) => !blocked.has(e.id))
  await save(db.query, id, hour, "adaptive", p, forecast(p, ranked, { hour, attempts }, 1000))
}

export async function cancel(db: Store, id: string, key?: string) {
  await mutate(db, key, ["cancel", id], async (q) => {
    const row = await projectRow(q, id, true)
    if (!["running", "paused"].includes(row.status)) throw Error("Campaign already stopped")
    const [c] = await q<Campaign>("SELECT hour FROM campaigns WHERE project_id=$1", [id])
    for (const a of await applications(q, id))
      if (a.status === "pending") await settle(q, id, { ...a, status: "cancelled", due: c.hour }, c.hour)
    await q("UPDATE projects SET status='cancelled' WHERE id=$1", [id])
    await q("UPDATE dispatch_queue SET run_id='cancelled' WHERE project_id=$1 AND run_id IS NULL", [id])
  })
}

export async function resume(db: Store, id: string, key?: string) {
  return mutate(db, key, ["resume", id], async (q) => {
    const row = await projectRow(q, id, true)
    if (!["paused", "running"].includes(row.status)) throw Error("Campaign cannot resume")
    const [c] = await q<Campaign>("UPDATE campaigns SET error=NULL,generation=generation+1 WHERE project_id=$1 RETURNING generation", [id])
    await q("UPDATE projects SET status='running' WHERE id=$1", [id])
    await q("UPDATE dispatch_queue SET run_id='superseded' WHERE project_id=$1 AND task='campaign' AND run_id IS NULL", [id])
    await enqueue(q, id, "campaign", c.generation)
    return c.generation
  })
}

export async function detail(q: Query, id: string) {
  const row = await projectRow(q, id)
  const [campaign] = await q<Campaign>("SELECT hour,preset,recommendations,error,generation FROM campaigns WHERE project_id=$1", [id])
  const attempts = await applications(q, id)
  const history = await q<Snapshot>("SELECT * FROM feasibility_snapshots WHERE project_id=$1 ORDER BY hour,scenario", [id])
  const events = await q<{ hour: number; kind: string; expert_id: number }>(
    "SELECT hour,kind,expert_id FROM recruitment_events WHERE project_id=$1 ORDER BY hour DESC,event_key LIMIT 50", [id],
  )
  const jobs = attempts.map(({ outcome, due, duplicate, ...a }) => a)
  if (campaign) campaign.hour = Math.max(0, campaign.hour)
  return { ...row, campaign, history, events, jobs, progress: totals(attempts), channels: stats(attempts) }
}

export async function list(q: Query) {
  return q<RecordRow & { probability: number | null; confirmed: number; spent: number; hour: number }>(
    `SELECT p.*, greatest(c.hour,0) AS hour,
    (SELECT count(*)::int FROM applications WHERE project_id=p.id AND status='confirmed') AS confirmed,
    (SELECT coalesce(sum(cents),0)::int FROM budget_transactions WHERE project_id=p.id AND kind IN ('fee','compensation')) AS spent,
    (SELECT (report->>'probability')::float FROM feasibility_snapshots WHERE project_id=p.id AND scenario IN ('base','adaptive') ORDER BY hour DESC LIMIT 1) AS probability
    FROM projects p LEFT JOIN campaigns c ON p.id=c.project_id ORDER BY created_at DESC,id`,
  )
}
