import { z } from "zod"
import { random, seed } from "../shared"
import { shuffle } from "../recruitment"
import { choose, observe, policies, type Policy } from "../optimization/bandit"

export const config = z.object({
  mode: z.enum(["empirical", "synthetic"]),
  scenario: z.enum(["cold", "warm", "shift"]),
  budget: z.number().int().min(50).max(500),
  seed,
  runs: z.number().int().min(2).max(1000),
})
export type Config = z.infer<typeof config>
export type Response = { high: boolean; seconds: number }
export type Arm = {
  name: string; cents: number; calibration: number; successes: number
  held: Response[]; probability: number
}

export function split(name: string, cents: number, rows: Response[]): Arm {
  const shuffled = shuffle(rows, 2023)
  const calibration = Math.floor(rows.length * 0.8)
  const successes = shuffled.slice(0, calibration).filter(r => r.high).length
  const held = shuffled.slice(calibration)
  return { name, cents, calibration, successes, held, probability: held.filter(r => r.high).length / held.length }
}

export function initial(arms: Arm[], cold: boolean) {
  return arms.map(a => ({
    alpha: 1 + (cold ? 0 : a.successes),
    beta: 1 + (cold ? 0 : a.calibration - a.successes),
    pulls: 0,
  }))
}

// Unbounded knapsack maximizes expected reward under the same integer-cent cap.
function phase(arms: Arm[], cap: number, shifted: boolean) {
  const costs = arms.map((a, i) => a.cents * (shifted && i === 2 ? 3 : 1))
  const expected = new Float64Array(cap + 1)
  const oracle = new Int32Array(cap + 1).fill(-1)
  let best = 0
  for (let i = 0; i < arms.length; i++) {
    if (arms[i].probability / costs[i] > arms[best].probability / costs[best]) best = i
    for (let b = costs[i]; b <= cap; b++) {
      const score = arms[i].probability + expected[b - costs[i]]
      if (score > expected[b]) {
        expected[b] = score
        oracle[b] = i
      }
    }
  }
  return { cap, costs, oracle, best }
}

const checkpoints = 20
type Phase = ReturnType<typeof phase>
function campaign(arms: Arm[], options: Config, phases: Phase[], run: number, policy: Policy | "Oracle") {
  const beliefs = initial(arms, options.scenario === "cold")
  const rng = random(options.seed, run, policy)
  const streams = arms.map((_, i) => random(options.seed, run, "response", i))
  const allocation = arms.map(() => 0)
  const curve = []
  const budget = options.budget * 100
  let reward = 0, spent = 0, seconds = 0, before = 0, streak = 0, post = 0, adapted = 0
  const snapshot = () => ({ reward, seconds, allocation: allocation.slice() })
  let selected = -1
  for (const [index, { cap, costs, oracle, best }] of phases.entries()) {
    let remaining = cap
    while (true) {
      if (policy === "Oracle") selected = oracle[remaining]
      else if (policy !== "Best single" || selected < 0)
        selected = choose(policy, beliefs, costs, remaining, rng)
      if (selected < 0 || costs[selected] > remaining) break
      const price = costs[selected]
      while (curve.length < checkpoints && (curve.length + 1) * budget < (spent + price) * checkpoints)
        curve.push(snapshot())
      const arm = arms[selected]
      const draw = streams[selected]()
      const response = arm.held.length
        ? arm.held[Math.floor(draw * arm.held.length)]
        : { high: draw < arm.probability, seconds: 300 }
      observe(beliefs[selected], response.high)
      reward += Number(response.high)
      seconds += response.seconds
      spent += price
      remaining -= price
      allocation[selected] += price
      if (index === 0) before = reward
      else {
        post++
        streak = selected === best ? streak + 1 : 0
        if (streak === 5 && !adapted) adapted = post
      }
    }
    if (remaining < 0) throw Error("Phase budget exceeded")
  }
  while (curve.length < checkpoints) curve.push(snapshot())
  return {
    reward, spent, seconds, curve, before, after: reward - before,
    adapted, violation: Number(spent > budget),
  }
}

function estimate(values: number[]) {
  const mean = values.reduce((sum, x) => sum + x, 0) / values.length
  const variance = values.reduce((sum, x) => sum + (x - mean) ** 2, 0)
  const ci = 1.96 * Math.sqrt(variance / (values.length * (values.length - 1)))
  return { mean, ci }
}

export function benchmark(arms: Arm[], input: Config) {
  const options = config.parse(input)
  const shifted = options.scenario === "shift"
  const cap = options.budget * (shifted ? 50 : 100)
  const phases = [phase(arms, cap, false)]
  if (shifted) phases.push(phase(arms, cap, true))
  const runs = Array.from({ length: options.runs }, (_, i) => i)
  const oracle = runs.map(run => campaign(arms, options, phases, run, "Oracle"))
  const results = policies.map(policy => {
    const trials = runs.map(run => campaign(arms, options, phases, run, policy))
    const times = trials.filter(t => t.adapted).map(t => t.adapted)
    const costs = trials.filter(t => t.reward).map(t => t.spent / t.reward / 100)
    return {
      policy,
      reward: estimate(trials.map(t => t.reward)),
      cost: costs.length > 1 ? estimate(costs) : null,
      zeroReward: trials.length - costs.length,
      utilization: estimate(trials.map(t => t.spent / options.budget)),
      regret: estimate(trials.map((t, i) => oracle[i].reward - t.reward)),
      violations: trials.filter(t => t.violation).length,
      before: shifted ? estimate(trials.map(t => t.before)) : null,
      after: shifted ? estimate(trials.map(t => t.after)) : null,
      adapted: shifted ? times.length : null,
      speed: times.length > 1 ? estimate(times) : null,
      curve: trials[0].curve.map((_, i) => ({
        reward: estimate(trials.map(t => t.curve[i].reward)).mean,
        minutes: estimate(trials.map(t => t.curve[i].seconds / 60)).mean,
        dollars: arms.map((_, j) => estimate(trials.map(t => t.curve[i].allocation[j] / 100)).mean),
      })),
    }
  })
  return {
    options, results, oracle: estimate(oracle.map(t => t.reward)),
    arms: arms.map(({ name, cents, calibration, successes }) => ({ name, cents, calibration, successes })),
    shift: shifted ? { channel: arms[2].name, best: arms[phases[1].best].name } : null,
  }
}
export type Result = ReturnType<typeof benchmark>
