import { channels, fees, random, type Candidate, type Project, type State } from "../shared"
import { beta as sample, pools, stats, priority } from "../optimization"
import { totals } from "../recruitment/campaign"

// The forecast learns from visible outcomes. Pending jobs expose neither their result nor their due time.
export function forecast(
  p: Project,
  ranked: Candidate[],
  state: State = { hour: 0, attempts: [] },
  trials = 10000,
) {
  const progress = totals(state.attempts)
  const available = pools(ranked, state.attempts)
  const observed = stats(state.attempts)
  const pending = state.attempts.filter((a) => a.status === "pending")
  const candidates = available.map((group) =>
    group.map((e) => ({ id: e.id, pay: e.pay, quality: e.quality, reliability: e.reliability })),
  )
  const feesByIndex = channels.map((c) => fees[c])
  const histogram: Record<number, number> = {}
  let success = 0,
    confirmed = 0,
    cost = 0,
    late = 0,
    over = 0,
    short = 0,
    completed = 0,
    demand = 0,
    time = 0,
    successfulTime = 0
  // Paired runs reuse candidate draws even when a tighter constraint changes the order of dispatch.
  function trial(index: number, capped: boolean) {
    const rng = random(p.seed, "forecast", index)
    const drawSeed = Math.floor(rng() * 4294967296)
    const alpha = observed.map((s) => s.alpha)
    const beta = observed.map((s) => s.beta)
    const delay = observed.map((s) => (s.delay + 12) / (s.observed + 2))
    const used = [0, 0, 0]
    const queue: { due: number; ok: boolean; pay: number; channel: number }[] = []
    let hour = state.hour,
      count = progress.confirmed,
      spent = progress.committed,
      held = progress.reserved
    const budget = capped ? p.budget : Infinity
    const deadline = capped ? p.deadline : Infinity
    const taken = new Set<number>()
    function schedule(e: Pick<Candidate, "pay" | "id"> & Partial<Candidate>, channel: number) {
      const draw = random(drawSeed, e.id)
      const chance = observed[channel].alpha / (observed[channel].alpha + observed[channel].beta)
      const lag = 1 + Math.floor(-Math.log(1 - draw()) * delay[channel])
      const response = draw() < 0.85
      const acceptance = draw() < Math.min(1, chance / 0.85 / 0.85 / 0.85)
      const screening = draw() < (e.quality ?? 85) / 100
      const available = draw() < (e.reliability ?? 85) / 100
      queue.push({
        due: hour + Math.min(24, lag),
        ok: lag <= 24 && response && acceptance && screening && available,
        pay: e.pay,
        channel,
      })
    }
    for (const a of pending) schedule(a, channels.indexOf(a.channel))
    while (count < p.target && hour < deadline) {
      while (queue.length < 20 && count + queue.length < p.target) {
        let best = -1,
          value = -1,
          position = 0
        const room = budget - spent - held
        for (let i = 0; i < 3; i++) {
          const group = candidates[i]
          let j = used[i]
          while (j < group.length && (taken.has(group[j].id) || group[j].pay + feesByIndex[i] > room)) j++
          if (j === group.length) continue
          const score = priority(sample(alpha[i], beta[i], rng), deadline - hour, delay[i], group[j].pay + feesByIndex[i])
          if (score > value) {
            best = i
            value = score
            position = j
          }
        }
        if (best === -1) break
        const e = candidates[best][position]
        if (position === used[best]) used[best]++
        else taken.add(e.id)
        held += e.pay
        spent += feesByIndex[best]
        schedule(e, best)
      }
      if (!queue.length) break
      let next = deadline
      for (const a of queue) next = Math.min(next, a.due)
      hour = next
      for (let j = queue.length - 1; j >= 0; j--) {
        const a = queue[j]
        if (a.due > hour) continue
        held -= a.pay
        if (a.ok) {
          count++
          spent += a.pay
          alpha[a.channel]++
        } else beta[a.channel]++
        queue.splice(j, 1)
      }
    }
    return { count, spent, hour }
  }
  for (let i = 0; i < trials; i++) {
    const actual = trial(i, true)
    const full = trial(i, false)
    if (actual.count >= p.target) {
      success++
      successfulTime += actual.hour
    }
    confirmed += actual.count
    cost += actual.spent
    histogram[actual.count] = (histogram[actual.count] ?? 0) + 1
    if (full.count >= p.target) {
      completed++
      time += full.hour
      demand += full.spent
      if (full.hour > p.deadline) late++
      if (full.spent > p.budget) over++
    } else short++
  }
  return {
    trials,
    probability: success / trials,
    confirmed: confirmed / trials,
    cost: Math.round(cost / trials),
    completion: success ? successfulTime / success : null,
    requiredTime: completed ? time / completed : null,
    requiredCost: completed ? Math.round(demand / completed) : null,
    late: late / trials,
    over: over / trials,
    short: short / trials,
    histogram,
  }
}
export type Forecast = ReturnType<typeof forecast>
