import { PGlite } from "@electric-sql/pglite"
import type { Query, Store } from "./store"
export function local(path?: string) {
  const db = new PGlite(path)
  const query =
    (client: Pick<PGlite, "query">): Query =>
    async <T>(sql: string, values?: unknown[]) =>
      (await client.query<T>(sql, values)).rows
  const store: Store = { query: query(db), transaction: (fn) => db.transaction((tx) => fn(query(tx))) }
  return { ...store, close: () => db.close() }
}
