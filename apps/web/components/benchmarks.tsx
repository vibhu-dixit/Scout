import { useState, type FormEvent } from "react"
import { call } from "../lib/api"
import type { Output } from "../../../packages/api/procedures"
import { useQuery } from "../hooks/use-query"
import { Button } from "./ui/button"

type Result = NonNullable<Output<"benchmarks">["job"]>["result"]
const colors = ["#087769", "#4476be", "#b66b21", "#8566af"]
const fmt = (n: number) => n.toFixed(2)
function interval(value: { mean: number; ci: number } | null, unit = "") {
  return value ? unit + fmt(value.mean) + " ± " + fmt(value.ci) : "—"
}

function Comparison({ result }: { result: NonNullable<Result> }) {
  const [index, select] = useState(0)
  const [step, move] = useState(19)
  const row = result.results[index]
  const peak = Math.max(1, ...result.results.map(r => r.reward.mean))
  const point = row.curve[step]
  const end = row.curve[19]
  const budget = result.options.budget
  return <>
    <section className="panel table-panel">
      <div className="table-head">
        <h2>Simulated high-quality responses</h2>
        <p>Mean ± 95% confidence interval · Oracle {interval(result.oracle)} · {result.options.runs} runs</p>
        {result.shift && <p>{result.shift.channel} costs triple at 50% of the budget. Adaptation requires five consecutive {result.shift.best} responses.</p>}
      </div>
      <div className="scroll"><table>
        <thead><tr><th>Strategy</th><th>Reward</th><th>Cost per success</th><th>Budget used</th><th>Regret</th>
          {result.shift && <><th>Before</th><th>After</th><th>Adapted</th><th>Pulls to adapt</th></>}
          <th>Violations</th></tr></thead>
        <tbody>{result.results.map(r => <tr key={r.policy}>
          <td className="name">{r.policy}</td>
          <td>{interval(r.reward)}<div className="bar"><span style={{ width: r.reward.mean / peak * 100 + "%" }} /></div></td>
          <td>{interval(r.cost, "$")}{r.zeroReward > 0 && <small>{r.zeroReward} zero-reward runs excluded</small>}</td>
          <td>{interval(r.utilization)}%</td><td>{interval(r.regret)}</td>
          {result.shift && <><td>{interval(r.before)}</td><td>{interval(r.after)}</td>
            <td>{r.adapted}/{result.options.runs}</td><td>{interval(r.speed)}</td></>}
          <td>{r.violations}</td>
        </tr>)}</tbody>
      </table></div>
    </section>
    <section className="panel space-y-4">
      <div className="row"><h2>Cumulative reward over simulated time</h2>
        <select aria-label="Strategy" value={index} onChange={e => select(Number(e.target.value))}>
          {result.results.map((r, i) => <option value={i} key={r.policy}>{r.policy}</option>)}
        </select>
      </div>
      <div className="relative h-44 border-b border-l border-slate-200" role="img" aria-label="Mean cumulative high-quality responses by elapsed task time">
        {row.curve.map((p, i) => <div key={i} className="absolute bottom-0 w-2 rounded-t" style={{
          left: p.minutes / end.minutes * 96 + "%", height: p.reward / Math.max(1, end.reward) * 100 + "%",
          background: i === step ? "#087769" : "#a5d5c9",
        }} title={fmt(p.minutes) + " min · " + fmt(p.reward) + " high-quality responses"} />)}
      </div>
      <div className="row"><p>0 min</p><p>{fmt(end.minutes)} min · {fmt(end.reward)} responses</p></div>
      <label>Budget checkpoint {(step + 1) * 5}% · {fmt(point.minutes)} min · {fmt(point.reward)} responses
        <input type="range" min={0} max={19} value={step} onChange={e => move(Number(e.target.value))} />
      </label>
      <h3>Mean cumulative spend by channel</h3>
      <div className="flex h-4 overflow-hidden rounded bg-slate-100">
        {point.dollars.map((n, i) => <span key={i} style={{ background: colors[i], width: n / budget * 100 + "%" }} />)}
      </div>
      <div className="row">{result.arms.map((arm, i) => <span key={arm.name}>
        <i className="mr-2 inline-block size-3 rounded-sm" style={{ background: colors[i] }} />
        {arm.name} · ${fmt(point.dollars[i])}
      </span>)}</div>
    </section>
  </>
}

export function Benchmarks() {
  const [id, setId] = useState("")
  const [mode, setMode] = useState<"empirical" | "synthetic">("empirical")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const { data, error: loadError } = useQuery(() => call("benchmarks", { id: id || undefined }), id, true)
  const job = data?.job
  async function start(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setError("")
    setBusy(true)
    try {
      const result = await call("startBenchmark", {
        mode, scenario: form.get("scenario") as "cold" | "warm" | "shift",
        budget: Number(form.get("budget")), seed: Number(form.get("seed")), runs: Number(form.get("runs")),
      })
      setId(result.id)
    } catch (err) {
      setError(String(err))
    } finally {
      setBusy(false)
    }
  }
  return <div className="space-y-5">
    <form className="panel space-y-4" onSubmit={start}>
      <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <label>Mode<select value={mode} onChange={e => setMode(e.target.value as typeof mode)}>
          <option value="empirical">Empirical</option><option value="synthetic">Synthetic</option>
        </select></label>
        <label>Scenario<select name="scenario"><option value="cold">Cold start</option>
          <option value="warm">Warm start</option><option value="shift">Midpoint cost shift</option>
        </select></label>
        <label>Budget ($)<input name="budget" type="number" min={50} max={500} required defaultValue={100} /></label>
        <label>Seed<input name="seed" type="number" min={0} max={4294967295} required defaultValue={2023} /></label>
        <label>Runs<input name="runs" type="number" min={2} max={1000} required defaultValue={1000} /></label>
      </div>
      <div className="row"><p>Simulated survey outcomes · {mode === "empirical" ? "Held-out Douglas et al. responses" : "Scout channel probabilities"}</p>
        <Button disabled={busy || !data || (mode === "empirical" && !data.history.length)}>Run benchmark</Button>
      </div>
    </form>
    {(error || loadError) && <p role="alert">{error || loadError}</p>}
    {mode === "empirical" && data && <section className="panel table-panel">
      <div className="table-head"><h2>Observed paid responses · Douglas et al. (2023)</h2></div>
      {data.history.length ? <div className="scroll"><table>
        <thead><tr><th>Platform</th><th>Completed</th><th>High quality</th><th>Quality rate</th><th>Cost per completion</th><th>Median duration</th></tr></thead>
        <tbody>{data.history.map(p => <tr key={p.platform}><td>{p.platform}</td><td>{p.count}</td><td>{p.high}</td>
          <td>{fmt(p.high / p.count * 100)}%</td><td>${fmt(p.cents / 100)}</td><td>{p.median} s</td></tr>)}</tbody>
      </table></div> : <p className="note">Import the study with bun run benchmark:ingest to enable empirical mode.</p>}
    </section>}
    {job && <div className="row"><h2>Saved benchmarks</h2>
      <select aria-label="Saved benchmark" value={job.id} onChange={e => setId(e.target.value)}>
        {data!.jobs.map(({ id, config: c }) => <option value={id} key={id}>
          {c.mode} · {c.scenario} · ${c.budget} · seed {c.seed} · {c.runs} runs · {id.slice(0, 8)}
        </option>)}
      </select>
    </div>}
    {job?.error ? <p role="alert">{job.error}</p> : job?.result ? <Comparison result={job.result} key={job.id} />
      : job && <p role="status">Waiting for benchmark results…</p>}
  </div>
}
