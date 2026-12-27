import { random, type Expert, type Network } from "../shared"
export const catalog = {
  Cybersecurity: ["Penetration testing", "Incident response", "Cloud security", "Threat modeling"],
  Healthcare: ["Clinical research", "Radiology", "Medical coding", "Epidemiology"],
  Finance: ["Risk modeling", "Financial analysis", "Auditing", "Compliance"],
  Engineering: ["Robotics", "Embedded systems", "Machine learning", "Data engineering"],
  Legal: ["Patent law", "Data privacy", "Contract review", "Litigation"],
  Energy: ["Grid design", "Solar engineering", "Battery storage", "Fusion diagnostics"],
}
const first = [
  "Alex",
  "Maya",
  "Elliot",
  "Aisha",
  "Luca",
  "Sofia",
  "Daniel",
  "Priya",
  "Naomi",
  "Hugo",
  "Mina",
  "Leo",
  "Amara",
  "Kai",
  "Owen",
  "Ana",
  "Jules",
  "Sam",
  "Ravi",
  "Nora",
]
const last = [
  "Chen",
  "Patel",
  "Walker",
  "Reyes",
  "Martin",
  "Kim",
  "Okafor",
  "Silva",
  "Singh",
  "Miller",
  "Ito",
  "Garcia",
  "Wilson",
  "Park",
  "Bennett",
  "Alvarez",
  "Morgan",
  "Ahmed",
  "Fischer",
  "Davis",
]
export function directory(seed = 42): Network {
  const rng = random(seed, "directory")
  const pick = (max: number) => Math.floor(rng() * max)
  const domains = Object.keys(catalog) as (keyof typeof catalog)[]
  const experts: Expert[] = []
  for (let id = 1; id <= 2000; id++) {
    const domain = domains[id <= 500 ? 0 : 1 + pick(5)]
    const skills: Record<string, number> = {}
    for (const skill of catalog[domain]) {
      if (rng() < (skill === "Fusion diagnostics" ? 0.018 : skill === "Penetration testing" ? 0.72 : 0.48))
        skills[skill] = 50 + pick(51)
    }
    if (!Object.keys(skills).length) skills[catalog[domain][pick(3)]] = 50 + pick(51)
    const experience = 1 + pick(20)
    experts.push({
      id,
      name: first[pick(first.length)] + " " + last[pick(last.length)],
      domain,
      skills,
      experience,
      hours: 4 + pick(37),
      rate: 4500 + pick(96) * 100,
      quality: 65 + pick(36),
      reliability: 65 + pick(36),
      completed: pick(experience * 4 + 1),
      pool: rng() < 0.26,
    })
  }
  const edges = new Map<number, number[]>()
  for (const e of experts) {
    const peers = experts.filter((p) => p.domain === e.domain && p.id !== e.id)
    const links = new Set<number>()
    while (links.size < 4) links.add(peers[pick(peers.length)].id)
    edges.set(
      e.id,
      [...links].sort((a, b) => a - b),
    )
  }
  return { experts, edges }
}
