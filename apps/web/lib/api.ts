import type { Output, Routes } from "../../../packages/api/procedures"
import type { z } from "zod"

export type Row = Output<"projects">[number]
export type Detail = Output<"detail">
export type Graph = Output<"graph">
export type Catalog = Output<"catalog">
export type Directory = Output<"directory">

export async function call<K extends keyof Routes>(name: K, input: z.input<Routes[K]["input"]>): Promise<Output<K>> {
  const mutation = ["create", "approve", "cancel", "resume", "startBenchmark"].includes(name)
  const query = mutation ? "" : "?input=" + encodeURIComponent(JSON.stringify(input))
  const headers: Record<string, string> = { "Content-Type": "application/json" }
  if (mutation) headers["Idempotency-Key"] = crypto.randomUUID()
  const send = () => fetch("/api/trpc/" + name + query, {
    method: mutation ? "POST" : "GET",
    headers,
    body: mutation ? JSON.stringify(input) : undefined,
    cache: "no-store",
  })
  // A lost response can be retried with the same request key.
  const response = await send().catch(() => send())
  const data = await response.json()
  if (response.status === 401) window.dispatchEvent(new Event("signedout"))
  if (!response.ok || data.error) throw Error(data.error?.message ?? "Request failed")
  return data.result.data
}

export const cash = (amount: number) => new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", maximumFractionDigits: 0,
}).format(amount / 100)
export const pct = (n: number | null) => n === null ? "—" : Math.round(n * 100) + "%"
export const hours = (n: number | null) => n === null ? "—" : n.toFixed(1) + " h"
