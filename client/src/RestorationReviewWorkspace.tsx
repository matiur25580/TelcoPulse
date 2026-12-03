import { useCallback, useEffect, useState, type FormEvent } from "react";

type Incident = { _id: string; incidentNumber: string; title: string; status: string };
type ServiceImpact = { _id: string; serviceName: string; region: string; status: string };
type Review = {
  _id: string; incidentId: Incident | string; status: string; operatorObservations: string;
  proposedRestorationAt: string; decisionRationale?: string; proposedBy?: { _id: string; name: string };
  affectedServices: Array<{ serviceImpactId: string; serviceName: string; region: string; affectedSubscribers: number }>;
};
const API = `${import.meta.env.VITE_API_URL ?? "http://localhost:4000"}/api/v1`;
async function request<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(API + path, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...init.headers } });
  const data = await response.json() as T & { error?: { message?: string; code?: string } };
  if (!response.ok) throw new Error(data.error?.message ?? data.error?.code ?? "Request failed");
  return data;
}
export function RestorationReviewWorkspace({ token, incidents, userId }: { token: string; incidents: Incident[]; userId: string }) {
  const [items, setItems] = useState<Review[]>([]);
  const [incidentId, setIncidentId] = useState("");
  const [observations, setObservations] = useState("");
  const [restoredAt, setRestoredAt] = useState("");
  const [evidenceRef, setEvidenceRef] = useState("");
  const [decision, setDecision] = useState<Record<string, string>>({});
  const [rationale, setRationale] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const result = await request<{ items: Review[] }>("/restoration-reviews?pageSize=50", token);
    setItems(result.items);
  }, [token]);
  useEffect(() => { void load().catch(e => setError(e instanceof Error ? e.message : "Unable to load restoration reviews")); }, [load]);
  async function propose(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      await request(`/restoration-reviews/incidents/${incidentId}`, token, { method: "POST", body: JSON.stringify({
        proposedRestorationAt: new Date(restoredAt).toISOString(), operatorObservations: observations,
        evidenceReferences: evidenceRef ? [{ label: "Restoration evidence", referenceId: evidenceRef }] : []
      }) });
      setIncidentId(""); setObservations(""); setRestoredAt(""); setEvidenceRef(""); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not propose restoration"); }
    finally { setBusy(false); }
  }
  async function decide(id: string) {
    setBusy(true); setError("");
    try {
      await request(`/restoration-reviews/${id}/decision`, token, { method: "PATCH", body: JSON.stringify({ decision: decision[id] ?? "approve", rationale: rationale[id] ?? "" }) });
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not record review decision"); }
    finally { setBusy(false); }
  }
  return <section className="panel" aria-labelledby="restoration-review-title">
    <div className="panel-heading"><div><p className="eyebrow">SERVICE RECOVERY GOVERNANCE</p><h2 id="restoration-review-title">Restoration verification</h2></div><span>{items.length} reviews</span></div>
    <p className="muted">Record operator evidence and require an independent decision before an incident can close. This is an internal review record, not automated network recovery telemetry.</p>
    <form className="form-grid" onSubmit={propose}>
      <label>Incident<select required value={incidentId} onChange={e => setIncidentId(e.target.value)}><option value="">Choose an incident</option>{incidents.filter(i => !["closed", "resolved"].includes(i.status)).map(i => <option key={i._id} value={i._id}>{i.incidentNumber} · {i.title}</option>)}</select></label>
      <label>Proposed restoration time<input required type="datetime-local" value={restoredAt} onChange={e => setRestoredAt(e.target.value)} /></label>
      <label>Operator observations<textarea required minLength={8} maxLength={3000} value={observations} onChange={e => setObservations(e.target.value)} placeholder="Describe the checks performed and observed service state" /></label>
      <label>Evidence reference ID (optional)<input maxLength={180} pattern="[A-Za-z0-9._:-]+" value={evidenceRef} onChange={e => setEvidenceRef(e.target.value)} placeholder="EVID-2026-001" /></label>
      <button disabled={busy || !incidentId}>Submit for independent review</button>
    </form>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="data-list">{items.map(item => {
      const proposer = typeof item.proposedBy === "object" ? item.proposedBy : undefined;
      return <article className="data-row" key={item._id}>
        <div className="data-main"><strong>{typeof item.incidentId === "object" ? item.incidentId.incidentNumber : "Incident"} · {item.status.replaceAll("_", " ")}</strong>
          <small>{item.affectedServices.map(s => `${s.serviceName} (${s.region})`).join(", ")}</small>
          <small>Proposed {new Date(item.proposedRestorationAt).toLocaleString()} · {proposer?.name ?? "Operator"}</small>
          <p>{item.operatorObservations}</p>{item.decisionRationale && <small>Decision: {item.decisionRationale}</small>}
        </div>
        {item.status === "pending" && <div className="form-panel">
          <select aria-label="Review decision" value={decision[item._id] ?? "approve"} onChange={e => setDecision({ ...decision, [item._id]: e.target.value })}><option value="approve">Approve</option><option value="reject">Reject</option><option value="request_rework">Request rework</option></select>
          <input aria-label="Decision rationale" minLength={8} maxLength={2000} value={rationale[item._id] ?? ""} onChange={e => setRationale({ ...rationale, [item._id]: e.target.value })} placeholder="Decision rationale (8+ characters)" />
          <button disabled={busy || proposer?._id === userId || (rationale[item._id] ?? "").trim().length < 8} onClick={() => void decide(item._id)}>{proposer?._id === userId ? "Awaiting independent reviewer" : "Record decision"}</button>
        </div>}
      </article>;
    })}{items.length === 0 && <p className="empty">No restoration reviews have been submitted.</p>}</div>
  </section>;
}
