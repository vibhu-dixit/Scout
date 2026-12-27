import { z } from "zod"

export const channels = ["pool", "referral", "outbound"] as const
export type Channel = (typeof channels)[number]
export const fees = { pool: 500, referral: 1500, outbound: 3000 }
export const presets = ["Normal", "Conversion shift", "Failure stress"] as const
export type Preset = (typeof presets)[number]
export const strategies = ["thompson", "fixed", "epsilon"] as const
export type Strategy = (typeof strategies)[number]
export const weights = z
  .object({
    skill: z.number().min(0),
    quality: z.number().min(0),
    reliability: z.number().min(0),
    availability: z.number().min(0),
  })
  .refine((w) => Math.abs(Object.values(w).reduce((a, b) => a + b, 0) - 1) < 1e-8, "Weights must total 1")
export const defaults = { skill: 0.4, quality: 0.25, reliability: 0.2, availability: 0.15 }
export const seed = z.number().int().min(0).max(4294967295)
export const project = z.object({
  title: z.string().trim().min(1).max(120),
  skills: z
    .array(z.string().min(1).max(64))
    .min(1)
    .max(10)
    .refine((s) => new Set(s).size === s.length, "Select distinct skills"),
  experience: z.number().int().min(0).max(60),
  target: z.number().int().min(1).max(2000),
  hours: z.number().int().min(1).max(2000),
  budget: z.number().int().min(1).max(1_000_000_000),
  deadline: z.number().int().min(1).max(720),
  quality: z.number().int().min(0).max(100),
  ceiling: z.number().int().min(1).max(1_000_000).optional(),
  weights: weights.default(defaults),
  seed: seed.default(42),
})
export type Project = z.infer<typeof project>
export type Expert = {
  id: number
  name: string
  domain: string
  experience: number
  hours: number
  rate: number
  quality: number
  reliability: number
  completed: number
  pool: boolean
  skills: Record<string, number>
}
export type Candidate = Expert & {
  score: number
  contributions: typeof defaults
  pay: number
  channel: Channel
  path: number[]
}
export type Network = { experts: Expert[]; edges: Map<number, number[]> }
export type Outcome =
  | "confirmed"
  | "declined"
  | "timeout"
  | "screening"
  | "withdrawn"
  | "failed"
  | "cancelled"
export type Application = {
  id: number
  channel: Channel
  pay: number
  path: number[]
  start: number
  due: number
  outcome: Outcome
  status: "pending" | Outcome
  retries: number
  duplicate: boolean
}
export type State = { hour: number; attempts: Application[] }
export const example: Project = {
  title: "Cybersecurity AI evaluation",
  skills: ["Penetration testing"],
  experience: 5,
  target: 40,
  hours: 10,
  budget: 5_000_000,
  deadline: 72,
  quality: 80,
  weights: defaults,
  seed: 42,
}
export function random(seed: number, ...keys: (string | number)[]) {
  let x = seed >>> 0
  for (const k of keys) {
    for (const ch of String(k) + "|") x = Math.imul(x ^ ch.charCodeAt(0), 16777619)
  }
  return () => {
    x = (x + 0x6d2b79f5) >>> 0
    let t = Math.imul(x ^ (x >>> 15), 1 | x)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export type Random = ReturnType<typeof random>
