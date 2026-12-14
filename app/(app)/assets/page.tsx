"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Archive, CalendarDays, CircleAlert, Plus, Search, ShieldCheck, Wrench, X } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";

type Customer = { id: string; name: string; customerCode: string };
type Asset = { id: string; assetCode: string; name: string; category: string; brand: string | null; model: string | null; serialNumber: string | null; warrantyExpiry: string | null; status: "ACTIVE" | "IN_REPAIR" | "RETIRED"; customer: Customer };
type ApiResult<T> = { data?: T; pagination?: { total: number; pages: number }; error?: string | { message?: string } };
const dateFormat = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" });

export default function AssetsPage() {
  const { data: auth } = useAuth();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [form, setForm] = useState({ customerId: "", name: "", category: "", brand: "", model: "", serialNumber: "", installationDate: "", warrantyExpiry: "", notes: "" });
  const tenantId = auth?.tenant.id;
  const canManage = auth?.permissions.includes("assets:manage") ?? false;

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!tenantId) return;
    try {
      const params = new URLSearchParams({ page: "1", pageSize: "100" });
      if (query.trim()) params.set("q", query.trim());
      const [assetResponse, customerResponse] = await Promise.all([
        fetch(`/api/assets?${params}`, { cache: "no-store", headers: { "x-tenant-id": tenantId }, signal }),
        fetch("/api/customers?page=1&limit=100&isActive=true", { cache: "no-store", headers: { "x-tenant-id": tenantId }, signal }),
      ]);
      const [assetPayload, customerPayload] = await Promise.all([assetResponse.json() as Promise<ApiResult<Asset[]>>, customerResponse.json() as Promise<ApiResult<Customer[]>>]);
      if (!assetResponse.ok) throw new Error(typeof assetPayload.error === "string" ? assetPayload.error : assetPayload.error?.message ?? "Assets could not be loaded.");
      setAssets(assetPayload.data ?? []); setCustomers(customerPayload.data ?? []);
    } catch (e) { if (!signal?.aborted) setError(e instanceof Error ? e.message : "Unable to load assets."); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [tenantId, query]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load, refreshKey]);
  const filtered = useMemo(() => assets.filter((asset) => status === "ALL" || asset.status === status), [assets, status]);
  const activeCount = assets.filter((a) => a.status === "ACTIVE").length;
  const repairCount = assets.filter((a) => a.status === "IN_REPAIR").length;
  const warrantyCount = assets.filter((a) => Boolean(a.warrantyExpiry)).length;

  async function createAsset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!tenantId) return; setSaving(true); setFormError("");
    try {
      const payload = { ...form, brand: form.brand || null, model: form.model || null, serialNumber: form.serialNumber || null, installationDate: form.installationDate || null, warrantyExpiry: form.warrantyExpiry || null, notes: form.notes || null };
      const response = await fetch("/api/assets", { method: "POST", headers: { "content-type": "application/json", "x-tenant-id": tenantId }, body: JSON.stringify(payload) });
      const result = await response.json() as ApiResult<Asset>;
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : result.error?.message ?? "Asset could not be created.");
      setOpen(false); setForm({ customerId: "", name: "", category: "", brand: "", model: "", serialNumber: "", installationDate: "", warrantyExpiry: "", notes: "" }); setRefreshKey((v) => v + 1);
    } catch (e) { setFormError(e instanceof Error ? e.message : "Asset could not be created."); }
    finally { setSaving(false); }
  }

  async function retireAsset(asset: Asset) {
    if (!tenantId || !window.confirm(`Retire ${asset.name} (${asset.assetCode})?`)) return;
    const response = await fetch(`/api/assets/${asset.id}`, { method: "DELETE", headers: { "x-tenant-id": tenantId } });
    if (!response.ok) { setError("Asset could not be retired. Please retry."); return; }
    setRefreshKey((v) => v + 1);
  }

  return <div className="module-page">
    <div className="module-heading"><div><div className="eyebrow">WORKSPACE / EQUIPMENT</div><h1>Assets</h1><p>Track installed equipment, ownership, condition and warranty coverage.</p></div>{canManage && <button className="primary-action" onClick={() => { setFormError(""); setOpen(true); }}><Plus size={15}/> Register asset</button>}</div>
    <div className="asset-metrics">
      <div><span><Archive size={15}/> TOTAL ASSETS</span><strong>{assets.length}</strong><small>Registered in this workspace</small></div>
      <div><span><ShieldCheck size={15}/> ACTIVE</span><strong>{activeCount}</strong><small>In service</small></div>
      <div><span><Wrench size={15}/> IN REPAIR</span><strong>{repairCount}</strong><small>Currently under maintenance</small></div>
      <div><span><CalendarDays size={15}/> WARRANTY WATCH</span><strong>{warrantyCount}</strong><small>With warranty dates recorded</small></div>
    </div>
    <section className="directory-panel asset-panel">
      <div className="directory-toolbar"><label className="directory-search"><Search size={15}/><input value={query} onChange={(e) => { setLoading(true); setQuery(e.target.value); }} placeholder="Search asset, code or serial number" aria-label="Search assets"/>{query && <button onClick={() => setQuery("")} aria-label="Clear search"><X size={14}/></button>}</label><label className="directory-filter"><select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter assets"><option value="ALL">All statuses</option><option value="ACTIVE">Active</option><option value="IN_REPAIR">In repair</option><option value="RETIRED">Retired</option></select></label></div>
      {error && <div className="module-alert" role="alert"><CircleAlert size={15}/>{error}<button onClick={() => { setLoading(true); setRefreshKey((v) => v + 1); }}>Retry</button></div>}
      <div className="directory-table-wrap"><table className="directory-table asset-table"><thead><tr><th>ASSET</th><th>CUSTOMER</th><th>SERIAL NUMBER</th><th>WARRANTY</th><th>STATUS</th><th/></tr></thead><tbody>
        {loading ? <tr><td colSpan={6} className="directory-empty">Loading asset register…</td></tr> : filtered.length ? filtered.map((asset) => <tr key={asset.id}><td><div className="customer-identity"><span className="customer-avatar"><Archive size={15}/></span><span><strong>{asset.name}</strong><small>{asset.assetCode} · {asset.category}{asset.brand ? ` · ${asset.brand}` : ""}</small></span></div></td><td><div className="customer-contact"><strong>{asset.customer?.name ?? "—"}</strong><span>{asset.customer?.customerCode ?? ""}</span></div></td><td>{asset.serialNumber || "—"}</td><td className="date-cell">{asset.warrantyExpiry ? dateFormat.format(new Date(asset.warrantyExpiry)) : "Not recorded"}</td><td><span className={`customer-status ${asset.status === "ACTIVE" ? "is-active" : "is-archived"}`}><span/>{asset.status.replaceAll("_", " ")}</span></td><td className="row-action-cell">{canManage && asset.status !== "RETIRED" && <button className="row-action" onClick={() => void retireAsset(asset)}>Retire</button>}</td></tr>) : <tr><td colSpan={6} className="directory-empty"><span className="empty-icon"><Archive size={20}/></span><strong>No assets found</strong><span>{query ? "Try a different search term." : "Register equipment against a customer to start tracking its service history."}</span>{canManage && !query && <button className="secondary-action" onClick={() => setOpen(true)}><Plus size={14}/> Register first asset</button>}</td></tr>}
      </tbody></table></div>
      <div className="directory-pagination"><span>Showing {filtered.length} of {assets.length} loaded assets</span><span>Tenant-scoped records</span></div>
    </section>
    {open && <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) setOpen(false); }}><section className="customer-modal" role="dialog" aria-modal="true" aria-labelledby="asset-modal-title"><div className="modal-heading"><div><div className="eyebrow">EQUIPMENT REGISTER</div><h2 id="asset-modal-title">Register asset</h2><p>Link equipment to an active customer.</p></div><button className="modal-close" onClick={() => setOpen(false)} disabled={saving} aria-label="Close"><X size={17}/></button></div>
      <form className="customer-form" onSubmit={createAsset}><label className="form-field"><span>Customer <i>*</i></span><select required value={form.customerId} onChange={(e) => setForm((v) => ({...v, customerId:e.target.value}))}><option value="">Select customer</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.customerCode}</option>)}</select></label><div className="form-grid"><label className="form-field"><span>Asset name <i>*</i></span><input required minLength={2} maxLength={120} value={form.name} onChange={(e) => setForm((v) => ({...v,name:e.target.value}))} placeholder="e.g. Split AC unit"/></label><label className="form-field"><span>Category <i>*</i></span><input required minLength={2} maxLength={80} value={form.category} onChange={(e) => setForm((v) => ({...v,category:e.target.value}))} placeholder="HVAC, appliance…"/></label></div><div className="form-grid"><label className="form-field"><span>Brand</span><input maxLength={80} value={form.brand} onChange={(e) => setForm((v) => ({...v,brand:e.target.value}))}/></label><label className="form-field"><span>Model</span><input maxLength={80} value={form.model} onChange={(e) => setForm((v) => ({...v,model:e.target.value}))}/></label></div><label className="form-field"><span>Serial number</span><input maxLength={120} value={form.serialNumber} onChange={(e) => setForm((v) => ({...v,serialNumber:e.target.value}))}/></label><div className="form-grid"><label className="form-field"><span>Installation date</span><input type="date" value={form.installationDate} onChange={(e) => setForm((v) => ({...v,installationDate:e.target.value}))}/></label><label className="form-field"><span>Warranty expiry</span><input type="date" value={form.warrantyExpiry} onChange={(e) => setForm((v) => ({...v,warrantyExpiry:e.target.value}))}/></label></div><label className="form-field"><span>Notes</span><textarea rows={2} maxLength={2000} value={form.notes} onChange={(e) => setForm((v) => ({...v,notes:e.target.value}))} placeholder="Installation details or service notes"/></label>{formError && <div className="module-alert"><CircleAlert size={15}/>{formError}</div>}<div className="modal-actions"><button type="button" className="secondary-action" onClick={() => setOpen(false)} disabled={saving}>Cancel</button><button className="primary-action" disabled={saving || customers.length === 0}>{saving ? "Saving…" : "Register asset"}</button></div>{customers.length === 0 && <p className="form-hint">Add an active customer before registering an asset.</p>}</form>
    </section></div>}
  </div>;
}
