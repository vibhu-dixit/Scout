import { useState, type FormEvent } from "react"
import { ArrowRight, ArrowLeft, ChevronRight, Search, Network, UserRound, X } from "lucide-react"
import { call, cash, type Catalog, type Directory } from "../lib/api"
import { useQuery } from "../hooks/use-query"
import { Button } from "./ui/button"
import { example, project, type Project } from "../../../packages/shared"

export function Create({ catalog, submit, busy }: { catalog: Catalog; submit: (p: Project) => void; busy: boolean }) {
  const [skills, setSkills] = useState(example.skills)
  const [error, setError] = useState("")
  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const n = (key: string) => Number(form.get(key))
    const data = project.safeParse({
      title: form.get("title"), skills, experience: n("experience"), target: n("target"), hours: n("hours"),
      quality: n("quality"), deadline: n("deadline"), budget: Math.round(n("budget") * 100),
      ceiling: n("ceiling") ? Math.round(n("ceiling") * 100) : undefined, seed: n("seed"),
    })
    if (!data.success) {
      setError(data.error.issues[0].message)
      return
    }
    submit(data.data)
  }
  const fields = [
    ["Minimum experience (years)", "experience", 5, 0, 60], ["Minimum quality (%)", "quality", 80, 0, 100],
    ["Experts required", "target", 40, 1, 2000], ["Hours per expert", "hours", 10, 1, 2000],
    ["Budget (USD)", "budget", 50000, .01, 10000000], ["Deadline (hours)", "deadline", 72, 1, 720],
    ["Hourly ceiling (USD, optional)", "ceiling", undefined, .01, 10000], ["Simulation seed", "seed", 42, 0, 4294967295],
  ] as const
  return <form className="panel form" onSubmit={send}>
    <h2>Project requirements</h2>
    <label>Project title<input required name="title" maxLength={120} defaultValue={example.title} /></label>
    <label>Required expertise
      <select value="" onChange={(e) => setSkills([...skills, e.target.value])}>
        <option disabled value="">Add a skill</option>
        {catalog.skills.filter((s) => !skills.includes(s)).map((s) => <option key={s}>{s}</option>)}
      </select>
    </label>
    <div className="chips">
      {skills.map((s) => <button type="button" key={s} onClick={() => setSkills(skills.filter((v) => v !== s))}>
        {s}<X size={14} />
      </button>)}
    </div>
    <div className="fields">
      {fields.map(([title, key, value, min, max]) => <label key={key}>{title}
        <input type="number" required={key !== "ceiling"} name={key} defaultValue={value} min={min} max={max}
          step={key === "budget" || key === "ceiling" ? .01 : 1} />
      </label>)}
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="row">
      <p>Experts are paid their asking rates.</p>
      <Button disabled={busy}>Estimate feasibility <ArrowRight size={16} /></Button>
    </div>
  </form>
}

export function Experts({ catalog, open }: { catalog: Catalog; open: (id: number) => void }) {
  const [query, setQuery] = useState({ search: "", domain: "", skill: "", experience: 0, quality: 0, page: 0 })
  const [expert, setExpert] = useState<Directory["experts"][number]>()
  const { data, error } = useQuery(() => call("directory", query), JSON.stringify(query))
  const change = (field: string, value: string | number) => setQuery({ ...query, page: 0, [field]: value })
  return <>
    <section className="panel tools filters">
      <div className="search"><Search size={17} />
        <input placeholder="Search experts" aria-label="Search experts" value={query.search} onChange={(e) => change("search", e.target.value)} />
      </div>
      {(["domain", "skill"] as const).map((k) => <select key={k} aria-label={k} value={query[k]} onChange={(e) => change(k, e.target.value)}>
        <option value="">All {k}s</option>
        {catalog[k === "skill" ? "skills" : "domains"].map((s) => <option key={s}>{s}</option>)}
      </select>)}
      <select aria-label="Minimum experience" onChange={(e) => change("experience", +e.target.value)}>
        <option value="0">Any experience</option>{[5, 10, 15].map((v) => <option key={v} value={v}>{v}+ years</option>)}
      </select>
      <select aria-label="Minimum quality" onChange={(e) => change("quality", +e.target.value)}>
        <option value="0">Any quality</option>{[70, 80, 90].map((v) => <option key={v} value={v}>{v}%+ quality</option>)}
      </select>
    </section>
    {error ? <p role="alert">{error}</p> : !data ? <p>Loading experts…</p> : <section className="panel table-panel">
      <div className="table-head row"><h2>{data.total.toLocaleString()} experts</h2><p>Synthetic directory</p></div>
      <div className="scroll"><table>
        <thead><tr><th>Expert</th><th>Domain</th><th>Experience</th><th>Available</th><th>Rate</th><th>Quality</th><th aria-label="Inspect" /></tr></thead>
        <tbody>{data.experts.map((e) => <tr key={e.id} onClick={() => setExpert(e)}>
          <td><button className="name">{e.name}</button><small>#{e.id}</small></td>
          <td>{e.domain}</td><td>{e.experience} years</td><td>{e.hours} h</td>
          <td>{cash(e.rate)}/h</td><td>{e.quality}%</td><td><ChevronRight size={16} /></td>
        </tr>)}</tbody>
      </table></div>
      <div className="row table-head">
        <span>Page {query.page + 1} of {Math.max(1, Math.ceil(data.total / 20))}</span>
        <div className="tools">{[-1, 1].map((n) => <Button key={n} variant="outline"
          aria-label={n === -1 ? "Previous page" : "Next page"}
          disabled={n === -1 ? query.page === 0 : (query.page + 1) * 20 >= data.total}
          onClick={() => setQuery({ ...query, page: query.page + n })}>
          {n === -1 ? <ArrowLeft size={16} /> : <ArrowRight size={16} />}
        </Button>)}</div>
      </div>
    </section>}
    {expert && <dialog ref={(el) => { if (el && !el.open) el.showModal() }} onClose={() => setExpert(undefined)}>
      <div className="row"><h2>{expert.name}</h2><Button variant="ghost" aria-label="Close profile" onClick={() => setExpert(undefined)}><X /></Button></div>
      <p>{expert.domain} · #{expert.id}</p>
      <dl>
        <dt>Experience</dt><dd>{expert.experience} years</dd>
        <dt>Available</dt><dd>{expert.hours} h</dd>
        <dt>Rate</dt><dd>{cash(expert.rate)}/h</dd>
        <dt>Completed projects</dt><dd>{expert.completed}</dd>
        <dt>Quality</dt><dd>{expert.quality}%</dd>
        <dt>Reliability</dt><dd>{expert.reliability}%</dd>
      </dl>
      <h3>Skill proficiency</h3>
      <dl>{Object.entries(expert.skills).map(([s, v]) => <div key={s} className="contents"><dt>{s}</dt><dd>{v}%</dd></div>)}</dl>
      <Button onClick={() => open(expert.id)}><Network size={16} />Explore connections</Button>
    </dialog>}
  </>
}

export function Explorer({ id }: { id: string }) {
  const [mode, setMode] = useState<"best" | "bfs">("best")
  const [root, setRoot] = useState<number | undefined>(() => Number(sessionStorage.getItem("root")) || undefined)
  const [path, setPath] = useState<number[]>([])
  const { data, error } = useQuery(() => call("graph", { id, root, mode }), id + root + mode)
  if (error) return <p role="alert">{error}</p>
  if (!data) return <p>Exploring network…</p>
  const names = new Map(data.paths.map((n) => [n.id, n.name]))
  const eligible = new Set(data.ranked.map((e) => e.id))
  const selected = path.length ? path : data.paths.find((n) => n.path.length > 1 && eligible.has(n.id))?.path ?? data.paths.at(-1)?.path ?? []
  const focus = selected.at(-1)
  const children = data.paths.filter((n) => n.path.at(-2) === focus)
  return <>
    <div className="row">
      <div className="tools">
        <select aria-label="Traversal" value={mode} onChange={(e) => { setMode(e.target.value as "best" | "bfs"); setPath([]) }}>
          <option value="best">Best-first</option><option value="bfs">Breadth-first</option>
        </select>
        <Button variant="outline" onClick={() => { sessionStorage.removeItem("root"); setRoot(undefined); setPath([]) }}>Project roots</Button>
      </div>
      <p>{data.found} referrals / {data.expanded} expansions · {mode === "best" ? "BFS" : "Best-first"} {data.comparison.found} / {data.comparison.expanded}</p>
    </div>
    <section className="panel">
      <h3>Referral path</h3>
      <div className="path">{selected.map((key, i) => <div key={key}>
        <button onClick={() => setPath(selected.slice(0, i + 1))}><UserRound size={16} />{names.get(key)} · #{key}</button>
        {i < selected.length - 1 && <ArrowRight size={16} />}
      </div>)}</div>
      <div className="chips">{children.map((n) => <button key={n.id} onClick={() => setPath(n.path)}>{n.name} · #{n.id}</button>)}</div>
      {!selected.length && <p>No matching pool members to start a search.</p>}
    </section>
    <section className="panel table-panel">
      <div className="row table-head"><h2>Eligible experts · {data.ranked.length}</h2><p>Weighted score contributions in points</p></div>
      <div className="scroll"><table>
        <thead><tr><th>Expert</th><th>Channel</th><th>Skill</th><th>Quality</th><th>Reliability</th><th>Availability</th><th>Score</th></tr></thead>
        <tbody>{data.ranked.map((e) => <tr key={e.id}>
          <td><button className="name" onClick={() => {
            const node = data.paths.find((n) => n.id === e.id)
            if (node) setPath(node.path)
            else { setRoot(e.id); setPath([]) }
            window.scrollTo(0, 0)
          }}>{e.name} · #{e.id}</button></td>
          <td className="capitalize">{e.channel}</td>
          {Object.entries(e.contributions).map(([k, v]) => <td key={k}>{(v * 100).toFixed(1)}</td>)}
          <td><b>{(e.score * 100).toFixed(1)}</b></td>
        </tr>)}</tbody>
      </table></div>
    </section>
  </>
}
