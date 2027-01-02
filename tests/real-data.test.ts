import { expect, test } from "bun:test"
import { extract, ingest, quality } from "../packages/db/douglas"
import { local } from "../packages/db/local"
import { migrate } from "../packages/db/store"
import { execute } from "../packages/db/benchmark"
import { router } from "../packages/api/trpc"
import { choose, observe } from "../packages/optimization/bandit"
import { benchmark, initial, split, type Config } from "../packages/simulator/benchmark"
import { random } from "../packages/shared"

const passing = {
  strongly_agree: "1", arithmetic: "1", consent_correct: "1", text_box_fail: "1", colorblindness_check: "1",
  id_repeat_r: "1", ip_repeat_r: "1", geo_repeat_r: "1", meaningless_response: "1", low_quality: "1", time_under: "1",
}

test("study quality allows one missed attention check and requires every other criterion", () => {
  const missed = { ...passing, consent_correct: "0" }
  expect(quality(missed)).toBe(true)
  expect(quality({ ...missed, arithmetic: "0" })).toBe(false)
  for (const k of ["id_repeat_r", "ip_repeat_r", "geo_repeat_r", "meaningless_response", "low_quality", "time_under"])
    expect(quality({ ...passing, [k]: "0" })).toBe(false)
  expect(() => quality({ ...passing, arithmetic: "NA" })).toThrow()
})

test("CSV extraction excludes SONA and unrelated fields, validates the published label", async () => {
  const record = {
    ...passing, platform_condition: "2", finished: "1", duration_in_seconds: "210", suspicious_respondent: "1",
    start_date: "5/26/2021 13:40", end_date: "5/26/2021 13:44", recorded_date: "5/26/2021 13:44", age: "20",
  }
  const csv = [Object.keys(record), Object.values(record), Object.values({ ...record, platform_condition: "5" })]
    .map(row => row.join(",")).join("\n")
  expect(extract(csv)).toEqual([{
    id: 1, platform: "CloudResearch", completed: true, high: true, seconds: 210,
    started: record.start_date, ended: record.end_date, recorded: record.recorded_date,
  }])
  expect(() => extract(csv.replace(",210,1,", ",210,0,"))).toThrow("Quality mismatch")
  expect(() => extract(csv.replace(",1,210,", ",0,210,"))).toThrow("Invalid paid")
  const db = local()
  try {
    await expect(ingest(db, csv)).rejects.toThrow("checksum")
  } finally {
    await db.close()
  }
})

test("posterior updates and cost-aware sampling respect affordability", () => {
  const b = { alpha: 1, beta: 1, pulls: 0 }
  observe(b, true)
  observe(b, false)
  expect(b).toEqual({ alpha: 2, beta: 2, pulls: 2 })
  const arms = [b, { alpha: 1000, beta: 1, pulls: 0 }]
  expect(choose("Cost-aware Thompson", arms, [100, 10000], 10000, random(5))).toBe(0)
  expect(choose("Thompson", arms, [100, 10000], 100, random(5))).toBe(0)
  expect(choose("Thompson", arms, [100, 10000], 99, random(5))).toBe(-1)
})

const options: Config = { mode: "empirical", scenario: "warm", runs: 12, budget: 51, seed: 42 }
const arms = [115, 124, 129, 435].map((cents, i) =>
  split(String(i), cents, Array.from({ length: 100 }, (_, n) => ({ high: n % 4 <= i, seconds: 180 + n }))),
)
test("held-out outcomes stay isolated from calibration and initial decisions", () => {
  const rows = Array.from({ length: 100 }, (_, seconds) => ({ high: false, seconds }))
  const original = split("a", 100, rows)
  const held = new Set(original.held.map(r => r.seconds))
  expect(held.size).toBe(20)
  const flipped = split("a", 100, rows.map(r => ({ ...r, high: held.has(r.seconds) })))
  expect(flipped.probability).toBe(1)
  expect(initial([flipped], false)).toEqual(initial([original], false))
  expect(initial(arms, true).every(b => b.alpha === 1 && b.beta === 1)).toBe(true)
  expect(benchmark([original], options).results[0].reward.mean).toBe(0)
  expect(benchmark([flipped], options).results[0].reward.mean).toBe(51)
})

test("all strategies replay exactly and respect budget and midpoint caps", () => {
  for (const scenario of ["cold", "warm", "shift"] as const) {
    const input = { ...options, scenario }
    const output = benchmark(arms, input)
    expect(output).toEqual(benchmark(arms, input))
    expect(output.results.length).toBe(7)
    for (const r of output.results) {
      expect(r.violations).toBe(0)
      expect(r.utilization.mean).toBeLessThanOrEqual(100)
      const spend = r.curve[9].dollars.reduce((a, b) => a + b)
      expect(spend).toBeLessThanOrEqual(input.budget / 2 + 1e-8)
      expect(r.curve[19].reward).toBe(r.reward.mean)
    }
  }
})

test("tRPC saves a benchmark once and returns persisted results after worker execution", async () => {
  const db = local()
  try {
    await migrate(db)
    const caller = router.createCaller({ db, requestKey: crypto.randomUUID(), dispatchBenchmark: async () => {} })
    const input = { ...options, mode: "synthetic" as const }
    const job = await caller.startBenchmark(input)
    expect(await caller.startBenchmark(input)).toEqual(job)
    expect((await caller.benchmarks(job)).job?.result).toBeNull()
    await execute(db, job.id)
    const saved = await caller.benchmarks(job)
    expect(saved.jobs.length).toBe(1)
    expect(saved.job?.result?.options).toEqual(input)
    expect(saved.job?.result?.results.length).toBe(7)
  } finally {
    await db.close()
  }
}, 30000)
