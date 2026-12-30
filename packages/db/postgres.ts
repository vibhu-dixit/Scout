import { Pool } from "pg"
import { drizzle } from "drizzle-orm/node-postgres"
import { sql, type SQL } from "drizzle-orm"
import * as schema from "./schema"
import type { Query, Store } from "./store"
export function postgres(url: string) {
  const pool = new Pool({ connectionString: url, max: 8, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000 })
  pool.on("error", (error) => console.error("Idle PostgreSQL connection failed", error.name))
  const db = drizzle(pool, { schema })
  const query =
    (client: Pick<typeof db, "execute">): Query =>
    async <T>(statement: string, params: unknown[] = []) => {
      const parts: SQL[] = []
      for (const part of statement.split(/(\$\d+)/)) {
        parts.push(part.startsWith("$") ? sql`${params[Number(part.slice(1)) - 1]}` : sql.raw(part))
      }
      return (await client.execute(sql.join(parts))).rows as T[]
    }
  const store: Store = { query: query(db), transaction: (fn) => db.transaction((tx) => fn(query(tx))) }
  return { ...store, close: () => pool.end() }
}
