import { rank } from "../matching"
import { random, type Network, type Project } from "../shared"

export function discover(
  network: Network,
  p: Project,
  mode: "bfs" | "best" = "best",
  limit = 100,
  depth = 3,
  roots?: number[],
) {
  const ranked = rank(network.experts, p)
  const eligible = new Map(ranked.map((e) => [e.id, e]))
  const relevance = new Map(
    network.experts.map((e) => [e.id, p.skills.reduce((n, s) => n + (e.skills[s] ?? 0), 0)]),
  )
  const seeds = roots ?? ranked.filter((e) => e.pool).slice(0, 5).map((e) => e.id)
  const paths = new Map(seeds.map((id) => [id, [id]]))
  const queue = [...paths.keys()]
  let expanded = 0,
    found = 0
  while (queue.length && expanded < limit) {
    if (mode === "best") queue.sort((a, b) => relevance.get(b)! - relevance.get(a)! || a - b)
    const id = queue.shift()!
    const path = paths.get(id)!
    if (path.length > depth) continue
    expanded++
    for (const neighbor of network.edges.get(id) ?? []) {
      if (paths.has(neighbor)) continue
      const next = [...path, neighbor]
      paths.set(neighbor, next)
      queue.push(neighbor)
      const e = eligible.get(neighbor)
      if (e && !e.pool) {
        e.channel = "referral"
        e.path = next
        found++
      }
    }
  }
  return { ranked, expanded, found, paths }
}

export function shuffle<T>(items: T[], seed: number) {
  const rng = random(seed, "selection")
  const copy = items.slice()
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}
