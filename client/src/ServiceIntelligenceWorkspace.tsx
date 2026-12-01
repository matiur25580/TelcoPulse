import { useEffect, useState, type FormEvent } from "react";
type Asset = { _id: string; assetTag: string; name: string };
type Incident = { _id: string; incidentNumber: string; title: string; severity: string; status: string };
type Problem = { _id: string; problemNumber: string; title: string; status: string; rootCauseCategory: string; rootCauseSummary: string; correctiveActions: string[]; incidentIds: Array<string | { incidentNumber: string }> };
type Impact = { _id: string; serviceName: string; region: string; affectedSubscribers: number; impactStartedAt: string; restoredAt?: string; downtimeMinutes?: number; subscriberMinutes?: number; status: string; incidentId: string | { incidentNumber: string } };
type Summary = { incidents: number; activeIncidents: number; affectedSubscribers: number; downtimeMinutes: number; subscriberMinutes: number };
const API = `${import.meta.env.VITE_API_URL ?? "http://localhost:4000"}/api/v1`;
async function call<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API}${path}`, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...init.headers } });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message ?? body.error?.code ?? "Request failed");
  return body as T;
}
export function ServiceIntelligenceWorkspace({ token, assets, incidents }: { token: string; assets: Asset[]; incidents: Incident[] }) {
  const [problems, setProblems] = useState<Problem[]>([]);
  const [impacts, setImpacts] = useState<Impact[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState({ title: "", incidentIds: [] as string[], assetIds: [] as string[], rootCauseCategory: "unknown", rootCauseSummary: "", correctiveActions: "", preventiveActions: "", workaround: "" });
  const [impact, setImpact] = useState({ incidentId: "", serviceName: "", region: "", affectedSubscribers: "0", impactStartedAt: "", assetIds: [] as string[], notes: "" });
  async function refresh() {
    try {
      const [problemList, impactList, analytics] = await Promise.all([
        call<{ items: Problem[] }>("/problems?pageSize=30", token),
        call<{ items: Impact[] }>("/service-impacts?pageSize=30", token),
        call<{ summary: Summary; items: Impact[] }>("/service-impacts/summary", token)
      ]);
      setProblems(problemList.items);
      setImpacts(impactList.items);
      setSummary(analytics.summary);
      setError("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to load service intelligence"); }
  }
  useEffect(() => { void refresh(); }, [token]);
  async function createProblem(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      await call("/problems", token, { method: "POST", body: JSON.stringify({
        ...problem,
        correctiveActions: problem.correctiveActions.split("\n").map(x => x.trim()).filter(Boolean),
        preventiveActions: problem.preventiveActions.split("\n").map(x => x.trim()).filter(Boolean)
      }) });
      setProblem({ title: "", incidentIds: [], assetIds: [], rootCauseCategory: "unknown", rootCauseSummary: "", correctiveActions: "", preventiveActions: "", workaround: "" });
      await refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to create problem record"); }
    finally { setBusy(false); }
  }
  async function createImpact(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      await call("/service-impacts", token, { method: "POST", body: JSON.stringify({ ...impact, affectedSubscribers: Number(impact.affectedSubscribers), impactStartedAt: new Date(impact.impactStartedAt).toISOString() }) });
      setImpact({ incidentId: "", serviceName: "", region: "", affectedSubscribers: "0", impactStartedAt: "", assetIds: [], notes: "" });
      await refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to record service impact"); }
    finally { setBusy(false); }
  }
  async function updateProblem(id: string, status: string) {
    setBusy(true); setError("");
    try { await call(`/problems/${id}`, token, { method: "PATCH", body: JSON.stringify({ status }) }); await refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to update problem"); }
    finally { setBusy(false); }
  }
  async function restoreImpact(id: string) {
    setBusy(true); setError("");
    try { await call(`/service-impacts/${id}/restore`, token, { method: "PATCH", body: JSON.stringify({}) }); await refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to restore service impact"); }
    finally { setBusy(false); }
  }
  return <section className="panel recent-work-orders" style={{ marginTop: 24 }}>
    <div className="panel-heading"><div><p className="eyebrow">SERVICE ASSURANCE · M7/M8</p><h2>Problem & customer impact intelligence</h2></div><span>{problems.length} problems · {impacts.length} impact records</span></div>
    {error && <p className="error banner">{error}</p>}
    <div className="metric-grid">
      <article className="metric"><span>RECORDED IMPACTS</span><strong>{summary?.incidents ?? "—"}</strong><small>Manually documented incident impact windows</small></article>
      <article className="metric"><span>ACTIVE OUTAGES</span><strong>{summary?.activeIncidents ?? "—"}</strong><small>Awaiting restoration entry</small></article>
      <article className="metric"><span>AFFECTED SUBSCRIBERS</span><strong>{summary?.affectedSubscribers.toLocaleString() ?? "—"}</strong><small>Sum across impact records, not unique customers</small></article>
      <article className="metric"><span>SUBSCRIBER-MINUTES</span><strong>{summary?.subscriberMinutes.toLocaleString() ?? "—"}</strong><small>Recorded subscriber count × downtime</small></article>
    </div>
    <div className="form-grid">
      <form className="form-panel panel" onSubmit={createProblem}>
        <p className="eyebrow">M7 · ROOT CAUSE & PROBLEM MANAGEMENT</p><h2>Create a problem record</h2>
        <label>Problem title<input required minLength={4} value={problem.title} onChange={e => setProblem({ ...problem, title: e.target.value })} placeholder="Recurring metro fiber degradation" /></label>
        <label>Linked incidents<select multiple required value={problem.incidentIds} onChange={e => setProblem({ ...problem, incidentIds: Array.from(e.target.selectedOptions, o => o.value) })}>{incidents.map(i => <option key={i._id} value={i._id}>{i.incidentNumber} · {i.title}</option>)}</select></label>
        <label>Related assets<select multiple value={problem.assetIds} onChange={e => setProblem({ ...problem, assetIds: Array.from(e.target.selectedOptions, o => o.value) })}>{assets.map(a => <option key={a._id} value={a._id}>{a.assetTag} · {a.name}</option>)}</select></label>
        <label>Root-cause category<select value={problem.rootCauseCategory} onChange={e => setProblem({ ...problem, rootCauseCategory: e.target.value })}>{["configuration","hardware","software","capacity","power","fiber","third_party","environmental","unknown"].map(x => <option key={x} value={x}>{x.replace("_"," ")}</option>)}</select></label>
        <label>Root-cause summary<textarea value={problem.rootCauseSummary} onChange={e => setProblem({ ...problem, rootCauseSummary: e.target.value })} placeholder="What evidence supports the suspected cause?" /></label>
        <label>Workaround<textarea value={problem.workaround} onChange={e => setProblem({ ...problem, workaround: e.target.value })} /></label>
        <label>Corrective actions (one per line)<textarea value={problem.correctiveActions} onChange={e => setProblem({ ...problem, correctiveActions: e.target.value })} /></label>
        <label>Preventive actions (one per line)<textarea value={problem.preventiveActions} onChange={e => setProblem({ ...problem, preventiveActions: e.target.value })} /></label>
        <button disabled={busy || incidents.length === 0}>Create problem record</button>
      </form>
      <form className="form-panel panel" onSubmit={createImpact}>
        <p className="eyebrow">M8 · SERVICE QUALITY & CUSTOMER IMPACT</p><h2>Record a service impact</h2>
        <label>Related incident<select required value={impact.incidentId} onChange={e => setImpact({ ...impact, incidentId: e.target.value })}><option value="">Choose incident</option>{incidents.map(i => <option key={i._id} value={i._id}>{i.incidentNumber} · {i.title}</option>)}</select></label>
        <label>Service name<input required minLength={2} value={impact.serviceName} onChange={e => setImpact({ ...impact, serviceName: e.target.value })} placeholder="Metro broadband" /></label>
        <label>Region / service area<input required minLength={2} value={impact.region} onChange={e => setImpact({ ...impact, region: e.target.value })} placeholder="North district" /></label>
        <label>Affected subscribers<input type="number" min="0" max="100000000" required value={impact.affectedSubscribers} onChange={e => setImpact({ ...impact, affectedSubscribers: e.target.value })} /></label>
        <label>Impact start time<input type="datetime-local" required value={impact.impactStartedAt} onChange={e => setImpact({ ...impact, impactStartedAt: e.target.value })} /></label>
        <label>Related assets<select multiple value={impact.assetIds} onChange={e => setImpact({ ...impact, assetIds: Array.from(e.target.selectedOptions, o => o.value) })}>{assets.map(a => <option key={a._id} value={a._id}>{a.assetTag} · {a.name}</option>)}</select></label>
        <label>Impact notes<textarea value={impact.notes} onChange={e => setImpact({ ...impact, notes: e.target.value })} /></label>
        <button disabled={busy || incidents.length === 0}>Record service impact</button>
      </form>
    </div>
    <div className="panel-heading" style={{ marginTop: 24 }}><div><p className="eyebrow">PROBLEM REGISTER</p><h2>Known problems & corrective work</h2></div><span>{problems.length} records</span></div>
    <div className="data-list">{problems.length ? problems.map(item => <article className="data-row" key={item._id}><div className="data-main"><strong>{item.problemNumber} · {item.title}</strong><small>{item.rootCauseCategory} · {item.incidentIds.length} linked incidents · {item.correctiveActions.length} corrective actions</small></div><span className="state">{item.status}</span><div className="inline-fields">{item.status === "open" && <button disabled={busy} onClick={() => void updateProblem(item._id,"investigating")}>Investigate</button>}{item.status === "investigating" && <button disabled={busy} onClick={() => void updateProblem(item._id,"known_error")}>Mark known error</button>}{(item.status === "investigating" || item.status === "known_error") && <button disabled={busy} onClick={() => void updateProblem(item._id,"resolved")}>Resolve</button>}{item.status === "resolved" && <button disabled={busy} onClick={() => void updateProblem(item._id,"closed")}>Close</button>}</div></article>) : <p className="empty">No problem records yet.</p>}</div>
    <div className="panel-heading" style={{ marginTop: 24 }}><div><p className="eyebrow">SERVICE IMPACT REGISTER</p><h2>Outage restoration tracking</h2></div><span>{impacts.length} records</span></div>
    <div className="data-list">{impacts.length ? impacts.map(item => <article className="data-row" key={item._id}><div className="data-main"><strong>{item.serviceName} · {item.region}</strong><small>{typeof item.incidentId === "string" ? item.incidentId : item.incidentId?.incidentNumber} · {item.affectedSubscribers.toLocaleString()} subscribers · {new Date(item.impactStartedAt).toLocaleString()}</small></div><span className="state">{item.status}</span>{item.status === "active" && <button disabled={busy} onClick={() => void restoreImpact(item._id)}>Mark restored</button>}</article>) : <p className="empty">No service impacts recorded.</p>}</div>
    <p className="security-note">Subscriber counts are operator-entered aggregate estimates, not customer identities. Subscriber-minutes and downtime use recorded timestamps; these records do not establish measured availability, billing, or live network telemetry.</p>
  </section>;
}
