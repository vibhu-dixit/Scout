import { allocate } from "../optimization"
import { simulate } from "../simulator"
import {
  fees,
  random,
  type Application,
  type Candidate,
  type Preset,
  type Project,
  type State,
  type Strategy,
} from "../shared"

export function totals(attempts: Application[]) {
  let confirmed = 0,
    committed = 0,
    reserved = 0,
    pending = 0
  for (const a of attempts) {
    committed += fees[a.channel]
    if (a.status === "confirmed") {
      confirmed++
      committed += a.pay
    }
    if (a.status === "pending") {
      pending++
      reserved += a.pay
    }
  }
  return { confirmed, committed, reserved, pending }
}
export function advance(
  p: Project,
  ranked: Candidate[],
  state: State,
  preset: Preset,
  strategy: Strategy = "thompson",
  queued = false,
) {
  const hour = state.attempts.length ? state.hour + 1 : 0
  const attempts = state.attempts.map((a) =>
    a.status === "pending" && a.due <= hour ? { ...a, status: a.outcome } : a,
  )
  const resolved = attempts
    .filter((a, i) => a.status !== state.attempts[i].status)
    .sort((a, b) => a.id - b.id)
  const progress = totals(attempts)
  let status = "running"
  if (progress.confirmed >= p.target) status = "fulfilled"
  else if (hour >= p.deadline) status = "expired"
  const { selected, recommendations } =
    status === "running"
      ? allocate(p, ranked, attempts, hour, strategy, random(p.seed, "allocate", hour))
      : { selected: [], recommendations: [] }
  const started: Application[] = selected.map((e) =>
    queued
      ? {
          id: e.id,
          channel: e.channel,
          pay: e.pay,
          path: e.path,
          start: hour,
          due: -1,
          status: "pending",
          outcome: "failed",
          retries: 0,
          duplicate: false,
        }
      : simulate(e, p, hour, preset),
  )
  if (!started.length && !progress.pending && status === "running") status = "exhausted"
  if (status !== "running")
    for (const a of attempts)
      if (a.status === "pending") {
        a.status = "timeout"
        a.due = hour
        resolved.push(a)
      }
  attempts.push(...started)
  const actual = totals(attempts)
  if (actual.committed + actual.reserved > p.budget || actual.confirmed + actual.pending > p.target)
    throw Error("Campaign limits exceeded")
  return { hour, attempts, started, resolved, status, recommendations }
}
