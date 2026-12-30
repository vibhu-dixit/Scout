import { writeFileSync } from "node:fs"
import { example, presets, type Project, type Candidate, type State, type Strategy, type Preset } from "../packages/shared"
import { directory } from "../packages/simulator/directory"
import { discover, shuffle } from "../packages/recruitment"
import { advance, totals } from "../packages/recruitment/campaign"
import { forecast } from "../packages/feasibility"

const runs = Number(process.argv[2] ?? 100)
if (!Number.isInteger(runs) || runs < 1) throw Error("Expected a positive seed count")
const trials = 128
const network = directory()
const cases = {
  Example: example,
  Scarce: { ...example, skills: ["Fusion diagnostics"], target: 10 },
  Budget: { ...example, budget: 3_000_000 },
  Deadline: { ...example, deadline: 24 },
}

function run(p: Project, ranked: Candidate[], preset: Preset, strategy: Strategy, measure = false) {
  let state: State = { hour: 0, attempts: [] }
  let status = "running"
  const checkpoints: State[] = []
  while (status === "running") {
    const next = advance(p, ranked, state, preset, strategy)
    state = next
    status = next.status
    if (measure && [.25, .5, .75].some((x) => state.hour === Math.floor(x * p.deadline))) checkpoints.push(state)
  }
  const progress = totals(state.attempts)
  const success = Number(status === "fulfilled")
  const initial = measure ? forecast(p, ranked, undefined, trials).probability : 0
  const errors = checkpoints.map((c) => (forecast(p, ranked, c, trials).probability - success) ** 2)
  return {
    success,
    cost: progress.committed / 100,
    time: success ? state.hour : null,
    violation: Number(progress.committed + progress.reserved > p.budget),
    jobs: state.attempts.length,
    failed: state.attempts.filter((a) => a.status === "failed").length,
    recovered: state.attempts.filter((a) => a.retries && a.status !== "failed" && a.status !== "timeout").length,
    retries: state.attempts.filter((a) => a.retries).length,
    initial: (initial - success) ** 2,
    adaptive: errors.length ? mean(errors) : null,
  }
}
type Run = ReturnType<typeof run>
const mean = (v: number[]) => v.reduce((sum, n) => sum + n, 0) / v.length
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0)
const fmt = (n: number) => Number.isFinite(n) ? n.toFixed(2) : "—"
function difference(v: number[]) {
  if (!v.length) return "—"
  const delta = mean(v)
  const se = Math.sqrt(sum(v.map((x) => (x - delta) ** 2)) / (v.length * (v.length - 1)))
  return fmt(delta) + " [" + fmt(delta - 1.96 * se) + ", " + fmt(delta + 1.96 * se) + "]"
}
const rows: string[] = [], graphs: string[] = [], scores: string[] = [], effects: string[] = []
let violations = 0
for (const [name, base] of Object.entries(cases)) {
  const best = discover(network, base)
  const bfs = discover(network, base, "bfs")
  graphs.push("| " + name + " | " + bfs.found + "/" + bfs.expanded + " | " + best.found + "/" + best.expanded + " |")
  for (const preset of presets) {
    const arms: Record<string, Run[]> = { Ranked: [], Random: [], BFS: [], Fixed: [], Epsilon: [] }
    for (let seed = 1; seed <= runs; seed++) {
      const p = { ...base, seed }
      arms.Ranked.push(run(p, best.ranked, preset, "thompson", true))
      arms.Random.push(run(p, shuffle(best.ranked, seed), preset, "thompson"))
      arms.BFS.push(run(p, bfs.ranked, preset, "thompson"))
      arms.Fixed.push(run(p, best.ranked, preset, "fixed"))
      arms.Epsilon.push(run(p, best.ranked, preset, "epsilon"))
    }
    for (const [arm, results] of Object.entries(arms)) {
      const failures = sum(results.map((r) => r.failed))
      const recovered = sum(results.map((r) => r.recovered))
      const retries = sum(results.map((r) => r.retries))
      violations += sum(results.map((r) => r.violation))
      rows.push("| " + [
        name, preset, arm, fmt(mean(results.map((r) => r.success)) * 100) + "%",
        fmt(mean(results.map((r) => r.cost))),
        fmt(mean(results.flatMap((r) => r.time === null ? [] : [r.time]))),
        failures, recovered + "/" + retries,
      ].join(" | ") + " |")
      if (arm !== "Ranked") {
        const pairs = results.map((r, i) => [arms.Ranked[i], r])
        effects.push("| " + [
          name, preset, arm,
          difference(pairs.map(([a, b]) => 100 * (a.success - b.success))),
          difference(pairs.map(([a, b]) => a.cost - b.cost)),
          difference(pairs.flatMap(([a, b]) => a.time === null || b.time === null ? [] : [a.time - b.time])),
        ].join(" | ") + " |")
      }
    }
    const eligible = arms.Ranked.filter((r) => r.adaptive !== null)
    scores.push("| " + [
      name, preset, eligible.length,
      fmt(mean(eligible.map((r) => r.initial))),
      fmt(mean(eligible.map((r) => r.adaptive!))),
      difference(eligible.map((r) => r.adaptive! - r.initial)),
    ].join(" | ") + " |")
    console.log(name, preset)
  }
}

const report = `# Scout benchmark

Run with \`bun tests/benchmark.ts ${runs}\`. Directory seed 42, campaign seeds 1–${runs}, ${trials} forecast trials per checkpoint. The UI uses 10,000 trials initially and 1,000 for updates. These experiments measure synthetic behavior.

The example requests 40 penetration testers with five years of experience, 80% quality, ten hours each, $50,000 and 72 hours. Scarce requests ten fusion specialists. Budget reduces the example to $30,000. Deadline reduces it to 24 hours.

Ranked uses weighted matching, best-first traversal and Thompson sampling. Each other arm changes one component. Random shuffles the eligible order, BFS changes traversal, Fixed balances attempts, and Epsilon uses 10% random exploration. All share candidate-level random draws. The network is fixed, so discovery counts are deterministic.

**Budget violations across ${runs * 60} campaigns** — ${violations}.

## Discovery

Qualified non-pool experts per expanded node, using the same roots and limits.

| Case | BFS | Best-first |
|---|---:|---:|
${graphs.join("\n")}

## Campaign outcomes

Spend includes unsuccessful campaigns. Hours average successes only. Recovery counts retried jobs that produced a response, including declines and screening failures.

| Case | Preset | Arm | Fulfilled | Mean USD | Mean hours | Failed jobs | Recovered / retried |
|---|---|---|---:|---:|---:|---:|---:|
${rows.join("\n")}

## Paired differences

Ranked minus comparator. Brackets give approximate 95% intervals from paired standard errors. Time uses pairs where both fulfilled. Zero observed variation produces a zero-width interval. These intervals describe seed variation on this directory only.

| Case | Preset | Comparator | Fulfillment points | USD | Hours |
|---|---|---|---:|---:|---:|
${effects.join("\n")}

## Forecast accuracy

Mean Brier score at 25%, 50% and 75% of the deadline while the campaign is still observable. Each campaign contributes its mean across available checkpoints. Lower is better. The initial forecast uses the same seeds and campaigns as the adaptive comparison.

| Case | Preset | Campaigns | Initial | Adaptive | Adaptive minus initial |
|---|---|---:|---:|---:|---:|
${scores.join("\n")}
`
if (runs === 100) writeFileSync("docs/BENCHMARK.md", report)
else console.log(report.slice(0, 1000))
if (violations) throw Error("Budget violation")
