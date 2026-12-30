import { createHmac, timingSafeEqual } from "node:crypto"
import { z } from "zod"
import { RequestConflict } from "../db/dispatch"
import { procedures, type Context, type Routes } from "./procedures"

function same(a: string, b: string) {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export function handler(ctx: Context, secret: string, router?: (req: Request, ctx: Context) => Promise<Response>) {
  if (secret.length < 16) throw Error("SCOUT_SECRET must contain at least 16 characters")
  const sign = (expiry: string) => createHmac("sha256", secret).update(expiry).digest("hex")
  const cookie = "scout_session"
  const origin = process.env.SCOUT_ORIGIN ?? "http://127.0.0.1:3000"
  const secure = origin.startsWith("https://") ? "; Secure" : ""
  return async (req: Request) => {
    const url = new URL(req.url)
    const path = url.pathname
    const error = (message: string, status = 400) => Response.json({ error: { message } }, { status })
    if (req.method === "POST" && req.headers.get("origin") !== origin) return error("Invalid origin", 403)
    if (path === "/api/login" && req.method === "POST") {
      const data = await req.json().catch(() => null)
      if (typeof data?.secret !== "string" || !same(data.secret, secret))
        return error("Incorrect operator secret", 401)
      const expiry = String(Date.now() + 8 * 3600_000)
      return Response.json({ ok: true }, {
        headers: { "Set-Cookie": cookie + "=" + expiry + "." + sign(expiry) + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800" + secure },
      })
    }
    const session = req.headers.get("cookie")?.split("; ").find((s) => s.startsWith(cookie + "="))?.split("=")[1]
    const [expiry, signature] = session?.split(".") ?? []
    if (!expiry || !signature || !(Number(expiry) > Date.now()) || !same(signature, sign(expiry)))
      return error("Sign in to continue", 401)
    if (path === "/api/logout" && req.method === "POST")
      return Response.json({ ok: true }, {
        headers: { "Set-Cookie": cookie + "=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0" + secure },
      })
    if (!path.startsWith("/api/trpc/")) return error("Unknown endpoint", 404)
    const requestKey = req.headers.get("idempotency-key") ?? undefined
    if (requestKey !== undefined && !z.uuid().safeParse(requestKey).success)
      return error("Idempotency-Key must be a UUID", 400)
    const context = { ...ctx, requestKey }
    if (router) return router(req, context)
    // Local test transport runs the same validators and handlers without a Trigger.dev account.
    const name = path.slice("/api/trpc/".length) as keyof Routes
    if (!Object.hasOwn(procedures, name)) return error("Unknown procedure", 404)
    const op = procedures[name]
    if (req.method !== (op.mutation ? "POST" : "GET")) return error("Method not allowed", 405)
    try {
      const input = op.input.parse(op.mutation ? await req.json() : JSON.parse(url.searchParams.get("input") ?? "{}"))
      const result = await (op.run as (ctx: Context, input: unknown) => Promise<unknown>)(context, input)
      return Response.json({ result: { data: result ?? null } }, { headers: { "Cache-Control": "no-store" } })
    } catch (e) {
      if (e instanceof RequestConflict) return error(e.message, 409)
      return error(e instanceof Error ? e.message : "Operation failed")
    }
  }
}
