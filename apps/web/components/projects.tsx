import { useState } from "react"
import { ArrowUpRight, ArrowRight, ChevronRight, Users, Clock3, Wallet, ChartNoAxesCombined, Search, Radio, Activity, CircleCheck, TriangleAlert } from "lucide-react"
import { cash, hours, pct, type Row, type Detail } from "../lib/api"
import { presets, type Preset } from "../../../packages/shared"
import { Button } from "./ui/button"

const names = { pool: "Expert pool", referral: "Referrals", outbound: "Outbound" }
function Status({ value }: { value: string }) {
  return <span className={"status " + value}><i />{value.replaceAll("_", " ")}</span>
}
function Bar({ value }: { value: number }) {
  return <div className="bar"><span style={{ width: Math.min(100, value * 100) + "%" }} /></div>
}
function Metric({ label, value, icon: Icon }: { label: string; value: string; icon: typeof Users }) {
  return <div className="metric"><span><Icon size={17} />{label}</span><strong>{value}</strong></div>
}
function Distribution({ detail }: { detail: Detail }) {
  const snapshots = detail.history.filter((s) => s.scenario === "adaptive" || s.scenario === "base")
  const result = snapshots.at(-1)?.report
  const target = detail.requirements.target
  if (!result) return <p role="status">Running feasibility assessment…</p>
  const bins = Math.min(24, target + 1)
  const low = Math.max(0, Math.min(...Object.keys(result.histogram).map(Number)) - 1)
  const step = Math.max(1, Math.ceil((target - low + 1) / bins))
  const values = Array.from({ length: Math.ceil((target - low + 1) / step) }, (_, i) => ({
    from: low + i * step, to: Math.min(target, low + (i + 1) * step - 1), n: 0,
  }))
  for (const [count, n] of Object.entries(result.histogram)) values[Math.floor((Number(count) - low) / step)].n += n
  const peak = Math.max(...values.map((v) => v.n))
  return <>
    <div className="chart-title">
      <div><strong>{pct(result.probability)}</strong><span>Fulfillment probability</span></div>
      <span>{result.trials.toLocaleString()} simulations</span>
    </div>
    <div className="histogram" role="img" aria-label={values.map((v) => v.from + " to " + v.to + " experts, " + v.n + " trials").join(". ")}>
      {values.map((v, i) => <div key={v.from} className={v.to === target ? "target" : ""}
        title={v.from + (v.to !== v.from ? "–" + v.to : "") + " experts · " + v.n + " simulations"}>
        <span style={{ height: Math.max(v.n ? 2 : 0, v.n / peak * 100) + "%" }} />
        {(i === 0 || i === values.length - 1 || i % Math.ceil(values.length / 7) === 0) && <small>{v.to}</small>}
      </div>)}
    </div>
    <div className="caption">Confirmed experts <span><i />Target · {target}</span></div>
  </>
}

export function Dashboard({ rows, current, detail, go }: {
  rows: Row[]; current: Row; detail?: Detail; go: (page: number, id?: string) => void
}) {
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState("All")
  const visible = rows.filter((r) => r.requirements.title.toLowerCase().includes(search.toLowerCase()) &&
    (filter === "All" || r.status === filter))
  const p = current.requirements
  const report = detail?.history.filter((s) => ["base", "adaptive"].includes(s.scenario)).at(-1)?.report
  return <>
    <div className="section-label">
      <div><span className="eyebrow">Project overview</span><h2>{p.title}</h2></div>
      <Status value={current.status} />
    </div>
    <div className="two">
      <section className="panel forecast">
        <div className="row"><h3>Feasibility forecast</h3>
          <button className="link" onClick={() => go(3)}>View report <ArrowUpRight size={15} /></button>
        </div>
        {detail ? <Distribution detail={detail} /> : <p>Loading forecast…</p>}
      </section>
      <section className="panel summary">
        <div className="row"><h3>Recruitment progress</h3>
          <button aria-label="Campaign monitor" className="link" onClick={() => go(4)}><ArrowUpRight size={17} /></button>
        </div>
        <div className="progress">
          <div className="row"><span><Users />Confirmed experts</span><b>{current.confirmed} <em>/ {p.target}</em></b></div>
          <Bar value={current.confirmed / p.target} />
        </div>
        <div className="progress">
          <div className="row"><span><Wallet />Budget used</span><b>{cash(current.spent)} <em>/ {cash(p.budget)}</em></b></div>
          <Bar value={current.spent / p.budget} />
        </div>
        <div className="progress">
          <div className="row"><span><Clock3 />Time elapsed</span><b>{current.hour} h <em>/ {p.deadline} h</em></b></div>
          <Bar value={current.hour / p.deadline} />
        </div>
        <div className="summary-foot">
          <div><span>Projected cost</span><b>{report ? cash(report.cost) : "—"}</b></div>
          <div><span>Expected completion</span><b>{report ? hours(report.completion) : "—"}</b></div>
        </div>
      </section>
    </div>
    <section className="panel table-panel">
      <div className="row table-head">
        <h2>Projects <span>{rows.length}</span></h2>
        <div className="tools">
          <div className="search"><Search size={16} />
            <input aria-label="Search projects" placeholder="Search projects" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select aria-label="Filter projects" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="All">All statuses</option>
            {Array.from(new Set(rows.map((r) => r.status))).map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
      </div>
      <div className="scroll"><table>
        <thead><tr><th>Project name</th><th>Status</th><th>Feasibility</th><th>Confirmed</th><th>Budget used</th><th>Deadline</th><th aria-label="Open" /></tr></thead>
        <tbody>{visible.map((r) => <tr key={r.id} className={r.id === current.id ? "selected" : ""} onClick={() => go(0, r.id)}>
          <td><button className="name">{r.requirements.title}</button><small>{r.requirements.skills.join(", ")}</small></td>
          <td><Status value={r.status} /></td><td><b className="green">{pct(r.probability)}</b></td>
          <td>{r.confirmed} / {r.requirements.target}</td><td>{cash(r.spent)} <em>/ {cash(r.requirements.budget)}</em></td>
          <td>{r.requirements.deadline} h</td><td><ChevronRight size={16} /></td>
        </tr>)}</tbody>
      </table></div>
      {!visible.length && <p className="empty">No matching projects</p>}
    </section>
  </>
}

export function Report({ detail: d, launch, busy, go }: {
  detail: Detail; launch: (p: Preset) => void; busy: boolean; go: () => void
}) {
  const [preset, setPreset] = useState<Preset>("Normal")
  const p = d.requirements
  const active = d.history.filter((s) => ["base", "adaptive"].includes(s.scenario))
  const r = active.at(-1)?.report
  if (d.status === "assessment_failed") return <p role="alert">Assessment failed. Check the worker logs and create a new project to retry.</p>
  if (!r) return <section className="panel"><p role="status">Estimating feasibility across 10,000 scenarios…</p></section>
  return <>
    <div className="row">
      <p>{p.skills.join(", ")} · {p.target} experts · {p.hours} h each · {cash(p.budget)} · {p.deadline} h</p>
      <Status value={d.status} />
    </div>
    <div className="two">
      <section className="panel"><h3>Forecast distribution</h3><Distribution detail={d} /></section>
      <section className="panel"><h3>Risk and demand</h3>
        <dl>
          <dt>Budget overrun risk</dt><dd>{pct(r.over)}</dd>
          <dt>Deadline risk</dt><dd>{pct(r.late)}</dd>
          <dt>Supply exhaustion</dt><dd>{pct(r.short)}</dd>
          <dt>Required spending</dt><dd>{r.requiredCost === null ? "—" : cash(r.requiredCost)}</dd>
          <dt>Required time</dt><dd>{hours(r.requiredTime)}</dd>
        </dl>
        <p className="note">Demand estimates use successful trials with budget and deadline limits relaxed. Risks may overlap.</p>
      </section>
    </div>
    <div className="metrics panel">
      <Metric icon={Users} label="Expected experts" value={r.confirmed.toFixed(1) + " / " + p.target} />
      <Metric icon={Wallet} label="Capped spend" value={cash(r.cost)} />
      <Metric icon={Clock3} label="Time if fulfilled" value={hours(r.completion)} />
      <Metric icon={ChartNoAxesCombined} label="Forecast hour" value={String(active.at(-1)?.hour)} />
    </div>
    <section className="panel table-panel">
      <div className="row table-head"><h2>Initial scenarios</h2><p>Seed {p.seed}</p></div>
      <div className="scroll"><table>
        <thead><tr><th>Scenario</th><th>Target</th><th>Budget</th><th>Deadline</th><th>Probability</th><th>Expected spend</th></tr></thead>
        <tbody>{d.history.filter((s) => s.scenario !== "adaptive").map((s) => <tr key={s.scenario}>
          <td className="capitalize">{s.scenario === "base" ? "Original" : s.scenario}</td>
          <td>{s.inputs.target}</td><td>{cash(s.inputs.budget)}</td><td>{s.inputs.deadline} h</td>
          <td>{pct(s.report.probability)}</td><td>{cash(s.report.cost)}</td>
        </tr>)}</tbody>
      </table></div>
    </section>
    <div className="row">
      <p>Synthetic probabilities for simulation only.</p>
      {d.status === "ready" ? <div className="tools">
        <select aria-label="Simulation preset" value={preset} onChange={(e) => setPreset(e.target.value as Preset)}>
          {presets.map((s) => <option key={s}>{s}</option>)}
        </select>
        <Button disabled={busy} onClick={() => launch(preset)}>Approve &amp; launch <ArrowRight size={16} /></Button>
      </div> : <Button onClick={go}>Campaign monitor <ArrowRight size={16} /></Button>}
    </div>
  </>
}

export function Monitor({ detail: d, act, busy }: {
  detail: Detail; act: (name: "cancel" | "resume") => void; busy: boolean
}) {
  const c = d.campaign
  if (!c) return <section className="panel"><p>Approve this project from the feasibility report to start recruitment.</p></section>
  const p = d.requirements
  const history = d.history.filter((s) => ["base", "adaptive"].includes(s.scenario))
  const failure = d.jobs.filter((a) => a.status === "failed").length
  return <>
    <div className="row">
      <div className="tools"><Status value={d.status} /><span>{c.preset} · Hour {c.hour} of {p.deadline}</span></div>
      {["running", "paused"].includes(d.status) && <div className="tools">
        <Button variant="outline" disabled={busy} onClick={() => act("resume")}>Resume</Button>
        <Button variant="danger" disabled={busy} onClick={() => act("cancel")}>Cancel campaign</Button>
      </div>}
    </div>
    {c.error && <p role="alert">{c.error}</p>}
    <div className="metrics panel">
      <Metric label="Confirmed" icon={CircleCheck} value={d.progress.confirmed + " / " + p.target} />
      <Metric label="Pending" icon={Radio} value={String(d.progress.pending)} />
      <Metric label="Committed" icon={Wallet} value={cash(d.progress.committed)} />
      <Metric label="Reserved" icon={Clock3} value={cash(d.progress.reserved)} />
    </div>
    <div className="two">
      <section className="panel">
        <h3>Feasibility history</h3>
        <div className="history" role="img" aria-label={history.map((s) => "Hour " + s.hour + " · " + pct(s.report.probability)).join(", ")}>
          {history.map((s) => <div key={s.hour} title={"Hour " + s.hour + " · " + pct(s.report.probability)}
            style={{ height: Math.max(2, s.report.probability * 100) + "%" }} />)}
        </div>
        <div className="row">
          <span>Initial {pct(history[0]?.report.probability ?? null)}</span>
          <b>Latest {pct(history.at(-1)?.report.probability ?? null)}</b>
        </div>
      </section>
      <section className="panel">
        <h3>Recruitment funnel</h3>
        <dl><dt>Outreach jobs</dt><dd>{d.jobs.length}</dd>
          {["pending", "confirmed", "declined", "screening", "timeout", "withdrawn", "cancelled"].map((s) =>
            <div key={s} className="contents"><dt className="capitalize">{s}</dt><dd>{d.jobs.filter((a) => a.status === s).length}</dd></div>)}
        </dl>
      </section>
    </div>
    <section className="panel table-panel">
      <div className="table-head row"><h2>Channel performance</h2><span><Activity size={16} /> Thompson sampling</span></div>
      <div className="scroll"><table>
        <thead><tr><th>Channel</th><th>Attempts</th><th>Confirmed</th><th>Estimated conversion</th><th>Spend</th><th>Latest allocation</th></tr></thead>
        <tbody>{d.channels.map((s) => <tr key={s.channel}>
          <td>{names[s.channel]}</td><td>{s.attempts}</td><td>{s.alpha - 1}</td>
          <td>{pct(s.alpha / (s.alpha + s.beta))}</td><td>{cash(s.spend)}</td>
          <td>{c.recommendations.find((r) => r.channel === s.channel)?.allocated ?? 0}</td>
        </tr>)}</tbody>
      </table></div>
      {c.recommendations.length > 0 && <p className="note">
        Allocation weighs conversion and time remaining against cost. {c.recommendations.map((r) =>
          names[r.channel] + " · " + r.available + " available, " + cash(r.cost) + " next, " + pct(r.onTime) + " on time").join(" / ")}
      </p>}
    </section>
    <section className="panel table-panel">
      <div className="row table-head"><h2>Recent activity</h2>
        <span><TriangleAlert size={16} />{failure} failed · {d.jobs.reduce((n, a) => n + a.retries, 0)} retries</span>
      </div>
      <table>
        <thead><tr><th>Hour</th><th>Expert</th><th>Event</th></tr></thead>
        <tbody>{d.events.map((e, i) => <tr key={i}><td>{e.hour}</td><td>#{e.expert_id}</td><td className="capitalize">{e.kind}</td></tr>)}</tbody>
      </table>
    </section>
  </>
}
