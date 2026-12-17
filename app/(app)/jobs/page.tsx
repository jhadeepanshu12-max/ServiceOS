"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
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
type RequestOption = { id: string; requestCode: string; title: string; customer: { name: string }; jobs?: { id: string }[] };
const statuses: JobStatus[] = ["SCHEDULED","ASSIGNED","EN_ROUTE","IN_PROGRESS","ON_HOLD","COMPLETED","CANCELLED"];
const label = (s: string) => s.replaceAll("_"," ").toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());
const dateTime = (v: string | null) => v ? new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short"}).format(new Date(v)) : "Not scheduled";

export default function JobsPage() {
  const { data: auth } = useAuth();
  const tenantId = auth?.tenant.id;
  const permissions = auth?.permissions ?? [];
  const canUpdate = permissions.includes("jobs:update");
  const canAssign = permissions.includes("jobs:assign");
  const canCreate = permissions.includes("jobs:create");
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
  const [showCreate,setShowCreate] = useState(false);
  const [approvedRequests,setApprovedRequests] = useState<RequestOption[]>([]);
  const [requestId,setRequestId] = useState("");
  const [jobStart,setJobStart] = useState("");
  const [jobEnd,setJobEnd] = useState("");
  const [jobInternalNotes,setJobInternalNotes] = useState("");
  const [jobCustomerNotes,setJobCustomerNotes] = useState("");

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

  async function openCreateJob() {
    if (!tenantId || !canCreate) return;
    setError("");
    try {
      const response = await fetch("/api/service-requests?status=APPROVED&page=1&pageSize=100", { headers: { "x-tenant-id": tenantId }, cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Approved requests could not be loaded.");
      const available = (payload.data ?? []).filter((item: RequestOption) => !item.jobs?.length);
      setApprovedRequests(available); setRequestId(available[0]?.id ?? ""); setShowCreate(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Approved requests could not be loaded."); }
  }

  async function createJob(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tenantId || !requestId) return;
    setSaving("create"); setError("");
    try {
      const response = await fetch("/api/jobs", { method: "POST", headers: { "content-type": "application/json", "x-tenant-id": tenantId }, body: JSON.stringify({
        requestId, scheduledStart: jobStart ? new Date(jobStart).toISOString() : null,
        scheduledEnd: jobEnd ? new Date(jobEnd).toISOString() : null,
        internalNotes: jobInternalNotes || null, customerNotes: jobCustomerNotes || null,
      }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Job could not be created.");
      setShowCreate(false); setRequestId(""); setJobStart(""); setJobEnd(""); setJobInternalNotes(""); setJobCustomerNotes("");
      setPage(1); setStatus("ALL"); setRefresh((value) => value + 1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Job could not be created."); }
    finally { setSaving(""); }
  }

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
      {canCreate && <button onClick={() => void openCreateJob()} className="h-10 border border-[#59665d] bg-[#dce5dc] px-4 text-[12px] font-semibold text-[#182019] transition hover:bg-white">Create job</button>}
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
    {showCreate && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && saving !== "create") setShowCreate(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="create-job-title" className="w-full max-w-xl border border-[#3a4149] bg-[#171b20] p-6 shadow-2xl">
        <div className="mb-5"><p className="text-[9px] font-semibold tracking-[0.18em] text-[#8e9b91]">SERVICE DELIVERY / WORK ORDER</p><h2 id="create-job-title" className="mt-2 text-xl font-semibold">Create job</h2><p className="mt-1 text-xs text-[#9299a3]">Choose an approved request without an existing job.</p></div>
        {approvedRequests.length === 0 ? <div className="border border-[#454b54] bg-[#111519] p-4 text-sm text-[#aeb5bf]">No approved requests are available for job creation.</div> : <form onSubmit={createJob} className="space-y-4">
          <label className="block text-xs text-[#b7bdc5]">Approved service request<select required value={requestId} onChange={(e) => setRequestId(e.target.value)} className="mt-1.5 h-11 w-full border border-[#3a4149] bg-[#101317] px-3 text-sm text-white outline-none"><option value="">Select request</option>{approvedRequests.map((item) => <option key={item.id} value={item.id}>{item.requestCode} — {item.customer?.name} · {item.title}</option>)}</select></label>
          <div className="grid gap-3 sm:grid-cols-2"><label className="block text-xs text-[#b7bdc5]">Scheduled start<input type="datetime-local" value={jobStart} onChange={(e) => setJobStart(e.target.value)} className="mt-1.5 h-10 w-full border border-[#3a4149] bg-[#101317] px-3 text-sm text-white" /></label><label className="block text-xs text-[#b7bdc5]">Scheduled end<input type="datetime-local" min={jobStart || undefined} value={jobEnd} onChange={(e) => setJobEnd(e.target.value)} className="mt-1.5 h-10 w-full border border-[#3a4149] bg-[#101317] px-3 text-sm text-white" /></label></div>
          <label className="block text-xs text-[#b7bdc5]">Internal notes<textarea maxLength={3000} value={jobInternalNotes} onChange={(e) => setJobInternalNotes(e.target.value)} rows={2} className="mt-1.5 w-full border border-[#3a4149] bg-[#101317] p-3 text-sm text-white" /></label>
          <label className="block text-xs text-[#b7bdc5]">Customer notes<textarea maxLength={3000} value={jobCustomerNotes} onChange={(e) => setJobCustomerNotes(e.target.value)} rows={2} className="mt-1.5 w-full border border-[#3a4149] bg-[#101317] p-3 text-sm text-white" /></label>
          <div className="flex justify-end gap-2 border-t border-[#303740] pt-4"><button type="button" onClick={() => setShowCreate(false)} disabled={saving === "create"} className="h-10 border border-[#414852] px-4 text-xs text-[#c0c5cc]">Cancel</button><button type="submit" disabled={saving === "create" || !requestId} className="h-10 bg-[#dce5dc] px-5 text-xs font-semibold text-[#182019] disabled:opacity-50">{saving === "create" ? "Creating..." : "Create job"}</button></div>
        </form>}
      </section>
    </div>}
  </main>;
}
