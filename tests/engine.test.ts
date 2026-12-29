import { test, expect } from "bun:test"
import { directory } from "../packages/simulator/directory"
import { discover } from "../packages/recruitment"
import { match } from "../packages/matching"
import { forecast } from "../packages/feasibility"
import { advance, totals } from "../packages/recruitment/campaign"
import { allocate, stats } from "../packages/optimization"
import { example, random, project, type Application, type State } from "../packages/shared"

const network = directory()
const { ranked } = discover(network, example)

test("seeded directory and matching enforce all constraints", () => {
  expect(network.experts.length).toBe(2000)
  expect(directory()).toEqual(network)
  const e = ranked[0]
  expect(match(e, { ...example, hours: e.hours + 1 })).toBeNull()
  expect(match(e, { ...example, ceiling: e.rate - 1 })).toBeNull()
  expect(match(e, { ...example, experience: e.experience + 1 })).toBeNull()
  expect(match(e, { ...example, quality: e.quality + 1 })).toBeNull()
  expect(match(e, { ...example, skills: ["Unknown skill"] })).toBeNull()
  expect(match(e, { ...example, budget: e.pay - 1 })).toBeNull()
  expect(project.safeParse({ ...example, weights: { ...example.weights, skill: 1 } }).success).toBe(false)
  expect(ranked.every((e, i) => !i || ranked[i - 1].score >= e.score)).toBe(true)
})

test("both traversals terminate on cycles, retain first path and respect depth and expansion budgets", () => {
  const [a, b, c] = ranked.map((e, i) => ({ ...e, pool: i === 0 })).slice(0, 3)
  const n = {
    experts: [a, b, c],
    edges: new Map([[a.id, [b.id, b.id]], [b.id, [a.id, c.id]], [c.id, [b.id]]]),
  }
  for (const mode of ["bfs", "best"] as const) {
    const result = discover(n, example, mode, 2, 2)
    expect(result.expanded).toBe(2)
    expect(result.found).toBe(2)
    expect(result.paths.get(c.id)).toEqual([a.id, b.id, c.id])
    expect(discover(n, example, mode, 1, 3).paths.size).toBe(2)
    expect(discover(n, example, mode, 3, 1).paths.size).toBe(2)
  }
})

test("joint forecasts replay, distinguish deadline and budget and never leak pending outcomes", () => {
  const report = forecast(example, ranked, undefined, 500)
  expect(forecast(example, ranked, undefined, 500)).toEqual(report)
  expect(forecast({ ...example, budget: 100 }, ranked, undefined, 500).probability).toBe(0)
  expect(forecast({ ...example, deadline: 1 }, ranked, undefined, 500).probability).toBe(0)
  expect(forecast({ ...example, deadline: 120 }, ranked, undefined, 500).probability).toBeGreaterThan(report.probability)
  const state = advance(example, ranked, { hour: 0, attempts: [] }, "Normal")
  const changed: State = { hour: 0, attempts: state.attempts.map((a) => ({ ...a, due: 999, outcome: "failed" })) }
  expect(forecast(example, ranked, state, 100)).toEqual(forecast(example, ranked, changed, 100))
})

test("deadline ties count and pending holds cannot exceed budget", () => {
  const p = { ...example, target: 1, deadline: 1 }
  const state = advance(p, ranked, { hour: 0, attempts: [] }, "Normal")
  state.attempts[0].due = 1
  state.attempts[0].outcome = "confirmed"
  expect(advance(p, ranked, state, "Normal").status).toBe("fulfilled")
  state.attempts[0].due = 2
  const late = advance(p, ranked, state, "Normal")
  expect(late.status).toBe("expired")
  expect(totals(late.attempts).reserved).toBe(0)
  expect(advance({ ...p, budget: 100 }, ranked, { hour: 0, attempts: [] }, "Normal").status).toBe("exhausted")
})

test("channel selection reacts to evidence and excludes provider failures", () => {
  const attempts: Application[] = ranked.filter((e) => e.channel === "pool").slice(0, 15).map((e) => ({
    id: e.id, channel: e.channel, pay: e.pay, path: [], start: 0, due: 1, retries: 0,
    duplicate: false, outcome: "declined", status: "declined",
  }))
  expect(stats([...attempts, { ...attempts[0], status: "failed" }])[0].beta).toBe(16)
  const choices = allocate(example, ranked, attempts, 2, "thompson", random(5))
  expect(choices.selected.filter((e) => e.channel === "pool").length).toBeLessThan(4)
})
