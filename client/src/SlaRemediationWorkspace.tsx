import {useEffect,useState,type FormEvent} from "react";
type Incident={_id:string;incidentNumber:string;title:string;severity:string};
type Owner={_id:string;name:string;role:string};
type Remediation={_id:string;remediationNumber:string;title:string;status:string;priority:string;dueAt:string;rootCauseSummary:string;correctiveActions:string[];completionSummary?:string;evidenceReferences?:string[];decisionNote?:string;verificationNote?:string;ownerId:string|{_id:string;name:string};requestedBy:string|{_id:string};};
const API=`${import.meta.env.VITE_API_URL??"http://localhost:4000"}/api/v1`;
async function request<T>(path:string,token:string,init:RequestInit={}):Promise<T>{const response=await fetch(`${API}${path}`,{...init,headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`,...init.headers}});const body=await response.json();if(!response.ok)throw new Error(body.error?.message??body.error?.code??"Request failed");return body as T;}
export function SlaRemediationWorkspace({token,incidents,owners,userId,role}:{token:string;incidents:Incident[];owners:Owner[];userId:string;role:string}){
 const [items,setItems]=useState<Remediation[]>([]);const [error,setError]=useState("");const [busy,setBusy]=useState(false);
 const [form,setForm]=useState({incidentId:"",ownerId:"",title:"",rationale:"",rootCauseSummary:"",correctiveActions:"",dueAt:"",priority:"high"});
 const [submission,setSubmission]=useState<Record<string,{summary:string;reference:string}>>({});
 async function refresh(){const result=await request<{items:Remediation[]}>("/sla-remediations?pageSize=50",token);setItems(result.items);}
 useEffect(()=>{void refresh().catch(e=>setError(e instanceof Error?e.message:"Unable to load remediation register"));},[token]);
 async function create(event:FormEvent){event.preventDefault();setBusy(true);setError("");try{await request("/sla-remediations",token,{method:"POST",body:JSON.stringify({...form,dueAt:new Date(form.dueAt).toISOString(),correctiveActions:form.correctiveActions.split("\n").map(x=>x.trim()).filter(Boolean)})});setForm({incidentId:"",ownerId:"",title:"",rationale:"",rootCauseSummary:"",correctiveActions:"",dueAt:"",priority:"high"});await refresh();}catch(e){setError(e instanceof Error?e.message:"Unable to create remediation");}finally{setBusy(false);}}
 async function action(id:string,path:string,body:unknown){setBusy(true);setError("");try{await request(`/sla-remediations/${id}/${path}`,token,{method:"PATCH",body:JSON.stringify(body)});await refresh();}catch(e){setError(e instanceof Error?e.message:"Unable to update remediation");}finally{setBusy(false);}}
 const ownerId=(item:Remediation)=>typeof item.ownerId==="string"?item.ownerId:item.ownerId._id;
 const requesterId=(item:Remediation)=>typeof item.requestedBy==="string"?item.requestedBy:item.requestedBy._id;
 const reviewer=["owner","admin"].includes(role);
 return <section className="panel recent-work-orders">
  <div className="panel-heading"><div><p className="eyebrow">SERVICE ASSURANCE · M11</p><h2>SLA breach remediation governance</h2></div><span>{items.length} remediation plans</span></div>
  {error&&<p className="error banner">{error}</p>}
  <div className="form-grid">
   <form className="form-panel panel" onSubmit={create}>
    <p className="eyebrow">PROPOSE CORRECTIVE ACTION</p><h2>Create remediation plan</h2>
    <label>Related incident<select required value={form.incidentId} onChange={e=>setForm({...form,incidentId:e.target.value})}><option value="">Select incident</option>{incidents.map(i=><option key={i._id} value={i._id}>{i.incidentNumber} · {i.title}</option>)}</select></label>
    <label>Accountable owner<select required value={form.ownerId} onChange={e=>setForm({...form,ownerId:e.target.value})}><option value="">Select owner</option>{owners.filter(o=>o.role!=="viewer").map(o=><option key={o._id} value={o._id}>{o.name} · {o.role}</option>)}</select></label>
    <label>Plan title<input required minLength={4} maxLength={180} value={form.title} onChange={e=>setForm({...form,title:e.target.value})} /></label>
    <label>Business rationale<textarea required minLength={10} value={form.rationale} onChange={e=>setForm({...form,rationale:e.target.value})}/></label>
    <label>Root cause summary<textarea required minLength={10} value={form.rootCauseSummary} onChange={e=>setForm({...form,rootCauseSummary:e.target.value})}/></label>
    <label>Corrective actions (one per line)<textarea required value={form.correctiveActions} onChange={e=>setForm({...form,correctiveActions:e.target.value})}/></label>
    <div className="inline-fields"><label>Due date<input type="datetime-local" required value={form.dueAt} onChange={e=>setForm({...form,dueAt:e.target.value})}/></label><label>Priority<select value={form.priority} onChange={e=>setForm({...form,priority:e.target.value})}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></label></div>
    <button disabled={busy||!incidents.length||!owners.length}>Submit for independent approval</button>
    <p className="security-note">Plans are proposals. Approval, evidence-backed submission and independent verification are separate steps.</p>
   </form>
   <div className="form-panel panel"><p className="eyebrow">CONTROLLED LIFECYCLE</p><h2>Governance queue</h2>
    <div className="metric-grid"><article className="metric"><span>PROPOSED</span><strong>{items.filter(x=>x.status==="proposed").length}</strong><small>Awaiting reviewer</small></article><article className="metric"><span>IN PROGRESS</span><strong>{items.filter(x=>x.status==="in_progress"||x.status==="rework_required").length}</strong><small>Assigned execution</small></article><article className="metric"><span>FOR VERIFICATION</span><strong>{items.filter(x=>x.status==="submitted_for_verification").length}</strong><small>Independent review</small></article><article className="metric"><span>VERIFIED</span><strong>{items.filter(x=>x.status==="verified").length}</strong><small>Closed with evidence</small></article></div>
    <p className="security-note">Status reflects recorded workflow decisions, not live network health or automatically measured SLA recovery.</p>
   </div>
  </div>
  <div className="panel-heading" style={{marginTop:24}}><div><p className="eyebrow">TENANT-SCOPED REGISTER</p><h2>Remediation plans</h2></div><span>{items.length} records</span></div>
  <div className="data-list">{items.length?items.map(item=><article className="dispatch-card" key={item._id}>
   <div className="dispatch-card-top"><span className="state">{item.status.replaceAll("_"," ")}</span><span className={`priority priority-${item.priority==="urgent"?"p1":item.priority==="high"?"p2":"p3"}`}>{item.priority}</span></div>
   <strong>{item.title}</strong><small>{item.remediationNumber} · Due {new Date(item.dueAt).toLocaleString()}</small>
   <p>{item.rootCauseSummary}</p><small>Owner: {typeof item.ownerId==="string"?"Assigned user":item.ownerId.name}</small>
   {item.decisionNote&&<small>Review: {item.decisionNote}</small>}{item.verificationNote&&<small>Verification: {item.verificationNote}</small>}
   {reviewer&&item.status==="proposed"&&requesterId(item)!==userId&&<div className="inline-fields"><button disabled={busy} onClick={()=>void action(item._id,"decision",{decision:"approved",note:"Approved for controlled corrective-action execution."})}>Approve</button><button className="text-button" disabled={busy} onClick={()=>void action(item._id,"decision",{decision:"rejected",note:"Rejected pending a revised remediation proposal."})}>Reject</button></div>}
   {(reviewer||ownerId(item)===userId)&&(item.status==="approved"||item.status==="rework_required")&&<button disabled={busy} onClick={()=>void action(item._id,"progress",{status:"in_progress"})}>Start / resume work</button>}
   {(reviewer||ownerId(item)===userId)&&item.status==="in_progress"&&<div className="form-panel"><label>Completion summary<textarea value={submission[item._id]?.summary??""} onChange={e=>setSubmission({...submission,[item._id]:{summary:e.target.value,reference:submission[item._id]?.reference??""}})}/></label><label>Secure evidence reference<input value={submission[item._id]?.reference??""} onChange={e=>setSubmission({...submission,[item._id]:{summary:submission[item._id]?.summary??"",reference:e.target.value}})} placeholder="vault://… or https://…"/></label><button disabled={busy} onClick={()=>void action(item._id,"progress",{status:"submitted_for_verification",completionSummary:submission[item._id]?.summary??"",evidenceReferences:[submission[item._id]?.reference??""]})}>Submit for verification</button></div>}
   {reviewer&&item.status==="submitted_for_verification"&&requesterId(item)!==userId&&ownerId(item)!==userId&&<div className="inline-fields"><button disabled={busy} onClick={()=>void action(item._id,"verification",{decision:"verified",note:"Completion evidence reviewed and accepted independently."})}>Verify completion</button><button className="text-button" disabled={busy} onClick={()=>void action(item._id,"verification",{decision:"rework_required",note:"Evidence review identified work that requires further correction."})}>Request rework</button></div>}
  </article>):<p className="empty">No remediation plans have been proposed.</p>}</div>
 </section>;
}
