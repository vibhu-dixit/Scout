import { createHash } from "node:crypto"
import type { Query, Store } from "./store"

export class RequestConflict extends Error {
  constructor() {
    super("Idempotency key already used for a different request")
  }
}

export async function mutate<T>(
  db: Store, key: string | undefined, input: unknown, write: (q: Query) => Promise<T>,
): Promise<T> {
  return db.transaction(async (q) => {
    if (!key) return write(q)
    const fingerprint = createHash("sha256").update(JSON.stringify(input)).digest("hex")
    const inserted = await q(
      "INSERT INTO mutation_requests(key,fingerprint) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING key",
      [key, fingerprint],
    )
    if (!inserted.length) {
      const [saved] = await q<{ fingerprint: string; result: T }>(
        "SELECT fingerprint,result FROM mutation_requests WHERE key=$1", [key],
      )
      if (saved.fingerprint !== fingerprint) throw new RequestConflict()
      return saved.result
    }
    const result = await write(q)
    await q("UPDATE mutation_requests SET result=$2 WHERE key=$1", [key, JSON.stringify(result ?? null)])
    return result
  })
}

export type Job = { id: string; task: "assess" | "campaign"; generation: number; attempts: number }
export async function enqueue(q: Query, id: string, task: Job["task"], generation = 0) {
  await q("INSERT INTO dispatch_queue(project_id,task,generation) VALUES ($1,$2,$3)", [id, task, generation])
}

// A lease survives a process crash. Its attempt number fences late acknowledgements.
export async function deliver(db: Store, send: (job: Job) => Promise<string>) {
  const [job] = await db.query<Job>(`WITH ready AS (
    SELECT project_id, task, generation FROM dispatch_queue
    WHERE run_id IS NULL AND available_at <= now()
    ORDER BY available_at, project_id FOR UPDATE SKIP LOCKED LIMIT 1
  )
  UPDATE dispatch_queue d SET available_at=now()+interval '60 seconds', attempts=d.attempts+1
  FROM ready r WHERE (d.project_id,d.task,d.generation)=(r.project_id,r.task,r.generation)
  RETURNING d.project_id AS id,d.task,d.generation,d.attempts`)
  if (!job) return false
  const keys = [job.id, job.task, job.generation, job.attempts]
  const lease = " WHERE project_id=$1 AND task=$2 AND generation=$3 AND attempts=$4 AND run_id IS NULL"
  try {
    const runId = await send(job)
    await db.query("UPDATE dispatch_queue SET run_id=$5,last_error=NULL" + lease, [...keys, runId])
  } catch (error) {
    const delay = Math.min(300, 2 ** job.attempts)
    await db.query(
      "UPDATE dispatch_queue SET available_at=now()+$5::int*interval '1 second',last_error='Dispatch failed'" + lease,
      [...keys, delay],
    )
    console.error(JSON.stringify({ event: "dispatch_failed", ...job, delay, error: (error as Error)?.name }))
  }
  return true
}

export function startRelay(db: Store, send: (job: Job) => Promise<string>) {
  async function poll() {
    let busy = false
    try {
      busy = await deliver(db, send)
    } catch (error) {
      console.error("Dispatch queue unavailable", (error as Error)?.name)
    }
    setTimeout(poll, busy ? 0 : 1000)
  }
  void poll()
}
