"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Building2, Check, ChevronLeft, ChevronRight, CircleAlert, Plus, Search, SlidersHorizontal, UserRound, Users, X } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";

type Customer = {
  id: string;
  customerCode: string;
  type: "INDIVIDUAL" | "BUSINESS";
  name: string;
  email: string | null;
  phone: string;
  alternatePhone: string | null;
  isActive: boolean;
  createdAt: string;
};
type CustomerPayload = { data?: Customer[]; pagination?: { page: number; limit: number; total: number; pages: number }; error?: { message?: string } };

const numberFormat = new Intl.NumberFormat("en-IN");
const dateFormat = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" });

export default function CustomersPage() {
  const { data: auth } = useAuth();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"true" | "false" | "all">("true");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [form, setForm] = useState({ type: "INDIVIDUAL" as Customer["type"], name: "", email: "", phone: "", alternatePhone: "", notes: "" });
  const tenantId = auth?.tenant.id;
  const canCreate = auth?.permissions.includes("customers:create") ?? false;
  const canArchive = auth?.permissions.includes("customers:delete") ?? false;

  useEffect(() => {
    if (!tenantId) return;
    const selectedTenantId = tenantId;
    const controller = new AbortController();
    async function load() {
      setError("");
      try {
        const params = new URLSearchParams({ page: String(page), limit: "20" });
        if (search.trim()) params.set("search", search.trim());
        if (status !== "all") params.set("isActive", status);
        const response = await fetch(`/api/customers?${params.toString()}`, {
          cache: "no-store",
          headers: { "x-tenant-id": selectedTenantId },
          signal: controller.signal,
        });
        const payload = (await response.json()) as CustomerPayload;
        if (!response.ok) throw new Error(payload.error?.message ?? "Customers could not be loaded.");
        setCustomers(payload.data ?? []);
        setTotal(payload.pagination?.total ?? 0);
        setPages(Math.max(1, payload.pagination?.pages ?? 1));
      } catch (caught) {
        if (controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : "Customers could not be loaded.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [tenantId, page, search, status, reloadKey]);

  const activeCount = useMemo(() => customers.filter((customer) => customer.isActive).length, [customers]);

  async function createCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tenantId) return;
    setSaving(true);
    setFormError("");
    try {
      const response = await fetch("/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json", "x-tenant-id": auth.tenant.id },
        body: JSON.stringify({ ...form, email: form.email.trim() || null, alternatePhone: form.alternatePhone.trim() || null, notes: form.notes.trim() || null }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message ?? "Customer could not be created.");
      setForm({ type: "INDIVIDUAL", name: "", email: "", phone: "", alternatePhone: "", notes: "" });
      setModalOpen(false);
      setPage(1);
      setReloadKey((value) => value + 1);
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : "Customer could not be created.");
    } finally {
      setSaving(false);
    }
  }

  async function archiveCustomer(customer: Customer) {
    if (!auth?.tenant.id || !window.confirm(`Archive ${customer.name}? They will no longer appear in the active customer list.`)) return;
    try {
      const response = await fetch(`/api/customers/${customer.id}`, { method: "DELETE", headers: { "x-tenant-id": auth.tenant.id } });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message ?? "Customer could not be archived.");
      setReloadKey((value) => value + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Customer could not be archived.");
    }
  }

  return (
    <div className="module-page">
      <div className="module-heading">
        <div>
          <div className="eyebrow">WORKSPACE / DIRECTORY</div>
          <h1>Customers</h1>
          <p>Manage customer relationships and the details behind every service visit.</p>
        </div>
        {canCreate && <button className="primary-action" onClick={() => { setFormError(""); setModalOpen(true); }}><Plus size={15} /> Add customer</button>}
      </div>

      <div className="directory-summary">
        <div className="directory-summary-main"><span className="summary-icon"><Users size={17} /></span><div><strong>{numberFormat.format(total)}</strong><span>Customers in this workspace</span></div></div>
        <div className="directory-summary-note"><span className="summary-dot" /> {numberFormat.format(activeCount)} active on this page</div>
      </div>

      <section className="directory-panel">
        <div className="directory-toolbar">
          <label className="directory-search"><Search size={15} /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search name, email, phone or customer ID" aria-label="Search customers" />{search && <button onClick={() => setSearch("")} aria-label="Clear search"><X size={14} /></button>}</label>
          <label className="directory-filter"><SlidersHorizontal size={14} /><select value={status} onChange={(event) => { setStatus(event.target.value as typeof status); setPage(1); }} aria-label="Filter by status"><option value="true">Active customers</option><option value="false">Archived customers</option><option value="all">All customers</option></select></label>
        </div>

        {error && <div className="module-alert" role="alert"><CircleAlert size={15} /><span>{error}</span><button onClick={() => { setLoading(true); setReloadKey((value) => value + 1); }}>Retry</button></div>}

        <div className="directory-table-wrap">
          <table className="directory-table">
            <thead><tr><th>CUSTOMER</th><th>CONTACT</th><th>CUSTOMER TYPE</th><th>ADDED</th><th>STATUS</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={6} className="directory-empty"><span className="loading-pip" /> Loading customer records…</td></tr> : customers.length ? customers.map((customer) => (
                <tr key={customer.id}>
                  <td><div className="customer-identity"><span className="customer-avatar">{customer.type === "BUSINESS" ? <Building2 size={16} /> : <UserRound size={16} />}</span><span><strong>{customer.name}</strong><small>{customer.customerCode}</small></span></div></td>
                  <td><div className="customer-contact"><strong>{customer.phone}</strong><span>{customer.email || "No email provided"}</span></div></td>
                  <td><span className="type-label">{customer.type === "BUSINESS" ? "Business" : "Individual"}</span></td>
                  <td className="date-cell">{dateFormat.format(new Date(customer.createdAt))}</td>
                  <td><span className={`customer-status ${customer.isActive ? "is-active" : "is-archived"}`}><span />{customer.isActive ? "Active" : "Archived"}</span></td>
                  <td className="row-action-cell">{canArchive && customer.isActive && <button className="row-action" onClick={() => void archiveCustomer(customer)} title={`Archive ${customer.name}`}>Archive</button>}</td>
                </tr>
              )) : <tr><td colSpan={6} className="directory-empty"><span className="empty-icon"><Users size={20} /></span><strong>{search ? "No matching customers" : status === "false" ? "No archived customers" : "No customers yet"}</strong><span>{search ? "Try another name, email, phone number or customer ID." : "Add your first customer to start building your service directory."}</span>{!search && status !== "false" && canCreate && <button className="secondary-action" onClick={() => setModalOpen(true)}><Plus size={14} /> Add first customer</button>}</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="directory-pagination"><span>Showing {customers.length ? (page - 1) * 20 + 1 : 0}–{Math.min(page * 20, total)} of {numberFormat.format(total)} customers</span><div><button disabled={page <= 1 || loading} onClick={() => setPage((value) => Math.max(1, value - 1))} aria-label="Previous page"><ChevronLeft size={15} /></button><span>Page {page} of {pages}</span><button disabled={page >= pages || loading} onClick={() => setPage((value) => Math.min(pages, value + 1))} aria-label="Next page"><ChevronRight size={15} /></button></div></div>
      </section>

      {modalOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setModalOpen(false); }}><section className="customer-modal" role="dialog" aria-modal="true" aria-labelledby="customer-modal-title">
        <div className="modal-heading"><div><div className="eyebrow">CUSTOMER DIRECTORY</div><h2 id="customer-modal-title">Add customer</h2><p>Create a customer profile for this workspace.</p></div><button className="modal-close" onClick={() => setModalOpen(false)} disabled={saving} aria-label="Close dialog"><X size={17} /></button></div>
        <form onSubmit={createCustomer} className="customer-form">
          <label className="form-field"><span>Customer type</span><select value={form.type} onChange={(event) => setForm((value) => ({ ...value, type: event.target.value as Customer["type"] }))}><option value="INDIVIDUAL">Individual</option><option value="BUSINESS">Business</option></select></label>
          <label className="form-field"><span>Full name / business name <i>*</i></span><input required minLength={2} maxLength={150} value={form.name} onChange={(event) => setForm((value) => ({ ...value, name: event.target.value }))} placeholder="e.g. Acme Services" /></label>
          <div className="form-grid"><label className="form-field"><span>Phone number <i>*</i></span><input required minLength={5} maxLength={30} value={form.phone} onChange={(event) => setForm((value) => ({ ...value, phone: event.target.value }))} placeholder="Primary contact" /></label><label className="form-field"><span>Alternate phone</span><input maxLength={30} value={form.alternatePhone} onChange={(event) => setForm((value) => ({ ...value, alternatePhone: event.target.value }))} placeholder="Optional" /></label></div>
          <label className="form-field"><span>Email address</span><input type="email" maxLength={254} value={form.email} onChange={(event) => setForm((value) => ({ ...value, email: event.target.value }))} placeholder="name@company.com" /></label>
          <label className="form-field"><span>Internal notes</span><textarea rows={3} maxLength={5000} value={form.notes} onChange={(event) => setForm((value) => ({ ...value, notes: event.target.value }))} placeholder="Useful context for your team…" /></label>
          {formError && <div className="module-alert" role="alert"><CircleAlert size={15} />{formError}</div>}
          <div className="modal-actions"><button type="button" className="secondary-action" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</button><button type="submit" className="primary-action" disabled={saving}>{saving ? "Saving…" : <><Check size={15} /> Create customer</>}</button></div>
        </form>
      </section></div>}
    </div>
  );
}
