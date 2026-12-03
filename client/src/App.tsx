import { useEffect, useState, type FormEvent } from "react";
import { NetworkChangeWorkspace } from "./NetworkChangeWorkspace.js";
import { ServiceIntelligenceWorkspace } from "./ServiceIntelligenceWorkspace.js";
import { ReliabilityWorkspace } from "./ReliabilityWorkspace.js";
import { SlaRemediationWorkspace } from "./SlaRemediationWorkspace.js";
import { RestorationReviewWorkspace } from "./RestorationReviewWorkspace.js";

const API = `${import.meta.env.VITE_API_URL ?? "http://localhost:4000"}/api/v1`;

type User = { id: string; name: string; email: string; role: string };
type Organization = { id: string; name: string; slug?: string };
type Asset = { _id: string; assetTag: string; name: string; type: string; status: string; criticality: string; site?: string };
type Incident = { _id: string; incidentNumber: string; title: string; severity: string; status: string; resolutionDueAt: string };
type Technician = { _id: string; name: string; email: string; role: string };
type WorkOrder = {
  _id: string; workOrderNumber: string; title: string; status: string; priority: string;
  scheduledFor?: string; scheduledEndAt?: string; durationMinutes?: number;
  assetId?: { name: string; assetTag: string; site?: string };
  assignedTo?: { _id: string; name: string; email: string };
};
type Summary = { metrics: { assetCount: number; activeIncidents: number; criticalIncidents: number; openWorkOrders: number } };

async function api<T>(path: string, token?: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers
    }
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message ?? body.error?.code ?? "Request failed");
  return body as T;
}

function dispatchWindow() {
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const to = new Date(from);
  to.setDate(to.getDate() + 7);
  return { from: from.toISOString(), to: to.toISOString() };
}

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [mode, setMode] = useState<"login" | "register">("register");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<Summary["metrics"] | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [dispatchItems, setDispatchItems] = useState<WorkOrder[]>([]);
  const [assetForm, setAssetForm] = useState({ assetTag: "", name: "", type: "tower", site: "" });
  const [incidentForm, setIncidentForm] = useState({ title: "", description: "", severity: "P2" });
  const [workOrderForm, setWorkOrderForm] = useState({
    title: "", description: "", priority: "normal", assetId: "", assignedTo: "", scheduledFor: "", durationMinutes: "60"
  });

  async function refresh(accessToken: string) {
    const range = dispatchWindow();
    const [summaryResult, assetResult, incidentResult, workOrderResult, technicianResult, dispatchResult] = await Promise.all([
      api<Summary>("/dashboard/summary", accessToken),
      api<{ items: Asset[] }>("/assets?pageSize=20", accessToken),
      api<{ items: Incident[] }>("/incidents?pageSize=6", accessToken),
      api<{ items: WorkOrder[] }>("/work-orders?pageSize=8", accessToken),
      api<{ items: Technician[] }>("/work-orders/technicians", accessToken),
      api<{ items: WorkOrder[] }>(`/work-orders/dispatch-board?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`, accessToken)
    ]);
    setSummary(summaryResult.metrics);
    setAssets(assetResult.items);
    setIncidents(incidentResult.items);
    setWorkOrders(workOrderResult.items);
    setTechnicians(technicianResult.items);
    setDispatchItems(dispatchResult.items);
  }

  useEffect(() => {
    if (token) void refresh(token).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Unable to load dashboard"));
  }, [token]);

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const data = new FormData(event.currentTarget);
    const payload = Object.fromEntries(data.entries());
    try {
      const result = await api<{ accessToken: string; user: User; organization: Organization }>(`/auth/${mode}`, undefined, {
        method: "POST",
        body: JSON.stringify(payload)
      });
      setUser(result.user);
      setOrganization(result.organization);
      setToken(result.accessToken);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  }

  async function createAsset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setBusy(true);
    setError("");
    try {
      await api("/assets", token, { method: "POST", body: JSON.stringify(assetForm) });
      setAssetForm({ assetTag: "", name: "", type: "tower", site: "" });
      await refresh(token);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create asset");
    } finally {
      setBusy(false);
    }
  }

  async function createIncident(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setBusy(true);
    setError("");
    try {
      await api("/incidents", token, { method: "POST", body: JSON.stringify(incidentForm) });
      setIncidentForm({ title: "", description: "", severity: "P2" });
      await refresh(token);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create incident");
    } finally {
      setBusy(false);
    }
  }

  async function createWorkOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setBusy(true);
    setError("");
    try {
      const payload: Record<string, unknown> = {
        title: workOrderForm.title,
        description: workOrderForm.description,
        priority: workOrderForm.priority,
        assetId: workOrderForm.assetId,
        durationMinutes: Number(workOrderForm.durationMinutes)
      };
      if (workOrderForm.assignedTo) payload.assignedTo = workOrderForm.assignedTo;
      if (workOrderForm.scheduledFor) {
        if (!workOrderForm.assignedTo) throw new Error("Choose a technician before setting a schedule");
        payload.scheduledFor = new Date(workOrderForm.scheduledFor).toISOString();
      }
      await api("/work-orders", token, { method: "POST", body: JSON.stringify(payload) });
      setWorkOrderForm({ title: "", description: "", priority: "normal", assetId: "", assignedTo: "", scheduledFor: "", durationMinutes: "60" });
      await refresh(token);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create work order");
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <main className="auth-shell">
        <section className="auth-aside">
          <a className="brand" href="/">TELCOPULSE</a>
          <div><p className="eyebrow">NETWORK OPERATIONS INTELLIGENCE</p><h1>Keep every network signal in view.</h1><p>Coordinate assets, incidents, and field response from one secure operations workspace.</p></div>
          <span className="aside-foot">BUILT FOR RESILIENT CONNECTIVITY</span>
        </section>
        <section className="auth-panel">
          <div className="auth-card">
            <p className="eyebrow">{mode === "register" ? "CREATE YOUR WORKSPACE" : "WELCOME BACK"}</p>
            <h2>{mode === "register" ? "Start with your organization" : "Sign in to TelcoPulse"}</h2>
            <p className="muted">{mode === "register" ? "Create an organization workspace and become its owner." : "Access your network operations workspace."}</p>
            <form onSubmit={submitAuth} className="form-stack">
              {mode === "register" && <><label>Organization name<input name="organizationName" minLength={2} maxLength={120} required placeholder="Northstar Telecom" /></label><label>Your name<input name="name" required placeholder="Alex Morgan" /></label></>}
              <label>Work email<input name="email" type="email" required placeholder="you@company.com" /></label>
              <label>Password<input name="password" type="password" minLength={mode === "register" ? 12 : 1} required placeholder={mode === "register" ? "At least 12 characters" : "Your password"} /></label>
              {error && <p className="error">{error}</p>}
              <button disabled={busy}>{busy ? "Please wait…" : mode === "register" ? "Create workspace" : "Sign in"}</button>
            </form>
            <p className="switch-mode">{mode === "register" ? "Already have a workspace?" : "New to TelcoPulse?"} <button className="text-button" onClick={() => { setMode(mode === "register" ? "login" : "register"); setError(""); }}>{mode === "register" ? "Sign in" : "Create an organization"}</button></p>
            <p className="security-note">Access is organization-scoped. Your session token stays in memory in this browser tab.</p>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="dashboard-shell">
      <aside className="sidebar">
        <a className="brand" href="/">TELCOPULSE<span>OPS</span></a>
        <p className="side-label">WORKSPACE</p>
        <div className="nav-item active">◈ <span>Overview</span></div>
        <div className="nav-item">▦ <span>Network assets</span></div>
        <div className="nav-item">◉ <span>Incidents</span></div>
        <div className="nav-item">⌁ <span>Work orders</span></div>
        <div className="sidebar-bottom"><div className="avatar">{user?.name.slice(0, 1).toUpperCase()}</div><div><strong>{user?.name}</strong><small>{organization?.name} · {user?.role}</small></div><button className="logout" onClick={() => { setToken(null); setUser(null); setOrganization(null); }}>↗</button></div>
      </aside>
      <section className="workspace">
        <header className="workspace-header"><div><p className="eyebrow">OPERATIONS CENTER</p><h1>Network overview</h1><p className="muted">Live operational snapshot for {organization?.name ?? "your organization"}.</p></div><span className="live-pill"><i /> WORKSPACE ACTIVE</span></header>
        {error && <p className="error banner">{error}</p>}
        <section className="metric-grid">
          <article className="metric"><span>REGISTERED ASSETS</span><strong>{summary?.assetCount ?? "—"}</strong><small>Across your network inventory</small></article>
          <article className="metric"><span>ACTIVE INCIDENTS</span><strong>{summary?.activeIncidents ?? "—"}</strong><small>Open, investigating, or monitoring</small></article>
          <article className="metric danger-metric"><span>CRITICAL INCIDENTS</span><strong>{summary?.criticalIncidents ?? "—"}</strong><small>Priority one requiring attention</small></article>
          <article className="metric"><span>OPEN WORK ORDERS</span><strong>{summary?.openWorkOrders ?? "—"}</strong><small>Queued, assigned, or in progress</small></article>
        </section>
        <section className="operations-grid">
          <article className="panel"><div className="panel-heading"><div><p className="eyebrow">INFRASTRUCTURE</p><h2>Network assets</h2></div><span>{assets.length} recent</span></div>
            {assets.length ? <div className="data-list">{assets.slice(0, 6).map(asset => <div className="data-row" key={asset._id}><div className="asset-icon">⌁</div><div className="data-main"><strong>{asset.name}</strong><small>{asset.assetTag} · {asset.type} {asset.site ? `· ${asset.site}` : ""}</small></div><span className={`state state-${asset.status}`}>{asset.status}</span></div>)}</div> : <p className="empty">No assets registered yet. Add your first network asset below.</p>}
          </article>
          <article className="panel"><div className="panel-heading"><div><p className="eyebrow">SERVICE ASSURANCE</p><h2>Recent incidents</h2></div><span>{incidents.length} recent</span></div>
            {incidents.length ? <div className="data-list">{incidents.map(incident => <div className="data-row" key={incident._id}><div className={`priority priority-${incident.severity.toLowerCase()}`}>{incident.severity}</div><div className="data-main"><strong>{incident.title}</strong><small>{incident.incidentNumber} · Due {new Date(incident.resolutionDueAt).toLocaleString()}</small></div><span className="state">{incident.status}</span></div>)}</div> : <p className="empty">No incidents logged. Create an incident when service is affected.</p>}
          </article>
        </section>
        <section className="dispatch-section">
          <div className="panel-heading"><div><p className="eyebrow">FIELD OPERATIONS</p><h2>Technician dispatch · next 7 days</h2></div><span>{dispatchItems.length} scheduled</span></div>
          {dispatchItems.length ? <div className="dispatch-grid">{dispatchItems.map(item => <article className="dispatch-card" key={item._id}>
            <div className="dispatch-card-top"><span className={`state state-${item.status}`}>{item.status.replace("_", " ")}</span><span className={`priority priority-${item.priority === "urgent" ? "p1" : item.priority === "high" ? "p2" : "p3"}`}>{item.priority}</span></div>
            <strong>{item.title}</strong><small>{item.workOrderNumber} · {item.assetId?.assetTag ?? "Asset"}</small>
            <p>{item.assignedTo?.name ?? "Unassigned"} · {item.scheduledFor ? new Date(item.scheduledFor).toLocaleString() : "Not scheduled"}</p>
            <small>{item.durationMinutes ?? 60} minute window · ends {item.scheduledEndAt ? new Date(item.scheduledEndAt).toLocaleTimeString() : "—"}</small>
          </article>)}</div> : <p className="empty panel">No technician assignments scheduled in the next seven days.</p>}
        </section>
        <section className="form-grid">
          <form className="panel form-panel" onSubmit={createAsset}><p className="eyebrow">INVENTORY MANAGEMENT</p><h2>Register a network asset</h2>
            <label>Asset tag<input value={assetForm.assetTag} onChange={e => setAssetForm({ ...assetForm, assetTag: e.target.value })} required placeholder="TWR-DEL-001" /></label>
            <label>Asset name<input value={assetForm.name} onChange={e => setAssetForm({ ...assetForm, name: e.target.value })} required placeholder="Delhi Central Tower" /></label>
            <div className="inline-fields"><label>Type<select value={assetForm.type} onChange={e => setAssetForm({ ...assetForm, type: e.target.value })}><option value="tower">Tower</option><option value="router">Router</option><option value="switch">Switch</option><option value="fiber">Fiber</option><option value="radio">Radio</option><option value="core">Core</option><option value="power">Power</option><option value="other">Other</option></select></label><label>Site<input value={assetForm.site} onChange={e => setAssetForm({ ...assetForm, site: e.target.value })} placeholder="North region" /></label></div>
            <button disabled={busy}>Add asset</button>
          </form>
          <form className="panel form-panel" onSubmit={createIncident}><p className="eyebrow">INCIDENT MANAGEMENT</p><h2>Log a service incident</h2>
            <label>Incident title<input value={incidentForm.title} onChange={e => setIncidentForm({ ...incidentForm, title: e.target.value })} required minLength={4} placeholder="Regional fiber outage" /></label>
            <label>Description<textarea value={incidentForm.description} onChange={e => setIncidentForm({ ...incidentForm, description: e.target.value })} required minLength={8} placeholder="Describe the customer or network impact…" /></label>
            <label>Severity<select value={incidentForm.severity} onChange={e => setIncidentForm({ ...incidentForm, severity: e.target.value })}><option value="P1">P1 · Critical</option><option value="P2">P2 · High</option><option value="P3">P3 · Medium</option><option value="P4">P4 · Low</option></select></label>
            <button disabled={busy}>Create incident</button>
          </form>
          <form className="panel form-panel work-order-form" onSubmit={createWorkOrder}><p className="eyebrow">TECHNICIAN DISPATCH</p><h2>Create and schedule field work</h2>
            <label>Work order title<input value={workOrderForm.title} onChange={e => setWorkOrderForm({ ...workOrderForm, title: e.target.value })} required minLength={4} placeholder="Inspect tower power subsystem" /></label>
            <label>Network asset<select value={workOrderForm.assetId} onChange={e => setWorkOrderForm({ ...workOrderForm, assetId: e.target.value })} required><option value="">Choose an asset</option>{assets.map(asset => <option key={asset._id} value={asset._id}>{asset.assetTag} · {asset.name}</option>)}</select></label>
            <label>Technician<select value={workOrderForm.assignedTo} onChange={e => setWorkOrderForm({ ...workOrderForm, assignedTo: e.target.value })}><option value="">Leave in queue</option>{technicians.map(technician => <option key={technician._id} value={technician._id}>{technician.name} · {technician.role}</option>)}</select></label>
            <div className="inline-fields"><label>Start time<input type="datetime-local" value={workOrderForm.scheduledFor} onChange={e => setWorkOrderForm({ ...workOrderForm, scheduledFor: e.target.value })} /></label><label>Duration<select value={workOrderForm.durationMinutes} onChange={e => setWorkOrderForm({ ...workOrderForm, durationMinutes: e.target.value })}><option value="30">30 minutes</option><option value="60">1 hour</option><option value="90">90 minutes</option><option value="120">2 hours</option><option value="240">4 hours</option><option value="480">8 hours</option></select></label></div>
            <label>Priority<select value={workOrderForm.priority} onChange={e => setWorkOrderForm({ ...workOrderForm, priority: e.target.value })}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></label>
            <label>Work description<textarea value={workOrderForm.description} onChange={e => setWorkOrderForm({ ...workOrderForm, description: e.target.value })} placeholder="Inspection or repair details…" /></label>
            <button disabled={busy || assets.length === 0}>Create work order</button>
            {assets.length === 0 && <p className="empty">Register a network asset before creating a work order.</p>}
          </form>
        </section>
        <section className="panel recent-work-orders"><div className="panel-heading"><div><p className="eyebrow">MAINTENANCE QUEUE</p><h2>Recent work orders</h2></div><span>{workOrders.length} recent</span></div>
          {workOrders.length ? <div className="data-list">{workOrders.map(item => <div className="data-row" key={item._id}><div className="asset-icon">WO</div><div className="data-main"><strong>{item.title}</strong><small>{item.workOrderNumber} · {item.assetId?.assetTag ?? "Asset"} · {item.assignedTo?.name ?? "Unassigned"}</small></div><span className="state">{item.status.replace("_", " ")}</span></div>)}</div> : <p className="empty">No work orders have been created.</p>}
        </section>
        <NetworkChangeWorkspace token={token} assets={assets} />
        <ServiceIntelligenceWorkspace token={token} assets={assets} incidents={incidents} />
        <ReliabilityWorkspace token={token} incidents={incidents} />
        <SlaRemediationWorkspace token={token} incidents={incidents} owners={technicians} userId={user?.id ?? ""} role={user?.role ?? "viewer"} />
        <RestorationReviewWorkspace token={token} incidents={incidents} userId={user?.id ?? ""} />
        <footer className="workspace-footer">TelcoPulse · Operational visibility for resilient networks</footer>
      </section>
    </main>
  );
}
