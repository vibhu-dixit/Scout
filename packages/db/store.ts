import { readFile } from "node:fs/promises"
import { directory } from "../simulator/directory"
import type { Expert, Network } from "../shared"
export interface Query {
  <T = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<T[]>
}
export interface Store {
  query: Query
  transaction<T>(fn: (query: Query) => Promise<T>): Promise<T>
}
const migrations = ["0000_scout", "0001_dispatch", "0002_benchmark"]

export async function migrate(db: Store) {
  await db.transaction(async (q) => {
    await q("CREATE TABLE IF NOT EXISTS scout_migrations(version text PRIMARY KEY)")
    for (const name of migrations) {
      const version = name.split("_")[0]
      const claimed = await q(
        "INSERT INTO scout_migrations VALUES ($1) ON CONFLICT DO NOTHING RETURNING version", [version],
      )
      if (!claimed.length) continue
      const source = await readFile(new URL("./migrations/" + name + ".sql", import.meta.url), "utf8")
      for (const statement of source.split(";")) if (statement.trim()) await q(statement)
    }
  })
}
export async function seedDirectory(db: Store, seed = 42) {
  await db.transaction(async (q) => {
    await q("LOCK TABLE experts IN EXCLUSIVE MODE")
    if ((await q("SELECT id FROM experts LIMIT 1")).length) return
    const { experts, edges } = directory(seed)
    await q(
      "INSERT INTO experts SELECT id,name,domain,experience,hours,rate,quality,reliability,completed,pool FROM jsonb_to_recordset($1::jsonb) AS r(id int,name text,domain text,experience int,hours int,rate int,quality int,reliability int,completed int,pool boolean)",
      [JSON.stringify(experts)],
    )
    const skills = experts.flatMap((e) =>
      Object.entries(e.skills).map(([skill, proficiency]) => ({ id: e.id, skill, proficiency })),
    )
    await q("INSERT INTO skills SELECT DISTINCT skill FROM jsonb_to_recordset($1::jsonb) AS r(skill text)", [
      JSON.stringify(skills),
    ])
    await q(
      "INSERT INTO expert_skills SELECT * FROM jsonb_to_recordset($1::jsonb) AS r(id int,skill text,proficiency int)",
      [JSON.stringify(skills)],
    )
    const links = Array.from(edges, ([source, ids]) =>
      ids.map((destination) => ({ source, destination })),
    ).flat()
    await q(
      "INSERT INTO expert_relationships SELECT * FROM jsonb_to_recordset($1::jsonb) AS r(source int,destination int)",
      [JSON.stringify(links)],
    )
  })
}
const profile = `SELECT e.id,e.name,e.domain,e.experience,e.rate,e.quality,e.reliability,e.completed,e.pool,e.hours-COALESCE((SELECT sum(r.hours)::int FROM expert_reservations r WHERE r.expert_id=e.id AND r.status<>'released'),0) AS hours,
  (SELECT jsonb_object_agg(skill,proficiency) FROM expert_skills WHERE expert_id=e.id) AS skills FROM experts e`
export async function network(q: Query): Promise<Network> {
  const experts = await q<Expert>(profile + " ORDER BY id")
  const links = await q<{ source: number; destination: number }>(
    "SELECT * FROM expert_relationships ORDER BY source,destination",
  )
  const edges = new Map(experts.map((e) => [e.id, [] as number[]]))
  for (const link of links) edges.get(link.source)!.push(link.destination)
  return { experts, edges }
}
export async function search(
  q: Query,
  input: { search: string; skill: string; domain: string; page: number; experience: number; quality: number },
) {
  const params = [input.search, input.skill, input.domain, input.experience, input.quality]
  const where = ` WHERE ($1='' OR strpos(lower(e.name),lower($1))>0 OR strpos(lower(e.domain),lower($1))>0)
    AND ($2='' OR EXISTS (SELECT 1 FROM expert_skills WHERE expert_id=e.id AND skill=$2))
    AND ($3='' OR domain=$3) AND experience >= $4 AND quality >= $5`
  const [count] = await q<{ total: number }>("SELECT count(*)::int AS total FROM experts e" + where, params)
  const experts = await q<Expert>(profile + where + " ORDER BY e.id LIMIT 20 OFFSET $6", [
    ...params,
    input.page * 20,
  ])
  return { experts, total: count.total }
}
