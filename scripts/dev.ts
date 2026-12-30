import { mkdirSync } from "node:fs"
import { randomBytes } from "node:crypto"

const local = process.argv.includes("--local")
if (local) {
  mkdirSync(".scout", { recursive: true })
  if (!process.env.SCOUT_SECRET) {
    process.env.SCOUT_SECRET = randomBytes(18).toString("base64url")
    console.log("Temporary operator secret " + process.env.SCOUT_SECRET)
  }
} else {
  for (const key of ["SCOUT_SECRET", "DATABASE_URL", "TRIGGER_SECRET_KEY"])
    if (!process.env[key]) throw Error("Set " + key + " in .env")
}
const run = (cmd: string[]) =>
  Bun.spawn(cmd, { stdout: "inherit", stderr: "inherit", stdin: "inherit", env: process.env })
const api = run(["bun", local ? "packages/api/local.ts" : "packages/api/main.ts"])
const web = run(["node", "node_modules/next/dist/bin/next", "dev", "apps/web", "--webpack", "--hostname", "127.0.0.1", "--port", "3000"])
function stop() {
  api.kill()
  web.kill()
}
process.on("SIGINT", stop)
process.on("SIGTERM", stop)
const code = await Promise.race([api.exited, web.exited])
stop()
process.exitCode = code
