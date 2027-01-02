import { random, type Application, type Candidate, type Outcome, type Preset, type Project } from "../shared"

export const acceptance = { pool: 0.84, referral: 0.78, outbound: 0.59 }

export function simulate(e: Candidate, p: Project, hour: number, preset: Preset): Application {
  const rng = random(p.seed, "response", e.id, e.channel)
  const stress = preset === "Failure stress"
  const shift = preset === "Conversion shift" && hour >= p.deadline / 2 && e.channel === "pool"
  const response = { pool: 0.92, referral: 0.82, outbound: 0.62 }[e.channel]
  const retries = rng() < (stress ? 0.32 : 0.035) ? 1 + Math.floor(rng() * 3) : 0
  const failed = stress && rng() < 0.04
  const delay = 1 + Math.floor(-Math.log(1 - rng()) * (stress ? 8 : 4)) + retries
  let outcome: Outcome = "confirmed"
  if (failed) outcome = "failed"
  else if (rng() > response * (shift ? 0.5 : 1) || delay > 24) outcome = "timeout"
  else if (rng() > acceptance[e.channel]) outcome = "declined"
  else if (rng() > e.quality / 100) outcome = "screening"
  else if (rng() > e.reliability / 100 || rng() < (stress ? 0.14 : 0.025)) outcome = "withdrawn"
  return {
    id: e.id,
    channel: e.channel,
    pay: e.pay,
    path: e.path,
    start: hour,
    due: hour + Math.min(24, delay),
    status: "pending",
    outcome,
    retries,
    duplicate: rng() < (stress ? 0.28 : 0.04),
  }
}
