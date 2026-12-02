import { useEffect, useState, type FormEvent } from "react";

type Incident = { _id: string; incidentNumber: string; title: string; severity: string; status: string };
type Communication = {
  _id: string; sequence: number; audience: string; channel: string; updateType: string;
  message: string; occurredAt: string; incidentId: { incidentNumber: string; title: string } | string;
};
type Scorecard = {
  incidents: { total: number; open: number; resolved: number; critical: number; meanAcknowledgeMinutes: number | null; meanResolutionMinutes: number | null };
  serviceImpact: { records: number; active: number; downtimeMinutes: number; subscriberMinutes: number };
  problems: { total: number; unresolved: number; closed: number };
  changes: { total: number; completed: number };
  evaluatedAt: string;
};
const API = `${import.meta.env.VITE_API_URL ?? "http://localhost:4000"}/api/v1`;
async function request<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API}${path}`, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...init.headers } });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message ?? body.error?.code ?? "Request failed");
  return body as T;
}
function dateInput(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}
export function ReliabilityWorkspace({ token, incidents }: { token: string; incidents: Incident[] }) {
  const [communications, setCommunications] = useState<Communication[]>([]);
  const [scorecard, setScorecard] = useState<Scorecard | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [from, setFrom] = useState(dateInput(new Date(Date.now() - 30 * 24 * 60 * 60_000)));
  const [to, setTo] = useState(dateInput(new Date()));
  const [form, setForm] = useState({ incidentId: "", audience: "internal", channel: "internal_log", updateType: "progress", message: "" });

  async function refresh() {
    const [list, analytics] = await Promise.all([
      request<{ items: Communication[] }>("/communications?pageSize=30", token),
      request<{ scorecard: Scorecard }>(`/reliability/scorecard?from=${encodeURIComponent(new Date(from).toISOString())}&to=${encodeURIComponent(new Date(to).toISOString())}`, token)
    ]);
    setCommunications(list.items);
    setScorecard(analytics.scorecard);
  }
  useEffect(() => { void refresh().catch(reason => setError(reason instanceof Error ? reason.message : "Unable to load reliability workspace")); }, [token]);

  async function recordUpdate(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      await request("/communications", token, { method: "POST", body: JSON.stringify(form) });
      setForm({ ...form, message: "" });
      await refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to record communication"); }
    finally { setBusy(false); }
  }
  async function refreshScorecard(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const result = await request<{ scorecard: Scorecard }>(`/reliability/scorecard?from=${encodeURIComponent(new Date(from).toISOString())}&to=${encodeURIComponent(new Date(to).toISOString())}`, token);
      setScorecard(result.scorecard);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to calculate scorecard"); }
    finally { setBusy(false); }
  }
  return <section className="panel recent-work-orders" style={{ marginTop: 24 }}>
    <div className="panel-heading"><div><p className="eyebrow">SERVICE ASSURANCE · M9/M10</p><h2>Incident communications & reliability scorecard</h2></div><span>{communications.length} updates</span></div>
    {error && <p className="error banner">{error}</p>}
    <div className="form-grid">
      <form className="form-panel panel" onSubmit={recordUpdate}>
        <p className="eyebrow">M9 · INCIDENT COMMUNICATIONS</p><h2>Append an incident update</h2>
        <label>Incident<select required value={form.incidentId} onChange={e => setForm({ ...form, incidentId: e.target.value })}><option value="">Choose incident</option>{incidents.map(item => <option key={item._id} value={item._id}>{item.incidentNumber} · {item.title}</option>)}</select></label>
        <label>Audience<select value={form.audience} onChange={e => setForm({ ...form, audience: e.target.value })}><option value="internal">Internal operations</option><option value="field">Field teams</option><option value="enterprise_customer">Enterprise customers</option><option value="public">Public/status page</option></select></label>
        <label>Channel<select value={form.channel} onChange={e => setForm({ ...form, channel: e.target.value })}><option value="internal_log">Internal log</option><option value="email_draft">Email draft</option><option value="sms_draft">SMS draft</option><option value="status_page_draft">Status-page draft</option></select></label>
        <label>Update type<select value={form.updateType} onChange={e => setForm({ ...form, updateType: e.target.value })}><option value="initial">Initial notice</option><option value="progress">Progress update</option><option value="restoration">Restoration notice</option></select></label>
        <label>Update message<textarea required minLength={10} maxLength={2000} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} placeholder="Summarize confirmed impact, actions and next update timing…" /></label>
        <button disabled={busy || incidents.length === 0}>Record update</button>
        <p className="security-note">Updates are immutable operational records and message drafts only. This feature does not send email, SMS or public status-page notifications.</p>
      </form>
      <div className="form-panel panel">
        <p className="eyebrow">M10 · RELIABILITY SCORECARD</p><h2>Period performance</h2>
        <form className="inline-fields" onSubmit={refreshScorecard}>
          <label>From<input type="datetime-local" required value={from} onChange={e => setFrom(e.target.value)} /></label>
          <label>To<input type="datetime-local" required value={to} onChange={e => setTo(e.target.value)} /></label>
          <button disabled={busy}>Refresh scorecard</button>
        </form>
        {scorecard && <div className="metric-grid">
          <article className="metric"><span>INCIDENTS</span><strong>{scorecard.incidents.total}</strong><small>{scorecard.incidents.open} open · {scorecard.incidents.resolved} resolved</small></article>
          <article className="metric"><span>P1 / P2</span><strong>{scorecard.incidents.critical}</strong><small>Critical and high severity</small></article>
          <article className="metric"><span>MEAN ACKNOWLEDGEMENT</span><strong>{scorecard.incidents.meanAcknowledgeMinutes ?? "—"}</strong><small>Minutes, acknowledged records only</small></article>
          <article className="metric"><span>MEAN RESOLUTION</span><strong>{scorecard.incidents.meanResolutionMinutes ?? "—"}</strong><small>Minutes, resolved records only</small></article>
          <article className="metric"><span>DOWNTIME MINUTES</span><strong>{scorecard.serviceImpact.downtimeMinutes.toLocaleString()}</strong><small>{scorecard.serviceImpact.active} active impact records</small></article>
          <article className="metric"><span>SUBSCRIBER-MINUTES</span><strong>{scorecard.serviceImpact.subscriberMinutes.toLocaleString()}</strong><small>Aggregate recorded exposure</small></article>
          <article className="metric"><span>OPEN PROBLEMS</span><strong>{scorecard.problems.unresolved}</strong><small>{scorecard.problems.total} in period</small></article>
          <article className="metric"><span>COMPLETED CHANGES</span><strong>{scorecard.changes.completed}</strong><small>{scorecard.changes.total} change requests in period</small></article>
        </div>}
      </div>
    </div>
    <div className="panel-heading" style={{ marginTop: 24 }}><div><p className="eyebrow">APPEND-ONLY UPDATE REGISTER</p><h2>Recent incident communications</h2></div><span>{communications.length} latest</span></div>
    <div className="data-list">{communications.length ? communications.map(item => <article className="data-row" key={item._id}><div className="data-main"><strong>{typeof item.incidentId === "string" ? item.incidentId : item.incidentId.incidentNumber} · #{item.sequence} · {item.updateType.replace("_", " ")}</strong><small>{item.audience.replace("_", " ")} · {item.channel.replace("_", " ")} · {new Date(item.occurredAt).toLocaleString()}</small><small>{item.message}</small></div></article>) : <p className="empty">No incident updates recorded.</p>}</div>
    <p className="security-note">Scorecard indicators use tenant-scoped records and recorded timestamps. They are not availability measurements, contractual SLA certification, customer-deduplicated totals or live telemetry.</p>
  </section>;
}
