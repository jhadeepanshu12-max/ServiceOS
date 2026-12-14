"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, CheckCircle2, ChevronLeft, ChevronRight, Clock3, Search, Wrench, Users, X } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";

type JobStatus = "SCHEDULED" | "ASSIGNED" | "EN_ROUTE" | "IN_PROGRESS" | "ON_HOLD" | "COMPLETED" | "CANCELLED";
type Job = {
  id: string; jobCode: string; status: JobStatus; scheduledStart: string | null; scheduledEnd: string | null;
  request: { title?: string; requestCode?: string; customer: { id: string; name: string } };
  assignments: { id: string; membership: { id: string; user: { fullName: string } } }[];
};
type Result = { data?: Job[]; pagination?: { total: number; pages: number }; error?: string };
type Technician = { id: string; user: { fullName: string; email: string } };
const statuses: JobStatus[] = ["SCHEDULED","ASSIGNED","EN_ROUTE","IN_PROGRESS","ON_HOLD","COMPLETED","CANCELLED"];
const label = (s: string) => s.replaceAll("_"," ").toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());
const dateTime = (v: string | null) => v ? new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short"}).format(new Date(v)) : "Not scheduled";

export default function JobsPage() {
  const { data: auth } = useAuth();
  const tenantId = auth?.tenant.id;
  const permissions = auth?.permissions ?? [];
  const canUpdate = permissions.includes("jobs:update");
  const canAssign = permissions.includes("jobs:assign");
  const [jobs,setJobs] = useState<Job[]>([]);
  const [status,setStatus] = useState("ALL");
  const [search,setSearch] = useState("");
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const [saving,setSaving] = useState("");
  const [page,setPage] = useState(1);
  const [pages,setPages] = useState(1);
  const [refresh,setRefresh] = useState(0);
  const [schedule,setSchedule] = useState<{id:string;start:string;end:string}|null>(null);
  const [assignJob,setAssignJob] = useState<Job|null>(null);
  const [technicians,setTechnicians] = useState<Technician[]>([]);
  const [membershipId,setMembershipId] = useState("");
  const [assignNotes,setAssignNotes] = useState("");

  const load = useCallback(async (signal?:AbortSignal) => {
    if (!tenantId) return;
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams({page:String(page),pageSize:"20"});
      if(status!=="ALL") params.set("status",status);
      const response = await fetch(`/api/jobs?${params}`,{cache:"no-store",headers:{"x-tenant-id":tenantId},signal});
      const payload = await response.json() as Result;
      if(!response.ok) throw new Error(payload.error ?? "Jobs could not be loaded.");
      setJobs(payload.data ?? []); setPages(Math.max(1,payload.pagination?.pages ?? 1));
    } catch(e) { if(!signal?.aborted) setError(e instanceof Error?e.message:"Jobs could not be loaded."); }
    finally { if(!signal?.aborted) setLoading(false); }
  },[tenantId,page,status]);

  useEffect(()=>{ const controller=new AbortController(); const timer=window.setTimeout(()=>{ if(!controller.signal.aborted) void load(controller.signal); },0); return ()=>{ window.clearTimeout(timer); controller.abort(); }; },[load,refresh]);

  const counts=useMemo(()=>({
    active:jobs.filter(j=>!["COMPLETED","CANCELLED"].includes(j.status)).length,
    scheduled:jobs.filter(j=>j.status==="SCHEDULED").length,
    progress:jobs.filter(j=>["EN_ROUTE","IN_PROGRESS"].includes(j.status)).length,
    completed:jobs.filter(j=>j.status==="COMPLETED").length,
  }),[jobs]);
  const visible=jobs.filter(j=>`${j.jobCode} ${j.request?.requestCode??""} ${j.request?.customer?.name??""} ${j.request?.title??""}`.toLowerCase().includes(search.toLowerCase()));

  async function updateStatus(id:string,next:JobStatus) {
    if(!tenantId || !canUpdate) return;
    setSaving(id); setError("");
    try {
      const response=await fetch(`/api/jobs/${id}`,{method:"PATCH",headers:{"content-type":"application/json","x-tenant-id":tenantId},body:JSON.stringify({status:next})});
      const payload=await response.json();
      if(!response.ok) throw new Error(payload.error??"Status update failed.");
      setRefresh(v=>v+1);
    } catch(e) { setError(e instanceof Error?e.message:"Status update failed."); }
    finally { setSaving(""); }
  }

  async function saveSchedule() {
    if(!tenantId || !schedule) return;
    setSaving(schedule.id); setError("");
    try {
      const response=await fetch(`/api/jobs/${schedule.id}`,{method:"PATCH",headers:{"content-type":"application/json","x-tenant-id":tenantId},body:JSON.stringify({scheduledStart:schedule.start?new Date(schedule.start).toISOString():null,scheduledEnd:schedule.end?new Date(schedule.end).toISOString():null})});
      const payload=await response.json();
      if(!response.ok) throw new Error(payload.error??"Schedule could not be saved.");
      setSchedule(null); setRefresh(v=>v+1);
    } catch(e) { setError(e instanceof Error?e.message:"Schedule could not be saved."); }
    finally { setSaving(""); }
  }

  async function openAssignments(job: Job) {
    if (!tenantId || !canAssign) return;
    setAssignJob(job); setError(""); setMembershipId(""); setAssignNotes("");
    try {
      const response = await fetch("/api/technicians?page=1&pageSize=100&status=ACTIVE", { headers: { "x-tenant-id": tenantId }, cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Technicians could not be loaded.");
      setTechnicians(payload.data ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "Technicians could not be loaded."); }
  }

  async function addAssignment() {
    if (!tenantId || !assignJob || !membershipId) return;
    setSaving(assignJob.id); setError("");
    try {
      const response = await fetch(`/api/jobs/${assignJob.id}/assignments`, { method: "POST", headers: { "content-type": "application/json", "x-tenant-id": tenantId }, body: JSON.stringify({ membershipId, notes: assignNotes || null }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Technician could not be assigned.");
      setAssignJob(null); setRefresh(v => v + 1);
    } catch (e) { setError(e instanceof Error ? e.message : "Technician could not be assigned."); }
    finally { setSaving(""); }
  }

  async function removeAssignment(assignmentId: string) {
    if (!tenantId || !assignJob) return;
    setSaving(assignJob.id); setError("");
    try {
      const response = await fetch(`/api/jobs/${assignJob.id}/assignments/${assignmentId}`, { method: "DELETE", headers: { "x-tenant-id": tenantId } });
      if (!response.ok) { const payload = await response.json(); throw new Error(payload.error ?? "Assignment could not be removed."); }
      setAssignJob(null); setRefresh(v => v + 1);
    } catch (e) { setError(e instanceof Error ? e.message : "Assignment could not be removed."); }
    finally { setSaving(""); }
  }

  return <main className="module-page">
    <header className="module-heading">
      <div><div className="eyebrow">WORKSPACE / SERVICE DELIVERY</div><h1>Jobs & scheduling</h1><p>Coordinate approved work, track progress and manage service appointments.</p></div>
    </header>
    <section className="request-metrics">
      <div><span><Wrench size={15}/> ACTIVE JOBS</span><strong>{counts.active}</strong><small>In this view</small></div>
      <div><span><CalendarClock size={15}/> SCHEDULED</span><strong>{counts.scheduled}</strong><small>Awaiting dispatch</small></div>
      <div><span><Clock3 size={15}/> IN PROGRESS</span><strong>{counts.progress}</strong><small>En route or working</small></div>
      <div><span><CheckCircle2 size={15}/> COMPLETED</span><strong>{counts.completed}</strong><small>Closed jobs on page</small></div>
    </section>
    <section className="directory-panel">
      <div className="directory-toolbar">
        <label className="directory-search"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search job, request or customer" /></label>
        <select className="directory-select" value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="ALL">All statuses</option>{statuses.map(s=><option key={s} value={s}>{label(s)}</option>)}</select>
      </div>
      {error && <div role="alert" className="mx-5 mt-4 border border-[#704747] bg-[#2a2020] px-3 py-2 text-sm text-[#efb8b8]">{error}</div>}
      {loading ? <div className="directory-empty">Loading jobs…</div> : visible.length===0 ? <div className="directory-empty"><Wrench size={22}/><strong>No jobs found</strong><span>Jobs created from approved service requests will appear here.</span></div> :
      <div className="overflow-x-auto"><table className="directory-table"><thead><tr><th>JOB</th><th>CUSTOMER / REQUEST</th><th>SCHEDULE</th><th>TECHNICIANS</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>
      {visible.map(job=><tr key={job.id}><td><strong>{job.jobCode}</strong><small>{job.request?.requestCode??"Service request"}</small></td><td><strong>{job.request?.customer?.name??"—"}</strong><small>{job.request?.title??"—"}</small></td><td>{dateTime(job.scheduledStart)}</td><td>{job.assignments?.length?job.assignments.map(a=>a.membership.user.fullName).join(", "):"Unassigned"}</td><td><span className="status-pill">{label(job.status)}</span></td><td><div className="flex flex-wrap gap-2"><button className="table-action" disabled={!canUpdate||saving===job.id} onClick={()=>setSchedule({id:job.id,start:job.scheduledStart?new Date(job.scheduledStart).toISOString().slice(0,16):"",end:job.scheduledEnd?new Date(job.scheduledEnd).toISOString().slice(0,16):""})}>Schedule</button>{canAssign && <button className="table-action" disabled={saving===job.id} onClick={()=>void openAssignments(job)}><Users size={13}/> Assign</button>}<select aria-label={`Update status for ${job.jobCode}`} className="directory-select" disabled={!canUpdate||saving===job.id} value={job.status} onChange={e=>void updateStatus(job.id,e.target.value as JobStatus)}>{statuses.map(s=><option key={s} value={s}>{label(s)}</option>)}</select></div></td></tr>)}
      </tbody></table></div>}
      <div className="directory-pagination"><span>Page {page} of {pages}</span><div><button className="table-action" disabled={page<=1} onClick={()=>setPage(v=>v-1)}><ChevronLeft size={14}/></button><button className="table-action" disabled={page>=pages} onClick={()=>setPage(v=>v+1)}><ChevronRight size={14}/></button></div></div>
    </section>
    {schedule && <div className="modal-backdrop" role="presentation"><section className="module-modal" role="dialog" aria-modal="true" aria-labelledby="schedule-title"><div className="modal-heading"><div><div className="eyebrow">JOB PLANNING</div><h2 id="schedule-title">Schedule job</h2></div><button className="icon-action" onClick={()=>setSchedule(null)} aria-label="Close">×</button></div><div className="modal-form"><label>Start date and time<input type="datetime-local" value={schedule.start} onChange={e=>setSchedule(v=>v?{...v,start:e.target.value}:v)}/></label><label>End date and time<input type="datetime-local" value={schedule.end} min={schedule.start||undefined} onChange={e=>setSchedule(v=>v?{...v,end:e.target.value}:v)}/></label><div className="modal-actions"><button className="secondary-action" onClick={()=>setSchedule(null)}>Cancel</button><button className="primary-action" disabled={!!saving||!schedule.start||!schedule.end||schedule.end<=schedule.start} onClick={()=>void saveSchedule()}>{saving?"Saving…":"Save schedule"}</button></div></div></section></div>}
    {assignJob && <div className="modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!saving)setAssignJob(null);}}><section className="module-modal" role="dialog" aria-modal="true" aria-labelledby="assignment-title"><div className="modal-heading"><div><div className="eyebrow">FIELD OPERATIONS</div><h2 id="assignment-title">Technician assignments</h2><p>{assignJob.jobCode} · {assignJob.request?.customer?.name}</p></div><button className="icon-action" onClick={()=>setAssignJob(null)} aria-label="Close"><X size={16}/></button></div><div className="modal-form">
      <div className="text-xs font-semibold uppercase tracking-wider text-[#858b9a]">Current team</div>
      {assignJob.assignments.length ? assignJob.assignments.map(a=><div key={a.id} className="flex items-center justify-between border border-[#343943] px-3 py-2.5 text-sm"><span>{a.membership.user.fullName}</span><button className="table-action" disabled={!!saving} onClick={()=>void removeAssignment(a.id)}>Remove</button></div>) : <p className="text-sm text-[#858b9a]">No technicians assigned yet.</p>}
      <label>Assign technician<select className="directory-select w-full" value={membershipId} onChange={e=>setMembershipId(e.target.value)}><option value="">Select active technician</option>{technicians.filter(t=>!assignJob.assignments.some(a=>a.membership.id===t.id)).map(t=><option key={t.id} value={t.id}>{t.user.fullName} · {t.user.email}</option>)}</select></label>
      <label>Assignment notes<textarea className="w-full border border-[#343943] bg-[#171a20] p-2 text-sm" rows={2} maxLength={1000} value={assignNotes} onChange={e=>setAssignNotes(e.target.value)} placeholder="Optional instructions"/></label>
      {error && <div className="module-alert">{error}</div>}
      <div className="modal-actions"><button className="secondary-action" onClick={()=>setAssignJob(null)}>Close</button><button className="primary-action" disabled={!membershipId||!!saving} onClick={()=>void addAssignment()}>{saving?"Saving…":"Assign technician"}</button></div>
    </div></section></div>}
  </main>;
}
