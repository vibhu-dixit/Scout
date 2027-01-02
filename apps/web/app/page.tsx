"use client"
import { useState, useEffect, type FormEvent } from "react"
import { LayoutDashboard, Users, Network, ChartNoAxesCombined, RadioTower, Plus, ChevronRight, LogOut, Menu, X, Compass, ChevronDown } from "lucide-react"
import { call } from "../lib/api"
import { useQuery } from "../hooks/use-query"
import { Button } from "../components/ui/button"
import { Dashboard, Report, Monitor } from "../components/projects"
import { Create, Experts, Explorer } from "../components/directory"
import { Benchmarks } from "../components/benchmarks"

const pages = [
  ["Dashboard", LayoutDashboard], ["Expert directory", Users], ["Network explorer", Network],
  ["Feasibility report", ChartNoAxesCombined], ["Campaign monitor", RadioTower], ["Create project", Plus],
  ["Benchmarks", ChartNoAxesCombined],
] as const

function Logo() {
  return <div className="logo"><span><Compass size={24} strokeWidth={2.4} /></span>Scout</div>
}

function Login({ signedIn }: { signedIn: () => void }) {
  const [error, setError] = useState("")
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const secret = new FormData(e.currentTarget).get("secret")
    try {
      const res = await fetch("/api/login", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ secret }),
      })
      if (!res.ok) throw Error((await res.json()).error.message)
      signedIn()
    } catch (e) {
      setError(String(e))
    }
  }
  return <div className="login">
    <form className="panel space-y-6" onSubmit={login}>
      <Logo />
      <h1>Operator sign in</h1>
      <label>Operator secret<input name="secret" type="password" autoComplete="current-password" required autoFocus /></label>
      {error && <p role="alert">{error}</p>}
      <Button className="w-full">Sign in</Button>
    </form>
  </div>
}

export default function Home() {
  const [loggedOut, setLoggedOut] = useState(false)
  const [menu, setMenu] = useState(false)
  const [page, setPage] = useState(0)
  const [id, setId] = useState("")
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const logout = () => setLoggedOut(true)
    const restore = () => {
      const [p, i] = location.hash.slice(1).split("/")
      const index = Number(p)
      setPage(Number.isInteger(index) && index >= 0 && index < pages.length ? index : 0)
      setId(i ?? "")
    }
    restore()
    window.addEventListener("signedout", logout)
    window.addEventListener("hashchange", restore)
    return () => {
      window.removeEventListener("signedout", logout)
      window.removeEventListener("hashchange", restore)
    }
  }, [])

  const rows = useQuery(() => call("projects", {}), String(revision), !loggedOut)
  const catalog = useQuery(() => call("catalog", {}), String(revision))
  const projects = rows.data ?? []
  const current = projects.find((p) => p.id === id) ?? projects[0]
  const active = !!current && ["running", "assessing"].includes(current.status)
  const detail = useQuery(
    () => current ? call("detail", { id: current.id }) : Promise.resolve(undefined),
    [current?.id, revision].join("/"), active,
  )

  function go(next: number, key = current?.id ?? "") {
    setMenu(false)
    setError("")
    setPage(next)
    setId(key)
    location.hash = next + "/" + key
    window.scrollTo(0, 0)
  }

  async function act(fn: () => Promise<void>) {
    setBusy(true)
    setError("")
    try {
      await fn()
      setRevision((r) => r + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed")
    } finally {
      setBusy(false)
    }
  }

  if (loggedOut) return <Login signedIn={() => { setLoggedOut(false); setRevision((x) => x + 1) }} />
  const projectPage = page >= 2 && page <= 4
  return <div className="shell">
    {menu && <button className="scrim" onClick={() => setMenu(false)} aria-label="Close navigation" />}
    <aside className={menu ? "open" : ""}>
      <div className="flex items-center justify-between">
        <Logo />
        <button className="mobile" aria-label="Close menu" onClick={() => setMenu(false)}><X /></button>
      </div>
      <nav aria-label="Navigation">
        <small>Workspace</small>
        {pages.slice(0, 3).map(([title, Icon], i) =>
          <button key={title} aria-current={page === i ? "page" : undefined} onClick={() => go(i)}><Icon />{title}</button>)}
        <button aria-current={page === 6 ? "page" : undefined} onClick={() => go(6)}><ChartNoAxesCombined />Benchmarks</button>
        <small>Recruitment</small>
        {pages.slice(3, 5).map(([title, Icon], i) =>
          <button key={title} aria-current={page === i + 3 ? "page" : undefined} onClick={() => go(i + 3)}><Icon />{title}</button>)}
      </nav>
      <div className="operator">
        <span className="avatar">OP</span><div><b>Operator</b><p>Local workspace</p></div>
        <button aria-label="Sign out" onClick={async () => {
          await fetch("/api/logout", { method: "POST" })
          setLoggedOut(true)
        }}><LogOut size={17} /></button>
      </div>
    </aside>
    <div className="content">
      <header>
        <button aria-label="Open menu" className="mobile" onClick={() => setMenu(true)}><Menu /></button>
        <span className="crumb">Workspace</span><ChevronRight size={14} className="crumb" />
        <b>{pages[page][0]}</b><span className="mode"><i />Simulation mode</span>
      </header>
      <main>
        <div className="heading">
          <h1>{pages[page][0]}</h1>
          {page === 0 && <Button onClick={() => go(5)}><Plus size={18} />New project</Button>}
          {projectPage && current && <div className="select">
            <select aria-label="Current project" value={current.id} onChange={(e) => go(page, e.target.value)}>
              {projects.map((r) => <option key={r.id} value={r.id}>{r.requirements.title}</option>)}
            </select>
            <ChevronDown size={16} />
          </div>}
        </div>
        {(error || rows.error || catalog.error || detail.error) &&
          <p role="alert">{error || rows.error || catalog.error || detail.error}</p>}
        {!rows.data || !catalog.data ? <p role="status">Loading workspace…</p>
          : page === 6 ? <Benchmarks />
          : page === 5 ? <Create catalog={catalog.data} busy={busy} submit={(p) => act(async () => {
            const result = await call("create", p)
            go(3, result.id)
          })} />
          : page === 1 ? <Experts catalog={catalog.data} open={(root) => {
            sessionStorage.setItem("root", String(root))
            go(2)
          }} />
          : !current ? <section className="panel empty">
            <Compass size={36} /><h2>Start your first recruitment project</h2>
            <p>Set your expertise, budget and deadline to generate a synthetic forecast.</p>
            <Button onClick={() => go(5)}>Create project</Button>
          </section>
          : page === 0 ? <Dashboard rows={projects} current={current} detail={detail.data} go={go} />
          : page === 2 ? <Explorer id={current.id} key={current.id} />
          : !detail.data ? <p role="status">Loading project…</p>
          : page === 3 ? <Report detail={detail.data} busy={busy} launch={(preset) => act(async () => {
            await call("approve", { id: current.id, preset })
            go(4)
          })} go={() => go(4)} />
          : <Monitor detail={detail.data} busy={busy} act={(name) => act(async () => {
            await call(name, { id: current.id })
          })} />}
      </main>
    </div>
  </div>
}
