import { channels, fees, type Application, type Candidate, type Channel, type Project, type Random, type Strategy } from "../shared"

export function stats(attempts: Application[]) {
  const out = channels.map((channel) => ({
    channel,
    alpha: 1,
    beta: 1,
    attempts: 0,
    pending: 0,
    delay: 0,
    observed: 0,
    spend: 0,
  }))
  for (const a of attempts) {
    const s = out[channels.indexOf(a.channel)]
    s.attempts++
    s.spend += fees[a.channel]
    if (a.status === "pending") s.pending++
    else if (a.status !== "cancelled" && a.status !== "failed") {
      s.delay += a.due - a.start
      s.observed++
      if (a.status === "confirmed") {
        s.alpha++
        s.spend += a.pay
      } else s.beta++
    }
  }
  return out
}

export function beta(alpha: number, beta: number, rng: Random) {
  const x = gamma(alpha, rng), y = gamma(beta, rng)
  return x / (x + y)
}

function gamma(shape: number, rng: Random) {
  const d = shape - 1 / 3, c = 1 / Math.sqrt(9 * d)
  while (true) {
    const z = Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng())
    const v = (1 + c * z) ** 3
    if (v <= 0) continue
    const u = rng()
    if (u < 1 - 0.0331 * z ** 4 || Math.log(u) < (z * z) / 2 + d * (1 - v + Math.log(v))) return d * v
  }
}

export function priority(sample: number, remaining: number, delay: number, cost: number) {
  return (sample * Math.min(1, remaining / delay)) / cost
}

export function pools(ranked: Candidate[], attempts: Application[]) {
  const used = new Set(attempts.map((a) => a.id))
  return channels.map((channel) => ranked.filter((e) => e.channel === channel && !used.has(e.id)))
}

export function allocate(
  p: Project,
  ranked: Candidate[],
  attempts: Application[],
  hour: number,
  strategy: Strategy,
  rng: Random,
) {
  const supply = pools(ranked, attempts)
  const scores = stats(attempts)
  const pending = attempts.filter((a) => a.status === "pending").length
  const confirmed = attempts.filter((a) => a.status === "confirmed").length
  const slots = Math.min(20 - pending, p.target - confirmed - pending)
  let available = p.budget - attempts.reduce(
    (n, a) => n + fees[a.channel] + (a.status === "confirmed" || a.status === "pending" ? a.pay : 0),
    0,
  )
  const selected: Candidate[] = []
  const recommendations: {
    channel: Channel
    available: number
    estimated: number
    cost: number
    onTime: number
    allocated: number
  }[] = []
  for (let i = 0; i < channels.length; i++) {
    const s = scores[i]
    const e = supply[i].find((e) => e.pay + fees[e.channel] <= available)
    if (e)
      recommendations.push({
        channel: s.channel,
        available: supply[i].length,
        estimated: s.alpha / (s.alpha + s.beta),
        cost: e.pay + fees[e.channel],
        onTime: Math.min(1, (p.deadline - hour) / ((s.delay + 12) / (s.observed + 2))),
        allocated: 0,
      })
  }
  for (let slot = 0; slot < slots; slot++) {
    const options = scores.flatMap((s, i) => {
      const e = supply[i].find((e) => e.pay + fees[e.channel] <= available)
      if (!e) return []
      const chance = strategy === "thompson" ? beta(s.alpha, s.beta, rng) : s.alpha / (s.alpha + s.beta)
      return [{
        e,
        i,
        value: strategy === "fixed"
          ? -s.attempts
          : priority(chance, p.deadline - hour, (s.delay + 12) / (s.observed + 2), e.pay + fees[e.channel]),
      }]
    })
    if (!options.length) break
    const choice =
      strategy === "epsilon" && rng() < 0.1
        ? options[Math.floor(rng() * options.length)]
        : options.sort((a, b) => b.value - a.value)[0]
    selected.push(choice.e)
    scores[choice.i].attempts++
    recommendations.find((r) => r.channel === choice.e.channel)!.allocated++
    available -= choice.e.pay + fees[choice.e.channel]
    supply[choice.i].splice(supply[choice.i].indexOf(choice.e), 1)
  }
  return { selected, recommendations }
}
