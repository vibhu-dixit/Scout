import { beta } from "./index"
import type { Random } from "../shared"

export const policies = ["Equal", "Random", "Best single", "Epsilon-greedy", "UCB1", "Thompson", "Cost-aware Thompson"] as const
export type Policy = typeof policies[number]
export type Belief = { alpha: number; beta: number; pulls: number }

export function observe(b: Belief, high: boolean) {
  if (high) b.alpha++
  else b.beta++
  b.pulls++
}

export function choose(policy: Policy, beliefs: Belief[], costs: number[], remaining: number, rng: Random) {
  const available = beliefs.flatMap((_, i) => costs[i] <= remaining ? [i] : [])
  if (!available.length) return -1
  if (policy === "Random" || (policy === "Epsilon-greedy" && rng() < 0.1))
    return available[Math.floor(rng() * available.length)]
  const total = beliefs.reduce((n, b) => n + b.alpha + b.beta - 2, 0)
  let best = -Infinity
  let ties = 0
  let selected = -1
  for (const i of available) {
    const b = beliefs[i]
    const n = b.alpha + b.beta - 2
    let score = b.alpha / (b.alpha + b.beta)
    switch (policy) {
      case "Equal": score = -b.pulls; break
      case "Best single": score /= costs[i]; break
      case "UCB1": score = n ? (b.alpha - 1) / n + Math.sqrt(2 * Math.log(total) / n) : Infinity; break
      case "Thompson": score = beta(b.alpha, b.beta, rng); break
      case "Cost-aware Thompson": score = beta(b.alpha, b.beta, rng) / costs[i]; break
    }
    if (score > best) {
      best = score
      selected = i
      ties = 1
    } else if (score === best && rng() < 1 / ++ties) selected = i
  }
  return selected
}
