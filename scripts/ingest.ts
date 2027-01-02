import { postgres } from "../packages/db/postgres"
import { ingest } from "../packages/db/douglas"
import { migrate } from "../packages/db/store"

const file = process.argv[2]
const csv = file ? await Bun.file(file).text() : await fetch("https://osf.io/download/z2s9a/").then(response => {
  if (!response.ok) throw Error("OSF download failed: " + response.status)
  return response.text()
})
const db = postgres(process.env.DATABASE_URL!)
try {
  await migrate(db)
  console.table(await ingest(db, csv))
} finally {
  await db.close()
}
