 "use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  AlertCircle, ArrowRight, CalendarClock, Check, ChevronLeft, ChevronRight,
  ClipboardList, Clock3, Plus, Search, SlidersHorizontal, Wrench, X,
} from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";

type Priority = "LOW" | "NORMAL" | "HIGH" | "URGENT";
type RequestStatus = "NEW" | "TRIAGED" | "QUOTED" | "APPROVED" | "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
type Customer = { id: string; name: string; customerCode: string; isActive?: boolean };
type Asset = { id: string; name: string; assetCode: string; customerId: string };
type ServiceRequest = {
  id: string; requestCode: string; title: string; description: string | null;
  priority: Priority; status: RequestStatus; source: string; reportedAt: string;
  customer: { id: string; name: string; customerCode: string };
  asset: { id: string; name: string; assetCode: string } | null;
  jobs?: { id: string; jobCode: string; status: string }[];
};
type ApiResult<T> = { data?: T; error?: string; pagination?: { page: number; pageSize: number; total: number; pages: number } };

const statuses: RequestStatus[] = ["NEW","TRIAGED","QUOTED","APPROVED","SCHEDULED","IN_PROGRESS","COMPLETED","CANCELLED"];
const priorities: Priority[] = ["LOW","NORMAL","HIGH","URGENT"];
const dateTime = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const pretty = (value: string) => value.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

export default function ServiceRequestsPage() {
  const { data: auth } = useAuth();
  const tenantId = auth?.tenant.id;
  const permissions = auth?.permissions ?? [];
  const canCreate = permissions.includes("requests:create");
  const canUpdate = permissions.includes("requests:update");
  const canCreateJob = permissions.includes("jobs:create");
  const [items, setItems] = useState<ServiceRequest[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<ServiceRequest | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({ title: "", description: "", priority: "NORMAL" as Priority });
  const [form, setForm] = useState({ customerId: "", assetId: "", title: "", description: "", priority: "NORMAL" as Priority, source: "MANUAL" });

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!tenantId) return;
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: "20" });
      if (status !== "ALL") params.set("status", status);
      if (search.trim()) params.set("search", search.trim());
      const response = await fetch(`/api/service-requests?${params}`, { cache: "no-store", headers: { "x-tenant-id": tenantId }, signal });
      const result = await response.json() as ApiResult<ServiceRequest[]>;
      if (!response.ok) throw new Error(result.error ?? "Service requests could not be loaded.");
      setItems(result.data ?? []); setTotal(result.pagination?.total ?? 0); setPages(Math.max(1, result.pagination?.pages ?? 1));
    } catch (e) {
      if (signal?.aborted) return;
      setError(e instanceof Error ? e.message : "Service requests could not be loaded.");
    } finally { if (!signal?.aborted) setLoading(false); }
  }, [tenantId, page, status, search]);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) return load(controller.signal);
      return undefined;
    });
    return () => controller.abort();
  }, [load, refreshKey]);

  useEffect(() => {
    if (!tenantId) return;
    const headers = { "x-tenant-id": tenantId };
    void Promise.all([
      fetch("/api/customers?page=1&limit=100&isActive=true", { headers, cache: "no-store" }).then((r) => r.json()),
      fetch("/api/assets?page=1&pageSize=100", { headers, cache: "no-store" }).then((r) => r.json()),
    ]).then(([customerResult, assetResult]) => {
      setCustomers((customerResult.data ?? []) as Customer[]);
      setAssets((assetResult.data ?? []) as Asset[]);
    }).catch(() => undefined);
  }, [tenantId]);

  const counts = useMemo(() => ({
    new: items.filter((item) => item.status === "NEW").length,
    urgent: items.filter((item) => item.priority === "URGENT" && !["COMPLETED","CANCELLED"].includes(item.status)).length,
    active: items.filter((item) => !["COMPLETED","CANCELLED"].includes(item.status)).length,
  }), [items]);
  const customerAssets = assets.filter((asset) => asset.customerId === form.customerId);

  async function createRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tenantId) return;
    setSaving(true); setFormError("");
    try {
      const response = await fetch("/api/service-requests", {
        method: "POST", headers: { "content-type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ ...form, assetId: form.assetId || null, description: form.description.trim() || null }),
      });
      const result = await response.json() as ApiResult<ServiceRequest>;
      if (!response.ok) throw new Error(result.error ?? "Request could not be created.");
      setCreateOpen(false); setForm({ customerId: "", assetId: "", title: "", description: "", priority: "NORMAL", source: "MANUAL" });
      setPage(1); setRefreshKey((v) => v + 1);
    } catch (e) { setFormError(e instanceof Error ? e.message : "Request could not be created."); }
    finally { setSaving(false); }
  }

  function beginEdit() {
    if (!selected || !canUpdate) return;
    setEditForm({ title: selected.title, description: selected.description ?? "", priority: selected.priority });
    setFormError("");
    setEditing(true);
  }

  async function saveRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tenantId || !selected || !canUpdate) return;
    setSaving(true); setFormError("");
    try {
      const response = await fetch(`/api/service-requests/${selected.id}`, {
        method: "PATCH", headers: { "content-type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ title: editForm.title.trim(), description: editForm.description.trim() || null, priority: editForm.priority }),
      });
      const result = await response.json() as ApiResult<ServiceRequest>;
      if (!response.ok) throw new Error(result.error ?? "Request could not be updated.");
      setSelected(current => current ? { ...current, title: editForm.title.trim(), description: editForm.description.trim() || null, priority: editForm.priority } : current);
      setEditing(false); setRefreshKey(v => v + 1);
    } catch (e) { setFormError(e instanceof Error ? e.message : "Request could not be updated."); }
    finally { setSaving(false); }
  }

  async function updateStatus(nextStatus: RequestStatus) {
    if (!tenantId || !selected || !canUpdate) return;
    setSaving(true); setFormError("");
    try {
      const response = await fetch(`/api/service-requests/${selected.id}`, {
        method: "PATCH", headers: { "content-type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ status: nextStatus }),
      });
      const result = await response.json() as ApiResult<ServiceRequest>;
      if (!response.ok) throw new Error(result.error ?? "Status could not be updated.");
      setSelected((current) => current ? { ...current, status: nextStatus } : current);
      setRefreshKey((v) => v + 1);
    } catch (e) { setFormError(e instanceof Error ? e.message : "Status could not be updated."); }
    finally { setSaving(false); }
  }

  async function convertToJob() {
    if (!tenantId || !selected || !canCreateJob) return;
    setSaving(true); setFormError("");
    try {
      const response = await fetch("/api/jobs", {
        method: "POST", headers: { "content-type": "application/json", "x-tenant-id": tenantId },
        body: JSON.stringify({ requestId: selected.id }),
      });
      const result = await response.json() as ApiResult<{ id: string; jobCode: string }>;
      if (!response.ok) throw new Error(result.error ?? "Job could not be created.");
      setSelected((current) => current ? { ...current, status: "SCHEDULED", jobs: [{ id: result.data!.id, jobCode: result.data!.jobCode, status: "SCHEDULED" }] } : current);
      setRefreshKey((v) => v + 1);
    } catch (e) { setFormError(e instanceof Error ? e.message : "Job could not be created."); }
    finally { setSaving(false); }
  }

  return <div className="module-page">
    <div className="module-heading">
      <div><div className="eyebrow">WORKSPACE / SERVICE DELIVERY</div><h1>Service requests</h1><p>Capture issues, triage priority and move approved work into scheduling.</p></div>
      {canCreate && <button className="primary-action" onClick={() => { setFormError(""); setCreateOpen(true); }}><Plus size={15}/> New request</button>}
    </div>

    <div className="request-metrics">
      <div><span><ClipboardList size={15}/> TOTAL REQUESTS</span><strong>{total}</strong><small>Matching this view</small></div>
      <div><span><Clock3 size={15}/> NEW ON PAGE</span><strong>{counts.new}</strong><small>Awaiting triage</small></div>
      <div><span><AlertCircle size={15}/> URGENT ON PAGE</span><strong>{counts.urgent}</strong><small>Needs priority attention</small></div>
      <div><span><Wrench size={15}/> ACTIVE ON PAGE</span><strong>{counts.active}</strong><small>Not yet closed</small></div>
    </div>

    <section className="directory-panel">
      <div className="directory-toolbar">
        <label className="directory-search"><Search size={15}/><input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search request, customer or asset" aria-label="Search service requests"/>{search && <button onClick={() => setSearch("")} aria-label="Clear search"><X size={14}/></button>}</label>
        <label className="directory-filter"><SlidersHorizontal size={14}/><select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Filter by request status"><option value="ALL">All statuses</option>{statuses.map((s) => <option key={s} value={s}>{pretty(s)}</option>)}</select></label>
      </div>
      {error && <div className="module-alert" role="alert"><AlertCircle size={15}/>{error}<button onClick={() => setRefreshKey((v) => v + 1)}>Retry</button></div>}
      <div className="directory-table-wrap"><table className="directory-table request-table">
        <thead><tr><th>REQUEST</th><th>CUSTOMER / ASSET</th><th>PRIORITY</th><th>REPORTED</th><th>STATUS</th><th/></tr></thead>
        <tbody>
          {loading ? <tr><td colSpan={6} className="directory-empty"><span className="loading-pip"/> Loading service requests…</td></tr> :
            items.length ? items.map((item) => <tr key={item.id}>
              <td><div className="customer-identity"><span className="customer-avatar"><ClipboardList size={15}/></span><span><strong>{item.title}</strong><small>{item.requestCode}</small></span></div></td>
              <td><div className="customer-contact"><strong>{item.customer.name}</strong><span>{item.asset ? `${item.asset.name} · ${item.asset.assetCode}` : "No asset linked"}</span></div></td>
              <td><span className={`request-priority priority-${item.priority.toLowerCase()}`}>{pretty(item.priority)}</span></td>
              <td className="date-cell">{dateTime.format(new Date(item.reportedAt))}</td>
              <td><span className={`request-status status-${item.status.toLowerCase()}`}>{pretty(item.status)}</span></td>
              <td className="row-action-cell"><button className="row-action" onClick={() => { setSelected(item); setEditing(false); setFormError(""); }}>View details</button></td>
            </tr>) :
            <tr><td colSpan={6} className="directory-empty"><span className="empty-icon"><ClipboardList size={20}/></span><strong>{search || status !== "ALL" ? "No matching requests" : "No service requests yet"}</strong><span>Create a request to start tracking a customer issue through resolution.</span>{canCreate && !search && status === "ALL" && <button className="secondary-action" onClick={() => setCreateOpen(true)}><Plus size={14}/> Create first request</button>}</td></tr>}
        </tbody>
      </table></div>
      <div className="directory-pagination"><span>Showing {items.length ? (page - 1) * 20 + 1 : 0}–{Math.min(page * 20, total)} of {total} requests</span><div><button disabled={page <= 1 || loading} onClick={() => setPage((v) => Math.max(1, v - 1))} aria-label="Previous page"><ChevronLeft size={15}/></button><span>Page {page} of {pages}</span><button disabled={page >= pages || loading} onClick={() => setPage((v) => Math.min(pages, v + 1))} aria-label="Next page"><ChevronRight size={15}/></button></div></div>
    </section>

    {createOpen && <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) setCreateOpen(false); }}><section className="customer-modal" role="dialog" aria-modal="true" aria-labelledby="request-create-title">
      <div className="modal-heading"><div><div className="eyebrow">SERVICE INTAKE</div><h2 id="request-create-title">Create service request</h2><p>Record the issue and link it to a customer.</p></div><button className="modal-close" onClick={() => setCreateOpen(false)} disabled={saving} aria-label="Close"><X size={17}/></button></div>
      <form className="customer-form" onSubmit={createRequest}>
        <label className="form-field"><span>Customer <i>*</i></span><select required value={form.customerId} onChange={(e) => setForm((v) => ({ ...v, customerId: e.target.value, assetId: "" }))}><option value="">Select active customer</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.customerCode}</option>)}</select></label>
        <label className="form-field"><span>Related asset</span><select value={form.assetId} onChange={(e) => setForm((v) => ({ ...v, assetId: e.target.value }))} disabled={!form.customerId}><option value="">No specific asset</option>{customerAssets.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.assetCode}</option>)}</select></label>
        <label className="form-field"><span>Issue title <i>*</i></span><input required minLength={3} maxLength={160} value={form.title} onChange={(e) => setForm((v) => ({ ...v, title: e.target.value }))} placeholder="e.g. Air conditioner not cooling"/></label>
        <label className="form-field"><span>Description</span><textarea rows={3} maxLength={4000} value={form.description} onChange={(e) => setForm((v) => ({ ...v, description: e.target.value }))} placeholder="Describe symptoms, access details or customer notes"/></label>
        <div className="form-grid"><label className="form-field"><span>Priority</span><select value={form.priority} onChange={(e) => setForm((v) => ({ ...v, priority: e.target.value as Priority }))}>{priorities.map((p) => <option key={p} value={p}>{pretty(p)}</option>)}</select></label><label className="form-field"><span>Source</span><select value={form.source} onChange={(e) => setForm((v) => ({ ...v, source: e.target.value }))}><option value="MANUAL">Manual</option><option value="PHONE">Phone</option><option value="EMAIL">Email</option><option value="WEB">Website</option></select></label></div>
        {formError && <div className="module-alert"><AlertCircle size={15}/>{formError}</div>}
        <div className="modal-actions"><button type="button" className="secondary-action" onClick={() => setCreateOpen(false)} disabled={saving}>Cancel</button><button className="primary-action" disabled={saving || customers.length === 0}>{saving ? "Creating…" : "Create request"}</button></div>
        {customers.length === 0 && <p className="form-hint">Create an active customer before raising a service request.</p>}
      </form>
    </section></div>}

    {selected && <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) setSelected(null); }}><section className="customer-modal request-detail-modal" role="dialog" aria-modal="true" aria-labelledby="request-detail-title">
      <div className="modal-heading"><div><div className="eyebrow">{selected.requestCode}</div><h2 id="request-detail-title">{selected.title}</h2><p>{selected.customer.name} · Reported {dateTime.format(new Date(selected.reportedAt))}</p></div><button className="modal-close" onClick={() => setSelected(null)} disabled={saving} aria-label="Close"><X size={17}/></button></div>
      <div className="request-detail-body">
        {editing ? <form className="customer-form" onSubmit={saveRequest}>
          <label className="form-field"><span>Request title <i>*</i></span><input required minLength={3} maxLength={160} value={editForm.title} onChange={e=>setEditForm(v=>({...v,title:e.target.value}))}/></label>
          <label className="form-field"><span>Description</span><textarea rows={4} maxLength={4000} value={editForm.description} onChange={e=>setEditForm(v=>({...v,description:e.target.value}))}/></label>
          <label className="form-field"><span>Priority</span><select value={editForm.priority} onChange={e=>setEditForm(v=>({...v,priority:e.target.value as Priority}))}>{priorities.map(p=><option key={p} value={p}>{pretty(p)}</option>)}</select></label>
          {formError && <div className="module-alert"><AlertCircle size={15}/>{formError}</div>}
          <div className="modal-actions"><button type="button" className="secondary-action" disabled={saving} onClick={()=>setEditing(false)}>Cancel</button><button className="primary-action" disabled={saving}>{saving?"Saving…":"Save changes"}</button></div>
        </form> : <>
          <div className="request-detail-grid"><div><small>PRIORITY</small><strong className={`request-priority priority-${selected.priority.toLowerCase()}`}>{pretty(selected.priority)}</strong></div><div><small>STATUS</small><strong>{pretty(selected.status)}</strong></div><div><small>ASSET</small><strong>{selected.asset?.name ?? "Not linked"}</strong></div><div><small>SOURCE</small><strong>{pretty(selected.source)}</strong></div></div>
          <div className="request-description"><small>DESCRIPTION</small><p>{selected.description || "No additional description provided."}</p></div>
          {selected.jobs?.length ? <div className="request-job-linked"><Check size={15}/> Job created: <strong>{selected.jobs[0].jobCode}</strong></div> : null}
          {canUpdate && <label className="form-field"><span>Update request status</span><select disabled={saving} value={selected.status} onChange={(e) => void updateStatus(e.target.value as RequestStatus)}>{statuses.map((s) => <option key={s} value={s}>{pretty(s)}</option>)}</select></label>}
          {formError && <div className="module-alert"><AlertCircle size={15}/>{formError}</div>}
        </>}
      </div>
      {!editing && <div className="modal-actions">{canUpdate && <button className="secondary-action" disabled={saving} onClick={beginEdit}>Edit request</button>}{canCreateJob && selected.status === "APPROVED" && !selected.jobs?.length && <button className="primary-action" disabled={saving} onClick={() => void convertToJob()}><CalendarClock size={14}/> {saving ? "Creating job…" : "Convert to job"} <ArrowRight size={14}/></button>}<button className="secondary-action" onClick={() => setSelected(null)}>Close</button></div>}
    </section></div>}
  </div>;
}
