import type { Candidate, Expert, Project } from "../shared"

export function match(expert: Expert, p: Project): Candidate | null {
  const pay = expert.rate * p.hours
  if (
    expert.experience < p.experience ||
    expert.hours < p.hours ||
    expert.quality < p.quality ||
    pay > p.budget ||
    (p.ceiling !== undefined && expert.rate > p.ceiling) ||
    !p.skills.every((s) => expert.skills[s])
  )
    return null
  const w = p.weights
  const contributions = {
    skill: (w.skill * p.skills.reduce((n, s) => n + expert.skills[s], 0)) / (100 * p.skills.length),
    quality: (w.quality * expert.quality) / 100,
    reliability: (w.reliability * expert.reliability) / 100,
    availability: w.availability * Math.min(1, expert.hours / (2 * p.hours)),
  }
  return {
    ...expert,
    contributions,
    score: Object.values(contributions).reduce((a, b) => a + b, 0),
    pay,
    channel: expert.pool ? "pool" : "outbound",
    path: [],
  }
}

export function rank(experts: Expert[], p: Project) {
  return experts
    .map((e) => match(e, p))
    .filter((e): e is Candidate => e !== null)
    .sort((a, b) => b.score - a.score || a.id - b.id)
}
