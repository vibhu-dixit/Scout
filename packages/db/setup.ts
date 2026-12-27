import { migrate, seedDirectory } from "./store"
import { postgres } from "./postgres"
const db = postgres(process.env.DATABASE_URL!)
try {
  await migrate(db)
  await seedDirectory(db)
} finally {
  await db.close()
}
